import assert from "node:assert/strict";
import test from "node:test";
import type { Node } from "@xyflow/react";
import type { BoardCardTemplate, CardFieldValues, CardSection } from "../types";
import { DOMParser, parseHTML } from "linkedom";
import { readFieldTemplates } from "./apply-content-template";
import { cardSections, cardTemplateNodeData, newHomeworkTemplate, renderCardSections, repeatCardSectionRow, syncCardSectionLinks } from "./card-templates";
import { valueKey } from "./field-occurrences";
import { replaceNodeSearch } from "./search-replace";
import { copyTemplateContent, parseTemplateClipboard, pasteTemplateContent } from "./template-clipboard";
import { createTable, readTable, TABLE_LABEL } from "./table";
import { searchTemplateField, selectedTemplateFields, templateSearchOptions } from "./template-field-search";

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

test("whole word field searches replace just the matching ending and sync its linked value", () => {
  const item = content();
  item.sections[0].values = { ...values, answer: { text: "इति तिप् ति, ति" } };
  const object = { ...node, type: "grammar", data: { fieldTemplates: { rule: item } } };
  const options = { wholeWord: true };
  assert.equal(searchTemplateField(object, [], target, "ति", undefined, undefined, undefined, options).count, 2);
  const result = searchTemplateField(object, [], target, "ति", "महि", 1, undefined, options);
  assert.equal(result.count, 1);
  const updated = readFieldTemplates(result.patch).rule.sections[0].values;
  assert.equal(updated.answer.text, "इति तिप् ति, महि");
  assert.equal(updated.question.text, updated.answer.text);
  assert.equal(updated.example.text, "महे");
});

const grouped: BoardCardTemplate = {
  ...newHomeworkTemplate("parts"),
  rows: [{ id: "row", indent: 0, fields: [
    { id: "group", kind: "multipart", label: "Step", color: "", separator: " · ", parts: [
      { id: "root", kind: "text", label: "Root", color: "", prefix: "[", suffix: "]", separator: ", " },
      { id: "copy", kind: "text", label: "Copy", color: "" },
    ] },
    { id: "result", kind: "text", label: "Result", color: "" },
  ] }],
};

test("field groups follow the rendered order across multipart repeats, independent of checklist order", () => {
  const values: CardFieldValues = {
    group: { text: "", occurrenceIds: ["second"] }, root: { text: "नि" }, copy: { text: "नि" },
    [valueKey("root", "second")]: { text: "नि" }, [valueKey("copy", "second")]: { text: "नि" },
    result: { text: "नि" },
  };
  const object = { ...node, data: { ...cardTemplateNodeData(grouped, values), templateExtraText: "नि" } };
  const available = templateSearchOptions([object], [grouped]);
  const [root, copy, result] = available;
  const include = selectedTemplateFields(available, { mode: "include", fields: [copy, root] })!;
  const exclude = selectedTemplateFields(available, { mode: "exclude", fields: [result] })!;
  assert.deepEqual(exclude, include);
  assert.equal(searchTemplateField(object, [grouped], include, "नि").count, 4);
  const edited = searchTemplateField(object, [grouped], include, "नि", "पठ्", 1);
  assert.deepEqual(cardSections(edited.patch)[0].values, { ...values, copy: { text: "पठ्", pendingCopyFrom: undefined } });
  const all = searchTemplateField(object, [grouped], exclude, "नि", "पठ्");
  assert.equal(all.count, 4);
  assert.equal(cardSections(all.patch)[0].values.result.text, "नि");
  assert.equal(all.patch.templateExtraText, undefined);
  assert.equal(object.data.templateExtraText, "नि");
  assert.equal(selectedTemplateFields(available), undefined);
  for (const fields of [[], [{ ...root, templateId: "gone" }], available]) {
    const empty = selectedTemplateFields(available, { mode: "exclude", fields });
    assert.deepEqual(empty, []);
    assert.equal(searchTemplateField(object, [grouped], empty!, "नि", "x").count, 0);
  }
});

