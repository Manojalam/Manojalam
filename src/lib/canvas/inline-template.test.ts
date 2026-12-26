import assert from "node:assert/strict";
import test from "node:test";
import { parseHTML } from "linkedom";
import type { BoardCardTemplate, CardSection, CardTemplateField } from "../types";
import { cardSections, cardTemplateNodeData, extraRowFieldId, newHomeworkTemplate, normalizeCardTemplates, renderCardSections } from "./card-templates";
import { readFieldTemplates } from "./field-templates";
import { valueKey } from "./field-occurrences";
import { changeField, changeInlineRows, copyInlineRow, entryFocus, InlineRepeatHistory, inlineRows, moveField, moveInlineRows, removeInlineRow, rowFocus, rowMoveOptions } from "./inline-template";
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

test("starting another section skips linked headings and edits the new section only", () => {
  const blank = { id: "b", values: {}, extraRows: ["", "test"] };
  const rows = inlineRows(template, [section, blank]);
  const first = entryFocus(rows, '["b","",""]');
  assert.deepEqual(first, { key: rows[4].key, fieldId: "base" });
  assert.deepEqual(entryFocus(rows, '["b","","summary"]'), first);
  assert.deepEqual(entryFocus(rows, '["b","","ending"]'), { key: rows[4].key, fieldId: "ending" });
  assert.deepEqual(entryFocus(rows, JSON.stringify(["b", "", extraRowFieldId(1)])),
    { key: "", sectionId: "b", extraIndex: 1 });
  assert.deepEqual(entryFocus(rows.slice(0, 3), '["b","",""]'), { key: "", sectionId: "b" });
  const edited = changeField(blank, rows[4], "base", { text: "पठ्" });
  assert.equal(renderCardSections(template, [section, edited]).text, "खाद् + महे\n\nपठ्\ntest");
});

test("back from a sūtra skips brackets and linked fields and respects the current repeat", () => {
  const design: BoardCardTemplate = { ...template, rows: [
    { id: "step", indent: 0, fields: [
      field("result"), field("ending"), field("summary"),
      field("open", { kind: "constant", constantText: "[" }),
      field("sutra", { kind: "sutra" }),
    ] },
    { id: "reference", indent: 0, fields: [field("source", { kind: "sutra" })] },
  ] };
  const rows = inlineRows(design, [{ ...section, rowRepeats: [{ id: "again", rowId: "step", values: {} }] }]);
  assert.deepEqual(moveField(rows, rows[1], "sutra", "back"), { key: rows[1].key, fieldId: "ending" });
  assert.deepEqual(moveField(rows, rows[2], "source", "back"), { key: rows[1].key, fieldId: "sutra" });
});

test("row repeat undo and redo restore the original last field and the copy's first field", () => {
  const repeats = new InlineRepeatHistory();
  const source = { key: "row", fieldId: "ending" };
  const copy = { key: "copy", fieldId: "base" };
  const before = { history: ["earlier edit"], historyIndex: 0 };
  let current = { history: [...before.history, "typed answer"], historyIndex: 1 };
  const state = () => ({
    ...current,
    undo: () => { current = { history: [...current.history, "row repeated"], historyIndex: 1 }; },
    undoRestoredStep: () => { current = { ...current, historyIndex: 1 }; },
    redo: () => { current = { ...current, historyIndex: 2 }; },
  });
  repeats.record(before, current, source, copy);
  assert.equal(repeats.restore("undo", "unrelated", state), undefined);
  assert.equal(repeats.restore("redo", source.key, state), undefined);
  assert.deepEqual(repeats.restore("undo", copy.key, state), source);
  assert.equal(current.history[current.historyIndex], "typed answer");
  assert.equal(repeats.restore("undo", source.key, state), undefined);
  assert.deepEqual(repeats.restore("redo", source.key, state), copy);
  assert.equal(current.history[current.historyIndex], "row repeated");
  assert.deepEqual(repeats.restore("undo", copy.key, state), source);
  assert.equal(current.history.length, 3);
  assert.deepEqual(repeats.restore("redo", source.key, state), copy);
  repeats.clear(); // Native input now owns Undo, even before the debounced save.
  assert.equal(repeats.restore("undo", copy.key, state), undefined);
});

