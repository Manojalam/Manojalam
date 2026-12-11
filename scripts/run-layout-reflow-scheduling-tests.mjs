import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const transpile = (file, resolve = () => ({}), timers = {}) => {
  const exports = {};
  const code = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  new Function('require', 'exports', 'setTimeout', 'clearTimeout', code)(
    resolve, exports, timers.setTimeout ?? setTimeout, timers.clearTimeout ?? clearTimeout,
  );
  return exports;
};
const geometry = transpile('src/lib/layout/geometry.ts');
const hierarchy = transpile('src/lib/layout/hierarchy.ts', () => geometry);
const { TextEditingSessions } = transpile('src/lib/canvas/text-editing-session.ts');
const types = transpile('src/lib/types.ts');
const config = transpile('src/lib/config.ts');
const node = (id, data = {}) => ({ id, type: 'shape', position: { x: 0, y: 0 }, data });

function fixture(nodes, edges = []) {
  const editing = new TextEditingSessions();
  const pending = new Map();
  let timerId = 0;
  let graphs = 0;
  const layouts = [];
  // The test stops at the geometry-engine boundary: these regressions concern
  // when the real store queues build a graph or ask an engine to run.
  const reachedLayout = new Error('reached layout engine');
  const compute = (mode, rootId, graph, byId) => {
    layouts.push({ mode, rootId, graph, nodes: [...byId.values()] });
    throw reachedLayout;
  };
  const { useCanvasStore: store } = transpile('src/store/canvas-store.ts', name => {
    if (name === 'zustand') return require('zustand');
    if (name === '@xyflow/react') return { MarkerType: { ArrowClosed: 'arrowclosed' } };
    if (name === '@/lib/types') return types;
    if (name === '@/lib/config') return config;
    if (name === '@/lib/canvas/text-editing-session') return { textEditingSessions: editing };
    if (name === '@/lib/layout/hierarchy') return {
      ...hierarchy, buildHierarchy(...args) { graphs++; return hierarchy.buildHierarchy(...args); },
    };
    if (name === '@/lib/layout') return geometry;
    if (name === '@/lib/layout/layout-palette') return { applyLayoutPalette: (nodes, edges) => ({ nodes, edges }) };
    if (name === '@/lib/layout/layout-presentation') return { computeLayoutNodeSizes: () => new Map() };
    if (name === '@/lib/layout/list-layout') return { computeListLayout: (...args) => compute('list', ...args) };
    if (name === '@/lib/layout/matrix-layout') return {
      computeMatrixLayout: (...args) => compute('matrix', ...args),
      matrixRenderedSizeChanged: (before, after) => JSON.stringify(geometry.getNodeDimensions(before)) !== JSON.stringify(geometry.getNodeDimensions(after)),
    };
    return {};
  }, {
    setTimeout(callback) { const id = ++timerId; pending.set(id, callback); return id; },
    clearTimeout(id) { pending.delete(id); },
  });
  store.setState({ board: { id: 'board-one' }, nodes, edges, saveStatus: 'saved' });
  return {
    store, editing, layouts, pending,
    get graphs() { return graphs; },
    drain() {
      while (pending.size) {
        const [id, callback] = pending.entries().next().value;
        pending.delete(id);
        try { callback(); } catch (error) { if (error !== reachedLayout) throw error; }
      }
    },
  };
}

