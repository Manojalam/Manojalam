import assert from "node:assert/strict";
import test from "node:test";
import type { Node } from "@xyflow/react";
import { nextSutraMatrixCell, nextSutraTableCell } from "./sutra-next-cell";
import type { CanvasTable } from "./table";

const table: CanvasTable = { columns: [{ id: "a", name: "A" }, { id: "b", name: "B" }], rows: [{ id: "1", cells: ["", ""] }, { id: "2", cells: ["", ""] }] };
test("table traversal supports row and column order and stops at the end", () => {
  assert.deepEqual(nextSutraTableCell(table, { rowId: "1", columnId: "a" }, "across"), { rowId: "1", columnId: "b" });
  assert.deepEqual(nextSutraTableCell(table, { rowId: "1", columnId: "b" }, "across"), { rowId: "2", columnId: "a" });
  assert.deepEqual(nextSutraTableCell(table, { rowId: "1", columnId: "a" }, "down"), { rowId: "2", columnId: "a" });
  assert.equal(nextSutraTableCell(table, { rowId: "2", columnId: "b" }, "across"), undefined);
  assert.equal(nextSutraTableCell(table, { rowId: "1", columnId: "a" }, "stay"), undefined);
});
test("merged table cells are visited once", () => {
  const merged = { ...table, merges: [{ rowIds: ["1"], columnIds: ["a", "b"] }] };
  assert.deepEqual(nextSutraTableCell(merged, { rowId: "1", columnId: "a" }, "across"), { rowId: "2", columnId: "a" });
});
test("Matrix follows visible sibling order without crossing parents", () => {
  const node = (id: string, x: number, y: number, parentId = "parent"): Node => ({ id, position: { x, y }, data: { matrixCell: true, matrixRootId: "root", parentId } });
  const a = node("a", 0, 0), b = node("b", 100, 0), c = node("c", 0, 100), d = node("d", 100, 100);
  const nodes = [d, c, node("other", 50, 0, "other-parent"), b, a];
  assert.equal(nextSutraMatrixCell(nodes, a, "across")?.id, "b");
  assert.equal(nextSutraMatrixCell(nodes, a, "down")?.id, "c");
  assert.equal(nextSutraMatrixCell(nodes, d, "across"), undefined);
});
