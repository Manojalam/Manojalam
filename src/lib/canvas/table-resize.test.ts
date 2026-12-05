import assert from "node:assert/strict";
import test from "node:test";
import { resizeTableGrid } from "./table-resize";
import { normalizeTable } from "./table";
test("grid resizing reduces saved widths and row minima without changing cells or merges", () => {
  const source = { showRowLabels: true, labelWidth: 200, columns: [{ id: "a", name: "A", width: 400 }], rows: [{ id: "r", cells: ["text"], minHeight: 180 }], merges: [{ rowIds: ["r"], columnIds: ["$row-label", "a"] }] };
  const result = resizeTableGrid(source, 300, 0.5);
  assert.equal(result.labelWidth! + result.columns[0].width!, 300);
  assert.equal(result.labelWidth, 100);
  assert.equal(result.columns[0].width, 200);
  assert.equal(result.rows[0].minHeight, 90);
  assert.deepEqual(result.rows[0].cells, ["text"]);
  assert.deepEqual(result.merges, source.merges);
  assert.equal(source.columns[0].width, 400);
  const minimum = resizeTableGrid(source, 10, 1);
  assert.equal(minimum.columns[0].width, 60);
  assert.equal(minimum.labelWidth, 60);
});

test("header row sizing survives normalization and whole-table scaling", () => {
  const table = normalizeTable({ headerMinHeight: 120, columns: [{ id: "a", name: "Heading" }], rows: [{ id: "r", cells: ["Text"] }] });
  assert.equal(normalizeTable(JSON.parse(JSON.stringify(table))).headerMinHeight, 120);
  assert.equal(resizeTableGrid(table, 200, 0.5).headerMinHeight, 60);
  assert.equal(normalizeTable({ ...table, headerMinHeight: undefined }).headerMinHeight, undefined);
  assert.equal(normalizeTable({ ...table, headerMinHeight: NaN }).headerMinHeight, undefined);
});
