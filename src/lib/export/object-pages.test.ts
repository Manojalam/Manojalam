import assert from "node:assert/strict";
import test from "node:test";
import type { Edge, Node } from "@xyflow/react";
import { orderExportPages, resolveObjectPageExportPlan } from "./object-pages";

const node = (id: string, x: number, y: number, data: Record<string, unknown> = {}, width = 100, height = 60): Node =>
  ({ id, type: "shape", position: { x, y }, style: { width, height }, data: { text: id, ...data } });
const edge = (id: string, source: string, target: string): Edge => ({ id, source, target });
const ids = (pages: ReturnType<typeof resolveObjectPageExportPlan>) => pages.map(page => page.nodeIds);

test("a zero-height empty sticky does not block a whole board of tables", () => {
  const blank: Node = { id: "blank", type: "sticky", position: { x: 30, y: 60 }, style: { width: 180 }, data: { text: "" } };
  const table = { ...node("table", 0, 0), type: "table", measured: { width: 0, height: 0 } };
  const visible = { ...blank, id: "visible", style: { width: 180, height: 100 } };
  const nodes = [blank, table, visible];
  const before = structuredClone(nodes);
  let skipped = 0;
  const pages = resolveObjectPageExportPlan({ kind: "board" }, nodes, [], {
    padding: 0, onSkipEmptySticky: () => { skipped++; },
  });
  assert.equal(skipped, 1);
  assert.deepEqual(ids(pages), [["table"], ["visible"]]);
  assert.deepEqual(pages[0].bounds, { x: 0, y: 0, width: 100, height: 60 });
  assert.deepEqual(nodes, before);
  assert.throws(() => resolveObjectPageExportPlan({ kind: "board" }, [blank], []), { code: "EMPTY_SCOPE" });
  assert.throws(() => resolveObjectPageExportPlan({ kind: "selection", nodeIds: ["blank"] }, nodes, []), { code: "INVALID_BOUNDS" });
  assert.throws(() => resolveObjectPageExportPlan({ kind: "board" }, nodes, [], { padding: -1 }), { code: "INVALID_BOUNDS" });
  for (const other of [
    { ...blank, data: { text: "पठति" } },
    { ...blank, data: { text: "", richText: "<p>पठति</p>" } },
    { ...blank, data: { text: "", mediaAttachments: [{ id: "image" }] } },
    { ...blank, type: "table" },
  ]) {
    assert.throws(() => resolveObjectPageExportPlan({ kind: "board" }, [table, other], []),
      { code: "INVALID_BOUNDS", userMessage: /\(30, 60\)/ });
  }
});

test("independent objects get separate pages despite overlapping bounds and cross-links", () => {
  const nodes = [node("a", 0, 0), node("b", 50, 10), node("hidden", 0, 0)];
  nodes[2].hidden = true;
  const before = structuredClone(nodes);
  const pages = resolveObjectPageExportPlan({ kind: "board" }, nodes, [edge("cross", "a", "b")], { padding: 0 });
  assert.deepEqual(ids(pages), [["a"], ["b"]]);
  assert.deepEqual(pages.map(page => page.edgeIds), [[], []]);
  assert.deepEqual(pages[1].bounds, { x: 50, y: 10, width: 100, height: 60 });
  assert.deepEqual(nodes, before, "export planning does not change the board");
});

test("hierarchy parents, groups, children and external notes are included once", () => {
  const nodes = [node("root", 0, 0), node("child", 0, 100, { parentId: "root" }),
    node("note", 150, 100, { externalNote: true, noteForNodeId: "child" }),
    node("g1", 500, 0, { groupId: "group" }), node("g2", 600, 100, { groupId: "group" })];
  const edges = [edge("internal", "root", "child"), edge("cross", "child", "g1")];
  const pages = resolveObjectPageExportPlan({ kind: "board" }, nodes, edges, { padding: 0 });
  assert.deepEqual(ids(pages), [["root", "child", "note"], ["g1", "g2"]]);
  assert.deepEqual(pages[0].edgeIds, ["internal"]);
  assert.equal(new Set(pages.flatMap(page => page.nodeIds)).size, nodes.length);
  assert.deepEqual(ids(resolveObjectPageExportPlan({ kind: "selection", nodeIds: ["g2"] }, nodes, edges)), [["g1", "g2"]]);
  assert.deepEqual(ids(resolveObjectPageExportPlan({ kind: "selection", nodeIds: ["root", "child"] }, nodes, edges)), [["root", "child", "note"]]);
  assert.deepEqual(ids(resolveObjectPageExportPlan({ kind: "selection", nodeIds: ["child"] }, nodes, edges)), [["child", "note"]], "partial branch selection does not promote to an unselected parent");
});

