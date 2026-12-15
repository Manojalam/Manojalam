import assert from "node:assert/strict";
import test from "node:test";
import type { BoardCardTemplate, CardSection, CardTemplateField } from "../types";
import { cardSections, cardTemplateNodeData, newHomeworkTemplate, normalizeCardTemplates, renderCardSections } from "./card-templates";
import { readFieldTemplates } from "./field-templates";
import { changeField, copyInlineRow, entryFocus, inlineRows, moveField, removeInlineRow, rowFocus } from "./inline-template";
import { refreshConnectorTemplate } from "./refresh-template-content";

const field = (id: string, options: Partial<CardTemplateField> = {}): CardTemplateField =>
  ({ id, label: id, kind: "text", color: "", ...options });
const template: BoardCardTemplate = {
  ...newHomeworkTemplate("custom"),
  rows: [
    { id: "heading", indent: 0, fields: [field("summary")] },
    { id: "step", indent: 1, fields: [field("base"), field("parts", {
      kind: "multipart", parts: [field("join", { kind: "constant", constantText: " + " }), field("ending", { copyOnRepeat: false })],
    })] },
    { id: "final", indent: 0, fields: [field("result", { kind: "multiline" })] },
  ],
  fieldLinks: [{ from: "result", to: "summary", mode: "live" }],
};
const section: CardSection = {
  id: "a", values: { base: { text: "खाद्" }, ending: { text: "महे" } }, extraRows: [],
};

test("a pre-section object uses its embedded design and original answers in the inline editor", () => {
  const data = {
    cardTemplateId: "legacy", cardTemplateSnapshot: newHomeworkTemplate("legacy"),
    cardFieldValues: { answer: { text: "खाद्" }, sutram: { text: "सूत्रम्", href: "https://example.com" } },
    cardExtraRows: ["My note"],
  };
  const [design] = normalizeCardTemplates([data.cardTemplateSnapshot]);
  const sections = cardSections(data);
  const rows = inlineRows(design, sections);
  assert.deepEqual(rows[1].inputs.map(input => input.id), ["answer", "sutram", "example"]);
  assert.equal(entryFocus(rows, '["first","","sutram"]').fieldId, "sutram");
  const changed = changeField(sections[0], rows[1], "answer", { text: "भू" });
  const saved = cardTemplateNodeData(design, undefined, undefined, [changed]);
  assert.equal(saved.cardFieldValues.answer.text, "भू");
  assert.deepEqual(saved.cardFieldValues.sutram, data.cardFieldValues.sutram);
  assert.deepEqual(saved.cardExtraRows, data.cardExtraRows);
  assert.equal(data.cardFieldValues.answer.text, "खाद्");
});

test("an existing named text field exposes its saved repeated answers without a board library", () => {
  const copy = { id: "copy", rowId: "step", values: { ending: { text: "ए" } } };
  const stored = { fieldTemplates: { topic: { template, sections: [{ ...section, rowRepeats: [copy] }] } } };
  const applied = readFieldTemplates(stored).topic;
  const rows = inlineRows(applied.template, applied.sections);
  const focus = entryFocus(rows, '["a","copy","ending"]');
  assert.deepEqual(focus, { key: rows[2].key, fieldId: "ending" });
  const changed = changeField(applied.sections[0], rows[2], "ending", { text: "इ" });
  assert.equal(changed.rowRepeats![0].values.ending.text, "इ");
  assert.equal(changed.values.ending.text, "महे");
  assert.equal(copy.values.ending.text, "ए");
});

test("go to the clicked instance and skip constants and linked destinations when tabbing", () => {
  const rows = inlineRows(template, [section]);
  assert.deepEqual(entryFocus(rows), rowFocus(rows[1]));
  assert.deepEqual(entryFocus(rows, '["a","","ending"]'), { key: rows[1].key, fieldId: "ending" });
  assert.deepEqual(moveField(rows, rows[1], "base", "next"), rowFocus(rows[1], rows[1].inputs[1]));
  assert.equal(moveField(rows, rows[1], "ending", "next"), "repeat");
  assert.deepEqual(moveField(rows, rows[1], "ending", "back"), rowFocus(rows[1]));
  assert.equal(moveField(rows, rows[1], "base", "back"), undefined);
});

test("repeat immediately below the active instance, keep copy rules and skip repeats on Ctrl+Enter", () => {
  const first = inlineRows(template, [section])[1];
  const one = copyInlineRow(template, section, first, "one");
  const two = copyInlineRow(template, one, first, "two", false);
  const rows = inlineRows(template, [two]);
  assert.deepEqual(rows.map(row => row.repeatId), ["", "", "two", "one", ""]);
  assert.deepEqual(rows[2].values, {});
  assert.deepEqual(rows[3].values, { base: { text: "खाद्" } });
  assert.deepEqual(moveField(rows, rows[1], "base", "nextDefined"), rowFocus(rows[4]));
  assert.deepEqual(moveField(rows, rows[3], "ending", "up"), rowFocus(rows[2], rows[2].inputs[1]));
  assert.equal(moveField(rows, rows[4], "result", "nextDefined"), undefined);
  const changed = changeField(two, rows[3], "base", { text: "नवम्" });
  assert.equal(inlineRows(template, [changed])[3].values.base.text, "नवम्");
  assert.equal(changed.values.base.text, "खाद्");
  assert.equal(rows[3].values.base.text, "खाद्");
});

test("removing a defined row leaves independent repeats and other sections intact", () => {
  const first = inlineRows(template, [section])[1];
  const one = copyInlineRow(template, section, first, "one");
  const deleted = removeInlineRow(one, first);
  const rows = inlineRows(template, [deleted, { ...section, id: "b" }]);
  assert.equal(rows.length, 6);
  assert.equal(rows[1].repeatId, "one");
  assert.equal(renderCardSections(template, [deleted]).text, "खाद्");
  const removed = removeInlineRow(deleted, rows[1]);
  assert.equal(renderCardSections(template, [removed]).text, "");
  assert.equal(renderCardSections(template, [section]).text, "खाद् + महे");
  assert.deepEqual(moveField(rows, rows[2], "result", "nextDefined"), rowFocus(rows[4]));
});

test("connector template refresh preserves the plain label and applies linked values", () => {
  const sections = [{ ...section, values: { result: { text: "फलम्" } } }];
  const edge = { id: "e", source: "a", target: "b", data: { label: "Original", fieldTemplates: { label: { template, sections } } } };
  const updated = refreshConnectorTemplate(edge, template);
  assert.equal(updated.data?.label, "Original");
  const fields = updated.data?.fieldTemplates as { label: { sections: CardSection[] } };
  assert.equal(fields.label.sections[0].values.summary.text, "फलम्");
  assert.equal(refreshConnectorTemplate(edge, { ...template, id: "other" }), edge);
});
