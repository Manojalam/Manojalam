import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";
import { Schema, Slice, Fragment } from "@tiptap/pm/model";
import { AllSelection, EditorState, TextSelection } from "@tiptap/pm/state";
import { history, undo, redo } from "@tiptap/pm/history";

const require = createRequire(import.meta.url);
const exports = {};
const code = ts.transpileModule(readFileSync("src/lib/canvas/field-label.ts", "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
new Function("require", "exports", code)(require, exports);
const schema = new Schema({
  nodes: { doc: { content: "paragraph+" }, paragraph: { content: "inline*", group: "block" },
    text: { group: "inline" }, hardBreak: { inline: true, group: "inline" } },
  marks: { textStyle: { attrs: Object.fromEntries([
    "fieldInstance", "fieldLabel", "fieldOwner", "fieldName", "color", "fontSize",
  ].map(key => [key, { default: null }])) }, strong: {}, em: {} },
});
const identity = (name, repeat = "") => ({ fieldInstance: JSON.stringify(["section", repeat, name]),
  fieldLabel: name, fieldOwner: "card:template", fieldName: name });
const field = (text, name = "answer", extra = {}) => schema.text(text, [schema.marks.textStyle.create({ ...identity(name), ...extra })]);
const makeState = (children, from, to = from) => {
  const doc = schema.node("doc", null, [schema.node("paragraph", null, children)]);
  return EditorState.create({ doc, selection: TextSelection.create(doc, from, to),
    plugins: [history(), ...exports.FieldLabel.config.addProseMirrorPlugins.call(exports.FieldLabel)] });
};
const apply = (state, transaction) => state.applyTransaction(transaction).state;
const pasted = (state, content, kind = "paste") => {
  const transaction = state.tr.replaceSelection(new Slice(Fragment.fromArray(content), 0, 0)).setMeta("uiEvent", kind);
  // Native handleDrop selects its inserted content instead of collapsing at the end.
  if (kind === "drop") transaction.setSelection(TextSelection.create(transaction.doc, state.selection.from, transaction.selection.from));
  return apply(state, transaction);
};
const runs = state => {
  const result = [];
  state.doc.descendants(node => {
    if (node.isText) result.push({ text: node.text, marks: node.marks,
      attrs: node.marks.find(mark => mark.type.name === "textStyle")?.attrs });
  });
  return result;
};
const value = (state, name = "answer") => runs(state).filter(run => run.attrs?.fieldInstance === identity(name).fieldInstance).map(run => run.text).join("");
const initial = () => makeState([field("→ ", "prefix"), field("Original"), field(" [ ", "bracket"), field("Rule", "sutra")], 3, 11);
const external = () => [schema.text("नवीनम्", [schema.marks.strong.create(), schema.marks.textStyle.create({ color: "#e11d48", fontSize: "32px" })])];

for (const kind of ["paste", "drop"]) {
  const before = initial();
  const after = pasted(before, external(), kind);
  assert.equal(after.selection.empty, kind !== "drop", "repair must preserve the native pasted/dropped selection");
  assert.equal(value(after), "नवीनम्", `${kind} replacement must retain its destination field`);
  assert.equal(value(after, "prefix"), "→ ");
  assert.equal(value(after, "bracket"), " [ ");
  assert.equal(value(after, "sutra"), "Rule");
  const inserted = runs(after).find(run => run.text === "नवीनम्");
  assert.equal(inserted.attrs.color, "#e11d48", "pasted color must remain authored");
  assert.equal(inserted.attrs.fontSize, "32px", "pasted font size must remain authored");
  assert.ok(inserted.marks.some(mark => mark.type.name === "strong"));
  for (const [key, val] of Object.entries(identity("answer"))) assert.equal(inserted.attrs[key], val);
  let undone;
  assert.equal(undo(after, transaction => { undone = apply(after, transaction); }), true);
  assert.deepEqual(undone.doc.toJSON(), before.doc.toJSON(), "undo restores all original fields and formatting");
  let redone;
  assert.equal(redo(undone, transaction => { redone = apply(undone, transaction); }), true);
  assert.deepEqual(redone.doc.toJSON(), after.doc.toJSON(), "redo restores repaired pasted identity");
}

let state = initial();
state = apply(state, state.tr.setSelection(TextSelection.create(state.doc, 5, 8)));
state = pasted(state, external());
assert.equal(value(state), "Orनवीनम्nal", "partial replacement includes pasted text in the existing value");
state = makeState([field("AB")], 2);
state = pasted(state, [schema.text("X", [schema.marks.em.create()])]);
assert.equal(value(state), "AXB", "paste strictly inside a known field keeps its identity");
assert.ok(runs(state).find(run => run.text === "X").marks.some(mark => mark.type.name === "em"));

state = initial();
state = apply(state, state.tr.deleteSelection());
assert.ok(state.storedMarks?.some(mark => mark.attrs.fieldInstance === identity("answer").fieldInstance));
state = pasted(state, external());
assert.equal(value(state), "नवीनम्", "paste after deleting the last field character uses its retained explicit marks");

state = initial();
state = apply(state, state.tr.setSelection(TextSelection.create(state.doc, 1, 11)));
state = pasted(state, external());
assert.equal(runs(state).find(run => run.text === "नवीनम्").attrs.fieldInstance, null,
  "a replacement spanning prefix and answer must not choose one arbitrary field");
state = makeState([schema.text("plain "), field("Original")], 1, 15);
state = pasted(state, external());
assert.equal(runs(state)[0].attrs.fieldInstance, null, "mixed unlabeled and labeled selection stays unlabeled");

state = pasted(initial(), [field("Copied", "other")]);
assert.equal(value(state), "", "an intentionally copied different field must not be relabeled as the destination");
assert.equal(value(state, "other"), "Copied");
state = pasted(initial(), [schema.text("Label", [schema.marks.textStyle.create({ fieldLabel: "manual", color: "#00ff00" })])]);
assert.equal(runs(state).find(run => run.text === "Label").attrs.fieldLabel, "manual");
assert.equal(runs(state).find(run => run.text === "Label").attrs.fieldInstance, null);

const multiline = new Slice(Fragment.fromArray([
  schema.node("paragraph", null, [schema.text("first", [schema.marks.strong.create()])]),
  schema.node("paragraph", null, [schema.text("second")]),
]), 1, 1);
state = initial();
state = apply(state, state.tr.replaceSelection(multiline).setMeta("uiEvent", "paste"));
assert.equal(value(state), "firstsecond", "all inserted paragraphs retain one destination field identity");
assert.equal(value(state, "sutra"), "Rule");

// Existing typing/IME/delete behavior must remain owned by ProseMirror.
for (const text of ["X", "A much longer replacement", "कृ", ""] ) {
  state = initial();
  state = apply(state, state.tr.insertText(text).setMeta("composition", 1));
  assert.equal(value(state), text);
  assert.equal(value(state, "bracket"), " [ ");
  if (!text) {
    state = apply(state, state.tr.insertText("पुनः"));
    assert.equal(value(state), "पुनः", "erasing and retyping still retains the field");
  }
}
state = initial();
state = apply(state, state.tr.setSelection(new AllSelection(state.doc)).deleteSelection());
assert.equal(state.storedMarks?.some(mark => !!mark.attrs.fieldInstance) ?? false, false,
  "multi-field deletion must not leak one arbitrary field into subsequent text");
console.log("PASS: external rich paste/drop preserves single-field identity and pasted formatting; partial/multiline paste, erase/paste, undo/redo, mixed/copied labels, typing/IME and deletion remain correct.");
