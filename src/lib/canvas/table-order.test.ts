import test from "node:test";
import assert from "node:assert/strict";
import { moveTableRow, moveTableColumn, type CanvasTable } from "./table";

const table: CanvasTable = { columns: [{ id: "a", name: "A", width: 80 }, { id: "b", name: "B", width: 120 }, { id: "c", name: "C" }], rows: [
  { id: "heading", aboveHeader: true, cells: ["Title", "", ""] },
  { id: "1", cells: ["a1", "b1", "c1"], minHeight: 80, richCells: { a: '<p><a href="https://example.com">a1</a></p>' } },
  { id: "2", cells: ["a2", "b2", "c2"] }, { id: "3", cells: ["a3", "b3", "c3"] },
  { id: "footer", footer: true, cells: ["Footer", "", ""] },
] };
test("row moves keep identities, dimensions and rich text; respect section edges", () => {
  const moved = moveTableRow(table, "1", 1);
  assert.deepEqual(moved.rows.map(row => row.id), ["heading", "2", "1", "3", "footer"]);
  assert.equal(moved.rows[2].minHeight, 80);
  assert.equal(moved.rows[2].richCells?.a, table.rows[1].richCells?.a);
  assert.equal(moveTableRow(table, "1", -1), table);
  assert.equal(moveTableRow(table, "footer", -1), table);
  assert.deepEqual(table.rows.map(row => row.id), ["heading", "1", "2", "3", "footer"]);
});
test("column moves keep answers and widths attached to the column", () => {
  const moved = moveTableColumn(table, "a", 1);
  assert.deepEqual(moved.columns.map(column => column.id), ["b", "a", "c"]);
  assert.deepEqual(moved.rows[1].cells, ["b1", "a1", "c1"]);
  assert.equal(moved.columns[1].width, 80);
  assert.equal(moved.rows[1].richCells?.a, table.rows[1].richCells?.a);
});
test("movement cannot split merged cells; swapping within a merge is allowed", () => {
  const merged = { ...table, merges: [{ rowIds: ["1", "2"], columnIds: ["a", "b"] }] };
  assert.equal(moveTableRow(merged, "2", 1), merged);
  assert.equal(moveTableColumn(merged, "b", 1), merged);
  assert.equal(moveTableRow(merged, "1", 1).merges?.length, 1);
  assert.equal(moveTableColumn(merged, "a", 1).merges?.length, 1);
});
