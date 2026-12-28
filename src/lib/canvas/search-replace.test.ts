import assert from "node:assert/strict";
import test from "node:test";
import { parseHTML, DOMParser } from "linkedom";
import { replaceNodeSearch, replaceSearchText, searchTableCells } from "./search-replace";
import { cardTemplateNodeData, newHomeworkTemplate, renderCardSections } from "./card-templates";
import { TABLE_HEADER, TABLE_LABEL, cellSections, normalizeTable } from "./table";
import { boardSearchMatches, boardSearchText } from "./board-search";
const { document } = parseHTML("<html><body></body></html>");
class BrowserParser { parseFromString(value: string) { return new DOMParser().parseFromString(`<html><body>${value}</body></html>`, "text/html"); } }
Object.assign(globalThis, { document, DOMParser: BrowserParser, NodeFilter: { SHOW_TEXT: 4 } });

test("replaces the requested Sanskrit occurrence, supports deletion and literal replacement", () => {
  assert.equal(replaceSearchText("कृतिः कृतिः", "कृति", "प्रकृति", 1).value, "कृतिः प्रकृतिः");
  assert.equal(replaceSearchText("one ONE", "one", "").value, " ");
  assert.equal(replaceSearchText("one", "one", "$&").value, "$&");
});
test("rich replacement preserves marks, links and escapes HTML", () => {
  const result = replaceSearchText('<p><a href="https://example.com/word"><strong>wo</strong><em>rd</em></a> word</p>', "word", "<new>", 0, true);
  assert.equal(result.count, 1);
  assert.match(result.value, /<strong>&lt;new&gt;<\/strong>/);
  assert.match(result.value, /href="https:\/\/example.com\/word"/);
  assert.match(result.value, / word<\/p>/);
});
test("multiple replacements in one text node use original offsets", () => {
  assert.equal(replaceSearchText("<p>word word word</p>", "word", "longer word", undefined, true).value, "<p>longer word longer word longer word</p>");
});
test("whole word replacement preserves inline markup and separates paragraphs and line breaks", () => {
  const options = { wholeWord: true };
  const rich = '<p>इ<strong>ति</strong></p><p><a href="https://example.org">त<b>ि</b></a><br>ति</p><p>तिप्</p>';
  const edited = replaceSearchText(rich, "ति", "महि", 1, true, options);
  assert.equal(edited.count, 1);
  assert.equal(edited.total, 2);
  assert.equal(edited.value, rich.replace("<br>ति", "<br>महि"));
  const all = replaceSearchText(rich, "ति", "", undefined, true, options);
  assert.equal(all.count, 2);
  assert.match(all.value, /इ<strong>ति<\/strong>/);
  assert.match(all.value, /href="https:\/\/example.org"/);
  assert.match(all.value, /तिप्/);
});

