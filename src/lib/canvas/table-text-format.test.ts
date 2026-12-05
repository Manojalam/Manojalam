import test from "node:test";
import assert from "node:assert/strict";
import { mapTableRichText, tableTextTemplate } from "./table-text-format";
import type { CanvasTable } from "./table";
import type { BoardCardTemplate } from "../types";

test("formatting traverses header, label, cell and template HTML without altering content or structure", () => {
  const html = '<p style="font-size:10px"><a href="https://example.com">Text</a></p>';
  const table: CanvasTable = { columns: [{ id: "a", name: "Text", richText: html }], rows: [{ id: "1", label: "Text", labelRichText: html, cells: ["Text"], richCells: { a: html } }], labelHeaderRichText: html };
  const result = mapTableRichText(table, value => value.replace('font-size:10px', ''));
  assert.equal(result.rows[0].cells[0], "Text");
  assert.match(result.rows[0].richCells!.a, /href="https:\/\/example.com"/);
  assert.doesNotMatch(JSON.stringify(result), /font-size/);
  assert.match(table.columns[0].richText!, /font-size/);
  assert.equal(result.rows[0].id, "1");
});

test("table-wide template styling changes every field locally, retaining the shared design", () => {
  const template: BoardCardTemplate = { id: "t", name: "Test", style: { fillColor: "white", borderColor: "black", textColor: "red", fontSize: 10, lineSpacing: 1, width: 200 }, rows: [{ id: "r", indent: 0, fields: [{ id: "f", label: "Value", kind: "text", color: "red", fontSize: 9, bold: false }] }] };
  const result = tableTextTemplate(template, { fontSize: 24, fontWeight: "bold", textColor: "blue", lineSpacing: 1.5 });
  assert.equal(result.rows[0].fields[0].fontSize, 24);
  assert.equal(result.rows[0].fields[0].bold, true);
  assert.equal(result.rows[0].fields[0].color, "blue");
  assert.equal(result.rows[0].lineSpacing, 1.5);
  assert.equal(template.rows[0].fields[0].fontSize, 9);
});
