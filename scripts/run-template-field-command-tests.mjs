import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";

const require = createRequire(import.meta.url);
const { Schema } = require("@tiptap/pm/model");
const { EditorState, TextSelection } = require("@tiptap/pm/state");
const { history, undo, redo } = require("@tiptap/pm/history");
const load = path => {
  const exports = {};
  const source = ts.transpileModule(readFileSync(path, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  new Function("require", "exports", source)(require, exports);
  return exports;
};
const { assignTemplateField } = load("src/lib/canvas/template-field-command.ts");
const { FieldLabel } = load("src/lib/canvas/field-label.ts");
const schema = new Schema({
  nodes: {
    doc: { content: "paragraph+" },
    paragraph: { content: "inline*", group: "block", attrs: { templateRow: { default: null } } },
    text: { group: "inline" }, hardBreak: { inline: true, group: "inline" },
  },
  marks: {
    textStyle: { attrs: Object.fromEntries(["fieldInstance", "fieldLabel", "fieldOwner", "fieldName", "color", "fontSize", "fontFamily"].map(key => [key, { default: null }])) },
    strong: {}, em: {}, link: { attrs: { href: {} } },
  },
});
const template = { id: "template", rows: [
  { id: "row", fields: [
    { id: "dhatu", label: "Dhatu", kind: "text" },
    { id: "plus", label: "+", kind: "constant" },
    { id: "pratyaya", label: "Pratyaya", kind: "text" },
    { id: "bracket", label: "[", kind: "constant" },
  ] },
  { id: "other-row", fields: [{ id: "other", label: "Other", kind: "text" }] },
] };
const sections = [{ id: "section", values: {}, extraRows: [], rowRepeats: [{ id: "repeat", rowId: "row", values: {} }] }];
const target = { templateId: template.id, sectionId: "section", repeatId: "repeat", fieldId: "pratyaya", mode: "selection" };
const attrs = (fieldId, repeat = "repeat", extra = {}) => ({ fieldInstance: JSON.stringify(["section", repeat, fieldId]), fieldLabel: fieldId, fieldOwner: "card:template", fieldName: fieldId, ...extra });
const text = (value, fieldId, extra = {}, marks = []) => schema.text(value, [schema.marks.textStyle.create(fieldId ? attrs(fieldId, "repeat", extra) : extra), ...marks]);
const paragraph = (children, rowId = "row") => schema.node("paragraph", { templateRow: JSON.stringify(["section", rowId]) }, children);
const makeState = (children, from, to = from, paragraphs) => {
  const doc = schema.node("doc", null, paragraphs ?? [paragraph(children)]);
  return EditorState.create({ doc, selection: TextSelection.create(doc, from, to), plugins: [history(), ...FieldLabel.config.addProseMirrorPlugins.call(FieldLabel)] });
};
const apply = (state, tr) => state.applyTransaction(tr).state;
const assign = (state, override = {}, definition = template, values = sections) => assignTemplateField(state, definition, values, { ...target, ...override });
const runs = state => {
  const result = [];
  state.doc.descendants(node => { if (node.isText) result.push({ text: node.text, marks: node.marks, attrs: node.marks.find(mark => mark.type.name === "textStyle")?.attrs }); });
  return result;
};
const value = (state, fieldId) => runs(state).filter(run => run.attrs?.fieldInstance === attrs(fieldId).fieldInstance).map(run => run.text).join("");
let checks = 0;
const check = (name, test) => { test(); checks++; console.log(`PASS ${name}`); };

check("assign inherited constant text without altering text, styles, links, or neighbours", () => {
  const before = makeState([
    text("खा खाद्", "dhatu"), text(" + ", "plus"),
    text("ए", "plus", { color: "#e11d48", fontSize: "32px", fontFamily: "Sanskrit 2003" }, [schema.marks.strong.create(), schema.marks.link.create({ href: "https://example.test" })]),
    text(" [", "bracket"),
  ], 11, 12);
  const result = assign(before);
  assert.equal(result.error, undefined);
  const after = apply(before, result.transaction);
  assert.equal(after.doc.textContent, before.doc.textContent);
  assert.equal(value(after, "dhatu"), "खा खाद्");
  assert.equal(value(after, "plus"), " + ");
  assert.equal(value(after, "pratyaya"), "ए");
  const assigned = runs(after).find(run => run.text === "ए");
  for (const key of ["color", "fontSize", "fontFamily"]) assert.equal(assigned.attrs[key], runs(before).find(run => run.text === "ए").attrs[key]);
  assert.equal(assigned.attrs.fieldName, "Pratyaya");
  assert.ok(assigned.marks.some(mark => mark.type.name === "strong"));
  assert.equal(assigned.marks.find(mark => mark.type.name === "link").attrs.href, "https://example.test");
  let restored;
  assert.equal(undo(after, tr => { restored = apply(after, tr); }), true);
  assert.deepEqual(restored.doc.toJSON(), before.doc.toJSON());
  assert.equal(redo(restored, tr => { restored = apply(restored, tr); }), true);
  assert.deepEqual(restored.doc.toJSON(), after.doc.toJSON());
});

check("unmarked selected gap receives exact repeated field identity", () => {
  const before = makeState([text(" + ", "plus"), text("ए", null, { color: "red" }), text(" [", "bracket")], 4, 5);
  const result = assign(before);
  assert.equal(result.error, undefined);
  assert.equal(value(apply(before, result.transaction), "pratyaya"), "ए");
});

check("Type here targets empty field after moving cursor and preserves formatting", () => {
  let state = makeState([text(" + ", "plus", { color: "#166534", fontSize: "28px" }), text(" [", "bracket")], 4);
  state = apply(state, state.tr.setSelection(TextSelection.create(state.doc, 1)));
  state = apply(state, state.tr.setSelection(TextSelection.create(state.doc, 4)));
  const before = state.doc.toJSON();
  const result = assign(state, { mode: "caret" });
  assert.equal(result.error, undefined);
  assert.equal(result.transaction.docChanged, false);
  state = apply(state, result.transaction);
  assert.deepEqual(state.doc.toJSON(), before);
  assert.equal(state.storedMarks.find(mark => mark.type.name === "textStyle").attrs.fieldInstance, attrs("pratyaya").fieldInstance);
  state = apply(state, state.tr.insertText("ए"));
  assert.equal(value(state, "pratyaya"), "ए");
  assert.equal(runs(state).find(run => run.text === "ए").attrs.fontSize, "28px");
});

check("rejects invalid definitions, constants, section, and repeat without mutation", () => {
  const state = makeState([text("ए", "plus")], 1, 2);
  for (const override of [{ templateId: "missing" }, { sectionId: "missing" }, { repeatId: "missing" }, { fieldId: "plus" }, { fieldId: "missing" }]) assert.ok(assign(state, override).error, JSON.stringify(override));
  assert.ok(assign(state, {}, template, [{ ...sections[0], deletedRowIds: ["repeat"] }]).error);
  assert.equal(assign(state, {}, template, [{ ...sections[0], deletedRowIds: ["row"] }]).error, undefined);
  assert.ok(assign(state, {}, template, [{ ...sections[0], rowRepeats: [{ id: "repeat", rowId: "other-row", values: {} }] }]).error);
});

check("rejects cross-row, paragraph, section, owner, and inline repeat mapping", () => {
  const otherRow = makeState([], 1, 2, [paragraph([text("ए", "plus")], "other-row")]);
  assert.ok(assign(otherRow).error);
  const crossed = makeState([], 1, 5, [paragraph([text("ए", "plus")]), paragraph([text("ए", "plus")])]);
  assert.ok(assign(crossed).error);
  for (const extra of [attrs("plus", ""), { fieldInstance: JSON.stringify(["other-section", "repeat", "plus"]) }, { fieldOwner: "card:other" }]) {
    assert.ok(assign(makeState([text("ए", "plus", extra)], 1, 2)).error);
  }
  const boundary = makeState([text("+", "plus", attrs("plus", "")), text("[", "bracket")], 2);
  assert.ok(assign(boundary, { mode: "caret" }).error);
});

check("rejects ambiguous wholly unmarked repeated row but permits unique base row", () => {
  const state = makeState([text("ए")], 1, 2);
  assert.ok(assign(state).error);
  assert.equal(assign(state, { repeatId: "" }, template, [{ id: "section", values: {}, extraRows: [] }]).error, undefined);
});

check("selection and caret modes cannot accidentally use one another", () => {
  assert.ok(assign(makeState([text("ए", "plus")], 1)).error);
  assert.ok(assign(makeState([text("ए", "plus")], 1, 2), { mode: "caret" }).error);
});

check("multipart target uses its leaf identity and multi-style runs remain distinct", () => {
  const multipart = { ...template, rows: [{ id: "row", fields: [{ id: "group", kind: "multipart", parts: template.rows[0].fields }] }] };
  const before = makeState([text("ए", "plus", { color: "red" }), text("ऐ", "plus", { color: "blue" }, [schema.marks.em.create()])], 1, 3);
  const result = assign(before, {}, multipart);
  assert.equal(result.error, undefined);
  const after = apply(before, result.transaction);
  assert.equal(value(after, "pratyaya"), "एऐ");
  assert.deepEqual(runs(after).map(run => run.attrs.color), ["red", "blue"]);
  assert.ok(runs(after)[1].marks.some(mark => mark.type.name === "em"));
});

check("assignment is a separate undo step after preceding typing", () => {
  let state = makeState([text(" + ", "plus"), text(" [", "bracket")], 4);
  state = apply(state, state.tr.insertText("ए"));
  state = apply(state, state.tr.setSelection(TextSelection.create(state.doc, 4, 5)));
  const typed = state.doc.toJSON();
  state = apply(state, assign(state).transaction);
  assert.equal(value(state, "pratyaya"), "ए");
  assert.equal(undo(state, tr => { state = apply(state, tr); }), true);
  assert.deepEqual(state.doc.toJSON(), typed, "one undo removes only the assignment, not the preceding text");
});

check("line breaks inside the selected paragraph retain field ownership", () => {
  const before = makeState([text("ए", "plus"), schema.node("hardBreak", null, null, [schema.marks.textStyle.create(attrs("plus"))]), text("ऐ", "plus")], 1, 4);
  const result = assign(before);
  assert.equal(result.error, undefined);
  const after = apply(before, result.transaction);
  const lineBreak = after.doc.firstChild.child(1);
  assert.equal(lineBreak.type.name, "hardBreak");
  assert.equal(lineBreak.marks.find(mark => mark.type.name === "textStyle").attrs.fieldInstance, attrs("pratyaya").fieldInstance);
  assert.equal(after.doc.textContent, before.doc.textContent);
});

console.log(`${checks} template field assignment checks passed.`);
