import assert from "node:assert/strict";
import test from "node:test";
import type { Node } from "@xyflow/react";
import { advanceSutraTableCell, nextSutraMatrixCell, nextSutraTableCell } from "./sutra-next-cell";
import { MAX_TABLE_ROWS, type CanvasTable } from "./table";

const table: CanvasTable = { columns: [{ id: "a", name: "A" }, { id: "b", name: "B" }], rows: [{ id: "1", cells: ["", ""] }, { id: "2", cells: ["", ""] }] };
test("lookup adds a blank row at the end without changing existing cells", () => {
  const result = advanceSutraTableCell(table, { rowId: "2", columnId: "b" }, "across");
  assert.equal(result.table.rows.length, 3);
  assert.equal(result.address?.columnId, "a");
  assert.equal(result.address?.rowId, result.table.rows[2].id);
  assert.deepEqual(result.table.rows.slice(0, 2), table.rows);
  assert.deepEqual(result.table.rows[2].cells, ["", ""]);
  assert.equal(table.rows.length, 2);
  const down = advanceSutraTableCell(table, { rowId: "2", columnId: "a" }, "down");
  assert.equal(down.table.rows.length, 3);
  assert.equal(down.address?.columnId, "a");
  const empty = advanceSutraTableCell({ ...table, rows: [] }, { rowId: "", columnId: "a" }, "across");
  assert.equal(empty.table.rows.length, 1);
  assert.ok(empty.address);
});
test("lookup does not add rows when staying or when row limit is reached", () => {
  assert.equal(advanceSutraTableCell(table, { rowId: "2", columnId: "b" }, "stay").table, table);
  const full = { ...table, rows: Array.from({ length: MAX_TABLE_ROWS }, (_, index) => ({ id: String(index), cells: ["", ""] })) };
  assert.equal(advanceSutraTableCell(full, { rowId: String(MAX_TABLE_ROWS - 1), columnId: "b" }, "across").address, undefined);
});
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
