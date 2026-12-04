import { Extension } from "@tiptap/core";
import { Plugin } from "@tiptap/pm/state";
import type { Mark } from "@tiptap/pm/model";

/** Labels are inline metadata, so clipboard slices retain them even across paragraphs. */
export const FieldLabel = Extension.create({
  name: "fieldLabel",
  addProseMirrorPlugins() {
    return [new Plugin({
      appendTransaction(transactions, _oldState, state) {
        if (!state.selection.empty) return null;
        // Once the last character disappears there is no inline node left to
        // carry its identity. Keep its marks for the next keystroke instead of
        // inheriting the neighbouring prefix/field at the collapsed cursor.
        let pending: { position: number; marks: readonly Mark[] } | undefined;
        const repairs: { from: number; to: number; mark: Mark }[] = [];
        for (const transaction of transactions) {
          transaction.steps.forEach((step, index) => {
            const map = step.getMap();
            if (pending) pending.position = map.map(pending.position);
            for (const repair of repairs) {
              repair.from = map.map(repair.from, 1);
              repair.to = map.map(repair.to, -1);
            }
            if (transaction.getMeta("uiEvent") === "paste" || transaction.getMeta("uiEvent") === "drop") return;
            map.forEach((from, to, nextFrom, nextTo) => {
              const doc = transaction.docs[index];
              const after = transaction.docs[index + 1] ?? transaction.doc;
              if (from === to || !doc.resolve(from).parent.inlineContent || !doc.resolve(from).sameParent(doc.resolve(to))) return;
              const beforeText = doc.textBetween(from, to, "", "\ufffc");
              const afterText = after.textBetween(nextFrom, nextTo, "", "\ufffc");
              if (beforeText.length <= afterText.length) return;
              let prefix = 0, suffix = 0;
              while (prefix < afterText.length && beforeText[prefix] === afterText[prefix]) prefix++;
              while (suffix < afterText.length - prefix && beforeText.at(-suffix - 1) === afterText.at(-suffix - 1)) suffix++;
              if (prefix + suffix !== afterText.length) return;
              // Chrome may serialize a deletion as replacing the field AND its
              // unchanged neighbour, giving the neighbour the deleted field's
              // mark. Restore metadata on surviving text; never rewrite text or
              // intercept keyboard/IME deletion semantics.
              const preserve = (start: number, end: number, target: number) => {
                if (start === end) return;
                doc.nodesBetween(start, end, (node, position) => {
                  const mark = node.marks.find(mark => mark.type.name === "textStyle");
                  if (!node.isText || !mark?.attrs.fieldInstance) return;
                  const a = Math.max(start, position), b = Math.min(end, position + node.nodeSize);
                  repairs.push({ from: target + a - start, to: target + b - start, mark });
                });
              };
              preserve(from, from + prefix, nextFrom);
              preserve(to - suffix, to, nextTo - suffix);
              from += prefix;
              to -= suffix;
              let marks: readonly Mark[] | undefined;
              let identity: string | undefined;
              let mixed = false;
              doc.nodesBetween(from, to, node => {
                if (!node.isText) return;
                const key = node.marks.find(mark => mark.type.name === "textStyle")?.attrs.fieldInstance;
                if (!key || (identity && identity !== key)) mixed = true;
                identity = key;
                marks ??= node.marks;
              });
              // A row/multi-field deletion must not turn later text into that field.
              if (!mixed && identity && marks && doc.resolve(from).sameParent(doc.resolve(to))) {
                pending = { position: nextFrom + prefix, marks };
              } else pending = undefined;
            });
          });
        }
        const result = state.tr;
        for (const repair of repairs) {
          if (repair.from >= repair.to) continue;
          result.doc.nodesBetween(repair.from, repair.to, (node, position) => {
            if (!node.isText || repair.mark.isInSet(node.marks)) return;
            result.addMark(Math.max(position, repair.from), Math.min(position + node.nodeSize, repair.to), repair.mark);
          });
        }
        if (pending?.position === state.selection.from) result.setStoredMarks(pending.marks);
        return result.steps.length || result.storedMarksSet ? result : null;
      },
    })];
  },
  addGlobalAttributes() {
    return [{ types: ["textStyle"], attributes: Object.fromEntries([
      ["fieldLabel", "data-field-label"], ["fieldOwner", "data-field-owner"], ["fieldName", "data-field-name"], ["fieldInstance", "data-field-instance"],
    ].map(([key, attribute]) => [key, {
      default: null,
      parseHTML: (element: HTMLElement) => element.getAttribute(attribute) ?? element.parentElement?.closest(`[${attribute}]`)?.getAttribute(attribute) ?? null,
      renderHTML: (attrs: Record<string, unknown>) => attrs[key] ? { [attribute]: attrs[key] } : {},
    }])) }];
  },
});
