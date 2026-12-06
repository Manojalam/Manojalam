import assert from "node:assert/strict";
import test from "node:test";
import type { Node } from "@xyflow/react";
import { DOMParser as TestDOMParser } from "linkedom";
import { normalizeBoardSutraMeanings, normalizeSutraMeaningHtml } from "./normalize-sutra-meanings";

globalThis.DOMParser = TestDOMParser as unknown as typeof DOMParser;
const link = '<a href="https://ashtadhyayi.com/sutraani/1/3/1">भूवादयो धातवः १.३.१</a>';
const meaning = '<span data-sutra-meaning="true" data-sutra-meaning-scale="60" style="font-size: 10px; color: red">अर्थः</span>';
const parse = (html: string) => new DOMParser().parseFromString(`<html><body>${html}</body></html>`, "text/html").body;

test("inherited sutra uses 80 percent and normalization is idempotent", () => {
  const html = `<p>${link}<br>${meaning}</p>`;
  const result = normalizeSutraMeaningHtml(html, 80, 24);
  const body = parse(result.html);
  const span = body.querySelector("span")! as HTMLElement;
  assert.equal(span.style.fontSize, "80%");
  assert.equal(span.style.color, "red");
  assert.equal(span.getAttribute("data-sutra-meaning-scale"), "80");
  assert.equal(body.querySelector("a")!.outerHTML, parse(html).querySelector("a")!.outerHTML);
  assert.equal(result.meaningCount, 1);
  assert.equal(result.changedCount, 1);
  assert.equal(normalizeSutraMeaningHtml(result.html, 80, 24).changedCount, 0);
});

test("explicit and nested relative sutra sizes resolve against their own context", () => {
  const a = normalizeSutraMeaningHtml(`<p><span style="font-size: 24px">${link}</span><br>${meaning}</p>`);
  assert.equal((parse(a.html).querySelector('[data-sutra-meaning]') as HTMLElement).style.fontSize, "19.2px");
  const b = normalizeSutraMeaningHtml(`<p style="font-size: 150%"><span style="font-size: 2em">${link}</span><br>${meaning}</p>`, 80, 20);
  assert.equal((parse(b.html).querySelector('[data-sutra-meaning]') as HTMLElement).style.fontSize, "160%");
});

test("tagged plain numbered sutras and nested meaning formatting are preserved", () => {
  const html = '<p><strong style="font-size: 25px">वा गमः १.२.१३</strong> — <span data-sutra-meaning="true" style="font-size: 50%"><em style="font-size: 12px; color: blue">Meaning</em></span></p>';
  const result = normalizeSutraMeaningHtml(html);
  const body = parse(result.html);
  assert.equal((body.querySelector('[data-sutra-meaning]') as HTMLElement).style.fontSize, "20px");
  assert.equal((body.querySelector("em") as HTMLElement).style.fontSize, "");
  assert.equal((body.querySelector("em") as HTMLElement).style.color, "blue");
  assert.equal(body.textContent, parse(html).textContent);
});

test("point sizes convert to pixels; unresolved root units remain untouched", () => {
  const html = `<p><span style="font-size: 18pt">${link}</span><br>${meaning}</p>`;
  const result = normalizeSutraMeaningHtml(html);
  assert.equal((parse(result.html).querySelector('[data-sutra-meaning]') as HTMLElement).style.fontSize, "19.2px");
  const unknown = html.replace("18pt", "1.5rem");
  assert.equal(normalizeSutraMeaningHtml(unknown).html, unknown);
});

test("legacy lookup meanings migrate but ordinary small notes and missing sutras do not", () => {
  const legacy = `${link}<br><span style="font-size: 70%">Meaning</span>`;
  const result = normalizeSutraMeaningHtml(legacy);
  assert.equal(result.changedCount, 1);
  assert.match(result.html, /data-sutra-meaning="true"/);
  const beside = normalizeSutraMeaningHtml(`${link} — <span style="font-size: 70%">Meaning</span>`);
  assert.equal(beside.changedCount, 1);
  const old = normalizeSutraMeaningHtml(`${link}<br><span style="font-size: 10px">Meaning</span><br>`);
  assert.equal(old.changedCount, 1);
  const unrelated = `<p>Notes<br><span style="font-size: 70%">Keep</span></p><p>${meaning}</p>`;
  assert.equal(normalizeSutraMeaningHtml(unrelated).html, unrelated);
});

test("board action is immutable and includes tables, templates, hidden nodes and locked skips", () => {
  const html = `<p>${link}<br>${meaning}</p>`;
  const nodes: Node[] = [
    { id: "shape", position: { x: 0, y: 0 }, data: { richText: html, text: "unchanged", assetUrl: html } },
    { id: "table", position: { x: 0, y: 0 }, hidden: true, data: { table: { rows: [{ richCells: { c: html } }], columns: [{ richText: html }] }, cardSections: [{ values: { field: { richText: html } }, editedText: { html, baseline: html } }] } },
    { id: "locked", position: { x: 0, y: 0 }, data: { richText: html, locked: true } },
    { id: "layer", position: { x: 0, y: 0 }, data: { richText: html, layerId: "lockedLayer" } },
  ];
  const before = JSON.stringify(nodes);
  const result = normalizeBoardSutraMeanings(nodes, 80, new Set(["lockedLayer"]), 24);
  assert.equal(JSON.stringify(nodes), before);
  assert.deepEqual(result.changedNodeIds, ["shape", "table"]);
  assert.equal(result.skippedLockedNodes, 2);
  assert.equal(result.nodes[2], nodes[2]);
  assert.equal(result.nodes[0].data.assetUrl, html);
  assert.equal(result.nodes[0].data.text, "unchanged");
  assert.equal(normalizeBoardSutraMeanings(result.nodes, 80, new Set(["lockedLayer"]), 24).nodes, result.nodes);
});
