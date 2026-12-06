import assert from "node:assert/strict";
import test from "node:test";
import type { Edge, Node } from "@xyflow/react";
import type { FrameNodeData, LayoutVisualStyle } from "../types";
import { resolveFillColor, resolveLayoutFillGradient } from "../style-utils";
import { buildHierarchy, getLayoutOwnedSubtree } from "./hierarchy";
import { applyLayoutPalette, layoutFillScopePatch } from "./layout-palette";
import { refreshMatrixFramePresentation } from "./matrix-frames";
import { applyMatrixLevelFillColor, matrixLevelFillColors } from "./matrix-level-colors";

function fixture(): { nodes: Node[]; edges: Edge[] } {
  const specs = [
    ["root", null], ["a", "root"], ["a1", "a"], ["a2", "a"],
    ["a11", "a1"], ["b", "root"], ["b1", "b"],
  ] as const;
  const nodes = specs.map<Node>(([id, parentId], index) => ({
    id, type: "shape", position: { x: index * 140, y: index * 70 },
    style: { width: 130, height: 60 },
    data: {
      text: id, parentId, matrixRootId: "root", matrixCell: true,
      matrixCellRole: id === "root" ? "header" : parentId === "root" ? "category" : "cell",
      ...(id === "root" ? { layoutMode: "matrix", layoutColorScheme: "spectrum" } : {}),
    },
  }));
  const edges = specs.flatMap<Edge>(([id, parentId]) => parentId ? [{
    id: `${parentId}-${id}`, source: parentId, target: id,
    markerEnd: { type: "arrowclosed", color: "#123456" }, data: {},
  }] : []);
  return { nodes, edges };
}

function styleOf(nodes: Node[], id: string): LayoutVisualStyle {
  return nodes.find(node => node.id === id)!.data.layoutVisualStyle as LayoutVisualStyle;
}

function prepare(nodes: Node[], edges: Edge[], rootId = "root") {
  const styled = applyLayoutPalette(nodes, edges, buildHierarchy(nodes, edges), rootId, "matrix", "spectrum");
  return { nodes: refreshMatrixFramePresentation(styled.nodes, rootId), edges: styled.edges };
}

function assertSameGeometry(before: Node[], after: Node[]) {
  for (const node of before) {
    const current = after.find(candidate => candidate.id === node.id)!;
    assert.ok(current, node.id);
    assert.deepEqual(current.position, node.position, node.id);
    assert.deepEqual(current.style, node.style, node.id);
  }
}

test("level colors change only that depth's fill and contrast, retaining geometry and borders", () => {
  for (const depth of [0, 1, 2, 3]) {
    const fixtureData = fixture();
    const before = prepare(fixtureData.nodes, fixtureData.edges);
    const original = structuredClone(before);
    const result = applyMatrixLevelFillColor(before.nodes, before.edges, "root", depth, "#000000");
    const hierarchy = buildHierarchy(before.nodes, before.edges);
    for (const id of getLayoutOwnedSubtree("root", hierarchy, before.nodes)) {
      const previous = styleOf(before.nodes, id);
      const current = styleOf(result.nodes, id);
      if (previous.depth !== depth) assert.deepEqual(current, previous, id);
      else {
        assert.equal(current.fillColor, "#000000", id);
        assert.equal(current.textColor, "#ffffff", id);
        assert.equal(current.fillGradient, undefined, id);
        for (const field of ["borderColor", "accentColor", "borderWidth", "borderStyle", "fontSize", "surfaceEffect"] as const) {
          assert.equal(current[field], previous[field], `${id}: ${field}`);
        }
      }
    }
    assertSameGeometry(before.nodes, result.nodes);
    assert.deepEqual(before, original, "input board must not be mutated");
  }
});

