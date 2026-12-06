import assert from "node:assert/strict";
import test from "node:test";
import { getSchema, type Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { EditorState, TextSelection } from "@tiptap/pm/state";
import { fontFamilyLabel, renderedSelectionFont } from "./rich-text-font";

function fixture(cursor = false) {
  const schema = getSchema([StarterKit]);
  const doc = schema.nodes.doc.create(null, [schema.nodes.paragraph.create(null, [
    schema.text("sutra"), schema.text("meaning", [schema.marks.italic.create()]),
  ])]);
  const state = EditorState.create({ schema, doc, selection: TextSelection.create(doc, cursor ? 6 : 1, 6) });
  const styles = new Map([
    [1, { fontSize: "24.5px", fontFamily: '"Noto Serif Devanagari", serif' }],
    [6, { fontSize: "19.6px", fontFamily: '"Noto Serif Devanagari", serif' }],
  ]);
  const editor = {
    isInitialized: true, isDestroyed: false, state,
    view: {
      dom: { ownerDocument: { defaultView: { getComputedStyle: (element: { style: object }) => element.style } } },
      nodeDOM: (position: number) => ({ nodeType: 1, style: styles.get(position) }),
    },
  } as unknown as Editor;
  return { editor, styles };
}

test("unmarked selection shows inherited font and fractional size", () => {
  const { editor } = fixture();
  assert.deepEqual(renderedSelectionFont(editor), { size: "24.5px", family: '"Noto Serif Devanagari", serif' });
});

test("meaning and sutra report mixed sizes but retain their shared font", () => {
  const { editor, styles } = fixture();
  const ranges = [{ from: 1, to: 13 }];
  assert.equal(renderedSelectionFont(editor, ranges).size, "mixed");
  assert.equal(renderedSelectionFont(editor, ranges).family, '"Noto Serif Devanagari", serif');
  styles.set(6, { fontSize: "24.5px", fontFamily: "Arial, sans-serif" });
  assert.equal(renderedSelectionFont(editor, ranges).size, "24.5px");
  assert.equal(renderedSelectionFont(editor, ranges).family, "mixed");
});

test("cursor at the end of a text run uses that run, not the following meaning", () => {
  assert.equal(renderedSelectionFont(fixture(true).editor).size, "24.5px");
});

test("disjoint selections and readable font names", () => {
  assert.equal(renderedSelectionFont(fixture().editor, [{ from: 1, to: 3 }, { from: 7, to: 9 }]).size, "mixed");
  assert.equal(fontFamilyLabel('"Noto Serif Devanagari", serif'), "Noto Serif Devanagari");
  assert.equal(fontFamilyLabel("'My Custom Font', serif"), "My Custom Font");
  assert.equal(fontFamilyLabel("mixed"), "Mixed");
});
