import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { parseHTML } from 'linkedom';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const React = require('react');
const { create } = require('zustand');
const { window, document } = parseHTML('<html><body><div id="toolbar"></div></body></html>');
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
const useCanvasStore = create(() => ({ board: { accessRole: 'owner' } }));
const children = ({ children }) => children;
const emptyComponents = new Proxy({}, { get: () => () => null });
let toolRenders = 0;
const { CanvasToolbar } = transpile('src/components/canvas/CanvasToolbar.tsx', name => {
  if (name === 'react' || name === 'react/jsx-runtime') return require(name);
  if (name === '@/store/ui-store') return { useUIStore };
  if (name === '@/store/canvas-store') return { useCanvasStore };
  if (name === '@/lib/canvas/node-media') return { IMAGE_FILE_ACCEPT: 'image/*' };
  if (name === '@/lib/utils') return { cn: (...values) => values.filter(Boolean).join(' ') };
  if (name === '@/lib/use-device-profile') return { useDeviceProfile: () => { toolRenders += 1; return { kind: 'desktop', isTouch: false }; } };
  if (name === '@/components/canvas/flowchart-shapes') return { FLOWCHART_SHAPES: [{ variant: 'rectangle', label: 'Rectangle' }, { variant: 'rounded', label: 'Rounded rectangle' }] };
  if (name === '@/components/ui/tooltip') return { Tooltip: children, TooltipProvider: children, TooltipTrigger: children, TooltipContent: () => null };
  if (name === '@/components/ui/popover') return { Popover: children, PopoverTrigger: children, PopoverContent: children };
  return emptyComponents;
});
const root = createRoot(document.getElementById('toolbar'));
await act(async () => root.render(React.createElement(CanvasToolbar)));
const before = toolRenders;
for (let i = 0; i < 100; i += 1) {
  await act(async () => useUIStore.getState().setActiveTextSelection({ nodeId: 'leaf', hasSelection: false, bold: false, italic: false, fontSize: 20 + i }));
}
console.log(JSON.stringify({ formattingUpdates: 100, toolbarButtonRenders: toolRenders - before }));
assert.equal(toolRenders, before, 'text formatting snapshots must not rerender unrelated canvas tool buttons');
const click = async label => {
  const button = document.querySelector(`[aria-label="${label}"]`);
  assert.ok(button, `${label} is available`);
  await act(async () => button.dispatchEvent(new window.Event('click', { bubbles: true })));
};
await click('Hand / Pan');
assert.equal(useUIStore.getState().activeTool, 'pan');
assert.equal(document.querySelector('[aria-label="Hand / Pan"]').getAttribute('aria-pressed'), 'true');
assert.equal(document.querySelector('[aria-label="Select"]').getAttribute('aria-pressed'), 'false');
await click('Rectangle');
assert.equal(useUIStore.getState().shapeVariant, 'rectangle');
assert.equal(useUIStore.getState().activeTool, 'shape');
assert.equal(document.querySelector('[aria-label="Draw Rectangle"]').getAttribute('aria-pressed'), 'true');
await click('Templates');
assert.equal(useUIStore.getState().boardPanel, 'templates');
await click('Object properties');
assert.equal(useUIStore.getState().boardPanel, 'selection');
await act(async () => useUIStore.getState().setActiveTool('grammar'));
const grammar = Array.from(document.querySelectorAll('button')).find(button => button.textContent.includes('Grammar Card'));
assert.ok(grammar.className.includes('bg-primary'), 'the selected Sanskrit tool remains highlighted');
await act(async () => root.unmount());
console.log('Canvas toolbar update regressions passed: no formatting rerenders, current tool highlighting, shape selection, Sanskrit tools, and panel actions.');
