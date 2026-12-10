import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { IDBFactory } from 'fake-indexeddb';
import ts from 'typescript';

const { PGlite } = createRequire(path.resolve('.tmp/image-storage-db/package.json'))('@electric-sql/pglite');
const transpile = (file, resolve = () => ({})) => {
  const exports = {};
  const code = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  new Function('require', 'exports', code)(resolve, exports);
  return exports;
};
globalThis.indexedDB = new IDBFactory();
const backup = transpile('src/lib/storage/board-backup.ts');
const parts = transpile('src/lib/storage/board-parts.ts');
const retry = transpile('src/lib/storage/save-retry.ts');
const config = transpile('src/lib/config.ts');
const types = transpile('src/lib/types.ts');
const persistence = transpile('src/lib/canvas/node-persistence.ts');
const templatePersistence = transpile('src/lib/templates/persistence.ts');
const verifiedUser = transpile('src/lib/supabase/verified-user.ts');
const db = new PGlite();
const owner = '10000000-0000-0000-0000-000000000001';
const other = '10000000-0000-0000-0000-000000000002';
let user = owner;
let fault = null;
let holdSave = null;
let failedAcknowledgements = 0;
const calls = [];
const rawError = error => ({ code: error.code, message: error.message, details: error.detail ?? null, hint: error.hint ?? null });
const resultError = error => ({ data: null, error: rawError(error), status: error.code === '42501' ? 403 : 504 });
function fail(stage, when) {
  if (fault?.stage === stage && fault.when === when && fault.remaining > 0) {
    fault.remaining--;
    throw fault.error;
  }
}
const client = {
  auth: {
    getUser: async () => ({ data: { user: { id: user } }, error: null }),
    getSession: async () => ({ data: { session: { user: { id: user } } }, error: null }),
  },
  from(table) {
    assert.ok(['boards', 'board_collaborators'].includes(table));
    const filters = [];
    let inserted;
    let returning = false;
    const execute = async single => {
      try {
        if (inserted) {
          calls.push({ stage: 'insert', id: inserted.id, returning });
          fail('insert', 'before');
          const result = await db.query(`insert into public.boards(id,user_id,content,title) values($1,$2,$3,$4)${returning ? ' returning to_jsonb(boards) row' : ''}`,
            [inserted.id, inserted.user_id, inserted.content, inserted.title]);
          fail('insert', 'after');
          return { data: returning ? result.rows[0]?.row ?? null : null, error: null };
        }
        const values = [];
        const where = filters.map(([key, value, list]) => {
          assert.ok(['id', 'user_id', 'board_id'].includes(key));
          values.push(value);
          return `${key}${list ? '=any' : '='}($${values.length}${list ? '::uuid[]' : ''})`;
        });
        const result = await db.query(`select to_jsonb(t) row from public.${table} t${where.length ? ' where ' + where.join(' and ') : ''}`, values);
        return { data: single ? result.rows[0]?.row ?? null : result.rows.map(row => row.row), error: null };
      } catch (error) { return resultError(error); }
    };
    const query = {
      select() { returning = true; return query; },
      eq(key, value) { filters.push([key, value, false]); return query; },
      in(key, value) { filters.push([key, value, true]); return query; },
      insert(value) { inserted = value; return query; },
      maybeSingle: () => execute(true), single: () => execute(true),
      then: (resolve, reject) => execute(false).then(resolve, reject),
    };
    return query;
  },
  async rpc(name, args) {
    assert.ok(['save_board_parts', 'read_board_parts'].includes(name));
    const saving = name === 'save_board_parts';
    calls.push({ stage: saving ? 'save' : 'read-parts', id: args.target_board_id, mutation: args.mutation_id });
    try {
      if (saving) {
        if (holdSave) { holdSave.onEnter(); await holdSave.promise; }
        fail('save', 'before');
      }
      const sql = saving ? 'select public.save_board_parts($1,$2,$3,$4,$5,$6,$7) result' : 'select public.read_board_parts($1) result';
      const values = saving ? [args.target_board_id, args.expected_updated_at, args.mutation_id, args.board_metadata, args.node_order, args.changed_parts, args.board_fields] : [args.target_board_id];
      const result = (await db.query(sql, values)).rows[0].result;
      if (saving) fail('save', 'after');
      return { data: result, error: null };
    } catch (error) { return resultError(error); }
  },
};
function createStorage() {
  return transpile('src/lib/storage/board-store.ts', name => {
    if (name === './save-retry') return { ...retry, retryBoardSave: attempt => retry.retryBoardSave(attempt, async () => {}) };
    if (name === './board-parts') return parts;
    if (name === './board-images') return { loadBoardImages: async content => content, storeBoardImages: async (_id, content) => content };
    if (name === './board-backup') return { ...backup, acknowledgeBoardBackup: async (...args) => {
      if (failedAcknowledgements > 0) { failedAcknowledgements--; throw new Error('Recovery acknowledgement unavailable'); }
      return backup.acknowledgeBoardBackup(...args);
    } };
    if (name === '@/lib/config') return config;
    if (name === '@/lib/types') return types;
    if (name === '@/lib/utils') return { generateId: () => crypto.randomUUID() };
    if (name === '@/lib/templates/persistence') return templatePersistence;
    if (name === '@/lib/supabase/client') return { requireSupabaseClient: () => client, createClient: () => client };
    if (name === '@/lib/supabase/verified-user') return verifiedUser;
    if (name === './local-boards') return { isLocalBoardId: id => id.startsWith('guest-'), listLocalBoards: async () => [] };
    if (name === '@/lib/canvas/node-persistence') return persistence;
    if (name === '@/lib/canvas/layers') return { normalizeCanvasLayers: layers => layers ?? [], normalizeCanvasLayerMembership: (nodes, edges) => ({ nodes, edges }) };
    return {};
  });
}
const asUser = async id => {
  user = id;
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id]);
};
const readCloud = async id => (await db.query('select public.read_board_parts($1) result', [id])).rows[0].result;
const rowCount = async () => Number((await db.query('select count(*) n from public.boards')).rows[0].n);
const largeContent = {
  version: config.BOARD_CONTENT_VERSION,
  nodes: Array.from({ length: 148 }, (_, index) => ({ id: `node-${index}`, type: 'shape',
    position: { x: index * 2, y: index * 110 }, style: { width: 1000, height: 100 },
    data: { text: 'सूत्रम् अर्थः '.repeat(200), richText: '<p>सूत्रम् अर्थः</p>'.repeat(100), layoutMode: 'matrix' } })),
  edges: [], viewport: { x: 0, y: 0, zoom: 1 }, settings: {},
};
const inject = (stage, when, code, remaining = 1) => {
  fault = { stage, when, remaining, error: { code, message: code === '42501' ? 'new row violates row-level security policy for table "boards"' : 'upstream request timeout' } };
};

