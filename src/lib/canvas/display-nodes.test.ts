import assert from "node:assert/strict";
import test from "node:test";
import type { Node } from "@xyflow/react";
import type { CanvasLayer } from "../types";
import { createDisplayNodeProjection, createLayerNodeProjection, createNumberedNodeProjection, type DisplayNodeOptions } from "./display-nodes";
import { needsAnchorHandleRefresh } from "./node-handle-refresh";

const options: DisplayNodeOptions = {
  canEdit: true, presentationMode: false, presentationOverview: false,
  activePresentationNodeIds: new Set(), layersById: new Map(),
};
function cell(id: string, data: Record<string, unknown> = {}): Node {
  return { id, type: "shape", position: { x: 10, y: 20 },
    style: { width: 600, height: 100 }, data: { matrixCell: true, text: id, ...data } };
}

test("editing or resizing one matrix cell preserves every other displayed node and data", () => {
  const project = createDisplayNodeProjection(options);
  const source = Array.from({ length: 150 }, (_, index) => cell(`cell-${index}`));
  const before = source.map(project);
  const edited = source.map((node, index) => index === 25
    ? { ...node, data: { ...node.data, text: "new text" } } : node);
  const after = edited.map(project);
  assert.equal(after.filter((node, index) => node !== before[index]).length, 1);
  assert.equal(after[25].data.text, "new text");
  assert.deepEqual(after[25], { ...edited[25], draggable: true, resizable: true });
  const resized = edited.map((node, index) => index === 25
    ? { ...node, style: { ...node.style, width: 720 } } : node);
  const last = resized.map(project);
  assert.equal(last.filter((node, index) => node !== after[index]).length, 1);
  assert.equal(last[25].style?.width, 720);
  assert.equal(source[25].data.text, "cell-25");
  assert.equal(source[25].style?.width, 600);
  assert.equal(source[25].draggable, undefined);
});

test("numbering reuses unchanged values but immediately updates changed, hidden and new source nodes", () => {
  const project = createNumberedNodeProjection();
  const source = cell("a");
  const numbered = project(source, "1.1");
  assert.equal(project(source, "1.1"), numbered);
  assert.equal(project(source, undefined), source);
  assert.equal(project(source, "1.2").data.hierarchyNumber, "1.2");
  const edited = { ...source, data: { ...source.data, text: "changed" } };
  assert.equal(project(edited, "1.2").data.text, "changed");
  assert.equal(source.data.hierarchyNumber, undefined);
});

test("layer visibility and lock settings invalidate derived nodes without mutating source", () => {
  const source = { ...cell("a", { layerId: "layer" }), selected: true };
  const layers = new Map<string, CanvasLayer>([["layer", { id: "layer", name: "Layer", order: 0, visible: false, locked: true }]]);
  const hidden = createLayerNodeProjection(layers);
  const projected = hidden(source);
  assert.deepEqual(projected, { ...source, hidden: true, selected: false });
  assert.equal(hidden(source), projected);
  const locked = createDisplayNodeProjection({ ...options, layersById: layers })(projected);
  assert.equal(locked.draggable, false);
  assert.equal(locked.selectable, false);
  assert.equal(locked.connectable, false);
  const visibleLayers = new Map<string, CanvasLayer>([["layer", { ...layers.get("layer")!, visible: true, locked: false }]]);
  assert.equal(createLayerNodeProjection(visibleLayers)(source), source);
  assert.equal(createDisplayNodeProjection({ ...options, layersById: visibleLayers })(source).draggable, true);
  assert.equal(source.hidden, undefined);
  assert.equal(source.selected, true);
});

test("object locks, viewer mode, frames and presentation retain their interaction and styling rules", () => {
  const source = cell("a", { locked: true });
  const locked = createDisplayNodeProjection(options)(source);
  assert.equal(locked.draggable, false);
  assert.equal(locked.selectable, true);
  const viewer = createDisplayNodeProjection({ ...options, canEdit: false })(source);
  assert.deepEqual([viewer.draggable, viewer.connectable, viewer.selectable], [false, false, false]);
  assert.equal(viewer.style?.pointerEvents, "none");
  const frame = { ...cell("frame"), type: "frame", className: "existing", data: {} };
  assert.equal(createDisplayNodeProjection(options)(frame).className, "existing frame-selection-keeps-layer");
  const active = createDisplayNodeProjection({ ...options, presentationMode: true, activePresentationNodeIds: new Set(["a"]) });
  assert.equal(active(source).style?.opacity, 1);
  assert.equal(active(cell("other")).style?.opacity, 0.055);
  assert.equal(active(source).style?.transition, "opacity 260ms ease");
  const overview = createDisplayNodeProjection({ ...options, presentationMode: true, presentationOverview: true });
  assert.equal(overview(source).style?.opacity, undefined);
});

test("relationship focus is removed or transferred when its settings change", () => {
  const source = cell("a");
  const chart = { ...cell("chart", { rootId: "root" }), type: "sunburst" };
  const project = createDisplayNodeProjection({ ...options, relationshipChartRootNodeId: "root" });
  assert.equal(project(source).style?.opacity, 0.2);
  assert.equal(project(chart).style?.opacity, undefined);
  assert.equal(project({ ...source, hidden: true }).style?.opacity, undefined);
  assert.equal(createDisplayNodeProjection(options)(source).style?.opacity, undefined);
  assert.equal(createDisplayNodeProjection({ ...options, relationshipChartRootNodeId: "other" })(chart).style?.opacity, 0.2);
  assert.equal(createDisplayNodeProjection({ ...options, relationshipChartRootNodeId: "root", presentationMode: true,
    activePresentationNodeIds: new Set(["a"]) })(source).style?.opacity, 1);
});

test("fixed handles use initial React Flow measurement and dynamic anchor changes refresh", () => {
  assert.equal(needsAnchorHandleRefresh(undefined, ""), false);
  assert.equal(needsAnchorHandleRefresh("", ""), false);
  assert.equal(needsAnchorHandleRefresh(undefined, "edge:source:20:50:left"), true);
  assert.equal(needsAnchorHandleRefresh("", "edge:source:20:50:left"), true);
  assert.equal(needsAnchorHandleRefresh("edge:source:20:50:left", "edge:source:20:50:left"), false);
  assert.equal(needsAnchorHandleRefresh("edge:source:20:50:left", "edge:source:20:60:left"), true);
  assert.equal(needsAnchorHandleRefresh("edge:source:20:50:left", ""), true);
});
