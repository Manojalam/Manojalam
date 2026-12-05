import assert from "node:assert/strict";
import test from "node:test";
import { Schema, type Node as ProseMirrorNode } from "@tiptap/pm/model";
import { sutraOccurrences } from "./sutra-occurrences";
const schema = new Schema({ nodes: { doc: { content: "paragraph+" }, paragraph: { content: "inline*", group: "block" }, text: { group: "inline" }, hardBreak: { inline: true, group: "inline" } }, marks: { link: { attrs: { href: {} } }, textStyle: { attrs: { fontSize: { default: null }, sutraMeaning: { default: null }, sutraMeaningScale: { default: null } } } } });
const link = schema.mark("link", { href: "https://ashtadhyayi.com/sutraani/1/2/13" });
const text = () => schema.text("वा गमः १.२.१३", [link]);
const doc = (...content: ProseMirrorNode[]) => schema.node("doc", null, schema.node("paragraph", null, content));
test("repeated sutras remain separate and only the selected occurrence owns its meaning", () => {
  const meaning = schema.mark("textStyle", { fontSize: "14px", sutraMeaning: true, sutraMeaningScale: 70 });
  const source = doc(text(), schema.text(", "), text(), schema.node("hardBreak"), schema.text("Meaning refers to 1.1.1", [meaning]), schema.node("hardBreak"), schema.text("Keep this note"));
  const entries = sutraOccurrences(source);
  assert.equal(entries.length, 2); assert.equal(entries[0].meaning, undefined);
  assert.equal(entries[1].meaning?.text, "Meaning refers to 1.1.1");
  assert.equal(entries[1].meaning?.scale, 70);
  assert.equal(source.textBetween(entries[1].meaning!.to, source.content.size), "Keep this note");
});
test("numbered plain text and legacy smaller meanings can be edited", () => {
  const entries = sutraOccurrences(doc(schema.text("इतश्च ३.४.१००"), schema.node("hardBreak"), schema.text("Old meaning", [schema.mark("textStyle", { fontSize: "12px" })]), schema.node("hardBreak")));
  assert.equal(entries[0].number, "3.4.100"); assert.equal(entries[0].meaning?.text, "Old meaning");
});
test("ordinary notes are not removed as meanings", () => {
  const entries = sutraOccurrences(doc(text(), schema.node("hardBreak"), schema.text("Keep my note")));
  assert.equal(entries[0].meaning, undefined);
});