{
  const f = fixture(Array.from({ length: 150 }, (_, index) => node(`shape-${index}`)));
  const before = f.store.getState();
  f.store.getState().scheduleListReflow('shape-1');
  f.store.getState().scheduleMatrixReflow('shape-1');
  f.drain();
  assert.equal(f.graphs, 0, 'ordinary typing must not build either unrelated layout graph');
  assert.equal(f.store.getState().nodes, before.nodes);
  assert.equal(f.store.getState().saveStatus, 'saved');
}
{
  const f = fixture([node('root', { layoutMode: 'matrix' }), node('cell', { parentId: 'root', matrixRootId: 'root', text: 'old' })]);
  const close = f.editing.begin('cell');
  for (let index = 0; index < 50; index++) {
    f.store.getState().scheduleListReflow('cell');
    f.store.getState().scheduleMatrixReflow('cell');
    f.drain();
  }
  assert.equal(f.graphs, 0, 'even pauses between keystrokes must not build graphs during Matrix editing');
  assert.equal(f.layouts.length, 0);
  f.store.setState(state => ({ nodes: state.nodes.map(item => item.id === 'cell' ? { ...item, data: { ...item.data, text: 'final text' } } : item) }));
  close();
  f.drain();
  assert.equal(f.layouts.length, 1, 'all deferred input requests coalesce into one layout after editing');
  assert.equal(f.layouts[0].rootId, 'root');
  assert.equal(f.layouts[0].nodes.find(item => item.id === 'cell').data.text, 'final text');
  close(); f.drain();
  assert.equal(f.layouts.length, 1, 'releasing twice must not replay the layout');
}
{
  const f = fixture([node('root', { layoutMode: 'matrix' }), node('a', { parentId: 'root' }), node('b', { parentId: 'root' })]);
  const closeA = f.editing.begin('a');
  const closeB = f.editing.begin('b');
  f.store.getState().scheduleMatrixReflow('a');
  f.store.getState().scheduleMatrixReflow('b');
  f.drain();
  assert.equal(f.graphs, 0);
  closeA(); f.drain();
  assert.equal(f.layouts.length, 0, 'the existing root-wide guard must still wait for the second editor');
  closeB(); f.drain();
  assert.equal(f.layouts.length, 1);
}
{
  const f = fixture([node('root', { layoutMode: 'matrix' }), node('cell', { parentId: 'root' })]);
  const close = f.editing.begin('cell');
  f.store.getState().scheduleMatrixReflow('root');
  f.drain();
  assert.equal(f.layouts.length, 0, 'ancestor requests retain the existing descendant editing guard');
  close(); f.drain();
  assert.equal(f.layouts.length, 1);
}
{
  const f = fixture([node('root-a', { layoutMode: 'matrix' }), node('a', { parentId: 'root-a' }),
    node('root-b', { layoutMode: 'matrix' }), node('b', { parentId: 'root-b' })]);
  const close = f.editing.begin('a');
  f.store.getState().scheduleMatrixReflow('a');
  f.store.getState().scheduleMatrixReflow('b');
  f.drain();
  assert.deepEqual(f.layouts.map(item => item.rootId), ['root-b'], 'editing one chart must not block another chart');
  close(); f.drain();
  assert.deepEqual(f.layouts.map(item => item.rootId), ['root-b', 'root-a']);
}
{
  const f = fixture([node('root'), node('cell', { matrixRootId: 'root' })]);
  f.store.getState().scheduleMatrixReflow('cell'); f.drain();
  assert.deepEqual(f.layouts.map(item => item.rootId), ['root'], 'legacy persisted Matrix ownership still schedules');
}
for (const mode of ['list', 'matrix']) {
  const f = fixture([node('root', { layoutMode: mode }), node('cell')], [{ id: 'edge', source: 'root', target: 'cell' }]);
  f.store.getState()[mode === 'list' ? 'scheduleListReflow' : 'scheduleMatrixReflow']('cell');
  f.drain();
  assert.deepEqual(f.layouts.map(item => [item.mode, item.rootId]), [[mode, 'root']], 'edge-derived parents still find the layout root');
}
{
  const f = fixture([node('root', { layoutMode: 'list' }), node('cell', { parentId: 'root' })]);
  const close = f.editing.begin('cell');
  f.store.getState().scheduleListReflow('cell'); f.drain();
  assert.equal(f.layouts.length, 1, 'List editing keeps its existing geometry policy');
  close();
}
{
  const f = fixture([node('root', { layoutMode: 'matrix' }), node('cell', { parentId: 'root' })]);
  const close = f.editing.begin('cell');
  f.store.getState().scheduleMatrixReflow('cell'); f.drain();
  f.store.setState({ board: { id: 'board-two' } });
  close(); f.drain();
  assert.equal(f.graphs, 0, 'closing an old editor must not rebuild a different board');
  assert.equal(f.layouts.length, 0);
}
console.log('Passed 10 layout scheduling cases: irrelevant graphs skipped, active Matrix edits deferred, and layout compatibility preserved.');
