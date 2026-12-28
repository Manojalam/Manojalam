import assert from "node:assert/strict";
import test from "node:test";
import { DOMParser, parseHTML } from "linkedom";
import { cardSections, cardTemplateNodeData, newHomeworkTemplate } from "./card-templates";
import { searchNodeLinks } from "./link-search";
import { searchLinkHtml } from "./link-search-html";
import { createTable, type CanvasTable } from "./table";

const { document } = parseHTML("<html><body></body></html>");
class BrowserParser {
  parseFromString(html: string) { return new DOMParser().parseFromString(`<html><body>${html}</body></html>`, "text/html"); }
}
Object.assign(globalThis, { document, DOMParser: BrowserParser, NodeFilter: { SHOW_TEXT: 4 } });
const body = (html: string) => new BrowserParser().parseFromString(html).body;
const rule = (n: number) => "https://ashtadhyayi.com/sutraani/1/3/" + n;
const replacement = { label: "हलन्त्यम् १.३.३", href: rule(3) };
const removeSutra = { removeSutra: true } as const;
const reference = (n: number, label: string) => `<a href="${rule(n)}">${label}</a>`;

test("linking unlinked words spans marks without changing adjacent links, paragraphs or field boundaries", () => {
  const html = '<p><strong>Before वार्ति</strong><em>कम् after</em> <a href="/old">वार्तिकम्</a> वार्तिकम्</p>'
    + '<p>वार्ति</p><p>कम्</p><span data-field-instance="x">वार्ति</span><span data-field-instance="y">कम्</span>';
  const result = searchLinkHtml(html, "link", "वार्तिकम्", { href: rule(1) });
  assert.deepEqual(result.matches, ["वार्तिकम्", "वार्तिकम्"]);
  assert.equal(result.count, 2);
  const root = body(result.html);
  assert.equal(root.textContent, body(html).textContent);
  assert.deepEqual([...root.querySelectorAll("a")].map(a => a.getAttribute("href")), [rule(1), "/old", rule(1)]);
  assert.equal(root.querySelector("a strong")?.textContent, "वार्ति");
  assert.equal(root.querySelector("a em")?.textContent, "कम्");
  assert.equal(searchLinkHtml(result.html, "link", "वार्तिकम्").matches.length, 0);
});

test("make text a link filters whole words and case before counting and selecting a match", () => {
  const richText = '<p>path Pathway <strong>Pa</strong><em>th</em>, Path <a href="/old">Path</a></p>';
  const node = { id: "n", type: "text", position: { x: 0, y: 0 }, data: { richText } };
  const search = { mode: "link", query: "Path", options: { wholeWord: true, matchCase: true } } as const;
  assert.deepEqual(searchNodeLinks(node, [], { ...search, options: undefined }).matches, ["path", "Path", "Path", "Path"]);
  assert.deepEqual(searchNodeLinks(node, [], search).matches, ["Path", "Path"]);
  const result = searchNodeLinks(node, [], search, { href: rule(1) }, 0);
  assert.equal(result.count, 1);
  const root = body(String(result.patch.richText));
  assert.equal(root.textContent, body(richText).textContent);
  assert.equal(root.querySelector("a strong")?.textContent, "Pa");
  assert.equal(root.querySelector("a em")?.textContent, "th");
  assert.deepEqual([...root.querySelectorAll("a")].map(a => a.getAttribute("href")), [rule(1), "/old"]);
});

test("make text a link respects Devanagari suffixes across inline marks", () => {
  const richText = "<p>कृति<strong>ः</strong> [कृति] प्रकृति</p>";
  const node = { id: "n", type: "text", position: { x: 0, y: 0 }, data: { richText } };
  const result = searchNodeLinks(node, [], { mode: "link", query: "कृति", options: { wholeWord: true } }, { href: rule(1) });
  assert.deepEqual(result.matches, ["कृति"]);
  assert.equal(result.count, 1);
  const root = body(String(result.patch.richText));
  assert.equal(root.querySelector("a")?.previousSibling?.textContent, " [");
  assert.equal(root.textContent, body(richText).textContent);
});

