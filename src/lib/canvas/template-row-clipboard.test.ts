import assert from "node:assert/strict";
import test from "node:test";
import type { BoardCardTemplate, CardSection } from "../types";
import { cardSections, newHomeworkTemplate, renderCardSections, repeatCardSectionRow } from "./card-templates";
import { valueKey } from "./field-occurrences";
import { inlineRows, moveInlineRows, removeInlineRow } from "./inline-template";
import { copyTemplateRows, parseTemplateRows, pasteTemplateRows } from "./template-row-clipboard";

const design = newHomeworkTemplate("lesson");
design.rows[1].fields[1].copyOnRepeat = false;
design.rows[1].fields[2].rowRepeatMode = "fresh";
const link = { text: "हलन्त्यम् १.३.३", href: "https://ashtadhyayi.com/sutraani/1/3/3" };
const source: CardSection = {
  id: "from", values: {
    question: { text: "Only the heading" },
    answer: { text: "पठ्" }, sutram: link, example: { text: "पपाठ", richText: "<strong>पपाठ</strong>" },
    explanation: { text: "Comment" },
  }, extraRows: ["Private note"],
  rowRepeats: [
    { id: "earlier", rowId: "answer_row", position: "before", values: { answer: { text: "कृ" } } },
    { id: "later", rowId: "answer_row", values: { answer: { text: "गम्" } } },
  ],
};
const target: CardSection = {
  id: "to", values: { question: { text: "Start" }, answer: { text: "A" }, explanation: { text: "End" } }, extraRows: [],
  rowRepeats: [{ id: "middle", rowId: "answer_row", newLine: true, values: { answer: { text: "B" } } }],
};
function copy(...numbers: number[]) {
  const rows = inlineRows(design, [source]);
  const block = copyTemplateRows(design, rows, new Set(numbers.map(n => rows[n - 1].key)));
  return parseTemplateRows(JSON.stringify(block))!;
}
function ids() {
  let n = 0;
  return () => "insert-" + ++n;
}

test("row clipboard captures only selected answers in display order, including fields normally cleared on repeat", () => {
  const block = copy(4, 3, 2);
  assert.deepEqual(block.rows.map(row => row.values.answer.text), ["कृ", "पठ्", "गम्"]);
  assert.doesNotMatch(JSON.stringify(block), /Only the heading|Private note|Comment/);
  assert.deepEqual(block.rows[1].values.sutram, link);
  assert.equal(block.rows[1].values.example.richText, "<strong>पपाठ</strong>");
});

test("paste above and below a repeat preserves blocks and produces independent rows in just the chosen section", () => {
  const original = structuredClone(target);
  const anchor = inlineRows(design, [target])[2];
  const block = copy(3, 2);
  const makeId = ids();
  const first = pasteTemplateRows(design, [source, target], anchor, "before", block, makeId)!;
  const second = pasteTemplateRows(design, first.sections, anchor, "after", block, makeId)!;
  assert.equal(second.sections[0], source);
  const rows = inlineRows(design, second.sections.slice(1));
  assert.deepEqual(rows.map(row => row.repeatId), ["", "", ...first.ids, "middle", ...second.ids, ""]);
  assert.deepEqual(rows.slice(1, -1).map(row => row.values.answer.text), ["A", "कृ", "पठ्", "B", "कृ", "पठ्"]);
  rows[3].values.answer.text = "independent";
  assert.equal(rows[6].values.answer.text, "पठ्");
  assert.equal(block.rows[1].values.answer.text, "पठ्");
  assert.deepEqual(target, original);
});

test("paste above and below a moved row attaches to its new position", () => {
  const anchor = inlineRows(design, [target])[2];
  const moved = moveInlineRows(design, [target], new Set([anchor.key]), "earlier");
  const makeId = ids();
  const first = pasteTemplateRows(design, moved, anchor, "before", copy(2, 3), makeId)!;
  const second = pasteTemplateRows(design, first.sections, anchor, "after", copy(4), makeId)!;
  const rows = inlineRows(design, cardSections({ cardSections: second.sections }));
  assert.deepEqual(rows.map(row => row.repeatId), ["", ...first.ids, "middle", ...second.ids, "", ""]);
  assert.deepEqual(rows.slice(1, -1).map(row => row.values.answer.text), ["कृ", "पठ्", "B", "गम्", "A"]);
});