test("row repeats cannot undo rejected writes, a different history branch or an external history step", () => {
  const repeats = new InlineRepeatHistory();
  const before = { history: [], historyIndex: -1 };
  const after = { history: ["answer"], historyIndex: 0 };
  const source = { key: "row" }, copy = { key: "copy" };
  const unexpected = () => assert.fail("unrelated board history must be left alone");
  const actions = { undo: unexpected, undoRestoredStep: unexpected, redo: unexpected };
  repeats.record(after, after, source, copy);
  assert.equal(repeats.restore("undo", copy.key, () => ({ ...after, ...actions })), undefined);
  repeats.record(before, after, source, copy);
  assert.equal(repeats.restore("undo", copy.key, () => ({ ...after, ...actions, history: [...after.history] })), undefined);
  assert.equal(repeats.restore("undo", copy.key, () => ({ ...after, ...actions, historyIndex: 1 })), undefined);
});

test("consecutive repeats can step back to the original row without undoing anything earlier", () => {
  const repeats = new InlineRepeatHistory();
  const original = { key: "first" }, one = { key: "one" }, two = { key: "two" };
  const first = { history: ["earlier", "first"], historyIndex: 1 };
  let current = { history: [...first.history, "one"], historyIndex: 2 };
  repeats.record({ history: ["earlier"], historyIndex: 0 }, first, original, one);
  repeats.record(first, current, one, two);
  const state = () => ({
    ...current,
    undo: () => { current = { history: [...current.history, "two"], historyIndex: 2 }; },
    undoRestoredStep: () => { current = { ...current, historyIndex: current.historyIndex - 1 }; },
    redo: () => { current = { ...current, historyIndex: current.historyIndex + 1 }; },
  });
  assert.deepEqual(repeats.restore("undo", two.key, state), one);
  assert.deepEqual(repeats.restore("undo", one.key, state), original);
  assert.equal(repeats.restore("undo", original.key, state), undefined);
  assert.equal(current.historyIndex, 1);
  assert.deepEqual(repeats.restore("redo", original.key, state), one);
  assert.deepEqual(repeats.restore("redo", one.key, state), two);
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

test("vertical navigation follows visible rows through repeats and skips linked headings at section boundaries", () => {
  const repeated = copyInlineRow(template, section, inlineRows(template, [section])[1], "copy");
  const rows = inlineRows(template, [repeated, { ...section, id: "b" }]);
  const [, first, copy, last, , second] = rows;
  assert.equal(moveField(rows, first, "ending", "up"), undefined);
  assert.deepEqual(moveField(rows, first, "ending", "down"), rowFocus(copy, copy.inputs[1]));
  assert.deepEqual(moveField(rows, copy, "ending", "down"), rowFocus(last));
  assert.deepEqual(moveField(rows, last, "result", "down"), rowFocus(second));
  assert.deepEqual(moveField(rows, second, "base", "up"), rowFocus(last));
  assert.equal(moveField(rows, rows.at(-1)!, "result", "down"), undefined);
});

test("vertical moves match editable fields by label and kind across separately defined rows", () => {
  const design: BoardCardTemplate = { ...template, rows: [
    { id: "one", indent: 0, fields: [field("base"), field("ending", { label: "Pratyaya" })] },
    { id: "two", indent: 0, fields: [
      field("root"), field("lookup", { kind: "sutra", label: "Pratyaya" }),
      field("summary", { label: "Pratyaya" }), // Live destination, never editable.
      field("suffix", { label: "  PRATYAYA  " }),
    ] },
  ] };
  const rows = inlineRows(design, [section]);
  const [one, two] = rows;
  assert.deepEqual(moveField(rows, one, "ending", "down"), { key: two.key, fieldId: "suffix" });
  assert.deepEqual(moveField(rows, two, "suffix", "up"), { key: one.key, fieldId: "ending" });
  assert.deepEqual(moveField(rows, one, "ending", "nextMatch"), { key: two.key, fieldId: "suffix" });
  assert.deepEqual(moveField(rows, two, "suffix", "previousMatch"), { key: one.key, fieldId: "ending" });
  assert.deepEqual(moveField(rows, one, "ending", "nextDefined"), rowFocus(two));
  assert.deepEqual(moveField(rows, two, "lookup", "up"), rowFocus(one));
  assert.equal(moveField(rows, two, "lookup", "previousMatch"), undefined);
});

test("same-field navigation skips unrelated inputs and linked headings, then stops at either edge", () => {
  const repeated = copyInlineRow(template, section, inlineRows(template, [section])[1], "copy");
  const rows = inlineRows(template, [repeated, { ...section, id: "b" }]);
  const [, first, copy, , , second] = rows;
  assert.equal(moveField(rows, first, "ending", "previousMatch"), undefined);
  assert.deepEqual(moveField(rows, first, "ending", "nextMatch"), { key: copy.key, fieldId: "ending" });
  assert.deepEqual(moveField(rows, copy, "ending", "nextMatch"), { key: second.key, fieldId: "ending" });
  assert.deepEqual(moveField(rows, second, "ending", "previousMatch"), { key: copy.key, fieldId: "ending" });
  assert.equal(moveField(rows, second, "ending", "nextMatch"), undefined);
  assert.equal(moveField(rows, first, "unknown", "nextMatch"), undefined);
});

test("vertical moves preserve repeated parts by identity, then position, even with independent groups", () => {
  const groups = (...ids: string[]) => ({ parts: { text: "", occurrenceIds: ids } });
  const rows = inlineRows(template, [{ ...section, values: groups("a", "shared"), rowRepeats: [
    { rowId: "step", id: "copy", values: groups("b", "c", "shared") },
    { rowId: "step", id: "single", values: {} },
  ] }]);
  const [, first, copy, single] = rows;
  const ending = (id: string) => valueKey("ending", id);
  assert.deepEqual(moveField(rows, first, ending("shared"), "down"), { key: copy.key, fieldId: ending("shared") });
  assert.deepEqual(moveField(rows, first, ending("a"), "down"), { key: copy.key, fieldId: ending("b") });
  assert.deepEqual(moveField(rows, copy, ending("b"), "up"), { key: first.key, fieldId: ending("a") });
  assert.deepEqual(moveField(rows, copy, ending("c"), "down"), { key: single.key, fieldId: "ending" });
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

test("bulk deletion hides originals, removes only selected repeats and refreshes links in their own sections", () => {
  const sections: CardSection[] = [
    { ...section, values: { ...section.values, result: { text: "फलम्" }, summary: { text: "फलम्" } },
      extraRows: ["Note"], rowRepeats: [{ rowId: "step", id: "copy", values: {} }] },
    { ...section, id: "b", deletedRowIds: ["heading"], rowRepeats: [{ rowId: "step", id: "copy", values: {} }] },
    { ...section, id: "c" },
  ];
  const original = structuredClone(sections);
  const rows = inlineRows(template, sections);
  const selected = new Set([rows[2].key, rows[3].key, rows[4].key, "stale"]);
  const changed = changeInlineRows(template, sections, selected, "delete", () => assert.fail());
  assert.deepEqual(changed[0].deletedRowIds, ["final"]);
  assert.deepEqual(changed[0].rowRepeats, []);
  assert.equal(changed[0].values.summary.text, "");
  assert.deepEqual(changed[0].extraRows, ["Note"]);
  assert.deepEqual(changed[1].deletedRowIds, ["heading", "step"]);
  assert.equal(changed[1].rowRepeats, sections[1].rowRepeats);
  assert.equal(changed[2], sections[2]);
  assert.deepEqual(inlineRows(template, changed).map(row => row.key), rows.filter(row => !selected.has(row.key)).map(row => row.key));
  assert.deepEqual(sections, original);
  assert.equal(changeInlineRows(template, changed, selected, "duplicate", () => assert.fail()), changed);
  assert.equal(changeInlineRows(template, changed, new Set(), "delete", () => assert.fail()), changed);
});

test("deleting every visible row keeps the section and original answers available for restore", () => {
  const sections = [copyInlineRow(template, section, inlineRows(template, [section])[1], "copy")];
  const keys = new Set(inlineRows(template, sections).map(row => row.key));
  const next = changeInlineRows(template, sections, keys, "delete", () => assert.fail());
  assert.equal(next.length, 1);
  assert.deepEqual(inlineRows(template, next), []);
  assert.equal(next[0].values.base.text, "खाद्");
  assert.equal(renderCardSections(template, next).text, "");
  assert.equal(renderCardSections(template, [{ ...next[0], deletedRowIds: undefined }]).text, "खाद् + महे");
});

test("duplicate inserts each block in display order, keeping the live draft, links and field repeat settings", () => {
  const sections: CardSection[] = [
    { ...section, rowRepeats: [
      { rowId: "step", position: "before", id: "first", values: { base: { text: "A" } } },
      { rowId: "step", id: "middle", values: { base: { text: "B" } } },
      { rowId: "step", id: "last", values: { base: { text: "C" } } },
    ] },
    { ...section, id: "b", values: { result: { text: "फलम्" } } },
  ];
  const rows = inlineRows(template, sections);
  const selected = new Set([rows[6].key, rows[3].key, rows[2].key, rows[1].key]);
  const draft = [changeField(sections[0], rows[2], "base", { text: "खाद्", richText: "<b>खाद्</b>" }), sections[1]];
  let serial = 0;
  const changed = changeInlineRows(template, draft, selected, "duplicate", () => "new" + ++serial);
  const result = inlineRows(template, changed);
  assert.deepEqual(result.map(row => row.repeatId), ["", "first", "", "middle", "new1", "new2", "new3", "last", "", "", "new4", "", ""]);
  assert.deepEqual(result.slice(4, 7).map(row => row.values.base.text), ["A", "खाद्", "B"]);
  assert.equal(result[5].values.ending, undefined);
  assert.deepEqual(result[5].values.base, draft[0].values.base);
  assert.notEqual(result[5].values.base, draft[0].values.base);
  assert.equal(result[10].values.summary.text, "फलम्");
  assert.equal(draft[0].rowRepeats?.length, 3);
});

test("bulk copies preserve hand-edited paragraphs in the same order as their structured answers", () => {
  const previous = globalThis.DOMParser;
  const parse = (html: string) => parseHTML(`<html><body>${html}</body></html>`).document;
  globalThis.DOMParser = class { parseFromString(html: string) { return parse(html); } } as unknown as typeof DOMParser;
  try {
    const design = { ...template, rows: [template.rows[2]], fieldLinks: undefined };
    const input: CardSection = { id: "a", values: { result: { text: "A" } }, extraRows: ["Note"],
      rowRepeats: [{ id: "second", rowId: "final", newLine: true, values: { result: { text: "B" } } }] };
    const baseline = renderCardSections(design, [input]).richText;
    input.editedText = { baseline, html: baseline.replace(">A</span>", "><em>A</em></span>!").replace(">B</span>", ">B</span>?") };
    const keys = new Set(inlineRows(design, [input]).map(row => row.key));
    let serial = 0;
    const changed = changeInlineRows(design, [input], keys, "duplicate", () => "copy" + ++serial);
    const body = parse(renderCardSections(design, changed).richText).body;
    assert.deepEqual([...body.querySelectorAll("p")].map(p => p.textContent), ["A!", "B?", "A!", "B?", "Note"]);
    assert.equal(body.querySelectorAll("em").length, 2);
    assert.deepEqual([...body.querySelectorAll("[data-field-instance]")].map(el =>
      JSON.parse(el.getAttribute("data-field-instance")!)[1]), ["", "second", "copy1", "copy2", ""]);
  } finally {
    if (previous) globalThis.DOMParser = previous;
    else delete (globalThis as { DOMParser?: typeof DOMParser }).DOMParser;
  }
});

test("moving a range across definitions preserves identities, links, local values and navigation after reload", () => {
  const own = { ...section, values: { ...section.values, result: { text: "फलम्" } },
    rowRepeats: [{ id: "one", rowId: "step", newLine: true, values: { base: { text: "द्वितीयम्" } } }] };
  const other = { ...section, id: "other" };
  const start = [own, other];
  const rows = inlineRows(template, start);
  const keys = new Set([rows[2].key, rows[1].key]);
  const moved = moveInlineRows(template, start, keys, "later");
  assert.equal(moved[1], other);
  assert.equal(moved[0].values, own.values);
  assert.equal(moved[0].rowRepeats, own.rowRepeats);
  assert.equal(moveInlineRows(template, moved, keys, "later"), moved);
  const loaded = cardSections(JSON.parse(JSON.stringify(cardTemplateNodeData(template, {}, [], moved))));
  const after = inlineRows(template, loaded);
  assert.deepEqual(after.map(row => row.key), [0, 3, 1, 2, 4, 5, 6].map(i => rows[i].key));
  assert.deepEqual(moveField(after, after[1], "result", "nextDefined"), rowFocus(after[2]));
  assert.equal(renderCardSections(template, [loaded[0]]).text, "फलम्\nफलम्\nखाद् + महे\nद्वितीयम्");
  const edited = changeField(loaded[0], after[1], "result", { text: "नवम्" });
  assert.equal(inlineRows(template, [edited])[0].values.summary.text, "नवम्");
  assert.deepEqual(moveInlineRows(template, moved, keys, "earlier"), start);
  assert.equal(moveInlineRows(template, start, new Set([rows[3].key, rows[4].key]), "earlier"), start);
  assert.equal(moveInlineRows(template, start, new Set(["missing"]), "later"), start);
});

test("separate selected runs move in display order and stay independent through repeat, delete and restore", () => {
  const input = { ...section, rowRepeats: ["a", "b", "c"].map(id =>
    ({ id, rowId: "step", newLine: true, values: { base: { text: id } } })) };
  const rows = inlineRows(template, [input]);
  const keys = new Set([rows[4].key, rows[2].key]);
  const [moved] = moveInlineRows(template, [input], keys, "earlier");
  const ids = (s: CardSection) => inlineRows(template, [s]).map(row => row.repeatId || row.row.id);
  assert.deepEqual(ids(moved), ["heading", "a", "step", "c", "b", "final"]);
  const copy = copyInlineRow(template, moved, rows[4], "copy");
  assert.deepEqual(ids(copy), ["heading", "a", "step", "c", "copy", "b", "final"]);
  const removed = removeInlineRow(copy, rows[1]);
  assert.deepEqual(ids(removed), ["heading", "a", "c", "copy", "b", "final"]);
  assert.deepEqual(ids({ ...removed, deletedRowIds: undefined }), ids(copy));
  assert.deepEqual(ids({ ...input, rowOrder: ["ghost", "a", "a", "step"] }), ["heading", "a", "step", "b", "c", "final"]);
  assert.equal(rowMoveOptions(rows, new Set([rows[0].key, rows[4].key])).earlier, false);
});

test("a reordered hand-edited section keeps formatting, free text and notes", () => {
  const previous = globalThis.DOMParser;
  const parse = (html: string) => parseHTML(`<html><body>${html}</body></html>`).document;
  globalThis.DOMParser = class { parseFromString(html: string) { return parse(html); } } as unknown as typeof DOMParser;
  try {
    const design = { ...template, rows: [template.rows[2]], fieldLinks: undefined };
    const input: CardSection = { id: "a", values: { result: { text: "A" } }, extraRows: ["Note"],
      rowRepeats: [{ id: "second", rowId: "final", newLine: true, values: { result: { text: "B" } } }] };
    const baseline = renderCardSections(design, [input]).richText;
    input.editedText = { baseline, html: baseline.replace(">A</span></p>", "><em>A</em></span>!</p><p>Aside</p>").replace(">B</span>", ">B</span>?") };
    const key = inlineRows(design, [input])[1].key;
    const moved = moveInlineRows(design, [input], new Set([key]), "earlier");
    const body = parse(renderCardSections(design, moved).richText).body;
    assert.deepEqual([...body.querySelectorAll("p")].map(p => p.textContent), ["B?", "Aside", "A!", "Note"]);
    assert.equal(body.querySelector("em")?.textContent, "A");
    const captured = { ...moved[0], editedText: {
      html: body.innerHTML, baseline: renderCardSections(design, [{ ...moved[0], editedText: undefined }]).richText,
    } };
    const restored = moveInlineRows(design, [captured], new Set([key]), "later");
    const back = parse(renderCardSections(design, restored).richText).body;
    assert.deepEqual([...back.querySelectorAll("p")].map(p => p.textContent), ["A!", "Aside", "B?", "Note"]);
  } finally {
    if (previous) globalThis.DOMParser = previous;
    else delete (globalThis as { DOMParser?: typeof DOMParser }).DOMParser;
  }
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