test("reclaiming a manual parent for a level retains descendant anchors and manual non-fill styles", () => {
  const source = fixture();
  const parent = source.nodes.find(node => node.id === "a")!;
  Object.assign(parent.data, {
    layoutAutoFill: false, fillColor: "#fef3c7", fillOpacity: 1,
    borderColor: "#882255", borderWidth: 4, layoutAutoBorder: false,
    textColor: "#112233", layoutAutoText: false, fontSize: 23,
    surfaceEffect: "glass", richText: "<p>Existing words</p>",
  });
  const before = prepare(source.nodes, source.edges);
  const result = applyMatrixLevelFillColor(before.nodes, before.edges, "root", 1, "#000000");
  const changed = result.nodes.find(node => node.id === "a")!;
  assert.equal(changed.data.layoutAutoFill, undefined);
  assert.equal(changed.data.layoutFillScope, "cell");
  assert.equal(changed.data.layoutDescendantFillColor, "#fef3c7");
  assert.equal(resolveFillColor(changed.data), "#000000");
  for (const id of ["root", "a1", "a2", "a11", "b1"]) {
    assert.deepEqual(styleOf(result.nodes, id), styleOf(before.nodes, id), id);
  }
  for (const field of ["borderColor", "borderWidth", "layoutAutoBorder", "textColor", "layoutAutoText", "fontSize", "richText", "surfaceEffect"]) {
    assert.equal(changed.data[field], parent.data[field], field);
  }
  const saved = JSON.parse(JSON.stringify(result.nodes)) as Node[];
  const loaded = prepare(saved, result.edges);
  for (const id of ["a", "a1", "a11"]) assert.deepEqual(styleOf(loaded.nodes, id), styleOf(result.nodes, id));
});

test("a root level fill preserves the automatic frame border and backdrop, including a prior manual root", () => {
  for (const manual of [false, true]) {
    const source = fixture();
    if (manual) Object.assign(source.nodes[0].data, { layoutAutoFill: false, fillColor: "#000000", fillOpacity: 1 });
    const before = prepare(source.nodes, source.edges);
    const result = applyMatrixLevelFillColor(before.nodes, before.edges, "root", 0, "#e6ffff");
    const frameBefore = before.nodes.find(node => node.data.matrixFrameFor === "root")!;
    const frameAfter = result.nodes.find(node => node.id === frameBefore.id)!;
    assert.equal(frameAfter.data.color, frameBefore.data.color);
    assert.equal(frameAfter.data.background, frameBefore.data.background);
    assert.equal(resolveFillColor(result.nodes.find(node => node.id === "root")!.data), "#e6ffff");
    assert.equal(resolveLayoutFillGradient(result.nodes.find(node => node.id === "root")!.data), undefined);
    for (const id of ["a", "a1", "a2", "a11", "b", "b1"]) {
      assert.deepEqual(styleOf(result.nodes, id), styleOf(before.nodes, id), id);
    }
    const reloaded = prepare(JSON.parse(JSON.stringify(result.nodes)), result.edges);
    assert.equal(reloaded.nodes.find(node => node.id === frameBefore.id)!.data.background, frameBefore.data.background);
    assert.equal(reloaded.nodes.find(node => node.id === frameBefore.id)!.data.color, frameBefore.data.color);
  }
});

test("per-cell edits override a level, and Auto removes only the level rule", () => {
  const source = fixture();
  const initial = prepare(source.nodes, source.edges);
  const leveled = applyMatrixLevelFillColor(initial.nodes, initial.edges, "root", 1, "#000000");
  const manual = leveled.nodes.map(node => node.id === "a" ? { ...node, data: {
    ...node.data, ...layoutFillScopePatch(node.data, "cell"), layoutAutoFill: false, fillColor: "#ff0000", fillOpacity: 1,
  } } : node);
  const withCell = prepare(manual, leveled.edges);
  assert.equal(resolveFillColor(withCell.nodes.find(node => node.id === "a")!.data), "rgba(255, 0, 0, 1)");
  assert.equal(resolveFillColor(withCell.nodes.find(node => node.id === "b")!.data), "#000000");
  const automatic = applyMatrixLevelFillColor(withCell.nodes, withCell.edges, "root", 1);
  assert.equal(automatic.nodes.find(node => node.id === "root")!.data.matrixLevelFillColors, undefined);
  assert.equal(resolveFillColor(automatic.nodes.find(node => node.id === "a")!.data), "rgba(255, 0, 0, 1)");
  assert.equal(automatic.nodes.find(node => node.id === "a")!.data.layoutAutoFill, false);
  assert.equal(styleOf(automatic.nodes, "b").fillColor, styleOf(initial.nodes, "b").fillColor);
  for (const id of ["a1", "a2", "a11", "b1"]) assert.deepEqual(styleOf(automatic.nodes, id), styleOf(initial.nodes, id));
});

