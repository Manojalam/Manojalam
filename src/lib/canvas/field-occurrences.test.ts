import assert from "node:assert/strict";
import test from "node:test";
import type { BoardCardTemplate, CardFieldValues, CardTemplateField } from "../types";
import { newHomeworkTemplate, normalizeCardTemplates, renderCardTemplate, repeatCardSectionRow, syncCardSectionLinks } from "./card-templates";
import { insertOccurrence, occurrenceIds, removeOccurrence, repeatRowValues, valueKey } from "./field-occurrences";
import { fieldEntries } from "./template-field-entries";

const field = (id: string, config: Partial<CardTemplateField> = {}): CardTemplateField =>
  ({ id, kind: "text", color: "#111111", label: id, ...config });
const word = field("word", { separator: ", ", prefix: "[ ", suffix: " ]", maxOccurrences: 3 });
const part = field("gloss", { rowRepeatMode: "structure", separator: " + " });
const group = field("pair", { kind: "multipart", separator: " / ", parts: [
  word, field("join", { kind: "constant", constantText: " — ", constantWhenFieldId: part.id }), part,
] });
const template = (...fields: CardTemplateField[]): BoardCardTemplate => ({
  ...newHomeworkTemplate("custom"), rows: [{ id: "step", indent: 0, fields }],
});
const target = (field: CardTemplateField, occurrenceId = "", groupId = "") => ({ field, occurrenceId, groupId });
const display = (values: CardFieldValues, ...fields: CardTemplateField[]) => renderCardTemplate(template(...fields), values).text;

test("spacing wraps lists as a whole and leaves repeated separators, brackets and punctuation intact", () => {
  const values = {
    word: { text: "इ", occurrenceIds: ["more"] }, [valueKey("word", "", "more")]: { text: "महे" },
    root: { text: "खाद्" }, gloss: { text: "अर्थः" },
  };
  const fixed = (text: string) => field(text, { kind: "constant", constantText: text });
  const fields = [field("root"), field("empty"), fixed("+"), word, fixed(","), field("gloss"), fixed("!")];
  assert.equal(display(values, ...fields), "खाद् + [ इ, महे ], अर्थः!");
  assert.equal(display(values, field("root"), fixed("["), { ...word, prefix: "", suffix: "", separator: "" }, fixed("]")), "खाद् [इमहे]");
  assert.equal(display({ ...values, root: { text: "खाद्\n" } }, field("root"), word), "खाद्\n[ इ, महे ]");
  assert.equal(display({ ...values, gloss: { text: "\u00a0अर्थः" } }, word, field("gloss")), "[ इ, महे ]\u00a0अर्थः");
});

test("multipart gaps are independent of group separators and support joined parts after save", () => {
  const pair = field("pair", { kind: "multipart", separator: "/", parts: [field("a"), field("b")] });
  const values = {
    pair: { text: "", occurrenceIds: ["two"] }, a: { text: "A" }, b: { text: "B" },
    [valueKey("a", "two")]: { text: "C" }, [valueKey("b", "two")]: { text: "D" }, end: { text: "E" },
  };
  const design = template(pair, field("end"));
  assert.equal(renderCardTemplate(design, values).text, "A B/C D E");
  pair.parts![0].spaceAfter = false;
  assert.equal(renderCardTemplate(design, values).text, "AB/CD E");
  pair.spaceAfter = false;
  const [saved] = normalizeCardTemplates(JSON.parse(JSON.stringify([design])));
  assert.equal(renderCardTemplate(saved, values).text, "AB/CDE");
});

