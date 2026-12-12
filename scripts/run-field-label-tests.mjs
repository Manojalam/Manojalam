import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";

const require = createRequire(import.meta.url);
const { Schema, Slice, Fragment } = require("@tiptap/pm/model");
const { AllSelection, EditorState, TextSelection } = require("@tiptap/pm/state");
const { history, undo, redo } = require("@tiptap/pm/history");
const exports = {};
const code = ts.transpileModule(readFileSync("src/lib/canvas/field-label.ts", "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
new Function("require", "exports", code)(require, exports);
const schema = new Schema({
  nodes: { doc: { content: "paragraph+" }, paragraph: { content: "inline*", group: "block", attrs: {
    templateRow: { default: null }, templateParent: { default: null }, templateCollapsible: { default: false },
    templateCollapsed: { default: false }, templateSectionSeparator: { default: false },
    templateFontSize: { default: null }, templateFontFamily: { default: null }, textAlign: { default: null },
  } },
    text: { group: "inline" }, hardBreak: { inline: true, group: "inline" } },
  marks: { textStyle: { attrs: Object.fromEntries([
    "fieldInstance", "fieldLabel", "fieldOwner", "fieldName", "color", "fontSize", "fontFamily",
  ].map(key => [key, { default: null }])) }, strong: {}, em: {}, link: { attrs: { href: {} } } },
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
const transformed = (state, slice, dragging = null) => state.plugins.reduce((current, plugin) =>
  plugin.props.transformPasted?.(current, { state, dragging }, false) ?? current, slice);
const pasted = (state, content, kind = "paste") => {
  const transaction = state.tr.replaceSelection(transformed(state, new Slice(Fragment.fromArray(content), 0, 0))).setMeta("uiEvent", kind);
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
assert.equal(value(state), "Copied", "copied template text belongs to the destination field");
assert.equal(value(state, "other"), "", "pasting never creates a second owner of the source field");
state = pasted(initial(), [schema.text("Label", [schema.marks.textStyle.create({ fieldLabel: "manual", color: "#00ff00" })])]);
assert.equal(runs(state).find(run => run.text === "Label").attrs.fieldLabel, "manual");
assert.equal(runs(state).find(run => run.text === "Label").attrs.fieldInstance, null);

const multiline = new Slice(Fragment.fromArray([
  schema.node("paragraph", null, [schema.text("first", [schema.marks.strong.create()])]),
  schema.node("paragraph", null, [schema.text("second")]),
]), 1, 1);
state = initial();
state = apply(state, state.tr.replaceSelection(transformed(state, multiline)).setMeta("uiEvent", "paste"));
assert.equal(value(state), "firstsecond", "all inserted paragraphs retain one destination field identity");
assert.equal(value(state, "sutra"), "Rule");

state = pasted(initial(), [field("first", "other"), schema.node("hardBreak", null, null,
  [schema.marks.textStyle.create(identity("other"))]), field("second", "other")]);
assert.equal(value(state), "firstsecond", "copied marked line breaks must not block destination ownership repair");
assert.equal(value(state, "other"), "");
state.doc.descendants(node => {
  if (node.type.name === "hardBreak") assert.equal(node.marks.find(mark => mark.type.name === "textStyle")?.attrs.fieldInstance, null);
});

// Clipboard text between repeated lines must not keep the source repeat's key.
const sourceKey = identity("answer", "source");
const destinationKey = identity("answer", "destination");
const marked = (text, attrs, marks = []) => schema.text(text, [schema.marks.textStyle.create(attrs), ...marks]);
const sourceParagraph = schema.node("paragraph", { templateRow: "source", templateFontSize: "28px", templateFontFamily: "Shobhika" }, [
  marked("महि", { ...sourceKey, color: "#006600" }, [schema.marks.strong.create(), schema.marks.link.create({ href: "https://example.com/sutra" })]),
]);
const destinationParagraph = schema.node("paragraph", { templateRow: "destination" }, [
  field("+ ", "plus"), marked("महे", destinationKey), field(" [ ", "bracket"), field("सूत्रम्", "sutra"),
]);
const repeatedDoc = schema.node("doc", null, [sourceParagraph, destinationParagraph]);
const destinationFrom = sourceParagraph.nodeSize + 3;
const repeatedState = (from = destinationFrom, to = from) => EditorState.create({ doc: repeatedDoc,
  selection: TextSelection.create(repeatedDoc, from, to),
  plugins: [history(), ...exports.FieldLabel.config.addProseMirrorPlugins.call(exports.FieldLabel)] });
const copy = repeatedDoc.slice(1, 1 + "महि".length);
for (const [from, to, expected] of [
  [destinationFrom, destinationFrom + "महे".length, "महि"],
  [destinationFrom + 1, destinationFrom + 2, "महे".slice(0, 1) + "महि" + "महे".slice(2)],
  [destinationFrom + 1, destinationFrom + 1, "महे".slice(0, 1) + "महि" + "महे".slice(1)],
]) {
  const before = repeatedState(from, to);
  const after = apply(before, before.tr.replaceSelection(transformed(before, copy)).setMeta("uiEvent", "paste"));
  assert.ok(after.doc.firstChild.eq(sourceParagraph), "copy/paste must leave the source line unchanged");
  const destinationRuns = runs(after).filter(run => run.attrs?.fieldInstance === destinationKey.fieldInstance);
  assert.equal(destinationRuns.map(run => run.text).join(""), expected);
  assert.equal(runs(after).filter(run => run.attrs?.fieldInstance === sourceKey.fieldInstance).map(run => run.text).join(""), "महि");
  const inserted = destinationRuns.find(run => run.text === "महि");
  assert.equal(inserted.attrs.color, "#006600");
  assert.equal(inserted.marks.find(mark => mark.type.name === "link").attrs.href, "https://example.com/sutra");
  assert.ok(inserted.marks.some(mark => mark.type.name === "strong"));
}
state = repeatedState(destinationFrom + "महे".length);
assert.equal(state.storedMarks, null, "native field-end caret has no explicit stored marks");
state = apply(state, state.tr.replaceSelection(transformed(state, copy)).setMeta("uiEvent", "paste"));
assert.ok(state.doc.firstChild.eq(sourceParagraph), "paste immediately before [ never edits the source line");
assert.equal(runs(state).filter(run => run.attrs?.fieldInstance === sourceKey.fieldInstance).map(run => run.text).join(""), "महि");
assert.equal(state.doc.lastChild.textContent, "+ महेमहि [ सूत्रम्", "ambiguous boundary paste preserves text in place");
assert.equal(runs(state).filter(run => run.attrs?.fieldInstance === destinationKey.fieldInstance).map(run => run.text).join(""), "महेमहि",
  "field-end paste follows ordinary typing marks so the sidebar includes the appended text");
assert.equal(value(state, "sutra"), "सूत्रम्", "boundary paste must not move text into the sutra field");
state = repeatedState(destinationFrom + "महे [".length);
state = apply(state, state.tr.replaceSelection(transformed(state, copy)).setMeta("uiEvent", "paste"));
assert.equal(value(state, "bracket"), " [महि ", "a paste inside the bracket follows that constant's typing context");
assert.equal(value(state, "sutra"), "सूत्रम्", "paste after [ must not acquire the sutra identity");
assert.ok(state.doc.firstChild.eq(sourceParagraph));
state = repeatedState(destinationFrom + "महे".length);
state = apply(state, state.tr.setStoredMarks([]));
state = apply(state, state.tr.replaceSelection(transformed(state, copy)).setMeta("uiEvent", "paste"));
assert.equal(runs(state).filter(run => run.attrs?.fieldInstance === destinationKey.fieldInstance).map(run => run.text).join(""), "महे",
  "explicitly cleared typing marks prevent implicit field adoption");

const wholeRowCopy = new Slice(Fragment.fromArray([
  schema.node("paragraph", { templateRow: "source", templateParent: "parent", templateCollapsible: true,
    templateCollapsed: true, templateSectionSeparator: true, templateFontSize: "28px", templateFontFamily: "Shobhika", textAlign: "center" }, [
    marked("महि", sourceKey), schema.node("hardBreak"), marked("महे", { ...sourceKey, fontSize: "19px", fontFamily: "Noto Serif Devanagari" }),
  ]),
]), 1, 1);
const detachedRow = transformed(initial(), wholeRowCopy);
assert.equal(detachedRow.openStart, 1);
assert.equal(detachedRow.openEnd, 1);
assert.deepEqual({ ...detachedRow.content.firstChild.attrs }, { templateRow: null, templateParent: null, templateCollapsible: false,
  templateCollapsed: false, templateSectionSeparator: false, templateFontSize: null, templateFontFamily: null, textAlign: "center" });
assert.equal(detachedRow.content.firstChild.child(1).type.name, "hardBreak");
assert.equal(detachedRow.content.firstChild.firstChild.marks[0].attrs.fontSize, "28px");
assert.equal(detachedRow.content.firstChild.firstChild.marks[0].attrs.fontFamily, "Shobhika");
assert.equal(detachedRow.content.firstChild.lastChild.marks[0].attrs.fontSize, "19px");
assert.equal(detachedRow.content.firstChild.lastChild.marks[0].attrs.fontFamily, "Noto Serif Devanagari");
assert.equal(transformed(initial(), wholeRowCopy, { move: true }), wholeRowCopy, "internal drag/move semantics remain unchanged");
assert.equal(transformed(initial(), wholeRowCopy, { move: false }), wholeRowCopy,
  "without a matching final drop event, a drag-start modifier must not remove ownership");
const dropView = (state, dragging, navigator, dragCopies) => ({ state, dragging,
  dom: { ownerDocument: { defaultView: { navigator } } },
  someProp(name, callback) { if (name === "dragCopies" && dragCopies) callback(dragCopies); },
});
const captureDrop = (state, view, event) => state.plugins.forEach(plugin => {
  const result = plugin.props.handleDOMEvents?.drop?.(view, event);
  assert.ok(!result, "ownership handling must leave native drop placement/deletion/selection active");
});
const transformWithView = (state, view) => state.plugins.reduce((slice, plugin) =>
  plugin.props.transformPasted?.(slice, view, false) ?? slice, wholeRowCopy);
for (const navigator of [{ platform: "Win32" }, { platform: "MacIntel" },
  { platform: "iPad", vendor: "Apple Computer, Inc.", userAgent: "Mobile/15E148", maxTouchPoints: 5 }]) {
  const mac = navigator.platform !== "Win32";
  for (const startMove of [true, false]) for (const finalCopy of [true, false]) {
    const state = initial();
    const view = dropView(state, { move: startMove }, navigator);
    captureDrop(state, view, { ctrlKey: mac ? false : finalCopy, altKey: mac ? finalCopy : false });
    const result = transformWithView(state, view);
    assert.equal(result.content.firstChild.attrs.templateRow, finalCopy ? null : "source",
      `ownership must follow final ${finalCopy ? "copy" : "move"}, not drag-start ${startMove ? "move" : "copy"} on ${navigator.platform}`);
    if (!finalCopy) assert.equal(result, wholeRowCopy);
  }
}
for (const forcedCopy of [false, true]) {
  const state = initial();
  const view = dropView(state, { move: !forcedCopy }, { platform: "Win32" }, () => forcedCopy);
  captureDrop(state, view, { ctrlKey: !forcedCopy, altKey: false });
  assert.equal(transformWithView(state, view).content.firstChild.attrs.templateRow, forcedCopy ? null : "source",
    "public dragCopies override takes precedence over platform modifiers");
}
{
  const state = initial();
  const view = dropView(state, { move: false }, { platform: "Win32" });
  captureDrop(state, view, { ctrlKey: true, altKey: false });
  await Promise.resolve();
  assert.equal(transformWithView(state, view), wholeRowCopy, "an unconsumed drop capture expires after the event");
  captureDrop(state, view, { ctrlKey: false, altKey: false });
  view.dragging = null;
  assert.equal(transformWithView(state, view).content.firstChild.attrs.templateRow, null,
    "a preceding move drop must not suppress ordinary clipboard sanitization");
  assert.equal(transformWithView(state, dropView(state, { move: false }, { platform: "Win32" })), wholeRowCopy,
    "a consumed event must not affect another drag");
  captureDrop(state, view, { ctrlKey: true, altKey: false });
  view.dragging = { move: true };
  assert.equal(transformWithView(state, view), wholeRowCopy, "a different drag must not consume old drop intent");
}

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

// Exercise the actual persisted-value capture and subsequent sidebar refresh.
// Transpile the local helpers in memory so this focused suite has no shared build output.
const previousTsLoader = require.extensions[".ts"];
require.extensions[".ts"] = (module, filename) => module._compile(ts.transpileModule(readFileSync(filename, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, filename);
const previousParser = globalThis.DOMParser;
try {
  const { parseHTML } = require("linkedom");
  const { getSchema } = require("@tiptap/core");
  const StarterKit = require("@tiptap/starter-kit").default;
  const { DOMParser: PMParser, DOMSerializer } = require("@tiptap/pm/model");
  const { TemplateRowCollapse } = require("../src/lib/canvas/template-row-collapse.ts");
  const { ParagraphLayout } = require("../src/lib/canvas/paragraph-layout.ts");
  const { newHomeworkTemplate, renderCardSections, cardSectionsFromText } = require("../src/lib/canvas/card-templates.ts");
  const parse = html => parseHTML(`<html><head></head><body>${html}</body></html>`).document;
  globalThis.DOMParser = class { parseFromString(html) { return parse(html); } };
  const template = newHomeworkTemplate("paste-lines");
  template.rows = [{ id: "step", indent: 0, fields: [
    { id: "dhatu", label: "Dhatu", kind: "text", color: "" },
    { id: "plus", label: "Plus", kind: "constant", constantText: " + ", constantAlways: true, color: "" },
    { id: "pratyaya", label: "Pratyaya", kind: "text", color: "" },
    { id: "open", label: "Open", kind: "constant", constantText: " [ ", constantWhenFieldId: "sutra", color: "" },
    { id: "sutra", label: "Sutra", kind: "sutra", color: "" },
    { id: "close", label: "Close", kind: "constant", constantText: " ]", constantWhenFieldId: "sutra", color: "" },
  ] }];
  const sections = [{ id: "one", extraRows: [], values: {
    dhatu: { text: "खा खाद्" }, pratyaya: { text: "इ महे", richText: "<strong>इ</strong> महे" },
    sutra: { text: "सूत्रम्", href: "https://example.com/source" },
  }, rowRepeats: [{ id: "second", rowId: "step", newLine: true, values: {
    dhatu: { text: "धा" }, pratyaya: { text: "महि" }, sutra: { text: "अन्यसूत्रम्", href: "https://example.com/destination" },
  } }] }];
  const editorSchema = getSchema([StarterKit, exports.FieldTextStyle, exports.FieldLabel, ParagraphLayout, TemplateRowCollapse]);
  const doc = PMParser.fromSchema(editorSchema).parse(parse(renderCardSections(template, sections).richText).body);
  const positions = repeat => {
    const key = JSON.stringify(["one", repeat, "pratyaya"]);
    let from = Infinity, to = 0;
    doc.descendants((node, position) => {
      if (node.isText && node.marks.some(mark => mark.attrs.fieldInstance === key)) {
        from = Math.min(from, position); to = Math.max(to, position + node.nodeSize);
      }
    });
    return { from, to };
  };
  const source = positions(""), destination = positions("second");
  for (const mode of ["replace", "append"]) {
  const before = EditorState.create({ doc, selection: TextSelection.create(doc, mode === "replace" ? destination.from : destination.to, destination.to),
    plugins: [history(), ...exports.FieldLabel.config.addProseMirrorPlugins.call(exports.FieldLabel)] });
  const after = apply(before, before.tr.replaceSelection(transformed(before, doc.slice(source.from, source.to))).setMeta("uiEvent", "paste"));
  const pastedBody = parse("").body;
  pastedBody.appendChild(DOMSerializer.fromSchema(editorSchema).serializeFragment(after.doc.content, { document: pastedBody.ownerDocument }));
  const captured = cardSectionsFromText(template, sections, pastedBody.innerHTML);
  assert.equal(captured[0].values.pratyaya.text, "इ महे", "source capture must not combine copied repeats with line breaks");
  assert.equal(captured[0].rowRepeats[0].values.pratyaya.text, mode === "replace" ? "इ महे" : "महिइ महे");
  assert.match(captured[0].rowRepeats[0].values.pratyaya.richText, /<strong>/);
  const beforeSidebar = parse(renderCardSections(template, captured).richText).body;
  const edited = structuredClone(captured);
  edited[0].rowRepeats[0].values.pratyaya = { text: "नवीनम्" };
  const afterSidebar = parse(renderCardSections(template, edited).richText).body;
  assert.equal(afterSidebar.querySelectorAll("p").length, 2, "sidebar refresh must not duplicate a row");
  assert.equal(afterSidebar.querySelectorAll("p")[0].textContent, beforeSidebar.querySelectorAll("p")[0].textContent,
    "editing the destination in the sidebar leaves the copied source row unchanged");
  assert.equal(afterSidebar.querySelectorAll("p")[1].textContent, "धा + नवीनम् [ अन्यसूत्रम् ]");
  assert.deepEqual(Array.from(afterSidebar.querySelectorAll("a")).map(link => link.getAttribute("href")),
    ["https://example.com/source", "https://example.com/destination"]);
  const reopened = cardSectionsFromText(template, JSON.parse(JSON.stringify(edited)), afterSidebar.innerHTML);
  assert.equal(reopened[0].values.pratyaya.text, "इ महे");
  assert.equal(reopened[0].rowRepeats[0].values.pratyaya.text, "नवीनम्");
  }
} finally {
  if (previousTsLoader) require.extensions[".ts"] = previousTsLoader;
  else delete require.extensions[".ts"];
  if (previousParser) globalThis.DOMParser = previousParser;
  else delete globalThis.DOMParser;
}
console.log("PASS: clipboard copies detach source ownership; destination replacements and partial pastes preserve fields, fonts and links; boundary paste stays in place; undo/redo, multiline, manual labels, drag, typing/IME and deletion remain correct.");
