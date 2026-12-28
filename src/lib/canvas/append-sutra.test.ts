import assert from "node:assert/strict";
import test from "node:test";
import { DOMParser as TestDOMParser } from "linkedom";
import { appendSutra } from "./append-sutra";
import { editSutraItem, emptySutraStructure, insertAfterSutra, insertBeforeSutra, readSutraItems, sutraDisplayValue } from "./append-sutra-field";
const first = {text:"१.३.१ भुवादयो धातवः",href:"https://ashtadhyayi.com/sutraani/1/3/1"};
const second = {text:"३.२.१२३ वर्तमाने लट्",href:"https://ashtadhyayi.com/sutraani/3/2/123"};
test("optional meaning stays outside the source link and escapes markup", () => {
  const result = appendSutra(undefined, { ...first, meaning: "अर्थः <test> & text" });
  assert.equal(result.text, `${first.text}\nअर्थः <test> & text`);
  assert.ok(result.richText?.includes('</a><br><span data-sutra-meaning="true" data-sutra-meaning-scale="80" style="font-size: 80%">अर्थः &lt;test&gt; &amp; text</span>'));
  assert.ok(!result.richText?.endsWith("<br>"));
  assert.equal((result.richText?.match(/<a /g) ?? []).length, 1);
  const next = appendSutra(result, second);
  assert.ok(next.richText?.includes(first.href));
  assert.ok(next.richText?.includes(second.href));
});
test("meaning can sit beside the sutra with its own smaller size", () => {
  const result = appendSutra(undefined, { ...first, meaning: "My meaning", meaningPosition: "beside", meaningScale: 70 });
  assert.equal(result.text, `${first.text} — My meaning`);
  assert.ok(result.richText?.includes('</a> — <span data-sutra-meaning="true" data-sutra-meaning-scale="70" style="font-size: 70%">My meaning</span>'));
});
test("empty value receives first result without a comma",()=>assert.deepEqual(appendSutra(undefined,first),{...first,richText:`<a href="${first.href}" target="_blank" rel="noopener noreferrer">${first.text}</a>`}));

