import assert from "node:assert/strict";
import test from "node:test";
import { applyContentTemplate, applyTableContentTemplate, mergeTableTemplate, objectTemplateFields, readFieldTemplates } from "./apply-content-template";
import { removeAppliedTemplateData } from "./remove-applied-template";
import { nodePlainText } from "./node-text";
import { chartWithTemplateLabels, radialTemplateFields } from "./radial-template";
import { pasteTemplateContent, copyTemplateContent } from "./template-clipboard";
import { newHomeworkTemplate, cardTemplateNodeData } from "./card-templates";
import { normalizeSampleTemplates } from "./sample-templates";
import { applyCellTemplate, cellSections, updateCellSections, createTable, tableTemplateDesign, tablePlainText, addTableColumn, removeTableColumn, normalizeTable } from "./table";
import type { Node } from "@xyflow/react";
const card = newHomeworkTemplate("homework");
const node: Node = { id: "selected", type: "table", position: { x: 32, y: 48 }, data: { table: createTable(2, 2) } };
test("apply to table keeps type, geometry, cell IDs, answers and extra columns", () => {
  const current = createTable(4, 8);
  current.rows[0].cells[0] = "Existing answer";
  const source = { ...node, data: { table: current } };
  const updated = applyContentTemplate(source, card, "card", current.columns[0].id, current.rows[0].id);
  assert.equal(updated.id, source.id);
  assert.equal(updated.type, "table");
  assert.deepEqual(updated.position, source.position);
  const result = normalizeTable(updated.data.table);
  assert.equal(result.columns[0].name, current.columns[0].name);
  assert.equal(result.rows[0].templates?.[result.columns[0].id]?.template.id, card.id);
  assert.equal(result.columns.length, 8);
  assert.equal(result.rows.length, 4);
  assert.equal(result.rows[0].cells[0], "Existing answer");
  assert.equal(result.rows[0].id, current.rows[0].id);
  assert.equal(result.columns[0].id, current.columns[0].id);
  assert.equal(updated.data.cardTemplateId, undefined);
  assert.equal(current.columns[0].name, "Column 1");
});
test("table design persistence keeps headings and row labels but clears answers", () => {
  const current = createTable(2, 2);
  current.showRowLabels = true;
  current.rows[0].label = "प्रश्नः";
  current.rows[0].cells[0] = "Private answer";
  const design = tableTemplateDesign(current);
  const saved = normalizeSampleTemplates([{ id: "sample", name: "Table", richText: "", labels: [], style: {}, width: 500, height: 200, table: design }])[0];
  assert.deepEqual(saved.table, design);
  assert.equal(saved.table!.rows[0].cells[0], "");
  assert.equal(saved.table!.rows[0].label, "प्रश्नः");
  const expanded = addTableColumn(design);
  assert.equal(removeTableColumn(expanded, expanded.columns[2].id).showRowLabels, true);
  assert.match(tablePlainText(design), /प्रश्नः/);
  assert.equal(mergeTableTemplate(current, design).rows[0].cells[0], "Private answer");
});
test("blank boxes become fillable in place; existing rich text survives and old bindings are cleared", () => {
  const blank = { ...node, type: "shape", data: {} };
  const filled = applyContentTemplate(blank, card, "card");
  assert.equal(filled.id, blank.id);
  assert.equal(filled.data.cardTemplateId, card.id);
  assert.equal(filled.data.freeCardLayout, false);
  const source = { ...blank, data: { text: "Keep me", richText: '<p><strong>Keep me</strong></p>', layerId: "layer", sampleTemplateId: "old", sampleEntries: [] } };
  const updated = applyContentTemplate(source, card, "card");
  assert.equal(updated.data.templateExtraRichText, source.data.richText);
  assert.equal(updated.data.templateExtraText, source.data.text);
  assert.equal(nodePlainText(updated.data), source.data.text);
  assert.equal(updated.data.layerId, "layer");
  assert.equal(updated.data.freeCardLayout, false);
  assert.equal(updated.data.sampleTemplateId, undefined);
  assert.equal(updated.data.sampleEntries, undefined);
});
test("locked and unsupported objects cannot be changed", () => {
  const locked = { ...node, data: { ...node.data, locked: true } };
  assert.equal(applyContentTemplate(locked, card, "card"), locked);
  const image = { ...node, type: "image" };
  assert.equal(applyContentTemplate(image, card, "card"), image);
});

