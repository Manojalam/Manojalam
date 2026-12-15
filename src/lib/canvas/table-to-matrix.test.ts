import assert from "node:assert/strict";
import test from "node:test";
import type { Node } from "@xyflow/react";
import { expandTablesForMatrix } from "./table-to-matrix";
import { applyCellTemplate, createTable, TABLE_HEADER, TABLE_LABEL, updateCellSections } from "./table";
import { newHomeworkTemplate } from "./card-templates";

test("converting a table to a matrix keeps templates editable on headers and labels alongside extra text", () => {
  let table = createTable(1, 1);
  table.showRowLabels = true;
  table.rows[0].label = "Extra";
  const template = newHomeworkTemplate("card");
  for (const [c, r, text] of [[TABLE_LABEL, table.rows[0].id, "Label"], [table.columns[0].id, TABLE_HEADER, "Heading"]]) {
    table = applyCellTemplate(table, template, c, r);
    table = updateCellSections(table, c, r, [{ id: "first", values: { question: { text } }, extraRows: [] }]);
  }
  const source: Node = { id: "t", type: "table", position: { x: 0, y: 0 }, data: { table } };
  let index = 0;
  const result = expandTablesForMatrix([source], [], new Set(["t"]), () => String(++index));
  const converted = result.nodes.filter(item => item.data.cardTemplateId === "card");
  assert.deepEqual(converted.map(item => item.data.text), ["Label", "Heading"]);
  assert.deepEqual(converted.map(item => item.data.templateExtraText), ["Extra", "Column 1"]);
  assert.ok(converted.every(item => !item.data.freeCardLayout));
});

test("single-column table becomes a heading and independent cells, preserving links and external hierarchy", () => {
  const table: Node = { id: "t", type: "table", position: { x: 30, y: 50 }, data: {
    parentId: "outside", childOrder: ["existing"], matrixCell: true, tableMinHeight: 900,
    textColor: "#123456", fontSize: 22, borderWidth: 4,
    table: { columns: [{ id: "c", name: "Heading" }], rows: [
      { id: "r", cells: ["सूत्र"], richCells: { c: '<p><a href="https://example.com/sutra">सूत्र</a></p>' } },
      { id: "empty", cells: [""] }, { id: "f", footer: true, cells: ["Footer"] },
    ] } } };
  const outside: Node = { id: "outside", type: "shape", position: { x: 0, y: 0 }, data: {} };
  let count = 0;
  const original = structuredClone(table);
  const result = expandTablesForMatrix([outside, table], [], new Set(["t"]), () => `new-${++count}`);
  assert.strictEqual(result.nodes[0], outside);
  const cells = result.nodes.slice(1);
  assert.deepEqual(cells.map(cell => cell.data.text), ["Heading", "सूत्र", "", "Footer"]);
  assert.equal(cells[0].id, "t");
  assert.equal(cells[0].data.parentId, "outside");
  assert.equal((cells[0].data.childOrder as string[])[0], "existing");
  assert.ok(cells.slice(1).every(cell => cell.data.parentId === "t"));
  assert.ok(cells.every(cell => cell.type === "shape" && !cell.data.table && !cell.data.tableMinHeight && cell.data.borderWidth === 0));
  assert.equal(cells[1].data.richText, '<p><a href="https://example.com/sutra">सूत्र</a></p>');
  assert.equal(cells[1].data.textColor, "#123456");
  assert.equal(cells[1].data.fontSize, 22);
  assert.equal(result.edges.length, 3);
  assert.deepEqual(table, original);
  assert.deepEqual(expandTablesForMatrix(result.nodes, result.edges, new Set(cells.map(cell => cell.id)), () => "unused"), result);
});

test("multiple columns retain every stored cell including row labels and merged-cell contents", () => {
  const table: Node = { id: "t", type: "table", position: { x: 0, y: 0 }, data: { table: {
    showRowLabels: true, labelHeader: "Label", columns: [{ id: "a", name: "A" }, { id: "b", name: "B" }],
    rows: [{ id: "r", label: "Row", cells: ["one", "two"], cellAlign: { b: "right" } }],
    merges: [{ rowIds: ["r"], columnIds: ["a", "b"] }],
  } } };
  let count = 0;
  const result = expandTablesForMatrix([table], [], new Set(["t"]), () => `n${++count}`);
  assert.deepEqual(result.nodes.map(node => node.data.text), ["", "Label", "Row", "A", "one", "B", "two"]);
  assert.equal(result.nodes.at(-1)!.data.textAlign, "right");
  assert.equal(result.nodes[0].data.matrixChildFlow, "row");
  assert.equal(new Set(result.nodes.map(node => node.id)).size, result.nodes.length);
});
