import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { parseHTML } from 'linkedom';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const React = require('react');
const { create } = require('zustand');
const { window, document } = parseHTML('<html><body><div id="panel"></div><div class="react-flow__node" data-id="leaf"><p>ordinary text</p></div></body></html>');
Object.assign(globalThis, { window, document, Element: window.Element, HTMLElement: window.HTMLElement, IS_REACT_ACT_ENVIRONMENT: true });
const { createRoot } = require('react-dom/client');
const { act } = React;
const transpile = (file, resolve = () => ({})) => {
  const exports = {};
  const code = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  new Function('require', 'exports', code)(resolve, exports);
  return exports;
};
const types = transpile('src/lib/types.ts');
const config = transpile('src/lib/config.ts');
const { useUIStore } = transpile('src/store/ui-store.ts', name => {
  if (name === 'zustand') return { create };
  if (name === '@/lib/types') return types;
  if (name === '@/lib/config') return config;
  return {};
});
const leaf = { id: 'leaf', type: 'shape', position: { x: 0, y: 0 }, data: { matrixCell: true, matrixRootId: 'root' } };
const nodes = [leaf, ...Array.from({ length: 149 }, (_, i) => ({ ...leaf, id: `cell-${i}`, data: { ...leaf.data } }))];
const useCanvasStore = create(() => ({ nodes, edges: [], selectedNodeIds: ['leaf'], selectedEdgeIds: [], layers: [], board: { accessRole: 'owner' } }));
let panelRenders = 0;
const childComponents = new Proxy({}, { get: () => () => null });
const { BoardEditingPanel } = transpile('src/components/canvas/BoardEditingPanel.tsx', name => {
  if (name === 'react' || name === 'react/jsx-runtime' || name === 'zustand/react/shallow') return require(name);
  if (name === '@/store/ui-store') return { useUIStore };
  if (name === '@/store/canvas-store') return { useCanvasStore };
  if (name === '@/lib/canvas/table') return { normalizeTable: () => ({ columns: [], rows: [] }) };
  if (name === '@/lib/canvas/object-capabilities') return { objectCapabilities: () => ({ text: true, surface: true }) };
  if (name === '@/lib/canvas/property-tabs') return {
    objectPropertiesLabel: () => { panelRenders += 1; return 'Matrix'; },
    supportsShapePadding: () => true,
  };
  if (name === './CanvasInspector') return { CanvasInspector: () => {
    const fontSize = useUIStore(state => state.activeTextSelection?.fontSize);
    return React.createElement('span', { id: 'live-font-size' }, fontSize ?? 'none');
  } };
  return childComponents;
});
const root = createRoot(document.getElementById('panel'));
const toolbarHost = () => {};
await act(async () => root.render(React.createElement(BoardEditingPanel, { setToolbarHost: toolbarHost })));
const initialRenders = panelRenders;
const selection = { nodeId: 'leaf', hasSelection: true, bold: false, italic: false, fontSize: 20 };
for (let i = 0; i < 100; i += 1) {
  await act(async () => useUIStore.getState().setActiveTextSelection({ ...selection, fontSize: 20 + i }));
}
const selectionRenders = panelRenders - initialRenders;
console.log(JSON.stringify({ cells: nodes.length, selectionUpdates: 100, panelRenders: selectionRenders }));
assert.equal(selectionRenders, 0, 'text formatting snapshots must update their own controls without rerendering the whole Properties panel');
assert.equal(document.getElementById('live-font-size').textContent, '119', 'text controls still receive the current selection font size');

const beforeToolUpdates = panelRenders;
await act(async () => {
  useUIStore.getState().setCanvasDragging(true);
  useUIStore.getState().setCanvasDragging(false);
  useUIStore.getState().setActiveTool('pan');
});
assert.equal(panelRenders, beforeToolUpdates, 'unrelated canvas interaction state must not rerender the Properties panel');

let notifications = 0;
const unsubscribe = useUIStore.subscribe(() => { notifications += 1; });
const text = document.querySelector('.react-flow__node p').firstChild;
const range = { startContainer: text, endContainer: text, intersectsNode: () => false };
window.getSelection = () => ({ rangeCount: 1, getRangeAt: () => range, isCollapsed: true });
for (let i = 0; i < 100; i += 1) {
  await act(async () => document.dispatchEvent(new window.Event('selectionchange')));
}
assert.equal(notifications, 0, 'ordinary cell caret movements must not repeatedly publish an already-empty template target');
await act(async () => useUIStore.setState({ templateTextTarget: { nodeId: 'leaf', sectionId: 's', repeatId: '', fieldId: 'f' } }));
notifications = 0;
await act(async () => document.dispatchEvent(new window.Event('selectionchange')));
assert.equal(useUIStore.getState().templateTextTarget, null, 'leaving a template field still clears its target');
assert.equal(notifications, 1);
unsubscribe();

const beforeVisibleChange = panelRenders;
await act(async () => useUIStore.setState({ propertiesTab: 'text' }));
assert.ok(panelRenders > beforeVisibleChange, 'visible panel state changes still rerender');
assert.equal(document.querySelector('[role="tab"][aria-selected="true"]').textContent, 'Text');
await act(async () => useUIStore.setState({ pinnedCardNodeId: 'leaf' }));
assert.ok(document.querySelector('[aria-label="Keep this template open"]'), 'pinned template controls still update');
await act(async () => root.unmount());
console.log('Editing panel update regressions passed: independent formatting controls, no unrelated rerenders, template-target clearing, tab and pinned-template changes.');