test("destination changes normalize the host but match path case and query exactly, retaining labels", () => {
  const html = '<a href="https://example.org/Page?q=1"><em>वचनम्</em></a><a href="https://example.org/page?q=1">B</a>'
    + '<a href="https://example.org/Page?q=10">C</a>';
  const result = searchLinkHtml(html, "url", "EXAMPLE.org/Page?q=1", { href: "/revised" });
  assert.deepEqual(result.matches, ["वचनम्"]);
  assert.equal(result.count, 1);
  assert.equal(body(result.html).querySelector('a[href="/revised"] em')?.textContent, "वचनम्");
});

test("unsafe destinations cannot change links or add markup, and new labels are literal text", () => {
  const html = `<a href="${rule(1)}">old</a> old`;
  for (const mode of ["url", "link", "sutra"] as const) {
    const result = searchLinkHtml(html, mode, mode === "link" ? "old" : rule(1), { href: "javascript:alert(1)", label: "new" });
    assert.deepEqual(result, { html, matches: ["old"], count: 0 });
  }
  const result = searchLinkHtml(html, "sutra", "old", { ...replacement, label: "<b>literal</b>" });
  assert.equal(body(result.html).querySelector("a")?.textContent, "<b>literal</b>");
});

test("sūtra search accepts Devanagari, ASCII, text and URLs, without confusing 1.3.1 with 1.3.10", () => {
  const label = "भूवादयो धातवः १.३.१";
  const html = `<a href="${rule(1)}">${label}</a>, <a href="${rule(10)}">१.३.१०</a><a href="/other">${label}</a>`;
  for (const query of ["१.३.१", "1.3.1", "भूवादयो", rule(1)]) {
    assert.deepEqual(searchLinkHtml(html, "sutra", query), { html, matches: [label], count: 0 });
  }
});

test("replacing the middle sūtra keeps custom glosses unless explicitly updated and preserves notes", () => {
  const html = `<a href="${rule(1)}">A</a>, <a href="${rule(2)}"><b>B</b></a> — <span data-sutra-meaning="true">mine</span>`
    + ` (note), <a href="${rule(1)}">C</a> — <span data-sutra-meaning="true">other</span>`;
  const result = searchLinkHtml(html, "sutra", "1.3.2", replacement);
  const root = body(result.html);
  assert.equal(root.querySelector(`a[href="${rule(3)}"] b`)?.textContent, replacement.label);
  assert.equal(root.textContent, `A, ${replacement.label} — mine (note), C — other`);
  const updated = searchLinkHtml(html, "sutra", "1.3.2", { ...replacement, meaning: "new" });
  assert.equal(body(updated.html).textContent, `A, ${replacement.label} — new (note), C — other`);
});

test("removing a first, middle or last sūtra preserves the list and the remaining links", () => {
  const labels = ["A", "B", "C"];
  const html = "<p>पठ् [ " + labels.map((label, i) => reference(i + 1, label)).join(", ") + " ]</p>";
  for (const n of [1, 2, 3]) {
    const result = searchLinkHtml(html, "sutra", rule(n), removeSutra);
    const root = body(result.html);
    assert.equal(result.count, 1);
    assert.deepEqual(result.matches, [labels[n - 1]]);
    assert.equal(root.textContent, "पठ् [ " + labels.filter((_, i) => i + 1 !== n).join(", ") + " ]");
    assert.deepEqual([...root.querySelectorAll("a")].map(a => a.getAttribute("href")), [1, 2, 3].filter(i => i !== n).map(rule));
  }
});

