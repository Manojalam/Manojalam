-- Application revision conflicts are permanent for this request, not PostgreSQL
-- serialization failures. PostgREST 14 retries SQLSTATE 40001 indefinitely,
-- occupying its connection pool. PT409 returns HTTP 409 immediately.
-- Preserve installed function bodies, signatures, grants and security checks.
do $migration$
declare
  target regprocedure;
  definition text;
begin
  foreach target in array array[
    'public.save_board_parts(uuid,timestamp with time zone,uuid,jsonb,jsonb,jsonb,jsonb)'::regprocedure,
    'public.protect_board_parts()'::regprocedure
  ] loop
    definition := pg_get_functiondef(target);
    execute replace(definition, '''40001''', '''PT409''');
  end loop;
end;
$migration$;
