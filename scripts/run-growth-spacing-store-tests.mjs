import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import ts from "typescript";

const require = createRequire(import.meta.url);
function transpile(file, resolver = () => ({})) {
  const exports = {};
  const code = ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  new Function("require", "exports", code)(resolver, exports);
  return exports;
}
const modules = new Map();
function pureModule(file) {
  file = resolve(file);
  if (modules.has(file)) return modules.get(file);
  const value = transpile(file, name => name.startsWith(".")
    ? pureModule(resolve(dirname(file), `${name}.ts`)) : require(name));
  modules.set(file, value);
  return value;
}
const geometry = pureModule("src/lib/layout/geometry.ts");
const hierarchy = pureModule("src/lib/layout/hierarchy.ts");
const layout = transpile("src/lib/layout/index.ts", name => name === "./geometry" ? geometry : {});
const types = pureModule("src/lib/types.ts");
const config = pureModule("src/lib/config.ts");
const growth = pureModule("src/lib/canvas/growth-spacing.ts");
const imageNotes = pureModule("src/lib/canvas/image-note-pairs.ts");
const shapeFitting = pureModule("src/lib/canvas/shape-fitting.ts");
const sizing = pureModule("src/lib/canvas/node-sizing.ts");
const callout = pureModule("src/lib/canvas/text-callout.ts");
const chartSizing = pureModule("src/lib/canvas/chart-sizing.ts");
// Run the production React Flow adapter, not a recreation of its measured /
// userSize writes. It is intentionally local to VidyaCanvas, so extract only
// this pure declaration without mounting a second React tree in the test.
const canvasSource = ts.createSourceFile("VidyaCanvas.tsx", readFileSync("src/components/canvas/VidyaCanvas.tsx", "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const adapter = canvasSource.statements.find(statement => ts.isFunctionDeclaration(statement) && statement.name?.text === "applySynchronizedNodeChanges");
assert.ok(adapter);
const adapterSource = ts.createPrinter().printNode(ts.EmitHint.Unspecified, adapter, canvasSource);
const adapterCode = ts.transpileModule(`${adapterSource}\nexports.applySynchronizedNodeChanges = applySynchronizedNodeChanges;`, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const adapterExports = {};
new Function("applyNodeChanges", "synchronizeNodeDimensions", "exports", adapterCode)(
  require("@xyflow/react").applyNodeChanges, layout.synchronizeNodeDimensions, adapterExports);
const { applySynchronizedNodeChanges } = adapterExports;
const node = (id, x, y, width = 280, height = 95, data = {}) => ({
  id, type: "shape", position: { x, y }, style: { width, height }, data,
});

// Exercise real Zustand editing/history actions and the real spacing/sizing
// functions. Rendering, attachment placement, and later layout queues are outside
// these tests; the browser regression covers TableNode's ResizeObserver.
function fixture(nodes) {
  const { useCanvasStore: store } = transpile("src/store/canvas-store.ts", name => {
    if (name === "zustand") return require("zustand");
    if (name === "@xyflow/react") return { MarkerType: { ArrowClosed: "arrowclosed" } };
    if (name === "@/lib/types") return types;
    if (name === "@/lib/config") return config;
    if (name === "@/lib/canvas/text-editing-session") return pureModule("src/lib/canvas/text-editing-session.ts");
    if (name === "@/lib/layout") return { ...layout, ...geometry };
    if (name === "@/lib/layout/hierarchy") return hierarchy;
    if (name === "@/lib/canvas/growth-spacing") return growth;
    if (name === "@/lib/canvas/image-note-pairs") return imageNotes;
    if (name === "@/lib/canvas/node-note") return { preserveAttachedExternalNoteOffsets: (_before, after) => after };
    if (name === "@/lib/canvas/shape-fitting") return shapeFitting;
    if (name === "@/lib/canvas/node-sizing") return sizing;
    if (name === "@/lib/canvas/text-callout") return callout;
    if (name === "@/lib/canvas/chart-sizing") return chartSizing;
    return {};
  });
  store.setState({ nodes, edges: [], layers: [], relationships: [], relationshipFans: [],
    saveStatus: "saved", hasHydratedBoard: true, history: [], historyIndex: -1,
    scheduleListReflow() {}, scheduleMatrixReflow() {}, scheduleStructuredReflow() {},
  });
  return store;
}

{
  const table = { ...node("table", 80, 140), type: "table", measured: { width: 280, height: 95 } };
  const initial = [table, node("below", 80, 330), node("chain", 80, 520), node("right", 410, 140)];
  const store = fixture(initial);
  store.getState().pushHistory();
  store.getState().setNodes(nodes => nodes.map(n => n.id === "table" ? { ...n, style: { width: 280, height: 515 } } : n));
  const grown = store.getState().nodes;
  assert.equal(grown[1].position.y, 750);
  assert.equal(grown[2].position.y, 940);
  assert.equal(grown[3], initial[3]);
  assert.equal(store.getState().saveStatus, "unsaved");
  assert.equal(store.getState().history.length, 1, "spacing must share the initiating edit's undo entry");
  store.getState().undo();
  assert.deepEqual(store.getState().nodes, initial, "one undo restores size and displaced neighbours together");
  store.getState().redo();
  assert.deepEqual(store.getState().nodes, grown, "redo restores all persisted positions");
  store.getState().setNodes(nodes => nodes.map(n => n.id === "table" ? { ...n, style: { width: 280, height: 95 } } : n));
  assert.equal(store.getState().nodes[1].position.y, 750, "shrinking leaves other objects where they are");
}

{
  const { InlineRepeatHistory } = transpile("src/lib/canvas/inline-template.ts");
  const repeats = new InlineRepeatHistory();
  const source = { key: "step", fieldId: "suffix" }, copy = { key: "copy", fieldId: "root" };
  const values = { root: { text: "खाद्" }, suffix: { text: "महे" } };
  const data = rowRepeats => ({ table: { rows: [{ templates: { col: { sections: [{ values, rowRepeats }] } } }] } });
  const original = data([]), duplicated = data([{ id: copy.key, rowId: source.key, values }]);
  const store = fixture([{ ...node("table", 0, 0), type: "table", data: original }]);
  const get = store.getState;
  const before = get();
  before.pushHistory();
  get().setNodes(([table]) => [{ ...table, data: duplicated }]);
  repeats.record(before, get(), source, copy);

  // React Flow and the table observer can each measure the copy after Redo.
  for (const measurement of ["initial", "dimensions", "height"]) {
    if (measurement === "dimensions") store.setState({ nodes: applySynchronizedNodeChanges([
      { type: "dimensions", id: "table", dimensions: { width: 280, height: 156 } },
    ], get().nodes) });
    if (measurement === "height") get().setNodes(([table]) => [{ ...table, style: { ...table.style, height: 163 } }]);
    assert.deepEqual(repeats.restore("undo", copy.key, get), source);
    assert.deepEqual(get().nodes[0].data, original, `Undo after ${measurement} must remove the copy and keep the typed answer`);
    assert.deepEqual(repeats.restore("redo", source.key, get), copy);
    assert.deepEqual(get().nodes[0].data, duplicated);
    assert.equal(get().history.length, 2, "measurements must not add history entries");
  }

  // A different edit committed by the flush must keep its own undo step.
  const { pendingTemplateEdits } = pureModule("src/lib/canvas/text-editing-session.ts");
  const restored = get();
  pendingTemplateEdits.schedule({}, () => {
    get().pushHistory();
    get().setNodes(([table]) => [{ ...table, data: { ...table.data, text: "new answer" } }]);
  }, () => false);
  restored.undoRestoredStep(restored);
  assert.equal(get().nodes[0].data.text, "new answer");
  get().undo();
  assert.deepEqual(get().nodes[0].data, duplicated);
}

{
  const initial = [node("table", 80, 140), node("right", 410, 140), node("chain", 740, 140), node("below", 80, 330)];
  const store = fixture(initial);
  store.getState().setNodes(nodes => nodes.map(n => n.id === "table" ? { ...n, style: { width: 552, height: 95 } } : n));
  assert.equal(store.getState().nodes[1].position.x, 682);
  assert.equal(store.getState().nodes[2].position.x, 1012);
  assert.equal(store.getState().nodes[3], initial[3]);
}

{
  const initial = [node("text", 0, 0, 280, 100, { richText: "<p>अस्ति</p>", shapeType: "rectangle", autoSizeMode: "height-only" }), node("below", 0, 120)];
  const store = fixture(initial);
  const content = { width: 150, height: 320, lineCount: 10, lineHeight: 32 };
  store.getState().fitNodeToContent("text", content, "fit");
  assert.equal(store.getState().nodes[1], initial[1], "a passive hydration/zoom fit never moves neighbours");
  assert.equal(store.getState().nodes[0].style.height, 100);
  assert.equal(store.getState().saveStatus, "saved");
  store.getState().pushHistory();
  store.setState({ saveStatus: "unsaved" });
  store.getState().fitNodeToContent("text", content, "paste");
  const height = store.getState().nodes[0].style.height;
  assert.ok(height > 320, "real content fitting includes padding");
  assert.equal(store.getState().nodes[1].position.y, height + 20);
  store.getState().undo();
  assert.equal(store.getState().nodes[0].style.height, 100);
  assert.equal(store.getState().nodes[1].position.y, 120);
}

{
  const initial = [node("shape", 0, 0, 280, 100), node("below", 0, 120), node("right", 310, 0)];
  const store = fixture(initial);
  store.getState().resizeNodeToFitBounds("shape", { width: 500, height: 300 });
  assert.equal(store.getState().nodes[1].position.y, 320);
  assert.equal(store.getState().nodes[2].position.x, 530);
}

for (const gesture of [
  { name: "top", position: { x: 0, y: -100 }, size: { width: 100, height: 200 }, below: 120, right: 120 },
  { name: "left", position: { x: -100, y: 0 }, size: { width: 200, height: 100 }, below: 120, right: 120 },
  { name: "top-left", position: { x: -100, y: -100 }, size: { width: 200, height: 200 }, below: 120, right: 120 },
  { name: "bottom", position: { x: 0, y: 0 }, size: { width: 100, height: 200 }, below: 220, right: 120 },
  { name: "right", position: { x: 0, y: 0 }, size: { width: 200, height: 100 }, below: 120, right: 220 },
  { name: "top-right", position: { x: 0, y: -100 }, size: { width: 200, height: 200 }, below: 120, right: 220 },
  { name: "bottom-left", position: { x: -100, y: 0 }, size: { width: 200, height: 200 }, below: 220, right: 120 },
]) {
  const initial = [node("shape", 0, 0, 100, 100), node("below", 0, 120, 100, 100), node("right", 120, 0, 100, 100)];
  const store = fixture(initial);
  store.getState().beginManualNodeResize("shape");
  store.setState(state => ({ nodes: applySynchronizedNodeChanges([
    { type: "position", id: "shape", position: gesture.position },
    { type: "dimensions", id: "shape", dimensions: gesture.size, resizing: true },
  ], state.nodes) }));
  assert.deepEqual(store.getState().nodes[0].style, initial[0].style, "React Flow retains the old authored style during the gesture");
  assert.deepEqual(store.getState().nodes[0].measured, gesture.size);
  assert.deepEqual(store.getState().nodes[0].data.userSize, gesture.size);
  store.getState().finishManualNodeResize("shape", gesture.size);
  const completed = store.getState().nodes;
  assert.equal(completed[1].position.y, gesture.below, `${gesture.name}: only actual bottom growth pushes below`);
  assert.equal(completed[2].position.x, gesture.right, `${gesture.name}: only actual right growth pushes right`);
  store.getState().undo();
  assert.deepEqual(store.getState().nodes, initial, `${gesture.name}: one undo restores the whole resize gesture`);
  store.getState().redo();
  assert.deepEqual(store.getState().nodes, completed);
}

{
  const initial = [{ ...node("shape", 0, 0, 100, 100), measured: { width: 150, height: 150 } },
    node("below", 0, 170, 150, 100), node("right", 170, 0, 100, 150)];
  const store = fixture(initial);
  store.getState().beginManualNodeResize("shape");
  const dimensions = { width: 250, height: 250 };
  store.setState(state => ({ nodes: applySynchronizedNodeChanges([
    { type: "position", id: "shape", position: { x: -100, y: -100 } },
    { type: "dimensions", id: "shape", dimensions, resizing: true },
  ], state.nodes) }));
  store.getState().finishManualNodeResize("shape", dimensions);
  assert.equal(store.getState().nodes[1].position.y, 170, "capture the rendered150px start, not stale100px authored style");
  assert.equal(store.getState().nodes[2].position.x, 170);
  store.getState().undo();
  assert.deepEqual(store.getState().nodes, initial);
}

for (const reset of ["hydration", "undo", "missing-node"]) {
  const store = fixture([node("shape", 0, 0, 100, 100), node("below", 0, 120, 100, 100)]);
  store.getState().beginManualNodeResize("shape");
  if (reset === "hydration") store.getState().beginBoardHydration();
  else if (reset === "undo") store.getState().undo();
  else {
    store.setState({ nodes: [] });
    store.getState().finishManualNodeResize("shape", { width: 200, height: 200 });
  }
  store.setState({ nodes: [node("shape", 0, 1000, 100, 100), node("below", 0, 1200, 100, 100)] });
  store.getState().finishManualNodeResize("shape", { width: 100, height: 200 });
  assert.equal(store.getState().nodes[1].position.y, 1300, `${reset}: a later resize must not reuse the previous gesture's20px gap`);
}

console.log("Growth store regressions passed: table height/width, cascades, undo/redo, shrink, passive measurement, content paste fit, overflow fit, real React Flow resize gesture boundaries.");