test("React Flow containers use absolute bounds and include their nested contents", () => {
  const nodes = [node("group", 300, 200, {}, 300, 250), node("child", 10, 20), node("outside", 1000, 0)];
  nodes[1].parentId = "group";
  const pages = resolveObjectPageExportPlan({ kind: "selection", nodeIds: ["group", "child"] }, nodes, [], { padding: 5 });
  assert.deepEqual(ids(pages), [["group", "child"]]);
  assert.deepEqual(pages[0].bounds, { x: 295, y: 195, width: 310, height: 260 });
});

test("overlapping frames own objects once and nested frames remain one container", () => {
  const nodes = [node("outer", 0, 0, {}, 600, 400), node("inner", 10, 10, {}, 250, 250),
    node("other", 500, 0, {}, 400, 400), node("inside", 20, 30), node("overlap", 520, 40), node("elsewhere", 1100, 20)];
  for (const index of [0, 1, 2]) nodes[index].type = "frame";
  const pages = resolveObjectPageExportPlan({ kind: "board" }, nodes, [], { padding: 0 });
  assert.deepEqual(ids(pages), [["outer", "inner", "inside"], ["other", "overlap"], ["elsewhere"]]);
  assert.deepEqual(ids(resolveObjectPageExportPlan({ kind: "frame", frameId: "other" }, nodes, [], { padding: 0 })), [["other", "overlap"]]);
});

test("Matrix roots own folded artwork but generated frames never become pages", () => {
  const nodes = [node("matrix", 0, 0, { layoutMode: "matrix" }, 600, 40),
    node("a", 0, 40, { matrixRootId: "matrix", parentId: "matrix" }),
    node("b", 400, 40, { matrixRootId: "matrix", parentId: "matrix" }),
    node("fold1", 0, 0, { matrixFrameFor: "matrix", matrixFoldSectionIndex: 0, matrixFoldSectionNodeIds: ["a"] }, 200, 200),
    node("fold2", 400, 0, { matrixFrameFor: "matrix", matrixFoldSectionIndex: 1, matrixFoldSectionNodeIds: ["b"] }, 200, 200),
    node("orphan-artwork", 800, 0, { matrixFrameFor: "missing" }), node("separate", 1000, 0)];
  for (const index of [3, 4, 5]) nodes[index].type = "frame";
  const pages = resolveObjectPageExportPlan({ kind: "board" }, nodes, [], { padding: 0 });
  assert.deepEqual(ids(pages), [["matrix", "a", "b", "fold1", "fold2"], ["separate"]]);
  assert.deepEqual(pages[0].bounds, { x: 0, y: 0, width: 600, height: 200 });
  const partial = resolveObjectPageExportPlan({ kind: "selection", nodeIds: ["a"] }, nodes, [], { padding: 0 });
  assert.deepEqual(ids(partial), [["a", "fold1"]]);
  assert.deepEqual(partial[0].bounds, { x: 0, y: 40, width: 100, height: 60 }, "partial Matrix selection keeps its crop while including matching artwork");
});