test("plain-text content becomes safe rich text so later template edits cannot erase it", () => {
  const source = { ...node, type: "shape", data: { text: "A < B\nSecond line" } };
  const updated = applyContentTemplate(source, card, "card");
  assert.match(String(updated.data.templateExtraRichText), /A &lt; B/);
  assert.match(String(updated.data.templateExtraRichText), /Second line/);
  assert.equal(updated.data.templateExtraText, source.data.text);
  assert.equal(updated.data.freeCardLayout, false);
});

test("reapplying a previously free-layout template enables inline editing and keeps the old text", () => {
  const source = { ...node, type: "shape", data: { text: "Original", richText: "<p>Original</p>", freeCardLayout: true, cardTemplateId: card.id } };
  const applied = applyContentTemplate(source, card, "card");
  assert.equal(applied.data.freeCardLayout, false);
  assert.equal(applied.data.templateExtraRichText, source.data.richText);
  assert.equal(applyContentTemplate(applied, card, "card"), applied);
});

test("each editable field of a multi-part card has its own template without replacing existing text", () => {
  for (const type of ["sanskrit", "grammar", "shloka", "frame"]) {
    const source = { ...node, type, data: { title: "Old title", rule: "Old rule" } };
    const targets = objectTemplateFields(source);
    assert.ok(targets.length > 0);
    let result: Node = source;
    for (const field of targets) result = applyContentTemplate(result, card, "card", undefined, undefined, field);
    const saved = JSON.parse(JSON.stringify(result.data));
    const templates = readFieldTemplates(saved);
    assert.deepEqual(Object.keys(templates), targets);
    assert.equal(saved.title, "Old title");
    assert.equal(saved.rule, "Old rule");
    if (targets.length > 1) assert.notEqual(templates[targets[0]].sections, templates[targets[1]].sections);
    const removed = removeAppliedTemplateData(saved, { field: targets[0] });
    assert.deepEqual(Object.keys(readFieldTemplates(removed)), targets.slice(1));
    assert.equal(removed.title, "Old title");
    assert.equal(applyContentTemplate(source, card, "card", undefined, undefined, "other"), source);
  }
  assert.equal(objectTemplateFields({ ...node, type: "sanskrit", data: { displayMode: "iast" } })[0], "iast");
  assert.equal(objectTemplateFields({ ...node, type: "shloka", data: { studySection: "memorization" } })[0], "memorizationNotes");
});


test("applying many fields keeps cells as text destinations without replacing their headings", () => {
  const table = createTable(3, 3);
  table.showRowLabels = true;
  table.rows[0].label = "prathama";
  table.rows[0].cells[0] = "Keep this answer";
  const design = { ...card, style: { ...card.style, fontSize: 22 }, rows: [{ id: "row", indent: 0, fields: Array.from({ length: 9 }, (_, index) => ({ id: `f${index}`, label: `Field ${index}`, color: "", kind: "text" as const })) }] };
  const source = { ...node, style: { width: 660, height: 240 }, data: { table } };
  const result = applyContentTemplate(source, design, "card", table.columns[0].id, table.rows[0].id);
  assert.equal(normalizeTable(result.data.table).columns.length, 3);
  assert.equal(normalizeTable(result.data.table).rows[0].templates?.[table.columns[0].id]?.template.rows[0].fields.length, 9);
  assert.deepEqual(result.style, source.style);
  assert.equal(normalizeTable(result.data.table).rows[1].templates, undefined);
  assert.equal(normalizeTable(result.data.table).rows[0].label, "prathama");
  assert.equal(normalizeTable(result.data.table).rows[0].cells[0], "Keep this answer");
  assert.deepEqual(result.position, source.position);
  assert.equal(applyContentTemplate({ ...source, style: { width: 2000 } }, design, "card").style?.width, 2000);
});