test("switching filters reuses the same table without stale matches or changing other cells", () => {
  const data = { table: { columns: [{ id: "c", name: "Pit" }, { id: "d", name: "pit" }],
    rows: [{ id: "r", cells: ["Pit pitta pit", "pit"], richCells: { c: "<p>Pit pitta</p><p>p<i>it</i></p>" } }] } };
  const cells = [{ rowId: "r", columnId: "c" }];
  const options = { wholeWord: true, matchCase: true };
  assert.equal(searchTableCells(data, cells, "pit"), 3);
  assert.equal(searchTableCells(data, cells, "pit", options), 1);
  assert.equal(searchTableCells(data, cells, "pit", { wholeWord: true }), 2);
  assert.equal(searchTableCells(data, cells, "pit", { matchCase: true }), 2);
  const result = replaceNodeSearch(data, "pit", "X", undefined, cells, options);
  assert.equal(result.count, 1);
  assert.deepEqual(normalizeTable(result.patch.table).rows[0].cells, ["Pit pitta\nX", "pit"]);
  assert.equal(searchTableCells(data, cells, "pit"), 3);
});
test("table occurrence order handles merged headers and does not replace later cells", () => {
  const data = { table: { columns: [{ id: "a", name: "word" }, { id: "b", name: "word" }], rows: [{ id: "r", cells: ["word", "word"] }], merges: [{ rowIds: ["$table-header"], columnIds: ["a", "b"] }] } };
  const result = replaceNodeSearch(data, "word", "changed", 2);
  const table = result.patch.table as typeof data.table;
  assert.equal(result.count, 1);
  assert.deepEqual(table.rows[0].cells, ["changed", "word"]);
  assert.equal(data.table.rows[0].cells[0], "word", "does not mutate original data");
});
test("cell scope counts and replaces only the requested physical cells in rendered order", () => {
  const data = { table: {
    showRowLabels: true, labelHeader: "word",
    columns: [{ id: "a", name: "word" }, { id: "b", name: "word" }, { id: "c", name: "word" }],
    rows: [
      { id: "first", label: "word", cells: ["word", "word", "word"] },
      { id: "last", label: "word", cells: ["word", "word", "word"], richCells: { b: "<p><strong>wo</strong>rd</p>" } },
    ],
    merges: [{ rowIds: ["first", "last"], columnIds: ["a", "b"] }],
  } };
  const cells = [
    { rowId: "last", columnId: "b" }, { rowId: "last", columnId: "a" },
    { rowId: "first", columnId: "c" }, { rowId: "first", columnId: "b" },
    { rowId: "first", columnId: "a" }, { rowId: "first", columnId: "a" },
  ];
  assert.equal(searchTableCells(data, cells, "word"), 5);
  assert.equal(searchTableCells(data, cells, "wordword"), 0, "separate cells never form a single match");
  assert.equal(searchTableCells(data, undefined, "word"), 12, "whole table includes labels and headers");
  assert.equal(searchTableCells(data, cells, "word"), 5, "switching scopes rebuilds the search runs");
  const one = replaceNodeSearch(data, "word", "changed", 3, cells);
  const table = normalizeTable(one.patch.table);
  assert.equal(one.count, 1);
  assert.deepEqual(table.rows[0].cells, ["word", "word", "word"]);
  assert.deepEqual(table.rows[1].cells, ["word", "changed", "word"]);
  assert.match(table.rows[1].richCells!.b, /<strong>changed<\/strong>/);
  assert.equal(searchTableCells(one.patch, cells, "word"), 4);
  const all = replaceNodeSearch(data, "word", "changed", undefined, cells);
  assert.equal(all.count, 5);
  const changed = normalizeTable(all.patch.table);
  assert.deepEqual(changed.rows[0].cells, ["changed", "changed", "changed"]);
  assert.deepEqual(changed.rows[1].cells, ["changed", "changed", "word"]);
  assert.equal(changed.labelHeader, "word");
  assert.equal(changed.rows[0].label, "word");
  assert.equal(changed.columns[0].name, "word");
  assert.equal(searchTableCells(data, cells, "word"), 5, "read-only view and input were not mutated");
});

test("header and label scopes stay isolated and missing selections never expand to the whole table", () => {
  const data = { table: { showRowLabels: true, labelHeader: "कृति", columns: [{ id: "c", name: "कृति" }],
    rows: [{ id: "r", label: "कृति", cells: ["कृति"] }] } };
  const cells = [{ rowId: TABLE_HEADER, columnId: "c" }, { rowId: "r", columnId: TABLE_LABEL }];
  assert.equal(searchTableCells(data, cells, "कृति"), 2);
  const edited = normalizeTable(replaceNodeSearch(data, "कृति", "प्रकृति", undefined, cells).patch.table);
  assert.equal(edited.columns[0].name, "प्रकृति");
  assert.equal(edited.rows[0].label, "प्रकृति");
  assert.equal(edited.labelHeader, "कृति");
  assert.equal(edited.rows[0].cells[0], "कृति");
  for (const missing of [[], [{ rowId: "removed", columnId: "c" }]]) {
    assert.equal(searchTableCells(data, missing, "कृति"), 0);
    assert.equal(replaceNodeSearch(data, "कृति", "x", undefined, missing).count, 0);
  }
  assert.equal(replaceNodeSearch({ text: "कृति" }, "कृति", "x", undefined, cells).count, 0);
});

test("cached table counts agree with Replace all for Devanagari, combining marks and whitespace", () => {
  const text = "कृतिः   प्रकृतिः\nकृतिः s\u0301āstra\t\tTEXT ŚĀSTRA  text क़ क़ aaaa";
  const data = { table: { columns: [{ id: "c", name: "कृतिः" }], rows: [{ id: "r", cells: [text] }] } };
  const cells = [{ rowId: "r", columnId: "c" }];
  for (const [query, expected] of [["कृति", 3], ["कृतिः प्रकृतिः", 1], [" śāstra text ", 2], ["क़", 2], ["aa", 2], ["  ", 0]] as const) {
    const count = searchTableCells(data, cells, query);
    assert.equal(count, expected);
    assert.equal(replaceNodeSearch(data, query, "x", undefined, cells).count, count);
  }
});