test("field links follow the primary answer of each repeated group and preserve authored extras", () => {
  const linked: BoardCardTemplate = { ...grouped, fieldLinks: [
    { from: "root", to: "copy", mode: "live" },
    { from: "copy", to: "result", mode: "live" },
  ] };
  const values: CardFieldValues = {
    group: { text: "", occurrenceIds: ["second"] }, root: { text: "a" },
    [valueKey("root", "second")]: { text: "b", occurrenceIds: ["more"] },
    [valueKey("root", "second", "more")]: { text: "c" },
    [valueKey("copy", "second")]: { text: "old", occurrenceIds: ["extra"] },
    [valueKey("copy", "second", "extra")]: { text: "keep" },
  };
  const section: CardSection = { id: "one", values, extraRows: [], rowRepeats: [
    { id: "r", rowId: "row", values: { ...values, [valueKey("root", "second")]: { text: "d" } } },
  ] };
  const next = syncCardSectionLinks(linked, section);
  assert.equal(next.values.copy.text, "a");
  assert.equal(next.values.result.text, "a");
  assert.deepEqual(next.values[valueKey("copy", "second")], { text: "b", occurrenceIds: ["extra"] });
  assert.equal(next.values[valueKey("copy", "second", "extra")].text, "keep");
  assert.equal(next.rowRepeats![0].values[valueKey("copy", "second")].text, "d");
  assert.equal(syncCardSectionLinks(linked, next), next);
  assert.equal(values[valueKey("copy", "second")].text, "old");
});

test("repeating a row honors start fresh on one-time link destinations in every multipart group", () => {
  const linked = structuredClone(grouped);
  linked.fieldLinks = [{ from: "root", to: "copy", mode: "once" }];
  linked.rows[0].fields[0].parts![1].rowRepeatMode = "fresh";
  const section: CardSection = { id: "one", extraRows: [], values: {
    group: { text: "", occurrenceIds: ["second"] },
    root: { text: "first" }, [valueKey("root", "second")]: { text: "second" },
  } };
  const repeated = repeatCardSectionRow(linked, section, "row", "", "after", "repeat", true);
  assert.equal(repeated.values.copy.text, "first");
  assert.equal(repeated.values[valueKey("copy", "second")].text, "second");
  const copy = repeated.rowRepeats![0].values;
  assert.equal(copy.copy.text, "");
  assert.equal(copy[valueKey("copy", "second")].text, "");
  assert.equal(copy[valueKey("root", "second")].text, "second");
});

test("the first matching field follows the moved repeat in display order", () => {
  const section: CardSection = {
    id: "one", values, extraRows: [], rowOrder: ["copy", "answer_row"],
    rowRepeats: [{ id: "copy", rowId: "answer_row", values: structuredClone(values), newLine: true }],
  };
  const data = cardTemplateNodeData(template, {}, [], [section]);
  const result = searchTemplateField({ ...node, data }, [template], target, "महे", "महि", 0);
  const [edited] = cardSections(result.patch);
  assert.equal(edited.rowRepeats![0].values.answer.text, "महि");
  assert.equal(edited.values.answer.text, "महे");
});

test("field replacement follows occurrence order inside groups, including pasted table cells", () => {
  const values: CardFieldValues = {
    group: { text: "", occurrenceIds: ["second", "third"] }, root: { text: "महे" },
    [valueKey("root", "third")]: { text: "महे" },
    [valueKey("root", "second")]: { text: "महे", occurrenceIds: ["middle", "end"] },
    [valueKey("root", "second", "end")]: { text: "महे" },
    [valueKey("root", "second", "middle")]: { text: "महे", richText: "<b>महे</b>" },
    [valueKey("root", "removed")]: { text: "महे" },
    copy: { text: "महे" },
  };
  const data = cardTemplateNodeData(grouped, values);
  const clipboard = parseTemplateClipboard(JSON.stringify(copyTemplateContent({ ...node, data }, [grouped])))!;
  assert.deepEqual(clipboard.sections[0].values, values);
  const table = createTable(1, 1);
  const cell = { columnId: table.columns[0].id, rowId: table.rows[0].id };
  const pasted = pasteTemplateContent({ ...node, type: "table", data: { table } }, clipboard, cell);
  const field = { templateId: grouped.id, fieldId: "root" };
  assert.equal(searchTemplateField(pasted, [], field, "महे").count, 5);
  const result = searchTemplateField(pasted, [], field, "महे", "महि", 2);
  const content = readTable(result.patch.table).rows[0].templates![cell.columnId];
  const edited = content.sections[0].values;
  assert.equal(edited[valueKey("root", "second", "middle")].text, "महि");
  assert.equal(edited[valueKey("root", "second", "end")].text, "महे");
  assert.equal(edited.copy.text, "महे");
  assert.match(renderCardSections(content.template, content.sections).text, /\[महे, महि, महे\]/);
  assert.equal(values[valueKey("root", "second", "middle")].text, "महे");
});

