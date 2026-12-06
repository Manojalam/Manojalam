import assert from "node:assert/strict";
import test from "node:test";
import { appendSutra } from "./append-sutra";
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