test("saved cell-template designs keep independent sections without copying answers", () => {
  const initial = createTable(2, 2);
  let source = applyCellTemplate(initial, card, initial.columns[0].id, initial.rows[0].id);
  const sections = cellSections(source, source.columns[0].id, source.rows[0].id);
  sections[0].extraRows = ["Source private answer"];
  source = updateCellSections(source, source.columns[0].id, source.rows[0].id, sections);
  const destination = createTable(3, 2);
  destination.rows[0].cells[0] = "Existing destination value";
  const result = mergeTableTemplate(destination, tableTemplateDesign(source));
  assert.equal(result.rows[0].templates?.[result.columns[0].id]?.template.id, card.id);
  assert.equal(result.rows[0].templates?.[result.columns[0].id]?.sections[0].id, "first");
  assert.deepEqual(result.rows[0].templates?.[result.columns[0].id]?.sections[0].extraRows, []);
  assert.equal(result.rows[0].cells[0], "Existing destination value");
  assert.equal(result.rows[0].templates?.[result.columns[0].id]?.sections.length, 1);
});


test("text templates leave object appearance and geometry alone on apply, fill and redesign", () => {
  for (const type of ["shape", "text", "sticky", "mindmap"]) {
    const appearance = { fillColor: "#123456", fillOpacity: 0.4, borderColor: "#654321", borderWidth: 5, textPadding: 7, textVerticalAlign: "bottom", layoutAutoFill: true, styleTemplateId: "shared-appearance", shadow: "glow" };
    const source = { ...node, type, style: { width: 350, height: 280 }, data: appearance };
    const applied = applyContentTemplate(source, card, "card");
    const filled = { ...applied.data, ...cardTemplateNodeData(card, { question: { text: "प्रश्नः" } }) };
    const redesigned = { ...filled, ...cardTemplateNodeData({ ...card, style: { ...card.style, fillColor: "#ffffff", borderColor: "#ff0000", width: 1200, fontSize: 30 } }, { question: { text: "प्रश्नः" } }) };
    for (const [key, value] of Object.entries(appearance)) {
      assert.equal(applied.data[key], value);
      assert.equal(filled[key as keyof typeof filled], value);
      assert.equal(redesigned[key as keyof typeof redesigned], value);
    }
    assert.deepEqual(applied.style, source.style);
    assert.match(redesigned.richText, /font-size: 30px/);
  }
});

test("radial templates follow visible sectors by identity and keep authored labels", () => {
  const chart = { enabled: true, centerText: "Original", rings: [
    { id: "inner", segmentCount: 2, segments: [{ id: "a", text: "A", childCount: 0 }, { id: "b", text: "B", childCount: 1 }] },
    { id: "outer", segmentCount: 2 },
  ] };
  const source: Node = { ...node, type: "shape", data: { radialChart: chart } };
  const fields = [...radialTemplateFields(chart)];
  assert.deepEqual(fields.map(([, name]) => name), ["Center", "Ring 1 · Segment 1", "Ring 1 · Segment 2", "Ring 2 · Segment 2"]);
  const sector = fields[2][0];
  const applied = applyContentTemplate(source, card, "card", undefined, undefined, sector);
  assert.equal(readFieldTemplates(applied.data)[sector].template.id, card.id);
  const content = { template: card, sections: [{ id: "first", values: { question: { text: "भवति" } }, extraRows: [] }] };
  const pasted = pasteTemplateContent(applied, content, undefined, sector);
  const reloaded = JSON.parse(JSON.stringify(pasted));
  assert.deepEqual(copyTemplateContent(reloaded, [], undefined, sector)?.sections, content.sections);
  const displayed = chartWithTemplateLabels(chart, reloaded.data);
  assert.equal(displayed.rings![0].segments![1].text, "भवति\nB");
  assert.equal(displayed.rings![0].segments![0].text, "A");
  assert.equal(chart.rings[0].segments![1].text, "B");
  assert.equal(displayed.centerText, "Original");
});


test("a text template without an explicit cell target cannot modify a table", () => {
  assert.equal(applyContentTemplate(node, card, "card"), node);
});

test("one range application creates independent instances and ignores missing targets", () => {
  const table = createTable(2, 2);
  const source = { ...node, data: { table } };
  const targets = table.rows.flatMap(row => table.columns.map(column => ({ rowId: row.id, columnId: column.id })));
  const result = applyTableContentTemplate(source, card, [...targets, { rowId: "missing", columnId: "missing" }]);
  assert.equal(result.count, 4);
  const updated = normalizeTable(result.node.data.table);
  const id = table.columns[0].id;
  assert.notEqual(updated.rows[0].templates![id].sections, updated.rows[1].templates![id].sections);
  assert.equal(source.data.table.rows[0].templates, undefined);
});
