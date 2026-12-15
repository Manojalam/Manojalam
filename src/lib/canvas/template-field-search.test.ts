import assert from "node:assert/strict";
import test from "node:test";
import type { Node } from "@xyflow/react";
import { DOMParser, parseHTML } from "linkedom";
import { readFieldTemplates } from "./apply-content-template";
import { cardSections, cardTemplateNodeData, newHomeworkTemplate } from "./card-templates";
import { createTable, readTable, TABLE_LABEL } from "./table";
import { searchTemplateField, templateSearchOptions } from "./template-field-search";

const { document } = parseHTML("<html><body></body></html>");
class BrowserParser {
  parseFromString(html: string) { return new DOMParser().parseFromString(`<html><body>${html}</body></html>`, "text/html"); }
}
Object.assign(globalThis, { document, DOMParser: BrowserParser, NodeFilter: { SHOW_TEXT: 4 } });

const template = newHomeworkTemplate("homework");
template.fieldLinks = [{ from: "answer", to: "question", mode: "live" }];
const target = { templateId: template.id, fieldId: "answer" };
const node: Node = { id: "selected", type: "shape", position: { x: 0, y: 0 }, data: {} };
const values = { answer: { text: "महे" }, example: { text: "महे" } };
const content = () => ({ template, independent: true as const, sections: [{ id: "one", values, extraRows: [] }] });

test("template field scope isolates the selected ID across reordered repeats and skips deleted rows and live mirrors", () => {
  const data = cardTemplateNodeData(template, {}, [], [{
    id: "first", values, extraRows: ["महे"], deletedRowIds: ["removed"],
    rowRepeats: [
      { id: "after", rowId: "answer_row", values: structuredClone(values) },
      { id: "removed", rowId: "answer_row", values: structuredClone(values) },
      { id: "before", rowId: "answer_row", position: "before", values: structuredClone(values) },
    ],
  }]);
  const object = { ...node, data };
  const choices = templateSearchOptions([object, object], []);
  assert.equal(choices.filter(choice => choice.fieldId === "answer").length, 1);
  assert.ok(!choices.some(choice => choice.fieldId === "question"));
  assert.equal(searchTemplateField(object, [], target, "महे").count, 3);
  const first = searchTemplateField(object, [], target, "महे", "महि", 0);
  assert.equal(first.count, 1);
  const only = cardSections(first.patch)[0];
  assert.equal(only.rowRepeats![2].values.answer.text, "महि");
  assert.equal(only.values.answer.text, "महे");
  const all = searchTemplateField(object, [], target, "महे", "महि");
  assert.equal(all.count, 3);
  const section = cardSections(all.patch)[0];
  assert.equal(section.values.question.text, "महि");
  assert.equal(section.values.example.text, "महे");
  assert.equal(section.rowRepeats![1].values.answer.text, "महे");
  assert.equal(section.extraRows[0], "महे");
  assert.equal(data.cardSections[0].values.answer.text, "महे");
});

test("field replacement respects table heading, label and cell order without touching another template", () => {
  const table = createTable(1, 2);
  const id = table.columns[0].id;
  table.showRowLabels = true;
  table.headerTemplates = { [id]: content() };
  table.rows[0].templates = {
    [TABLE_LABEL]: content(), [id]: content(), [table.columns[1].id]: { ...content(), template: newHomeworkTemplate("other") },
  };
  const object = { ...node, type: "table", data: { table } };
  assert.equal(searchTemplateField(object, [], target, "महे").count, 3);
  const patch = searchTemplateField(object, [], target, "महे", "महि", 1).patch;
  const next = readTable(patch.table);
  assert.equal(next.headerTemplates![id].sections[0].values.answer.text, "महे");
  assert.equal(next.rows[0].templates![TABLE_LABEL].sections[0].values.answer.text, "महि");
  assert.equal(next.rows[0].templates![id].sections[0].values.answer.text, "महे");
  assert.match(String(patch.text), /महि/);
});

test("rich label replacements on a specific object field preserve links, marks and neighboring text", () => {
  const value = { text: "महे", richText: '<a href="https://example.org/sutra"><strong>महे</strong></a>' };
  const fieldTemplates = { rule: { ...content(), sections: [{ id: "one", values: { answer: value }, extraRows: [] }] }, topic: content() };
  const object = { ...node, type: "grammar", data: { rule: "महे", fieldTemplates } };
  const result = searchTemplateField(object, [], target, "महे", "<महि>", 0);
  assert.equal(result.count, 1);
  const next = readFieldTemplates(result.patch);
  assert.equal(next.rule.sections[0].values.answer.text, "<महि>");
  assert.match(next.rule.sections[0].values.answer.richText!, /<strong>&lt;महि&gt;<\/strong>/);
  assert.ok(next.rule.sections[0].values.answer.richText!.includes("https://example.org/sutra"));
  assert.equal(next.topic.sections[0].values.answer.text, "महे");
  assert.equal(result.patch.rule, undefined);
});