test("insert after a chosen occurrence, remove the first or middle and never orphan punctuation", () => {
  let answers: CardFieldValues = { word: { text: "इ" } };
  answers = insertOccurrence(answers, target(word), "last");
  assert.equal(display(answers, word), "[ इ ]");
  answers[valueKey("word", "", "last")] = { text: "महे" };
  answers = insertOccurrence(answers, target(word), "middle");
  answers[valueKey("word", "", "middle")] = { text: "न" };
  assert.equal(display(answers, word), "[ इ, न, महे ]");
  assert.equal(insertOccurrence(answers, target(word), "extra"), answers);
  const firstRemoved = removeOccurrence(answers, target(word));
  assert.equal(display(firstRemoved, word), "[ न, महे ]");
  assert.equal(display(removeOccurrence(answers, target(word, "middle")), word), "[ इ, महे ]");
  const last = removeOccurrence(firstRemoved, target(word, "last"));
  assert.equal(display(last, word), "[ न ]");
  assert.equal(removeOccurrence(last, target(word)), last);
  assert.equal(display({}, word), "");
  assert.equal(display({}, { ...word, showWhenEmpty: true }), "[  ]");
  assert.equal(insertOccurrence({}, target({ ...word, repeatable: false }), "x").word, undefined);
});

test("copy a multipart set independently with part repeats and scoped conditional constants", () => {
  const values = {
    word: { text: "A", occurrenceIds: ["b"] }, [valueKey("word", "", "b")]: { text: "B" },
    gloss: { text: "one", occurrenceIds: ["two"] }, [valueKey("gloss", "", "two")]: { text: "two" },
  };
  const blank = insertOccurrence(values, target(group), "other");
  assert.equal(display(blank, group), "[ A, B ] — one + two");
  assert.equal(occurrenceIds(blank, "gloss", "other").length, 2);
  blank[valueKey("word", "other")] = { text: "C" };
  assert.equal(display(blank, group), "[ A, B ] — one + two / [ C ]");
  const copied = insertOccurrence(values, target({ ...group, copyOnFieldRepeat: true }), "set");
  copied[valueKey("word", "set", "b")].text = "D";
  assert.equal(display(copied, group), "[ A, B ] — one + two / [ A, D ] — one + two");
  const reordered = Object.fromEntries(Object.entries(copied).reverse());
  assert.equal(display(reordered, group), display(copied, group));
  const promoted = removeOccurrence(copied, target(group));
  assert.equal(display(promoted, group), "[ A, D ] — one + two");
  assert.equal(values[valueKey("word", "", "b")].text, "B");
});

test("prepend and insert around any group without redirecting links to the new first answer", () => {
  const pair = { ...group, copyOnFieldRepeat: true, maxOccurrences: 4 };
  const design = template(pair);
  design.rows.push({ id: "end", indent: 0, fields: [field("title")] });
  design.fieldLinks = [{ from: "word", to: "title", mode: "live" }];
  const original = { word: { text: "B" } };
  let answers = insertOccurrence(original, target(pair), "first", "before");
  answers[valueKey("word", "first")].text = "A";
  answers = insertOccurrence(answers, target(pair), "last", "after");
  answers[valueKey("word", "last")].text = "D";
  answers = insertOccurrence(answers, target(pair, "last"), "mid", "before");
  assert.equal(answers[valueKey("word", "mid")].text, "D");
  answers[valueKey("word", "mid")].text = "C";
  assert.equal(insertOccurrence(answers, target(pair), "extra", "before"), answers);
  assert.deepEqual(original, { word: { text: "B" } });
  const saved = syncCardSectionLinks(design, { id: "one", extraRows: [], values: JSON.parse(JSON.stringify(answers)) });
  assert.equal(saved.values.title.text, "B");
  assert.deepEqual(occurrenceIds(saved.values, "pair"), ["first", "", "mid", "last"]);
  const repeated = repeatRowValues([pair], saved.values);
  assert.equal(display(repeated, pair), "[ A ] / [ B ] / [ C ] / [ D ]");
  assert.deepEqual(occurrenceIds(repeatRowValues([{ ...pair, rowRepeatMode: "structure" }], answers), "pair"), ["first", "", "mid", "last"]);
  assert.equal(display(removeOccurrence(answers, target(pair, "first")), pair), "[ B ] / [ C ] / [ D ]");
  const promoted = removeOccurrence(answers, target(pair));
  assert.equal(promoted.word.text, "C");
  assert.equal(display(promoted, pair), "[ A ] / [ C ] / [ D ]");
});

