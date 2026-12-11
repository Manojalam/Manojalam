import assert from "node:assert/strict";
import test from "node:test";
import { Schema, type Node as ProseMirrorNode } from "@tiptap/pm/model";
import { EditorState, TextSelection } from "@tiptap/pm/state";
import { sameRichTextDocument } from "./rich-text-document-sync";

const schema = new Schema({
  nodes: {
    doc: { content: "paragraph+" },
    paragraph: { content: "inline*", group: "block", attrs: {
      templateRow: { default: null }, firstLineIndent: { default: null }, textAlign: { default: "left" },
      custom: { default: null },
    } },
    text: { group: "inline" }, hardBreak: { inline: true, group: "inline" },
  },
  marks: {
    textStyle: { attrs: Object.fromEntries(["color", "fontFamily", "fontSize", "fieldInstance", "fieldLabel", "fieldOwner", "fieldName"]
      .map(key => [key, { default: null }])) },
    strong: {}, em: {}, link: { attrs: { href: {} } },
  },
});
const field = (name: string) => ({ fieldInstance: JSON.stringify(["one", "rep", name]), fieldLabel: name,
  fieldOwner: "card:template", fieldName: name });
function documentFixture(style: Record<string, unknown> = {}, paragraph: Record<string, unknown> = {}, text = "सूत्रम्"): ProseMirrorNode {
  return schema.node("doc", null, [schema.node("paragraph", { templateRow: '["one","row"]', ...paragraph }, [
    schema.text(text, [schema.marks.textStyle.create({ ...field("source"), color: "#166534", fontFamily: "Noto Serif Devanagari", ...style })]),
  ])]);
}

test("browser-normalized template echo preserves empty field marks and subsequent typing", () => {
  const current = documentFixture();
  const echo = documentFixture({ color: "rgb(22, 101, 52)", fontFamily: '"Noto Serif Devanagari"' }, { firstLineIndent: 0 });
  assert.equal(current.eq(echo), false, "fixture must reproduce the browser's differing schema attrs");
  let state = EditorState.create({ doc: current, selection: TextSelection.create(current, 1) });
  state = state.apply(state.tr.setStoredMarks([schema.marks.textStyle.create({ ...field("answer"), color: "#1d4ed8" }), schema.marks.strong.create()]));
  const priorState = state;
  if (!sameRichTextDocument(state.doc, echo)) state = state.apply(state.tr.replaceWith(0, state.doc.content.size, echo.content));
  assert.equal(state, priorState, "a harmless echo must not replace the editor document");
  state = state.apply(state.tr.insertText("नवीनम् "));
  assert.equal(state.doc.firstChild?.firstChild?.marks.find(mark => mark.type.name === "textStyle")?.attrs.fieldInstance, field("answer").fieldInstance);
  assert.ok(state.doc.firstChild?.firstChild?.marks.some(mark => mark.type.name === "strong"));
  assert.equal(state.doc.firstChild?.lastChild?.marks.find(mark => mark.type.name === "textStyle")?.attrs.fieldInstance, field("source").fieldInstance);
});

test("only equivalent opaque colors and safe font family spellings match", () => {
  for (const [before, after] of [["#166534", "rgb(22, 101, 52)"], ["#1D4ED8", "rgb(29,78,216)"], ["#abc", "rgba(170, 187, 204, 1)"]]) {
    assert.equal(sameRichTextDocument(documentFixture({ color: before }), documentFixture({ color: after })), true);
  }
  for (const [before, after] of [["Noto Serif Devanagari, serif", '"Noto Serif Devanagari", serif'], ["Arial", "'Arial'"]]) {
    assert.equal(sameRichTextDocument(documentFixture({ fontFamily: before }), documentFixture({ fontFamily: after })), true);
  }
  for (const [before, after] of [["#166534", "rgb(22,101,53)"], ["#166534", "rgba(22,101,52,0.5)"], ["#000", "rgb(-1,0,0)"], ["#000", "inherit"]]) {
    assert.equal(sameRichTextDocument(documentFixture({ color: before }), documentFixture({ color: after })), false);
  }
  for (const [before, after] of [["serif", '"serif"'], ["inherit", '"inherit"'], ["Noto Serif Devanagari", "Noto Sans Devanagari"], ["Arial, serif", "serif, Arial"], ["'Times  New Roman'", "Times New Roman"], ["'A,B'", "A,B"]]) {
    assert.equal(sameRichTextDocument(documentFixture({ fontFamily: before }), documentFixture({ fontFamily: after })), false);
  }
});

test("indent inheritance is equivalent only for the same template row", () => {
  assert.equal(sameRichTextDocument(documentFixture(), documentFixture({}, { firstLineIndent: 0 })), true);
  assert.equal(sameRichTextDocument(documentFixture({}, { templateRow: null }), documentFixture({}, { templateRow: null, firstLineIndent: 0 })), false);
  assert.equal(sameRichTextDocument(documentFixture(), documentFixture({}, { firstLineIndent: 1 })), false);
  assert.equal(sameRichTextDocument(documentFixture(), documentFixture({}, { templateRow: '["one","other"]', firstLineIndent: 0 })), false);
});

test("external values, identities, alignment, font size, marks, links and structure still differ", () => {
  const original = documentFixture();
  for (const changed of [
    documentFixture({}, {}, "नवीनम्"), documentFixture({ ...field("answer") }),
    documentFixture({ fieldName: "Renamed" }), documentFixture({ fontSize: "32px" }),
    documentFixture({}, { textAlign: "center" }), documentFixture({}, { custom: { nested: [1, 2] } }),
    schema.node("doc", null, [schema.node("paragraph", original.firstChild!.attrs, [original.firstChild!.firstChild!.mark([
      ...original.firstChild!.firstChild!.marks, schema.marks.strong.create(),
    ])])]),
    schema.node("doc", null, [original.firstChild!, original.firstChild!]),
  ]) assert.equal(sameRichTextDocument(original, changed), false);
  const linked = (href: string) => schema.node("doc", null, [schema.node("paragraph", null, [schema.text("सूत्रम्", [schema.marks.link.create({ href })])])]);
  assert.equal(sameRichTextDocument(linked("https://example.com/1"), linked("https://example.com/2")), false);
  const first = documentFixture({}, { custom: { first: [1, { value: "same" }], second: true } });
  const reordered = documentFixture({}, { custom: { second: true, first: [1, { value: "same" }] } });
  assert.equal(sameRichTextDocument(first, reordered), true, "unknown JSON attrs compare structurally");
});
