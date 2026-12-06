import type { Editor } from "@tiptap/core";
import { FONT_OPTIONS } from "../fonts";
import type { RichTextSelectionRange } from "./rich-text-toolbar";

/** CSS family names can use either quote style, and variable fonts resolve to aliases. */
export function fontFamilyLabel(family: string): string {
  if (family === "mixed") return "Mixed";
  const names = (value: string) => value.split(",").map(name => name.trim().replace(/^['"]|['"]$/g, ""));
  const actual = names(family);
  for (const name of actual) {
    const option = FONT_OPTIONS.find(option => names(option.value).find(value => !value.startsWith("var("))?.toLowerCase() === name.toLowerCase());
    if (option) return option.label;
    // Only generated font aliases should fall through to a named fallback.
    if (!name.startsWith("__") && !name.startsWith("var(")) break;
  }
  return actual[0] ?? family;
}

/** Read inherited and relative font styles in CSS pixels, independent of canvas zoom. */
export function renderedSelectionFont(editor: Editor, selectedRanges?: readonly RichTextSelectionRange[]) {
  const sizes = new Set<string>();
  const families = new Set<string>();
  if (!editor.isInitialized || editor.isDestroyed) return { size: null, family: null };
  const { view, state } = editor;
  const win = view.dom.ownerDocument.defaultView;
  if (!win) return { size: null, family: null };
  const add = (node: globalThis.Node | null) => {
    const element = node?.nodeType === 1 ? node as Element : node?.parentElement;
    if (!element) return;
    const style = win.getComputedStyle(element);
    if (style.fontSize) sizes.add(style.fontSize);
    if (style.fontFamily) families.add(style.fontFamily);
  };
  const ranges = selectedRanges?.length ? selectedRanges : [state.selection];
  for (const { from, to } of ranges) {
    if (from === to) {
      const before = state.doc.resolve(from).nodeBefore;
      add(before?.isText ? view.nodeDOM(from - before.nodeSize) : view.nodeDOM(from) ?? view.domAtPos(from).node);
      // Stored marks describe the next typed character even before it has a DOM node.
      const pending = state.storedMarks?.find(mark => mark.type.name === "textStyle")?.attrs;
      if (typeof pending?.fontSize === "string" && /^\d+(\.\d+)?px$/.test(pending.fontSize)) {
        sizes.clear(); sizes.add(pending.fontSize);
      }
      if (typeof pending?.fontFamily === "string" && pending.fontFamily) {
        families.clear(); families.add(pending.fontFamily);
      }
    } else {
      state.doc.nodesBetween(from, to, (node, position) => {
        if (node.isText) add(view.nodeDOM(position));
      });
    }
  }
  return {
    size: sizes.size > 1 ? "mixed" : sizes.values().next().value ?? null,
    family: families.size > 1 ? "mixed" : families.values().next().value ?? null,
  };
}