test("whole-board replacement updates repeated keys without orphaning the row when only a copied part is filled", () => {
  const key = valueKey("root", "second", "middle");
  const values: CardFieldValues = {
    group: { text: "", occurrenceIds: ["second"] },
    [valueKey("root", "second")]: { text: "", occurrenceIds: ["middle"] },
    [key]: { text: "महे" },
  };
  const data = cardTemplateNodeData(grouped, values);
  const result = replaceNodeSearch(data, "महे", "महि");
  assert.equal(result.count, 1);
  const sections = cardSections(result.patch);
  assert.equal(sections[0].values[key].text, "महि");
  assert.deepEqual(sections[0].values.group.occurrenceIds, ["second"]);
  assert.ok(!sections[0].deletedRowIds?.length);
  assert.equal(renderCardSections(grouped, sections).text.trim(), "[महि]");
});

test("whole-board deletion leaves no orphaned separators, even in an edited section", () => {
  const values: CardFieldValues = {
    root: { text: "A", occurrenceIds: ["second", "third"] },
    [valueKey("root", "", "second")]: { text: "B" },
    [valueKey("root", "", "third")]: { text: "C" },
  };
  const data = cardTemplateNodeData(grouped, values);
  const withoutFirst = replaceNodeSearch(data, "A", "").patch;
  assert.equal(String(withoutFirst.text).trim(), "[B, C]");
  const withoutMiddle = replaceNodeSearch(data, "B", "").patch;
  assert.equal(String(withoutMiddle.text).trim(), "[A, C]");
  const final = replaceNodeSearch(withoutMiddle, "C", "").patch;
  assert.equal(String(final.text).trim(), "[A]");
  const empty = replaceNodeSearch(final, "A", "").patch;
  assert.equal(String(empty.text).trim(), "");
});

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

test("selected cells limit field choices, occurrences, repeated values and linked updates", () => {
  const table = createTable(1, 3);
  const [a, b, c] = table.columns.map(column => column.id);
  const rowId = table.rows[0].id;
  table.rows[0].templates = {
    [a]: content(),
    [b]: { ...content(), sections: [{ ...content().sections[0], rowRepeats: [
      { id: "repeat", rowId: "answer_row", values },
    ] }] },
    [c]: { ...content(), template: newHomeworkTemplate("other") },
  };
  table.headerTemplates = { [b]: content() };
  const object = { ...node, type: "table", data: { table } };
  const cells = [{ rowId, columnId: b }];
  const options = templateSearchOptions([object], [], cells);
  assert.ok(options.some(option => option.fieldId === "answer"));
  assert.ok(options.every(option => option.templateId === template.id && option.fieldId !== "question"));
  assert.equal(searchTemplateField(object, [], target, "महे", undefined, undefined, cells).count, 2);
  const one = searchTemplateField(object, [], target, "महे", "महि", 1, cells);
  assert.equal(one.count, 1);
  const selected = readTable(one.patch.table).rows[0].templates![b].sections[0];
  assert.equal(selected.values.answer.text, "महे");
  assert.equal(selected.rowRepeats![0].values.answer.text, "महि");
  const all = searchTemplateField(object, [], target, "महे", "महि", undefined, cells);
  assert.equal(all.count, 2);
  const next = readTable(all.patch.table);
  const changed = next.rows[0].templates![b].sections[0];
  assert.equal(changed.values.answer.text, "महि");
  assert.equal(changed.values.question.text, "महि");
  assert.equal(changed.values.example.text, "महे");
  assert.equal(next.rows[0].templates![a].sections[0].values.answer.text, "महे");
  assert.equal(next.headerTemplates![b].sections[0].values.answer.text, "महे");
  assert.equal(table.rows[0].templates[b].sections[0].values.answer.text, "महे");
  assert.deepEqual(templateSearchOptions([object], [], []), []);
  assert.equal(searchTemplateField(object, [], target, "महे", "", undefined, []).count, 0);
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
