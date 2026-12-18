import assert from "node:assert/strict";
import test from "node:test";
import { DOMParser, parseHTML } from "linkedom";
import { cardSections, cardTemplateNodeData, newHomeworkTemplate } from "./card-templates";
import { searchNodeLinks } from "./link-search";
import { searchLinkHtml } from "./link-search-html";

const { document } = parseHTML("<html><body></body></html>");
class BrowserParser {
  parseFromString(html: string) { return new DOMParser().parseFromString(`<html><body>${html}</body></html>`, "text/html"); }
}
Object.assign(globalThis, { document, DOMParser: BrowserParser, NodeFilter: { SHOW_TEXT: 4 } });
const body = (html: string) => new BrowserParser().parseFromString(html).body;
const rule = (n: number) => "https://ashtadhyayi.com/sutraani/1/3/" + n;
const replacement = { label: "हलन्त्यम् १.३.३", href: rule(3) };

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