try {
  // Supabase provides these roles, auth tables and grants. Keep all application
  // policies/functions/triggers from the checked-in migrations unchanged.
  await db.exec(`create role anon; create role authenticated; create schema auth;
    create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb);
    create function auth.uid() returns uuid language sql stable as $$select current_setting('request.jwt.claim.sub',true)::uuid$$;
    grant usage on schema public,auth to authenticated; grant execute on function auth.uid() to authenticated;`);
  await db.exec(readFileSync('database/migrations/001_supabase_auth_boards.sql', 'utf8').replace('create extension if not exists "pgcrypto";', ''));
  await db.exec('grant select,insert,update,delete on public.boards to authenticated;');
  for (const file of ['002_board_collaboration.sql', '003_board_folders.sql', '004_nested_board_folders.sql', '006_board_parts.sql', '007_non_retryable_board_conflicts.sql']) {
    await db.exec(readFileSync(`database/migrations/${file}`, 'utf8'));
  }
  await db.query('insert into auth.users(id,email,raw_user_meta_data) values($1,$2,$3),($4,$5,$3)', [owner, 'owner@example.test', {}, other, 'other@example.test']);
  await asUser(owner);
  await db.exec('set role authenticated');

  await assert.rejects(db.query('insert into public.boards(user_id,title,content) values($1,$2,$3) returning *', [owner, 'Old creation request', {}]),
    error => error.code === '42501', 'negative control: collaboration SELECT policy cannot see the new row during INSERT RETURNING');
  assert.equal(await rowCount(), 0, 'the rejected insert must roll back');

  const storage = createStorage();
  const created = await storage.createBoard(undefined, 'Created under collaboration RLS');
  assert.equal(created.accessRole, 'owner');
  assert.equal(created.content.nodes.length, 1);
  assert.ok(calls.filter(call => call.stage === 'insert').every(call => call.id && !call.returning), 'creation inserts an explicit ID without RETURNING');

  const source = await storage.createBoardFromContent('Large source', largeContent);
  assert.equal(source.content.nodes.length, 148);
  assert.ok(Buffer.byteLength(JSON.stringify(source.content)) > 1_700_000);
  const original = await readCloud(source.id);
  const copy = await storage.duplicateBoard(source.id);
  assert.notEqual(copy.id, source.id);
  assert.deepEqual(copy.content, source.content);
  assert.deepEqual(await readCloud(source.id), original, 'copying must not change the source content or revision');
  const loadedCopy = await storage.getBoard(copy.id);
  assert.deepEqual(loadedCopy.content, source.content, 'parts-v1 round trip preserves all 148 object bodies and geometry');
  assert.equal(loadedCopy.updatedAt, copy.updatedAt, 'actual timestamp trigger acknowledgement matches the stored revision');
  const imported = await storage.importBoard(JSON.stringify({ board: { title: 'Imported large board', content: largeContent } }));
  assert.notEqual(imported.id, source.id);
  assert.deepEqual(imported.content, source.content);

  // The API must preserve raw Supabase failures for the UI formatter. A retry
  // resumes the same attempted destination rather than creating another copy.
  const beforePermissionFailure = await rowCount();
  let start = calls.length;
  inject('insert', 'before', '42501');
  await assert.rejects(storage.duplicateBoard(source.id), error => error.code === '42501' && !(error instanceof Error));
  const attemptedId = calls.slice(start).find(call => call.stage === 'insert').id;
  assert.equal(await rowCount(), beforePermissionFailure);
  fault = null;
  const permissionRetry = await storage.duplicateBoard(source.id);
  assert.equal(permissionRetry.id, attemptedId);
  assert.equal(await rowCount(), beforePermissionFailure + 1);

  // A committed INSERT whose HTTP response was lost is identified by the
  // preselected ID, never followed by a second blank cloud board.
  const beforeLostInsert = await rowCount();
  start = calls.length;
  inject('insert', 'after', '57014');
  const recoveredInsert = await storage.duplicateBoard(source.id);
  assert.equal(recoveredInsert.id, calls.slice(start).find(call => call.stage === 'insert').id);
  assert.equal(await rowCount(), beforeLostInsert + 1);
  fault = null;

  const beforeTimeout = await rowCount();
  start = calls.length;
  inject('save', 'before', '57014', 3);
  await assert.rejects(storage.duplicateBoard(source.id), error => error.code === '57014');
  const failedCopyId = calls.slice(start).find(call => call.stage === 'insert').id;
  const recovery = await backup.readBoardBackup(backup.backupKey(owner, failedCopyId));
  assert.equal(recovery.pending, true);
  assert.deepEqual(recovery.board.content, source.content, 'failed copy retains its complete recovery draft');
  fault = null;
  const timeoutRetry = await storage.duplicateBoard(source.id);
  assert.equal(timeoutRetry.id, failedCopyId);
  assert.equal(await rowCount(), beforeTimeout + 1);
  assert.equal((await backup.readBoardBackup(backup.backupKey(owner, failedCopyId))).pending, false);

  const beforeLostSave = await rowCount();
  start = calls.length;
  inject('save', 'after', '57014', 3);
  await assert.rejects(storage.duplicateBoard(source.id), error => error.code === '57014');
  const lostId = calls.slice(start).find(call => call.stage === 'insert').id;
  const submitted = calls.slice(start).filter(call => call.stage === 'save');
  assert.equal(new Set(submitted.map(call => call.mutation)).size, 1, 'lost acknowledgements retry the exact mutation');
  assert.equal((await readCloud(lostId)).parts.length, 148);
  fault = null;
  const lostSaveRetry = await storage.duplicateBoard(source.id);
  assert.equal(lostSaveRetry.id, lostId);
  assert.equal(await rowCount(), beforeLostSave + 1);

  const beforeConcurrent = await rowCount();
  let release;
  let entered;
  const saveEntered = new Promise(resolve => { entered = resolve; });
  holdSave = { promise: new Promise(resolve => { release = resolve; }), onEnter: entered };
  const firstDuplicate = storage.duplicateBoard(source.id);
  await saveEntered;
  const secondDuplicate = storage.duplicateBoard(source.id);
  release(); holdSave = null;
  const concurrent = await Promise.all([firstDuplicate, secondDuplicate]);
  assert.equal(concurrent[0].id, concurrent[1].id, 'overlapping clicks share one copy operation');
  assert.equal(await rowCount(), beforeConcurrent + 1);
  assert.notEqual((await storage.duplicateBoard(source.id)).id, concurrent[0].id, 'a later explicit duplicate creates a new board');
  assert.deepEqual(await readCloud(source.id), original);

  const beforeFailedAcknowledgement = await rowCount();
  start = calls.length;
  failedAcknowledgements = 1;
  await assert.rejects(storage.duplicateBoard(source.id), /Recovery acknowledgement unavailable/);
  const acknowledgedCopyId = calls.slice(start).find(call => call.stage === 'insert').id;
  const saveCount = calls.filter(call => call.stage === 'save').length;
  const acknowledgementRetry = await storage.duplicateBoard(source.id);
  assert.equal(acknowledgementRetry.id, acknowledgedCopyId);
  assert.equal(calls.filter(call => call.stage === 'save').length, saveCount, 'a saved copy receipt must not resubmit against its old baseline');
  assert.equal(await rowCount(), beforeFailedAcknowledgement + 1);

  // A retry must never adopt another session's intervening revision merely
  // because that destination started as this operation's empty placeholder.
  const conflictSource = await storage.createBoard(undefined, 'Conflict fixture');
  start = calls.length;
  inject('save', 'before', '57014', 3);
  await assert.rejects(storage.duplicateBoard(conflictSource.id), error => error.code === '57014');
  const conflictId = calls.slice(start).find(call => call.stage === 'insert').id;
  fault = null;
  const anotherSession = createStorage();
  const remoteBase = await anotherSession.getBoard(conflictId);
  const remoteContent = structuredClone(remoteBase.content);
  remoteContent.nodes[0].data.text = 'Other session owns this newer edit';
  await anotherSession.updateBoard(conflictId, { content: remoteContent }, remoteBase);
  const remoteSaved = await readCloud(conflictId);
  await assert.rejects(storage.duplicateBoard(conflictSource.id), error => error.code === 'PT409');
  assert.deepEqual(await readCloud(conflictId), remoteSaved, 'conflicted copy retry preserves the intervening cloud edit');

  // Keep the original policies: ownership and collaboration restrictions must
  // still apply to direct requests and to the new creation/read sequence.
  await asUser(other);
  assert.equal(await storage.getBoard(source.id), null);
  assert.equal(await storage.duplicateBoard(source.id), null);
  await assert.rejects(db.query('insert into public.boards(user_id,title) values($1,$2)', [owner, 'Impersonated owner']), error => error.code === '42501');
  const ownOther = await storage.createBoard(undefined, 'Other account');
  assert.equal(ownOther.userId, other);
  assert.equal((await db.query('update public.boards set title=$1 where id=$2 returning id', ['Unauthorized', source.id])).rows.length, 0);
  await db.exec('reset role');
  await db.query('insert into public.board_collaborators(board_id,user_id,role,invited_by) values($1,$2,$3,$4)', [source.id, other, 'viewer', owner]);
  await db.exec('set role authenticated');
  assert.equal((await storage.getBoard(source.id)).accessRole, 'viewer');
  const viewerCopy = await storage.duplicateBoard(source.id);
  assert.equal(viewerCopy.userId, other);
  assert.deepEqual(viewerCopy.content, source.content);
  await assert.rejects(storage.updateBoard(source.id, { title: 'Viewer cannot edit' }), error => error.code === '42501');
  await assert.rejects(db.query('update public.boards set user_id=$1 where id=$2', [other, source.id]), error => error.code === '42501');
  await db.exec('reset role');
  await db.query('update public.board_collaborators set role=$1 where board_id=$2 and user_id=$3', ['editor', source.id, other]);
  await db.exec('set role authenticated');
  const editorSource = await storage.getBoard(source.id);
  await storage.updateBoard(source.id, { title: 'Allowed editor title' }, editorSource);
  assert.equal((await db.query('delete from public.boards where id=$1 returning id', [source.id])).rows.length, 0);
  await assert.rejects(db.query('update public.boards set user_id=$1 where id=$2', [other, source.id]), error => error.code === '42501');

  console.log('PASS: real collaboration RLS negative control; separate creation/read; 148-node parts copy/import; source isolation; raw permission failures; lost INSERT/save acknowledgements; stable timeout retries and recovery; overlapping copies; owner/viewer/editor access.');
} finally { await db.close(); }
