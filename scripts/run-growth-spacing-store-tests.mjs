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
    if (name === "@/lib/layout") return { ...layout, ...geometry };
    if (name === "@/lib/layout/hierarchy") return hierarchy;
    if (name === "@/lib/canvas/growth-spacing") return growth;
    if (name === "@/lib/canvas/image-note-pairs") return imageNotes;
    if (name === "@/lib/canvas/node-note") return { preserveAttachedExternalNoteOffsets: (_before, after) => after };
    if (name === "@/lib/canvas/shape-fitting") return shapeFitting;
    if (name === "@/lib/canvas/node-sizing") return sizing;
    if (name === "@/lib/canvas/text-callout") return callout;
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

console.log("Growth store regressions passed: table height/width, cascades, undo/redo, shrink, passive measurement, content paste fit, overflow fit.");
