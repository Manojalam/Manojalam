import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { searchSutras, type SutraEntry } from "./sutra-search";

const catalog: SutraEntry[] = JSON.parse(readFileSync("public/sanskrit/sutras.json", "utf8")).data;

test("exact Sanskrit match survives more than 30 earlier partial matches", () => {
  assert.ok(catalog.filter(entry => ["धि", "च"].every(word => entry.text.includes(word))).length > 30);
  const results = searchSutras(catalog, "धि च");
  assert.equal(results[0].number, "8.2.25");
  assert.equal(results.length, 30);
});

test("exact text tolerates whitespace, joiners and a final danda", () => {
  for (const query of [" धि   च ", "धि च।", "धि\u200d च"]) {
    assert.equal(searchSutras(catalog, query)[0].number, "8.2.25");
  }
});

test("exact Roman text takes priority, including separated words", () => {
  for (const query of ["dhicha", "DHI CHA"]) {
    assert.equal(searchSutras(catalog, query)[0].number, "8.2.25");
  }
});

test("exact numbers and source URLs retain priority", () => {
  for (const query of ["8.2.25", "८.२.२५", "https://ashtadhyayi.com/sutraani/8/2/25"]) {
    assert.equal(searchSutras(catalog, query)[0].number, "8.2.25");
  }
});

test("complete text, phrase prefix and phrase precede unordered partial words", () => {
  const entries = ["च अन्य धि", "पूर्व धि च", "धि च अन्य", "धि च"].map((text, i) => ({number:`1.1.${i+1}`, text, roman:""}));
  assert.deepEqual(searchSutras(entries, "धि च").map(entry => entry.number), ["1.1.4", "1.1.3", "1.1.2", "1.1.1"]);
  assert.deepEqual(searchSutras(entries, "  "), []);
  assert.deepEqual(searchSutras(entries, "॥"), []);
  assert.deepEqual(searchSutras(entries, "unmatched"), []);
});

test("all six ranks keep catalog order across repeated queries and the 30-result limit", () => {
  const words = { number: "7.3.1", text: "पूर्व १", roman: "two 2" };
  const substring = { number: "7.3.2", text: "पूर्व १ २", roman: "" };
  const prefix = { number: "7.3.3", text: "१ २ च", roman: "" };
  const numberPrefix = { number: "1.20", text: "अन्य", roman: "" };
  const exactRoman = { number: "7.3.4", text: "अन्य", roman: "12" };
  const exactText = { number: "7.3.5", text: "१ २।", roman: "" };
  const exactNumber = { number: "1.2", text: "इति", roman: "" };
  const entries = [words, substring, prefix, numberPrefix, exactRoman, exactText, exactNumber];
  assert.deepEqual(searchSutras(entries, "१ २"), [exactNumber, exactRoman, exactText, numberPrefix, prefix, substring, words]);

  const many = Array.from({ length: 40 }, (_, i) => ({ ...prefix, number: "7.4." + i }));
  entries.unshift(...many);
  const expected = [exactNumber, exactRoman, exactText, numberPrefix, ...many.slice(0, 26)];
  assert.deepEqual(searchSutras(entries, "1 2"), expected);
  assert.deepEqual(searchSutras(entries.reverse(), "1 2"), [exactNumber, exactText, exactRoman, numberPrefix, prefix, ...many.slice(-25).reverse()]);
});

test("reused entries reflect Sanskrit, Roman and number corrections independently", () => {
  const entry = { number: "1.1.1", text: "धि च", roman: "dhi cha" };
  const entries = [entry];
  assert.equal(searchSutras(entries, "dhicha")[0], entry);
  entry.text = "भूवादयो धातवः";
  assert.deepEqual(searchSutras(entries, "धि च"), []);
  assert.equal(searchSutras(entries, "भूवादयो")[0], entry);
  entry.roman = "bhūvādayo dhātavaḥ";
  assert.deepEqual(searchSutras(entries, "dhicha"), []);
  assert.equal(searchSutras(entries, "bhuvadayodhatavah")[0], entry);
  entry.number = "1.3.1";
  assert.deepEqual(searchSutras(entries, "1.1.1"), []);
  assert.equal(searchSutras(entries, "१.३.१")[0], entry);
});