test("a blank group before the original preserves slots and can take its place on deletion", () => {
  const fields = { ...group, parts: [word, field("rule", { kind: "sutra" })] };
  const values = { word: { text: "B" }, rule: { text: "rule", href: "https://example.org", sutraSlots: 3 } };
  const inserted = insertOccurrence(values, target(fields), "new", "before");
  assert.equal(inserted[valueKey("rule", "new")].sutraSlots, 3);
  assert.equal(inserted[valueKey("rule", "new")].href, undefined);
  assert.equal(inserted[valueKey("word", "new")], undefined);
  inserted[valueKey("word", "new")] = { text: "A" };
  const lastRemoved = removeOccurrence(inserted, target(fields));
  assert.equal(lastRemoved.word.text, "A");
  assert.equal(lastRemoved.pair.primaryGroupIndex, undefined);
  assert.equal(lastRemoved.pair.occurrenceIds, undefined);
  assert.equal(lastRemoved[valueKey("word", "new")], undefined);
  assert.equal(display(lastRemoved, fields), "[ A ]");
});

test("a repeated row inherits the source structure, with part-level copy, structure and fresh choices", () => {
  const data = { word: { text: "A" }, gloss: { text: "one", occurrenceIds: ["s"] }, [valueKey("gloss", "", "s")]: { text: "two" } };
  const values = insertOccurrence(data, target({ ...group, copyOnFieldRepeat: true }), "second");
  const t = template(group);
  const repeated = repeatCardSectionRow(t, { id: "a", values, extraRows: [] }, "step", "", "after", "r", true);
  const next = repeated.rowRepeats![0].values;
  assert.equal(display(next, group), "[ A ] / [ A ]");
  assert.deepEqual(occurrenceIds(next, "gloss", "second"), ["", "s"]);
  assert.equal(display(repeatRowValues([{ ...group, rowRepeatMode: "structure" }], values), group), "");
  assert.deepEqual(repeatRowValues([{ ...group, rowRepeatMode: "fresh" }], values), {});
  assert.deepEqual(repeatRowValues([{ ...word, copyOnRepeat: false }], values), {});
  const shortened = removeOccurrence(next, target(group, "second"));
  repeated.rowRepeats![0].values = shortened;
  const again = repeatCardSectionRow(t, repeated, "step", "r", "after", "r2", true);
  assert.equal(occurrenceIds(again.rowRepeats![1].values, "pair").length, 1);
  assert.equal(occurrenceIds(values, "pair").length, 2);
});

test("settings survive normalization and generated punctuation stays outside links and HTML", () => {
  const design = template({ ...group, repeatable: true, copyOnFieldRepeat: true, maxOccurrences: 5, prefix: "(", suffix: ")" });
  const normalized = normalizeCardTemplates([JSON.parse(JSON.stringify(design))])[0].rows[0].fields[0];
  assert.equal(normalized.copyOnFieldRepeat, true);
  assert.equal(normalized.parts?.[0].maxOccurrences, 3);
  assert.equal(normalized.parts?.[2].rowRepeatMode, "structure");
  const fields = [field("site", { kind: "link", prefix: "<b>", suffix: "</b>", separator: " & " })];
  const values = { site: { text: "X", href: "https://example.org/", occurrenceIds: ["y"] }, [valueKey("site", "", "y")]: { text: "Y" } };
  const output = renderCardTemplate(template(...fields), values);
  assert.equal(output.text, "<b>X & Y</b>");
  assert.ok(output.richText.includes("&lt;b&gt;"));
  assert.ok(!output.richText.includes("<b>"));
  assert.equal(fieldEntries(design.rows[0], { word: { text: "x" } }).map(entry => entry.value?.text ?? "").join(""), "([ x ])");
});

test("shared brackets wrap multiple linked sutras and disappear when the last is cleared", () => {
  const t = template(field("rules", { kind: "sutra", prefix: "[ ", suffix: " ]", separator: ", " }));
  const values = { rules: { text: "A | B", richText: '<a href="https://example.org/a">A</a> | <a href="https://example.org/b">B</a>' } };
  const output = renderCardTemplate(t, values);
  assert.equal(output.text, "[ A, B ]");
  assert.equal(output.richText.match(/<a /g)?.length, 2);
  assert.equal(renderCardTemplate(t, {}).text, "");
});
