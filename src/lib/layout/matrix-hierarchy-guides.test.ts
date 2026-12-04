import assert from "node:assert/strict";
import test from "node:test";
import type { Node } from "@xyflow/react";
import { matrixBranchContour, matrixHierarchyGuides } from "./matrix-hierarchy-guides";

function fixture(): Node[] {
  return [
    ["root", null], ["category", "root"], ["heading", "category"],
    ["one", "heading"], ["two", "heading"], ["other", "category"], ["unrelated", null],
  ].map(([id, parentId], i) => ({ id: id!, type: "shape", position: { x: i * 108, y: 80 },
    style: { width: 100, height: 60 }, data: { text: id, parentId, ...(id === "root" ? { layoutMode: "matrix" } : {}) } }));
}

test("selection identifies direct relations and full ancestry without mutating the board", () => {
  const nodes = fixture(), before = JSON.stringify(nodes);
  const guides = matrixHierarchyGuides(nodes, [], ["heading"]);
  assert.deepEqual(guides.path.map((cell) => cell.id), ["root", "category", "heading"]);
  assert.deepEqual(guides.highlights.map(({ id, role }) => [id, role]), [
    ["heading", "selected"], ["category", "parent"], ["one", "child"], ["two", "child"],
  ]);
  assert.deepEqual(guides.branches.map(({ id }) => id), ["category", "heading"]);
  assert.equal(JSON.stringify(nodes), before);
});

test("toggle, deselection, multiple selection and unrelated objects do not show a false ancestry", () => {
  const nodes = fixture();
  for (const selection of [[], ["unrelated"], ["one", "two"]]) {
    assert.equal(matrixHierarchyGuides(nodes, [], selection).highlights.length, 0);
    assert.equal(matrixHierarchyGuides(nodes, [], selection).path.length, 0);
  }
  nodes[0].data.matrixHierarchyGuides = false;
  assert.deepEqual(matrixHierarchyGuides(nodes, [], ["heading"]), { branches: [], highlights: [], path: [] });
});

test("hidden cells and nested Matrices are excluded from the outer selection", () => {
  const nodes = fixture();
  nodes[3].hidden = true;
  nodes[4].data.layoutMode = "matrix";
  const guides = matrixHierarchyGuides(nodes, [], ["heading"]);
  assert.deepEqual(guides.highlights.map(({ id }) => id), ["heading", "category"]);
  assert.deepEqual(matrixHierarchyGuides(nodes, [], ["two"]).path.map(({ id }) => id), ["two"]);
});

test("Matrix presentation dimensions take precedence over stale measured sizes", () => {
  const nodes = fixture();
  nodes[2].measured = { width: 999, height: 999 };
  nodes[2].data.layoutSizeOverride = { mode: "matrix", width: 123, height: 45 };
  const selected = matrixHierarchyGuides(nodes, [], ["heading"]).highlights[0];
  assert.equal(selected.rect.width, 123);
  assert.equal(selected.rect.height, 45);
});

test("adjacent cells have no internal outline; disconnected pieces do not enclose the gap", () => {
  const joined = matrixBranchContour([
    { left: 0, top: 0, right: 10, bottom: 10 }, { left: 10, top: 0, right: 20, bottom: 10 },
  ]);
  assert.ok(!joined.includes("M10,0V10"));
  const separated = matrixBranchContour([
    { left: 0, top: 0, right: 10, bottom: 10 }, { left: 30, top: 0, right: 40, bottom: 10 },
  ]);
  assert.ok(separated.includes("M10,0V10"));
  assert.ok(separated.includes("M30,0V10"));
  assert.ok(!separated.includes("M0,0H40"));
});

test("branch outlines join across the actual Matrix cell gap", () => {
  const nodes = fixture();
  const path = matrixHierarchyGuides(nodes, [], []).branches.find((branch) => branch.id === "heading")!.path;
  // heading right=316, one left=324. Both expand by the standard half-gap (4).
  assert.ok(!path.includes("M320,76V144"));
});
