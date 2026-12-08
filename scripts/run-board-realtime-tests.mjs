import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

let effect;
let onUpdate;
let state;
let reads;
let applies;
let notices;
let resolveRead;
let deferRead;
const ownIds = new Set(['own-mutation']);
const channel = {
  on(_event, _filter, handler) { onUpdate = handler; return this; },
  subscribe() { return this; },
};
const client = {
  auth: { getUser: async () => ({ data: { user: { id: 'same-user' } } }) },
  channel: () => channel,
  removeChannel: async () => {},
};
const store = {
  getState: () => state,
  setState: patch => { state = { ...state, ...patch }; },
};
const exports = {};
const code = ts.transpileModule(readFileSync('src/lib/collaboration/use-board-realtime.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
new Function('require', 'exports', code)(name => {
  if (name === 'react') return { useRef: value => ({ current: value }), useEffect: callback => { effect = callback; } };
  if (name === 'sonner') return { toast: { info: text => notices.push(text), warning: text => notices.push(text), error: text => notices.push(text) } };
  if (name === '@/lib/supabase/client') return { createClient: () => client };
  if (name === '@/store/canvas-store') return { useCanvasStore: store };
  if (name === '@/lib/storage/board-store') return {
    isOwnBoardSaveMutation: (boardId, mutationId) => boardId === 'board' && ownIds.has(mutationId),
    rowToBoard: async row => {
      reads++;
      if (deferRead) await new Promise(resolve => { resolveRead = resolve; });
      return { id: row.id, updatedAt: row.updated_at, title: row.title, content: row.content };
    },
  };
  throw new Error(`Unexpected import: ${name}`);
}, exports);

async function setup(status = 'saved') {
  reads = 0; applies = 0; notices = []; deferRead = false;
  state = {
    board: { id: 'board', updatedAt: 'R1', accessRole: 'owner', content: { text: 'local' } },
    saveStatus: status, saveConflict: false, saveBaseUpdatedAt: 'R1',
    setBoard(board) { applies++; state = { ...state, board }; },
    pushHistory() {},
  };
  exports.useBoardRealtime('board');
  const cleanup = effect();
  await Promise.resolve();
  return cleanup;
}
const event = (mutationId = 'other-tab', revision = 'R2') => ({ new: {
  id: 'board', updated_at: revision, updated_by: 'same-user', title: 'Remote edit', content: { mutationId, text: 'remote' },
} });

let cleanup = await setup();
await onUpdate(event());
assert.equal(reads, 1, 'same-account second tab must load newer content');
assert.equal(applies, 1);
assert.equal(state.board.content.text, 'remote');
await onUpdate(event());
assert.equal(reads, 1, 'duplicate event must not reload');
cleanup();

cleanup = await setup('saving');
await onUpdate(event('own-mutation'));
assert.equal(reads, 0);
assert.equal(state.board.updatedAt, 'R1', 'realtime echo must not acknowledge an unconfirmed HTTP save');
assert.equal(notices.length, 0);
cleanup();

cleanup = await setup('unsaved');
await onUpdate(event());
assert.equal(applies, 0);
assert.equal(state.board.content.text, 'local');
assert.match(notices[0], /local edits are kept/);
cleanup();

cleanup = await setup();
state.saveConflict = true;
await onUpdate(event());
assert.equal(reads, 0, 'paused conflicts must keep the local draft even if another control marks saved');
cleanup();

cleanup = await setup();
deferRead = true;
const pending = onUpdate(event());
await Promise.resolve();
state.saveStatus = 'unsaved';
resolveRead();
await pending;
assert.equal(applies, 0, 'edits made during a remote fetch must survive');
assert.equal(state.board.content.text, 'local');
cleanup();
cleanup = await setup();
deferRead = true;
const delayed = onUpdate(event());
await Promise.resolve();
state = { ...state, saveBaseUpdatedAt: 'R3', saveStatus: 'saved', board: { ...state.board, content: { text: 'just saved locally' } } };
resolveRead();
await delayed;
assert.equal(applies, 0, 'a delayed remote load must not replace a newer acknowledged local save');
assert.equal(state.board.content.text, 'just saved locally');
cleanup();
console.log('PASS: same-account updates, own echoes, dirty/conflicted drafts, and edits during remote fetch.');