test("removing a specific occurrence or all adjacent duplicates leaves no dangling separator", () => {
  const html = [reference(1, "A"), reference(2, "B"), reference(2, "B again"), reference(3, "C")].join(", ");
  const one = searchLinkHtml(html, "sutra", "१.३.२", removeSutra, 1);
  assert.equal(one.count, 1);
  assert.deepEqual(one.matches, ["B", "B again"]);
  assert.equal(body(one.html).textContent, "A, B, C");
  const all = searchLinkHtml(html, "sutra", "1.3.2", removeSutra);
  assert.equal(all.count, 2);
  assert.equal(body(all.html).textContent, "A, C");
  assert.equal(body(searchLinkHtml(reference(2, "B") + ", " + reference(2, "B"), "sutra", rule(2), removeSutra).html).textContent, "");
});

test("sūtra deletion removes its attached meaning and spaced comma, preserving styling, notes and other lines", () => {
  const first = reference(1, "<strong>A</strong>") + ' — <span data-sutra-meaning="true">gloss, one</span>';
  const note = '<p>note, <a href="/other">B</a> — <span data-sutra-meaning="true">independent</span></p>';
  for (const joiner of [" — ", "<br>"]) {
    const html = `<p>[ ${first}  ,  ${reference(2, "<em>B</em>")}${joiner}<span data-sutra-meaning="true">gloss, two</span> ]</p>${note}`;
    const root = body(searchLinkHtml(html, "sutra", rule(2), removeSutra).html);
    assert.equal(root.firstElementChild?.textContent, "[ A — gloss, one ]");
    assert.equal(root.lastElementChild?.textContent, body(note).textContent);
    assert.equal(root.querySelector("strong")?.textContent, "A");
    assert.equal(root.querySelectorAll("br").length, 0);
    assert.equal(root.querySelectorAll("[data-sutra-meaning]").length, 2);
  }
});

test("a sūtra removal request cannot delete URLs, prose or a link in another mode", () => {
  const html = `<p>note, ${reference(2, "B")} (comment)</p><p>more, prose</p>`;
  for (const mode of ["url", "link"] as const) {
    const result = searchLinkHtml(html, mode, mode === "url" ? rule(2) : "note", removeSutra);
    assert.equal(result.count, 0);
    assert.equal(result.html, html);
  }
  const root = body(searchLinkHtml(html, "sutra", rule(2), removeSutra).html);
  assert.equal(root.firstElementChild?.textContent?.replace(/\s+/g, " "), "note, (comment)");
  assert.equal(root.lastElementChild?.textContent, "more, prose");
  assert.equal(searchLinkHtml(html, "sutra", rule(2), { href: "" }).html, html);
});

test("table-wide sūtra deletion respects custom separators and keeps answers and repeated rows intact", () => {
  const template = newHomeworkTemplate("practice");
  const separator = " ∙ ";
  template.rows[1].fields[1].separator = separator;
  const table = createTable(1, 2);
  const [a, b] = table.columns.map(column => column.id);
  const refs = { text: "A" + separator + "B", richText: reference(1, "A") + separator + reference(2, "B"), sutraSlots: 2 };
  const values = { answer: { text: "पठ्" }, sutram: refs };
  table.rows[0].templates = {
    [a]: { template, independent: true, sections: [{ id: "first", values, extraRows: ["note"] }] },
    [b]: { template, independent: true, sections: [{ id: "second", values: { answer: { text: "गम्" }, sutram: { text: "B", href: rule(2) } }, extraRows: [],
      rowRepeats: [{ id: "repeat", rowId: "answer_row", values }] }] },
  };
  const node = { id: "table", type: "table", position: { x: 0, y: 0 }, data: { table } };
  const original = structuredClone(table);
  const result = searchNodeLinks(node, [template], { mode: "sutra", query: rule(2) }, removeSutra);
  assert.equal(result.count, 3);
  const cells = (result.patch.table as CanvasTable).rows[0].templates!;
  assert.deepEqual(cells[a].sections[0].extraRows, ["note"]);
  assert.equal(cells[b].sections[0].values.answer.text, "गम्");
  assert.equal(cells[b].sections[0].values.sutram?.text ?? "", "");
  assert.equal(cells[b].sections[0].values.sutram?.href, undefined);
  for (const updated of [cells[a].sections[0].values, cells[b].sections[0].rowRepeats![0].values]) {
    assert.equal(updated.answer.text, "पठ्");
    assert.equal(updated.sutram.text, "A");
    assert.equal(updated.sutram.href, rule(1));
    assert.equal(updated.sutram.sutraSlots ?? 1, 1);
    assert.equal(body(updated.sutram.richText!).querySelector("a")?.getAttribute("href"), rule(1));
  }
  assert.deepEqual(table, original);
});

