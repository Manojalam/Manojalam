import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const { PGlite } = createRequire(path.resolve('.tmp/image-storage-db/package.json'))('@electric-sql/pglite');
const transpile = (file, resolve = () => ({})) => {
  const exports = {};
  const code = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  new Function('require', 'exports', code)(resolve, exports);
  return exports;
};
const viewport = transpile('src/lib/storage/board-viewport.ts');
const hydration = transpile('src/lib/canvas/hydration.ts');
const types = transpile('src/lib/types.ts');
const config = transpile('src/lib/config.ts');
const parts = transpile('src/lib/storage/board-parts.ts');
const retry = transpile('src/lib/storage/save-retry.ts');
const persistence = transpile('src/lib/canvas/node-persistence.ts');
const templatePersistence = transpile('src/lib/templates/persistence.ts');
const verifiedUser = transpile('src/lib/supabase/verified-user.ts');

function storage() {
  const entries = new Map();
  return { getItem: key => entries.get(key) ?? null, setItem: (key, value) => entries.set(key, value) };
}
function inTab(tabStorage, action) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: tabStorage });
  try { return action(); }
  finally {
    if (previous) Object.defineProperty(globalThis, 'sessionStorage', previous);
    else delete globalThis.sessionStorage;
  }
}
const fallback = { x: 0, y: 0, zoom: 1 };
const firstView = { x: 25, y: -50, zoom: 0.6 };
const secondView = { x: -70, y: 120, zoom: 1.2 };
const firstStorage = storage();
const secondStorage = storage();
inTab(firstStorage, () => {
  viewport.writeBoardViewport('first', firstView);
  viewport.writeBoardViewport('second', secondView);
  assert.deepEqual(viewport.readBoardViewport('first', fallback), firstView);
  assert.deepEqual(viewport.readBoardViewport('second', fallback), secondView);
  for (const invalid of ['{', 'null', '[]', '"text"', '{}', '{"x":0,"y":0,"zoom":0}', '{"x":"1","y":0,"zoom":1}', '{"x":0,"y":0,"zoom":-1}']) {
    firstStorage.setItem('manojalam:board-viewport:invalid', invalid);
    assert.equal(viewport.readBoardViewport('invalid', fallback), fallback);
  }
  viewport.writeBoardViewport('first', { x: Infinity, y: 0, zoom: 1 });
  viewport.writeBoardViewport('first', { x: 0, y: NaN, zoom: 1 });
  viewport.writeBoardViewport('first', { x: 0, y: 0, zoom: -1 });
  assert.deepEqual(viewport.readBoardViewport('first', fallback), firstView, 'invalid writes must not replace the last valid view');
});
inTab(secondStorage, () => {
  assert.equal(viewport.readBoardViewport('first', fallback), fallback);
  viewport.writeBoardViewport('first', secondView);
});
inTab(firstStorage, () => assert.deepEqual(viewport.readBoardViewport('first', fallback), firstView));
inTab(undefined, () => {
  assert.doesNotThrow(() => viewport.writeBoardViewport('first', firstView));
  assert.equal(viewport.readBoardViewport('first', fallback), fallback);
});
inTab({ getItem() { throw new Error('Storage blocked'); }, setItem() { throw new Error('Quota exceeded'); } }, () => {
  assert.doesNotThrow(() => viewport.writeBoardViewport('first', firstView));
  assert.equal(viewport.readBoardViewport('first', fallback), fallback);
});

function createCanvasTab(board) {
  // Exercise the real Zustand actions; unrelated rendering/layout functions
  // are not invoked by setViewport and do not require a browser DOM here.
  const { useCanvasStore } = transpile('src/store/canvas-store.ts', name => {
    if (name === 'zustand') return require('zustand');
    if (name === '@xyflow/react') return { MarkerType: { ArrowClosed: 'arrowclosed' } };
    if (name === '@/lib/types') return types;
    if (name === '@/lib/config') return config;
    if (name === '@/lib/canvas/hydration') return hydration;
    if (name === '@/lib/storage/board-viewport') return viewport;
    return {};
  });
  useCanvasStore.setState({ board, nodes: board.content.nodes, edges: board.content.edges,
    viewport: board.content.viewport, saveStatus: 'saved', saveError: null, saveConflict: false,
    saveBaseUpdatedAt: board.updatedAt, hasHydratedBoard: true, hasUserChangedBoard: false });
  return { store: useCanvasStore, storage: storage() };
}