test("custom separators preserve whitespace, stay outside links, and escape markup", () => {
  for (const delimiter of [" ; ", " | ", "", " <&> "]) {
    const result = appendSutra(first, { ...second, delimiter });
    assert.equal(result.text, first.text + delimiter + second.text);
    assert.ok(result.richText?.includes('</a>' + delimiter.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') + '<a '));
    assert.equal(appendSutra(undefined, { ...first, delimiter }).text, first.text);
  }
});
test("multiple choices append text and retain distinct links",()=>{
 const result=appendSutra(first,second);
 assert.equal(result.text,first.text+", "+second.text);
 assert.equal(result.href,undefined);
 assert.ok(result.richText?.includes(first.href));assert.ok(result.richText?.includes(second.href));
 const third=appendSutra(result,first);assert.equal(third.text,result.text+", "+first.text);
});
test("manual edits are authoritative and formatting survives appending",()=>{
 const result=appendSutra({text:"edited",richText:"<strong>edited</strong>",paragraphStyle:"text-align: center"},second);
 assert.ok(result.richText?.startsWith("<strong>edited</strong>, "));
 assert.equal(result.paragraphStyle,"text-align: center");
 assert.equal(appendSutra({text:""},second).text,second.text);
});

test("legacy first result retains its source when editor has created unlinked rich text",()=>{
 const current={...first,richText:`<strong>${first.text}</strong>`};
 const result=appendSutra(current,second);
 assert.ok(result.richText?.includes(`href="${first.href}"`));
 assert.ok(result.richText?.includes(`<strong>${first.text}</strong></a>, `));
});

function withBrowserParser(check: () => void) {
  const original = globalThis.DOMParser;
  class BrowserParser {
    parseFromString(html: string) {
      return new TestDOMParser().parseFromString(`<html><body>${html}</body></html>`, "text/html");
    }
  }
  globalThis.DOMParser = BrowserParser as unknown as typeof DOMParser;
  try { check(); } finally { globalThis.DOMParser = original; }
}

const replacement = { number: "7.4.60", text: "हलादिः शेषः", roman: "haladih sesah" };

test("replacing a middle reference changes its link and meaning only, including when links repeat", () => withBrowserParser(() => {
  const start = appendSutra(undefined, { ...first, meaning: "one, two" });
  const middle = appendSutra(start, { ...second, meaning: "old", delimiter: " | " });
  const source = appendSutra(middle, { ...first, meaning: "end", delimiter: " ; " });
  const next = editSutraItem(source, ", ", 1, { entry: replacement, meaning: "a < b & c", color: "#a73612" });
  const items = readSutraItems(next, ", ");
  assert.deepEqual(items.map(part => part.number), ["1.3.1", "7.4.60", "1.3.1"]);
  assert.deepEqual(items.map(part => part.meaning), ["one, two", "a < b & c", "end"]);
  assert.equal(items[1].color, "#a73612");
  assert.equal(next.text, first.text + "\none, two | हलादिः शेषः ७.४.६० — a < b & c ; " + first.text + "\nend");
  assert.ok(next.richText?.includes("https://ashtadhyayi.com/sutraani/7/4/60"));
  assert.ok(next.richText?.includes('data-sutra-meaning-scale="80"'));
  assert.ok(!next.richText?.includes(second.href));
  assert.ok(source.richText?.includes(second.href));
}));

test("removing first, middle or last reference leaves one separator and restores single-link metadata", () => withBrowserParser(() => {
  for (const delimiter of [", ", " ; ", " | ", "", " <&> "]) {
    const two = appendSutra(first, { ...second, delimiter });
    const three = editSutraItem(two, delimiter, null, { entry: replacement, meaning: "" });
    const texts = [first.text, second.text, "हलादिः शेषः ७.४.६०"];
    for (const index of [0, 1, 2]) {
      const next = editSutraItem(three, delimiter, index, null);
      assert.equal(next.text, texts.filter((_, i) => i !== index).join(delimiter));
    }
    const one = editSutraItem(two, delimiter, 0, null);
    assert.equal(one.href, second.href);
    assert.equal(editSutraItem(one, delimiter, 0, null).text, "");
  }
}));

test("meaning changes preserve a custom label, link, nested formatting and field layout", () => withBrowserParser(() => {
  const source = { text: "my label", richText: `<strong><a href="${first.href}">my label</a></strong>`, paragraphStyle: "text-align: right" };
  const next = editSutraItem(source, ", ", 0, { meaning: "meaning", color: "red; font-size: 10px" });
  assert.equal(next.href, first.href);
  assert.equal(next.paragraphStyle, source.paragraphStyle);
  assert.equal(next.text, "my label — meaning");
  assert.ok(next.richText?.includes("<strong><a"));
  assert.ok(!next.richText?.includes("font-size: 10px"));
  const removed = editSutraItem(next, ", ", 0, { meaning: "" });
  assert.equal(removed.text, "my label");
  assert.equal(removed.href, first.href);
  assert.ok(!removed.richText?.includes("data-sutra-meaning"));
}));

test("unlinked numbered sūtras keep their labels and editable meanings", () => withBrowserParser(() => {
  const original = { text: first.text + ", " + second.text };
  const glossed = editSutraItem(original, ", ", 1, { meaning: "meaning" });
  const items = readSutraItems(glossed, ", ");
  assert.deepEqual(items.map(part => part.text), [first.text, second.text]);
  assert.equal(items[1].meaning, "meaning");
  assert.equal(editSutraItem(glossed, ", ", 1, { meaning: "" }).text, original.text);
}));

test("removing a linked sūtra leaves free text after the reference intact", () => withBrowserParser(() => {
  const value = appendSutra(undefined, first);
  const mixed = { ...value, text: value.text + " My note", richText: value.richText + " <em>My note</em>" };
  const result = editSutraItem(mixed, ", ", 0, null);
  assert.equal(result.text, " My note");
  assert.equal(result.href, undefined);
  assert.ok(result.richText?.includes("<em>My note</em>"));
  const annotated = appendSutra(first, { ...second, delimiter: " My note " });
  assert.equal(editSutraItem(annotated, ", ", 1, null).text, first.text + " My note ");
  assert.equal(editSutraItem(annotated, ", ", 0, null).text, " My note " + second.text);
}));

test("insert a reference between existing links and preserve the original meanings", () => withBrowserParser(() => {
  const value = appendSutra(appendSutra(undefined, { ...first, meaning: "one, two", meaningPosition: "beside" }), { ...second, meaning: "other" });
  const inserted = insertAfterSutra(value, ", ", 0, { entry: replacement, meaning: "new, meaning", color: "#112233" });
  const items = readSutraItems(inserted, ", ");
  assert.deepEqual(items.map(item => item.number), ["1.3.1", "7.4.60", "3.2.123"]);
  assert.deepEqual(items.map(item => item.meaning), ["one, two", "new, meaning", "other"]);
  assert.equal(items[1].color, "#112233");
  assert.equal(editSutraItem(inserted, ", ", 1, null).text, value.text);
  assert.equal(value.sutraSeparator, undefined);
}));

test("insert before the first or a later reference without changing the original links or glosses", () => withBrowserParser(() => {
  const value = appendSutra(appendSutra(undefined, { ...first, meaning: "one, two", meaningPosition: "beside" }),
    { ...second, delimiter: " | ", meaning: "last", meaningColor: "#4f2a81" });
  for (const index of [0, 1]) {
    const inserted = insertBeforeSutra(value, " | ", index, { entry: replacement, meaning: "new, meaning", color: "#112233" });
    const items = readSutraItems(inserted, " | ");
    assert.equal(items.length, 3);
    assert.equal(items[index].number, replacement.number);
    assert.equal(items[index].meaning, "new, meaning");
    assert.equal(items[index].color, "#112233");
    assert.deepEqual(items.map(item => item.before), ["", " | ", " | "]);
    const originals = items.filter((_, i) => i !== index);
    assert.deepEqual(originals.map(item => item.href), [first.href, second.href]);
    assert.deepEqual(originals.map(item => item.meaning), ["one, two", "last"]);
    assert.equal(originals[1].color, "#4f2a81");
    const restored = editSutraItem(inserted, " | ", index, null);
    assert.deepEqual(readSutraItems(restored, " | "), readSutraItems(value, " | "));
  }
}));

test("copy before duplicates the selected sūtra, including when it is first", () => withBrowserParser(() => {
  const value = appendSutra(first, second);
  for (const index of [0, 1]) {
    const copy = insertBeforeSutra(value, ", ", index, "copy");
    const items = readSutraItems(copy, ", ");
    assert.equal(items[index].href, index ? second.href : first.href);
    assert.equal(items[index + 1].href, items[index].href);
    assert.equal(editSutraItem(copy, ", ", index, null).text, value.text);
  }
}));

test("copy an individual labeled sūtra without cloning surrounding comments or adjacent sūtras", () => withBrowserParser(() => {
  const value = appendSutra(appendSutra(undefined, first), { ...second, meaning: "last", meaningColor: "#4f2a81" });
  const copy = insertAfterSutra({ ...value, richText: value.richText + " <em>note</em>" }, ", ", 1, "copy");
  const items = readSutraItems(copy, ", ");
  assert.deepEqual(items.map(item => item.number), ["1.3.1", "3.2.123", "3.2.123"]);
  assert.equal(items[2].color, "#4f2a81");
  assert.equal(items[2].meaning, "last");
  assert.equal(copy.text.match(/note/g)?.length, 1);
  assert.equal(editSutraItem(copy, ", ", 2, { entry: replacement, meaning: "" }).text.includes(second.text), true);
}));

test("structure-only rows keep the count but no links or content", () => withBrowserParser(() => {
  const original = appendSutra(first, second);
  const blank = emptySutraStructure(original);
  assert.deepEqual(blank, { text: "", sutraSlots: 2 });
  const partiallyFilled = editSutraItem(blank, ", ", null, { entry: replacement, meaning: "" });
  assert.equal(partiallyFilled.text, "हलादिः शेषः ७.४.६०");
  assert.deepEqual(emptySutraStructure(partiallyFilled), blank);
  assert.equal(editSutraItem(partiallyFilled, ", ", 0, null).sutraSlots, 1);
  assert.deepEqual(emptySutraStructure(), { text: "" });
}));

function checkDisplaySeparators() {
  const value = appendSutra(appendSutra(undefined, { ...first, meaning: "one, two" }), { ...second, delimiter: " | " });
  const result = sutraDisplayValue(value, ", ")!;
  assert.equal(result.text, first.text + "\none, two, " + second.text);
  assert.ok(result.richText?.includes(first.href));
  assert.ok(result.richText?.includes(second.href));
  assert.equal(sutraDisplayValue(value, undefined), value);
  assert.equal(sutraDisplayValue(result, "")?.text, first.text + "\none, two" + second.text);
  const mixed = appendSutra(first, { ...second, delimiter: " my comment " });
  assert.equal(sutraDisplayValue(mixed, ", ")?.text, mixed.text);
  const custom = sutraDisplayValue({ ...mixed, sutraSeparator: " my comment " }, " <or> ")!;
  assert.equal(custom.text, first.text + " <or> " + second.text);
  assert.ok(!custom.richText?.includes("<or>"));
  assert.equal(sutraDisplayValue(custom, ", ")?.text, first.text + ", " + second.text);
  const plain = { text: first.text + " | " + second.text };
  assert.equal(sutraDisplayValue(plain, ", ")?.text, first.text + ", " + second.text);
}

test("template separators in outlines preserve source links, surrounding prose and commas in meanings", checkDisplaySeparators);
test("template separators in the editor change only recognized boundaries", () => withBrowserParser(checkDisplaySeparators));