test("saved level colors apply to new nodes and override scoped palettes without affecting nested charts", () => {
  const source = fixture();
  Object.assign(source.nodes.find(node => node.id === "a")!.data, {
    layoutPaletteScope: true, layoutColorScheme: "forest", layoutColorPattern: "single", layoutStartColor: "#77ff77",
  });
  const nested: Node = { id: "nested", type: "shape", position: { x: 2000, y: 0 }, style: { width: 80, height: 50 },
    data: { parentId: "a", layoutMode: "matrix", matrixRootId: "nested", matrixCell: true, matrixCellRole: "header" } };
  const nestedChild: Node = { ...nested, id: "nested-child", position: { x: 2000, y: 60 }, data: {
    parentId: "nested", matrixRootId: "nested", matrixCell: true, matrixCellRole: "cell",
  } };
  source.nodes.push(nested, nestedChild);
  const outer = prepare(source.nodes, source.edges);
  const before = prepare(outer.nodes, outer.edges, "nested");
  const result = applyMatrixLevelFillColor(before.nodes, before.edges, "root", 2, "#ffeeff");
  for (const id of ["a1", "a2", "b1"]) assert.equal(styleOf(result.nodes, id).fillColor, "#ffeeff");
  for (const node of before.nodes.filter(node => node.id.startsWith("nested") || node.data.matrixFrameFor === "nested")) {
    assert.deepEqual(result.nodes.find(candidate => candidate.id === node.id), node);
  }
  const saved = JSON.parse(JSON.stringify(result.nodes)) as Node[];
  saved.push({ id: "new", type: "shape", position: { x: 1000, y: 1000 }, style: { width: 80, height: 50 },
    data: { parentId: "a", matrixRootId: "root", matrixCell: true, matrixCellRole: "cell" } });
  const loaded = prepare(saved, result.edges);
  assert.equal(styleOf(loaded.nodes, "new").fillColor, "#ffeeff");
  assert.equal(styleOf(loaded.nodes, "a").fillColor, styleOf(before.nodes, "a").fillColor);
  assert.equal(styleOf(loaded.nodes, "a11").fillColor, styleOf(before.nodes, "a11").fillColor);
});

test("transparent level fills refresh folded header copies and keep source selection metadata", () => {
  const source = fixture();
  const root = source.nodes[0];
  Object.assign(root.data, {
    matrixFoldRootMode: "divided",
    matrixFoldSections: [{ x: 0, y: 70, width: 1100, height: 500, repeatedCells: [] }, {
      x: 1200, y: 70, width: 130, height: 200,
      repeatedCells: [{ sourceNodeId: "root", role: "header", x: 1200, y: 0, width: 130, height: 60 },
        { sourceNodeId: "a", role: "category", x: 1200, y: 70, width: 130, height: 200 }],
    }],
  });
  const before = prepare(source.nodes, source.edges);
  const result = applyMatrixLevelFillColor(before.nodes, before.edges, "root", 0, "transparent");
  assert.equal(resolveFillColor(result.nodes.find(node => node.id === "root")!.data), "transparent");
  assert.equal(resolveLayoutFillGradient(result.nodes.find(node => node.id === "root")!.data), undefined);
  const frames = result.nodes.filter(node => node.data.matrixFrameFor === "root");
  const copy = frames.flatMap(node => (node.data as unknown as FrameNodeData).matrixRepeatedCells ?? [])
    .find(cell => cell.role === "header")!;
  assert.equal(copy.background, "transparent");
  assert.equal(copy.sourceNodeId, "root");
  assert.equal(copy.backgroundImage, undefined);
  assertSameGeometry(before.nodes, result.nodes);
});

test("level fill normalization ignores invalid entries and invalid helper requests are no-ops", () => {
  assert.deepEqual(matrixLevelFillColors({ "0": " #ffffff ", "2": "transparent", "-1": "#000000", "x": "red", "3": "", "4": 2 }),
    { "0": "#ffffff", "2": "transparent" });
  assert.deepEqual(matrixLevelFillColors(["#ffffff"]), {});
  const { nodes, edges } = fixture();
  for (const depth of [-1, 1.5, Infinity]) assert.deepEqual(applyMatrixLevelFillColor(nodes, edges, "root", depth, "#ffffff"), { nodes, edges });
  assert.deepEqual(applyMatrixLevelFillColor(nodes, edges, "missing", 0, "#ffffff"), { nodes, edges });
});
