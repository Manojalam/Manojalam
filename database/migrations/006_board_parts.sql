-- Supports the owner-only schema and the optional collaboration migration.
-- Apply before deploying the new client.
-- Existing boards are converted atomically on their first save; no bulk rewrite.
create or replace function public.board_parts_role(target_board_id uuid)
returns text language plpgsql stable security definer set search_path=public as $$
declare member_role text;
begin
  if to_regprocedure('public.current_board_role(uuid)') is not null then
    execute 'select public.current_board_role($1)' into member_role using target_board_id;
    return member_role;
  end if;
  if exists(select 1 from public.boards where id=target_board_id and user_id=auth.uid()) then
    return 'owner';
  end if;
  return null;
end;
$$;
revoke all on function public.board_parts_role(uuid) from public;
grant execute on function public.board_parts_role(uuid) to authenticated;
create table if not exists public.board_parts (
  board_id uuid not null references public.boards(id) on delete cascade,
  node_id text not null,
  body jsonb not null,
  layout jsonb not null,
  primary key (board_id, node_id)
);
alter table public.board_parts enable row level security;
revoke all on public.board_parts from public, authenticated;
grant select on public.board_parts to authenticated;
drop policy if exists board_parts_read on public.board_parts;
create policy board_parts_read on public.board_parts for select to authenticated
  using (public.board_parts_role(board_id) is not null);
drop policy if exists board_parts_write on public.board_parts;

create or replace function public.read_board_parts(target_board_id uuid)
returns jsonb language sql stable security invoker set search_path = public as $$
  select jsonb_build_object('board', to_jsonb(b), 'parts', coalesce((
    select jsonb_agg(jsonb_build_object('id',p.node_id,'body',p.body,'layout',p.layout))
    from public.board_parts p where p.board_id=b.id
  ), '[]'::jsonb)) from public.boards b where b.id=target_board_id;
$$;
revoke all on function public.read_board_parts(uuid) from public;
grant execute on function public.read_board_parts(uuid) to authenticated;

create or replace function public.save_board_parts(
  target_board_id uuid, expected_updated_at timestamptz, mutation_id uuid,
  board_metadata jsonb, node_order jsonb, changed_parts jsonb, board_fields jsonb
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  b public.boards%rowtype;
  n jsonb;
  part jsonb;
  body_value jsonb;
  layout_value jsonb;
  saved_at timestamptz;
  top_keys text[] := array['position','style','zIndex','parentId','extent','expandParent'];
  data_keys text[] := array['userSize','autoSizeMode','intrinsicContentSize','layoutSizeOverride','tableMinHeight'];
begin
  -- Only this RPC may write parts: direct writes would bypass revision checks.
  -- Check authorization explicitly before reading/locking as the function owner.
  if not coalesce(public.board_parts_role(target_board_id) in ('owner','editor'), false) then
    raise exception 'Board is not editable.' using errcode='42501';
  end if;
  -- Lock + revision check prevents concurrent clients from overwriting each other.
  select * into b from public.boards where id=target_board_id for update;
  if not found then
    raise exception 'Board is not editable.' using errcode='42501';
  end if;
  -- A retry after a lost HTTP response acknowledges the already committed save.
  if b.content->>'mutationId'=mutation_id::text then
    return jsonb_build_object('updated_at',b.updated_at);
  end if;
  if expected_updated_at is null or b.updated_at is distinct from expected_updated_at then
    raise exception 'The cloud board changed since it was loaded. Your local recovery copy is preserved.' using errcode='40001';
  end if;
  if jsonb_typeof(board_metadata) is distinct from 'object'
     or board_metadata ? 'nodes'
     or jsonb_typeof(node_order) is distinct from 'array'
     or jsonb_typeof(changed_parts) is distinct from 'array'
     or jsonb_typeof(board_fields) is distinct from 'object' then
    raise exception 'Invalid board parts request.' using errcode='22023';
  end if;
  if exists(select 1 from jsonb_array_elements(node_order) v where jsonb_typeof(v) <> 'string')
     or jsonb_array_length(node_order) <> (select count(distinct v) from jsonb_array_elements_text(node_order) v) then
    raise exception 'Invalid or duplicate object identifiers.' using errcode='22023';
  end if;
  if b.content->>'storage' is distinct from 'parts-v1' then
    -- Seed from the authorized cloud row, not a re-upload of unchanged content.
    for n in select value from jsonb_array_elements(coalesce(b.content->'nodes','[]'::jsonb)) loop
      body_value := jsonb_set(n - top_keys, '{data}', coalesce(n->'data','{}'::jsonb) - data_keys);
      select coalesce(jsonb_object_agg(key,value),'{}'::jsonb) into layout_value from jsonb_each(n) where key=any(top_keys);
      layout_value := layout_value || jsonb_build_object('data', (select coalesce(jsonb_object_agg(key,value),'{}'::jsonb) from jsonb_each(coalesce(n->'data','{}'::jsonb)) where key=any(data_keys)));
      insert into public.board_parts values(target_board_id,n->>'id',body_value,layout_value);
    end loop;
  end if;
  for part in select value from jsonb_array_elements(changed_parts) loop
    if jsonb_typeof(part->'id') is distinct from 'string' or not node_order ? (part->>'id')
      or (part ? 'body' and (jsonb_typeof(part->'body') <> 'object' or part->'body'->>'id' is distinct from part->>'id'))
      or (part ? 'layout' and jsonb_typeof(part->'layout') <> 'object') then
      raise exception 'Invalid object part.' using errcode='22023';
    end if;
    if part ? 'body' then
      insert into public.board_parts(board_id,node_id,body,layout)
        values(target_board_id,part->>'id',part->'body',coalesce(part->'layout','{}'::jsonb))
      on conflict(board_id,node_id) do update set body=excluded.body,
        layout=case when part ? 'layout' then excluded.layout else board_parts.layout end;
    elsif part ? 'layout' then
      update public.board_parts set layout=part->'layout' where board_id=target_board_id and node_id=part->>'id';
      if not found then raise exception 'Missing object body.' using errcode='22023'; end if;
    end if;
  end loop;
  delete from public.board_parts where board_id=target_board_id and not node_order ? node_id;
  if (select count(*) from public.board_parts where board_id=target_board_id) <> jsonb_array_length(node_order) then
    raise exception 'Missing object parts.' using errcode='22023';
  end if;
  update public.boards set
    content=jsonb_build_object('storage','parts-v1','metadata',board_metadata,'nodeIds',node_order,'mutationId',mutation_id),
    title=case when board_fields ? 'title' then board_fields->>'title' else title end,
    description=case when board_fields ? 'description' then board_fields->>'description' else description end,
    updated_at=clock_timestamp()
  where id=target_board_id returning updated_at into saved_at;
  return jsonb_build_object('updated_at',saved_at);
end;
$$;
revoke all on function public.save_board_parts(uuid,timestamptz,uuid,jsonb,jsonb,jsonb,jsonb) from public;
grant execute on function public.save_board_parts(uuid,timestamptz,uuid,jsonb,jsonb,jsonb,jsonb) to authenticated;

-- An old open browser must not replace a migrated board with its stale snapshot.
create or replace function public.protect_board_parts() returns trigger
language plpgsql set search_path=public as $$
begin
  if old.content->>'storage'='parts-v1' and new.content->>'storage' is distinct from 'parts-v1' then
    raise exception 'This board uses the new save format. Download your recovery copy and update the application.' using errcode='40001';
  end if;
  return new;
end;
$$;
drop trigger if exists protect_board_parts on public.boards;
create trigger protect_board_parts before update of content on public.boards
for each row execute function public.protect_board_parts();