test("link searches across selected fields follow table and repeat order and respect each template ID", () => {
  const first = newHomeworkTemplate("first");
  const second = newHomeworkTemplate("second");
  const table = createTable(1, 2);
  const [a, b] = table.columns.map(column => column.id);
  const value = (text: string) => ({ text, href: rule(1) });
  table.rows[0].templates = {
    [a]: { template: first, independent: true, sections: [{
      id: "left", values: { sutram: value("A"), explanation_sutra: value("skip A") }, extraRows: [],
      rowRepeats: [{ id: "repeat", rowId: "answer_row", values: { sutram: value("A repeat") } }],
    }] },
    [b]: { template: second, independent: true, sections: [{
      id: "right", values: { sutram: value("skip B"), explanation_sutra: value("B") }, extraRows: [],
    }] },
  };
  const node = { id: "table", type: "table", position: { x: 0, y: 0 }, data: { table } };
  const field = [{ templateId: second.id, fieldId: "explanation_sutra" }, { templateId: first.id, fieldId: "sutram" }];
  const search = { mode: "sutra", query: rule(1), field } as const;
  assert.deepEqual(searchNodeLinks(node, [first, second], search).matches, ["A", "A repeat", "B"]);
  const result = searchNodeLinks(node, [first, second], search, replacement);
  assert.equal(result.count, 3);
  const cells = (result.patch.table as CanvasTable).rows[0].templates!;
  assert.equal(cells[a].sections[0].values.sutram.href, rule(3));
  assert.equal(cells[a].sections[0].rowRepeats![0].values.sutram.href, rule(3));
  assert.equal(cells[a].sections[0].values.explanation_sutra.href, rule(1));
  assert.equal(cells[b].sections[0].values.sutram.href, rule(1));
  assert.equal(cells[b].sections[0].values.explanation_sutra.href, rule(3));
  assert.deepEqual(searchNodeLinks(node, [first, second], { ...search, field: [] }, removeSutra),
    { matches: [], patch: {}, count: 0 });
});

test("a single field match in a repeated template row updates both caches and leaves the original board intact", () => {
  const template = newHomeworkTemplate("practice");
  const value = { text: "भूवादयो धातवः १.३.१", href: rule(1) };
  const data = cardTemplateNodeData(template, {}, [], [{
    id: "section", values: { sutram: value, explanation_sutra: value }, extraRows: [],
    rowRepeats: [{ id: "repeat", rowId: "answer_row", values: { sutram: value } }],
  }]);
  const original = structuredClone(data);
  const node = { id: "n", type: "shape", position: { x: 0, y: 0 }, data };
  const field = { templateId: template.id, fieldId: "sutram" };
  const result = searchNodeLinks(node, [template], { mode: "sutra", query: "१.३.१", field }, replacement, 1);
  assert.deepEqual(result.matches, [value.text, value.text]);
  assert.equal(result.count, 1);
  const section = cardSections(result.patch)[0];
  assert.equal(section.values.sutram.href, rule(1));
  assert.equal(section.values.explanation_sutra.href, rule(1));
  const changed = section.rowRepeats![0].values.sutram;
  assert.equal(changed.href, rule(3));
  assert.equal(changed.text, replacement.label);
  assert.equal(body(changed.richText!).querySelector("a")?.getAttribute("href"), rule(3));
  assert.ok(String(result.patch.text).includes(replacement.label));
  assert.deepEqual(data, original);
});