test("mixed row designs keep their fields and position through save, repeat and deletion of the original anchor", () => {
  const anchor = inlineRows(design, [target])[1];
  const inserted = pasteTemplateRows(design, [target], anchor, "after", copy(5, 1, 3), ids())!;
  const [loaded] = cardSections(JSON.parse(JSON.stringify({ cardSections: inserted.sections })));
  assert.deepEqual(inlineRows(design, [loaded]).map(row => row.rowNumber), [1, 2, 1, 2, 3, 2, 3]);
  const repeated = repeatCardSectionRow(design, loaded, "question_row", inserted.ids[0], "after", "again", true);
  const removed = removeInlineRow(repeated, anchor);
  const rows = inlineRows(design, [removed]);
  assert.deepEqual(rows.map(row => row.repeatId), ["", inserted.ids[0], "again", inserted.ids[1], inserted.ids[2], "middle", ""]);
  const rendered = renderCardSections(design, [removed]);
  assert.match(rendered.text, /Start\nOnly the heading\nOnly the heading\nपठ्.*पपाठ\nComment\nB\nEnd/);
  assert.ok(rendered.richText.includes(link.href));
});

test("a matching template with new IDs remaps nested fields, multiple groups, links, and occurrence order", () => {
  const make = (prefix: string): BoardCardTemplate => ({
    ...design, id: prefix, rows: [{ id: prefix + "-row", indent: 0, fields: [
      { id: prefix + "-parts", kind: "multipart", label: "Step", color: "", parts: [
        { id: prefix + "-word", kind: "text", label: "Word", color: "" },
        { id: prefix + "-rule", kind: "sutra", label: "Rule", color: "" },
      ] },
    ] }],
  });
  const from = make("from"), to = make("to");
  const [row] = inlineRows(from, [{ id: "a", extraRows: [], values: {
    "from-parts": { text: "", occurrenceIds: ["g"], primaryGroupIndex: 1 }, "from-word": { text: "कृ" },
    [valueKey("from-word", "g")]: { text: "गम्", occurrenceIds: ["w"] },
    [valueKey("from-word", "g", "w")]: { text: "भू" }, [valueKey("from-rule", "g")]: link,
  } }]);
  const block = parseTemplateRows(JSON.stringify(copyTemplateRows(from, [row], new Set([row.key]))))!;
  const section = { id: "b", values: {}, extraRows: [] };
  const [anchor] = inlineRows(to, [section]);
  const inserted = pasteTemplateRows(to, [section], anchor, "before", block, ids())!;
  const [result] = inlineRows(to, inserted.sections);
  assert.equal(result.row.id, "to-row");
  assert.equal(result.values["to-parts"].primaryGroupIndex, 1);
  assert.deepEqual(result.values[valueKey("to-rule", "g")], link);
  assert.equal(result.values[valueKey("to-word", "g", "w")].text, "भू");
  assert.equal(renderCardSections(to, inserted.sections).text, renderCardSections(from, [{ ...section, values: row.values }]).text);
  block.rows[0].values["from-parts"].primaryGroupIndex = 2;
  assert.equal(parseTemplateRows(JSON.stringify(block)), null);
});

test("destination live links follow local answers while explicit copies keep one-time values", () => {
  const linked: BoardCardTemplate = { ...design, fieldLinks: [
    { from: "question", to: "answer", mode: "live" },
    { from: "question", to: "example", mode: "once" },
  ] };
  const anchor = inlineRows(linked, [target])[1];
  const block = copy(3);
  block.rows[0].values.example.pendingCopyFrom = "question";
  const result = pasteTemplateRows(linked, [target], anchor, "after", block, ids())!;
  const pasted = inlineRows(linked, result.sections)[2];
  assert.equal(pasted.values.answer.text, "Start");
  assert.deepEqual(pasted.values.example, source.values.example);
  assert.equal(pasted.values.sutram.href, link.href);
});

test("invalid input, incompatible blocks and stale anchors cannot partially overwrite a destination", () => {
  for (const value of ["", "null", "broken", "{}", '{"version":1,"rows":[{}]}']) assert.equal(parseTemplateRows(value), null);
  const bad = copy(3);
  bad.rows[0].values.sutram.href = "javascript:alert(1)";
  assert.equal(parseTemplateRows(JSON.stringify(bad)), null);
  const anchor = inlineRows(design, [target])[1];
  const before = structuredClone(target);
  const other = { ...design, rows: design.rows.slice(0, 2) };
  assert.equal(pasteTemplateRows(other, [target], anchor, "after", copy(1, 5), ids()), null);
  assert.equal(pasteTemplateRows(design, [target], { ...anchor, repeatId: "gone" }, "after", copy(3), ids()), null);
  assert.equal(pasteTemplateRows(design, [target], anchor, "after", copy(3), () => "middle"), null);
  assert.deepEqual(target, before);
});