test("legacy explicit layout and subtree scopes retain their connected children", () => {
  const nodes = [node("layout", 0, 0, { layoutMode: "tree" }), node("child", 0, 100), node("loose", 500, 0), node("leaf", 500, 100)];
  const edges = [edge("layout-child", "layout", "child"), edge("ordinary", "loose", "leaf")];
  assert.deepEqual(ids(resolveObjectPageExportPlan({ kind: "board" }, nodes, edges)), [["layout", "child"], ["loose"], ["leaf"]]);
  assert.deepEqual(ids(resolveObjectPageExportPlan({ kind: "subtree", rootId: "loose" }, nodes, edges)), [["loose", "leaf"]]);
  const selectedEdge = resolveObjectPageExportPlan({ kind: "selection", nodeIds: [], edgeIds: ["ordinary"] }, nodes, edges);
  assert.deepEqual(ids(selectedEdge), [["loose", "leaf"]]);
  assert.deepEqual(selectedEdge[0].edgeIds, ["ordinary"]);
});

test("cross-links between explicit layout roots do not combine complete objects", () => {
  const nodes = [node("first", 0, 0, { layoutMode: "tree" }), node("child", 0, 100, { parentId: "first" }),
    node("second", 500, 0, { layoutMode: "matrix" }), node("second-child", 500, 100, { parentId: "second" }),
    node("standalone", 1000, 0, { parentId: null })];
  const edges = [edge("first-child", "first", "child"), edge("cross", "child", "second"), edge("cross2", "first", "standalone")];
  assert.deepEqual(ids(resolveObjectPageExportPlan({ kind: "board" }, nodes, edges)), [["first", "child"], ["second", "second-child"], ["standalone"]]);
});

test("selected connectors do not imply unselected parallel edges", () => {
  const nodes = [node("a", 0, 0), node("b", 200, 0),
    node("parent", 600, 0), node("child", 600, 100, { parentId: "parent" })];
  const edges = [edge("selected", "a", "b"), edge("parallel", "a", "b"),
    edge("internal", "parent", "child")];
  for (const nodeIds of [[], ["a"]]) {
    const pages = resolveObjectPageExportPlan({ kind: "selection", nodeIds, edgeIds: ["selected"] }, nodes, edges);
    assert.deepEqual(ids(pages), [["a", "b"]]);
    assert.deepEqual(pages[0].edgeIds, ["selected"]);
  }
  const mixed = resolveObjectPageExportPlan({ kind: "selection", nodeIds: ["parent"], edgeIds: ["selected"] }, nodes, edges);
  assert.deepEqual(mixed.map(page => page.edgeIds), [["selected"], ["internal"]], "a deliberately selected parent still includes its internal connectors");
  const both = resolveObjectPageExportPlan({ kind: "selection", nodeIds: ["a", "b"], edgeIds: ["selected"] }, nodes, edges);
  assert.deepEqual(both[0].edgeIds, ["selected", "parallel"], "explicit endpoint selection retains normal internal edge behavior");
});

test("page order follows spatial rows or columns and reverse reindexes without mutation", () => {
  const page = (id: string, x: number, y: number, width = 100, height = 60) => ({ id, index: 9, bounds: { x, y, width, height } });
  const pages = [page("bottom-right", 305, 200), page("top-right", 300, 5), page("bottom-left", 5, 205), page("top-left", 0, 0, 100, 500)];
  const before = structuredClone(pages);
  assert.deepEqual(orderExportPages(pages).map(item => item.id), ["top-left", "top-right", "bottom-left", "bottom-right"]);
  assert.deepEqual(orderExportPages(pages, "top-to-bottom").map(item => item.id), ["top-left", "bottom-left", "top-right", "bottom-right"]);
  const reversed = orderExportPages(pages, "left-to-right", true);
  assert.deepEqual(reversed.map(item => item.id), ["bottom-right", "bottom-left", "top-right", "top-left"]);
  assert.deepEqual(reversed.map(item => item.index), [0, 1, 2, 3]);
  assert.deepEqual(pages, before);
});

test("hidden content and malformed ownership cycles do not duplicate or loop", () => {
  const nodes = [node("a", 0, 0, { parentId: "b" }), node("b", 150, 0, { parentId: "a" }), node("hidden", 0, 0, { parentId: "a" })];
  nodes[2].hidden = true;
  assert.deepEqual(ids(resolveObjectPageExportPlan({ kind: "selection", nodeIds: ["a", "b"] }, nodes, [])), [["a", "b"]]);
});
