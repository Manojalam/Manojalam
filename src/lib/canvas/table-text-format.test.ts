import test from "node:test";
import assert from "node:assert/strict";
import { mapTableRichText, tableTextTemplate } from "./table-text-format";
import { renderCardTemplate } from "./card-templates";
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

test("table-wide changes retain explicit field sizes without changing the shared design", () => {
  const template: BoardCardTemplate = { id: "t", name: "Test", style: { fillColor: "white", borderColor: "black", textColor: "red", fontSize: 10, lineSpacing: 1, width: 200 }, rows: [{ id: "r", indent: 0, fields: [{ id: "f", label: "Value", kind: "text", color: "red", fontSize: 9, bold: false }] }] };
  const result = tableTextTemplate(template, { fontSize: 24, fontWeight: "bold", textColor: "blue", lineSpacing: 1.5 });
  assert.equal(result.style.fontSize, 24);
  assert.equal(result.rows[0].fields[0].fontSize, 9);
  assert.equal(result.rows[0].fields[0].bold, true);
  assert.equal(result.rows[0].fields[0].color, "blue");
  assert.equal(result.rows[0].lineSpacing, 1.5);
  assert.equal(template.rows[0].fields[0].fontSize, 9);
});

test("a linked title keeps its 30px size and parts inherit group size before table defaults", () => {
  const template: BoardCardTemplate = {
    id: "steps", name: "Steps", style: { fontSize: 22, lineSpacing: 1.5, width: 480, fillColor: "", borderColor: "", textColor: "" },
    fieldLinks: [{ from: "result", to: "heading", mode: "live" }],
    rows: [
      { id: "first", indent: 0, fields: [{ id: "heading", label: "Form", kind: "text", color: "#ff88cc", fontSize: 30, bold: true }] },
      { id: "step", indent: 0, fields: [{ id: "parts", label: "Parts", kind: "multipart", color: "", fontSize: 25, parts: [
        { id: "root", label: "Root", kind: "text", color: "" },
        { id: "ending", label: "Ending", kind: "text", color: "", fontSize: 16 },
      ] }] },
      { id: "last", indent: 0, fields: [{ id: "result", label: "FinalForm", kind: "text", color: "" }] },
    ],
  };
  const values = { heading: { text: "पपाठ", richText: '<span style="font-size: 18px">पपाठ</span>' },
    result: { text: "पपाठ" }, root: { text: "पठ्" }, ending: { text: "अ" } };
  const original = structuredClone(values);
  for (const overrides of [{ fontSize: 20 }, { fontSize: 20, lineSpacing: 1.4 }]) {
    const rendered = renderCardTemplate(tableTextTemplate(template, overrides), values);
    assert.match(rendered.richText, /data-field-label="heading"[^>]*font-size: 30px[^>]*><strong>पपाठ<\/strong>/);
    assert.match(rendered.richText, /data-field-label="root"[^>]*font-size: 25px/);
    assert.match(rendered.richText, /data-field-label="ending"[^>]*font-size: 16px/);
    assert.match(rendered.richText, /data-field-label="result"[^>]*font-size: 20px/);
    assert.deepEqual(values, original);
  }
});