test("selected template content is searched before its notes and remains independent of its neighbor", () => {
  const template = newHomeworkTemplate("cells");
  const card = { template, independent: true as const, sections: [{ id: "one", values: { question: { text: "needle" } }, extraRows: [] }] };
  const data = { table: { columns: [{ id: "a", name: "" }, { id: "b", name: "" }],
    rows: [{ id: "row", cells: ["needle", "needle"], templates: { a: card, b: card } }] } };
  const scope = [{ rowId: "row", columnId: "b" }];
  assert.equal(searchTableCells(data, scope, "needle"), 2);
  const first = replaceNodeSearch(data, "needle", "answer", 0, scope);
  const table = normalizeTable(first.patch.table);
  assert.equal(cellSections(table, "b", "row")[0].values.question.text, "answer");
  assert.equal(cellSections(table, "a", "row")[0].values.question.text, "needle");
  assert.deepEqual(table.rows[0].cells, ["needle", "needle"]);
  const second = replaceNodeSearch(data, "needle", "note", 1, scope);
  assert.deepEqual(normalizeTable(second.patch.table).rows[0].cells, ["needle", "note"]);
  assert.equal(searchTableCells(first.patch, scope, "needle"), 1);
});
test("plain text aliases and rich-text caches remain synchronized", () => {
  const result = replaceNodeSearch({ text: "word word", label: "word word" }, "word", "new", 1);
  assert.deepEqual(result.patch, { text: "word new", label: "word new" });
  assert.equal(result.count, 1);
  assert.equal(replaceNodeSearch({ text: "word", richText: "<p><b>word</b></p>" }, "word", "new").patch.text, "new");
  assert.equal(replaceNodeSearch({ text: "word", richText: "<p><b>word</b></p>" }, "word", "<new>").patch.text, "<new>");
  assert.deepEqual(replaceNodeSearch({ richText: "<p>word</p>" }, "word", "new").patch, { text: "new", richText: "<p>new</p>" });
});
test("literal replacement remains searchable in table content", () => {
  assert.equal(boardSearchMatches(boardSearchText({ table: { columns: [{ name: '<new>' }], rows: [] } }), '<new>'), true);
});
test("table template replacement persists authored field values", () => {
  const template = newHomeworkTemplate('homework');
  const card = { template, independent: true as const, sections: [{ id: 'first', values: { question: { text: 'needle' } }, extraRows: [] }] };
  const data = { table: { columns: [{ id: 'c', name: 'Heading' }], rows: [{ id: 'r', cells: [''], templates: { c: card } }] } };
  const result = replaceNodeSearch(data, 'needle', 'changed');
  assert.equal(result.count, 1);
  const table = result.patch.table as typeof data.table;
  assert.match(renderCardSections(template, table.rows[0].templates.c.sections).text, /changed/);
  assert.equal(card.sections[0].values.question.text, 'needle');
});

test("replacing terms in previously authored text and template values keeps them independent", () => {
  const template = newHomeworkTemplate("cards");
  const data = { ...cardTemplateNodeData(template, { question: { text: "needle" } }), templateExtraText: "needle", templateExtraRichText: "<p>needle</p>" };
  const result = replaceNodeSearch(data, "needle", "answer");
  assert.equal(result.count, 2);
  assert.equal(result.patch.templateExtraText, "answer");
  assert.equal((result.patch as typeof data).cardSections[0].values.question.text, "answer");
  assert.equal(data.cardSections[0].values.question.text, "needle");
});

test("search includes template values in headers, labels and named fields", () => {
  const template = newHomeworkTemplate("cards");
  const card = { template, independent: true as const, sections: [{ id: "first", values: { question: { text: "needle" } }, extraRows: [] }] };
  const data = { fieldTemplates: { rule: card } };
  assert.ok(boardSearchMatches(boardSearchText(data), "needle"));
  const result = replaceNodeSearch(data, "needle", "answer");
  assert.equal((result.patch as typeof data).fieldTemplates.rule.sections[0].values.question.text, "answer");
  assert.equal(data.fieldTemplates.rule.sections[0].values.question.text, "needle");
  const table = { showRowLabels: true, columns: [{ id: "c", name: "Heading" }], rows: [{ id: "r", cells: [""], templates: { [TABLE_LABEL]: card } }], headerTemplates: { c: card } };
  const tableResult = replaceNodeSearch({ table }, "needle", "answer");
  const updated = normalizeTable(tableResult.patch.table);
  assert.equal(tableResult.count, 2);
  assert.equal(cellSections(updated, TABLE_LABEL, "r")[0].values.question.text, "answer");
  assert.equal(cellSections(updated, "c", TABLE_HEADER)[0].values.question.text, "answer");
});
