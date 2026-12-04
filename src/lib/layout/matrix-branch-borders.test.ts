import assert from "node:assert/strict";
import test from "node:test";
import type { Node } from "@xyflow/react";
import type { FrameNodeData } from "../types";
import { matrixBranchContour, matrixBranchBorders } from "./matrix-branch-borders";
import { buildMatrixFrameNodes, setMatrixHierarchyBorders } from "./matrix-frames";

const nodes: Node[] = [
  ["root", null], ["category", "root"], ["parent", "category"], ["heading", "parent"],
  ["one", "heading"], ["two", "heading"], ["other", "category"],
].map(([id, parentId], index) => ({ id: id!, type: "shape", position: { x: index * 108, y: 80 },
  style: { width: 100, height: 60 }, data: { parentId, ...(id === "root" ? { layoutMode: "matrix" } : {}) } }));

test("hierarchy borders are persistent frame data with stronger major boundaries and unchanged cells", () => {
  const before = JSON.stringify(nodes);
  const frame = buildMatrixFrameNodes(nodes, "root")[0];
  const data = frame.data as unknown as FrameNodeData;
  const lines = data.matrixHierarchyLines!;
  assert.ok(lines.some((line) => line.branchId === "category" && line.strokeWidth === 5));
  assert.ok(lines.some((line) => line.branchId === "parent" && line.strokeWidth === 3.5));
  assert.ok(lines.some((line) => line.branchId === "heading" && line.strokeWidth === 2));
  assert.equal(JSON.stringify(nodes), before);
  const disabled = nodes.map((node) => ({ ...node, data: { ...node.data, matrixHierarchyBorders: false } }));
  const plain = buildMatrixFrameNodes(disabled, "root")[0].data as unknown as FrameNodeData;
  assert.equal(plain.matrixHierarchyLines!.length, 0);
  assert.deepEqual(plain.matrixGridLines, data.matrixGridLines);
});

test("union boundaries omit internal edges and never span the gap between Fold sections", () => {
  const joined = matrixBranchContour([
    { left: 0, top: 0, right: 10, bottom: 10 }, { left: 10, top: 0, right: 20, bottom: 10 },
  ]);
  assert.ok(!joined.some((line) => line.x1 === 10 && line.x2 === 10));
  const split = matrixBranchContour([
    { left: 0, top: 0, right: 10, bottom: 10 }, { left: 30, top: 0, right: 40, bottom: 10 },
  ]);
  assert.ok(!split.some((line) => line.x1 < 20 && line.x2 > 20));
});

test("changing border visibility rebuilds frames without changing geometry or unrelated frames", () => {
  const cells: Node[] = nodes.map((node) => ({ ...node, data: { ...node.data, matrixRootId: "root" } }));
  const unrelated: Node = { id: "another-frame", type: "frame", position: { x: 9, y: 8 }, data: { matrixFrameFor: "elsewhere" } };
  const framed = [...cells, ...buildMatrixFrameNodes(cells, "root"), unrelated];
  for (const enabled of [false, true]) {
    const result = setMatrixHierarchyBorders(framed, "root", enabled);
    assert.equal(result.find((node) => node.id === unrelated.id), unrelated);
    for (const original of cells) {
      const current = result.find((node) => node.id === original.id)!;
      assert.deepEqual(current.position, original.position);
      assert.deepEqual(current.style, original.style);
      assert.equal(current.data.parentId, original.data.parentId);
    }
    const frame = result.find((node) => node.data.matrixFrameFor === "root")!;
    assert.equal((frame.data as unknown as FrameNodeData).matrixHierarchyLines!.length > 0, enabled);
  }
});

test("continuation sections use source ancestry even when the original parent is in another section", () => {
  const lines = matrixBranchBorders(nodes, "root", [
    { sourceId: "parent", box: { left: 0, right: 10, top: 0, bottom: 10 } },
    { sourceId: "two", box: { left: 10, right: 20, top: 0, bottom: 10 } },
  ], 1);
  assert.ok(lines.some((line) => line.branchId === "parent" && line.x2 === 20));
  assert.ok(lines.some((line) => line.branchId === "category"));
  assert.ok(!lines.some((line) => line.branchId === "other"));
});