const db = new PGlite();
const user = '10000000-0000-0000-0000-000000000001';
const boardId = '20000000-0000-0000-0000-000000000001';
const rpcCalls = [];
const client = {
  auth: {
    getUser: async () => ({ data: { user: { id: user } }, error: null }),
    getSession: async () => ({ data: { session: { user: { id: user } } }, error: null }),
  },
  from(table) {
    assert.equal(table, 'boards');
    let filterId;
    let inserted;
    const query = {
      select() { return query; },
      eq(key, value) { if (key === 'id') filterId = value; return query; },
      insert(value) { inserted = value; return query; },
      async maybeSingle() {
        return { data: (await db.query('select to_jsonb(b) row from public.boards b where id=$1', [filterId])).rows[0]?.row ?? null, error: null };
      },
      then(resolve, reject) {
        return db.query('insert into public.boards(id,user_id,content,title) values($1,$2,$3,$4)', [inserted.id, inserted.user_id, inserted.content, inserted.title])
          .then(() => ({ data: null, error: null })).then(resolve, reject);
      },
      async order() { return { data: (await db.query('select to_jsonb(b) row from public.boards b')).rows.map(row => row.row), error: null }; },
    };
    return query;
  },
  async rpc(name, args) {
    rpcCalls.push({ name, args });
    try {
      const sql = name === 'read_board_parts' ? 'select public.read_board_parts($1) result' : 'select public.save_board_parts($1,$2,$3,$4,$5,$6,$7) result';
      const values = name === 'read_board_parts' ? [args.target_board_id] : [args.target_board_id, args.expected_updated_at, args.mutation_id, args.board_metadata, args.node_order, args.changed_parts, args.board_fields];
      return { data: (await db.query(sql, values)).rows[0].result, error: null };
    } catch (error) { return { data: null, error }; }
  },
};
function createStorageTab() {
  // Separate evaluations give each simulated tab its own baselines and pending
  // mutation maps, while both use the same account and database.
  return transpile('src/lib/storage/board-store.ts', name => {
    if (name === './save-retry') return { retryBoardSave: attempt => retry.retryBoardSave(attempt, async () => {}) };
    if (name === './board-parts') return parts;
    if (name === './board-images') return { loadBoardImages: async content => content, storeBoardImages: async (_id, content) => content };
    if (name === '@/lib/config') return config;
    if (name === '@/lib/types') return types;
    if (name === '@/lib/utils') return { generateId: () => crypto.randomUUID() };
    if (name === '@/lib/templates/persistence') return templatePersistence;
    if (name === '@/lib/supabase/client') return { requireSupabaseClient: () => client, createClient: () => client };
    if (name === '@/lib/supabase/verified-user') return verifiedUser;
    if (name === './local-boards') return { isLocalBoardId: () => false, listLocalBoards: async () => [] };
    if (name === './board-backup') return { backupKey: (owner, id) => `${owner}:${id}`, readBoardBackup: async () => null,
      writeBoardBackup: async (id, board) => ({ id, board, revision: 'test' }), acknowledgeBoardBackup: async () => {} };
    if (name === '@/lib/canvas/node-persistence') return persistence;
    if (name === '@/lib/canvas/layers') return { normalizeCanvasLayers: layers => layers ?? [], normalizeCanvasLayerMembership: (nodes, edges) => ({ nodes, edges }) };
    return {};
  });
}
const readCloud = async id => (await db.query('select public.read_board_parts($1) result', [id])).rows[0].result;
try {
  await db.exec(`create role authenticated; create schema auth;
    create function auth.uid() returns uuid language sql stable as $$select '${user}'::uuid$$;
    create table public.boards(id uuid primary key,user_id uuid,content jsonb,title text,description text,thumbnail_url text,
      created_at timestamptz default now(),updated_at timestamptz default now(),is_archived boolean default false);`);
  const authSchema = readFileSync('database/migrations/001_supabase_auth_boards.sql', 'utf8');
  await db.exec(authSchema.match(/create or replace function public\.set_updated_at\(\)[\s\S]*?\$\$;/)[0]);
  await db.exec(authSchema.match(/drop trigger if exists set_boards_updated_at[\s\S]*?execute function public\.set_updated_at\(\);/)[0]);
  await db.exec(readFileSync('database/migrations/006_board_parts.sql', 'utf8'));
  await db.exec(readFileSync('database/migrations/007_non_retryable_board_conflicts.sql', 'utf8'));
  const content = { version: config.BOARD_CONTENT_VERSION, nodes: [{ id: 'same-node-id', type: 'shape', position: { x: 0, y: 0 }, data: { text: 'Original' } }],
    edges: [], viewport: fallback, settings: {} };
  await db.query('insert into public.boards(id,user_id,content,title) values($1,$2,$3,$4)', [boardId, user, content, 'Original']);
  const first = createStorageTab();
  const second = createStorageTab();
  const firstBase = await first.getBoard(boardId);
  const secondBase = await second.getBoard(boardId);
  assert.equal(firstBase.updatedAt, secondBase.updatedAt);
  const canvasA = createCanvasTab(firstBase);
  const canvasB = createCanvasTab(secondBase);
  const beforeNavigation = await readCloud(boardId);
  inTab(canvasA.storage, () => canvasA.store.getState().setViewport(firstView));
  inTab(canvasB.storage, () => canvasB.store.getState().setViewport(secondView));
  for (const canvas of [canvasA, canvasB]) {
    assert.equal(canvas.store.getState().saveStatus, 'saved', 'panning must not make a tab eligible for autosave');
    assert.equal(canvas.store.getState().hasUserChangedBoard, false);
  }
  assert.deepEqual(canvasA.store.getState().viewport, firstView);
  assert.deepEqual(canvasB.store.getState().viewport, secondView);
  assert.equal(rpcCalls.filter(call => call.name === 'save_board_parts').length, 0);
  assert.deepEqual(await readCloud(boardId), beforeNavigation);
  // A genuine content edit can still save against the original revision after
  // both tabs navigated. Merely viewing the other tab did not invalidate it.
  const edit = structuredClone(firstBase.content);
  edit.nodes[0].data.text = 'Content edited after navigating';
  const saved = await first.updateBoard(boardId, { content: edit }, firstBase);
  assert.equal((await readCloud(boardId)).board.updated_at, saved.updatedAt);
  const accepted = await second.getBoard(boardId);
  const editAgain = structuredClone(accepted.content);
  editAgain.nodes[0].data.text = 'Second content edit';
  await second.updateBoard(boardId, { content: editAgain }, accepted);
  // Navigation never changes an existing draft, save attempt or conflict state.
  for (const status of ['unsaved', 'saving', 'error']) {
    canvasA.store.setState({ saveStatus: status, saveError: 'Keep this error', saveConflict: true, hasUserChangedBoard: true });
    inTab(canvasA.storage, () => canvasA.store.getState().setViewport({ x: status.length, y: 15, zoom: 0.9 }));
    const state = canvasA.store.getState();
    assert.equal(state.saveStatus, status);
    assert.equal(state.saveError, 'Keep this error');
    assert.equal(state.saveConflict, true);
    assert.equal(state.hasUserChangedBoard, true);
  }
  // App Duplicate is a separate cloud board even though node IDs are retained.
  const sourceBase = await first.getBoard(boardId);
  const beforeDuplicate = await readCloud(boardId);
  const copy = await first.duplicateBoard(boardId);
  assert.notEqual(copy.id, boardId);
  assert.equal(copy.content.nodes[0].id, sourceBase.content.nodes[0].id);
  assert.deepEqual(await readCloud(boardId), beforeDuplicate);
  const copyContent = structuredClone(copy.content);
  copyContent.nodes[0].data.text = 'Only the duplicate';
  await first.updateBoard(copy.id, { content: copyContent }, copy);
  const sourceContent = structuredClone(sourceBase.content);
  sourceContent.nodes[0].data.text = 'Only the source';
  await first.updateBoard(boardId, { content: sourceContent }, sourceBase);
  assert.equal((await first.getBoard(copy.id)).content.nodes[0].data.text, 'Only the duplicate');
  assert.equal((await first.getBoard(boardId)).content.nodes[0].data.text, 'Only the source');
  const beforeImport = await readCloud(boardId);
  const imported = await first.createBoardFromContent('Imported copy', sourceContent);
  assert.notEqual(imported.id, boardId);
  assert.notEqual(imported.id, copy.id);
  assert.deepEqual(await readCloud(boardId), beforeImport);
  await first.listBoardSummaries(); await first.listBoards(); await first.exportBoard(boardId);
  assert.deepEqual(await readCloud(boardId), beforeImport, 'listing and export cannot write the source board');
  console.log('PASS: tab/board viewport isolation, invalid/unavailable storage, real canvas pan preserves all save states, two-tab navigation leaves cloud revision unchanged, subsequent content saves, independent cloud Duplicate/import, production timestamp acknowledgements.');
} finally { await db.close(); }
