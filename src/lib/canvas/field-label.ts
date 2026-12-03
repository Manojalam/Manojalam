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
        for (const transaction of transactions) {
          transaction.steps.forEach((step, index) => {
            const map = step.getMap();
            if (pending) pending.position = map.map(pending.position);
            map.forEach((from, to, nextFrom, nextTo) => {
              if (from === to || nextFrom !== nextTo) return;
              const doc = transaction.docs[index];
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
                pending = { position: nextFrom, marks };
              } else pending = undefined;
            });
          });
        }
        if (!pending || pending.position !== state.selection.from) return null;
        return state.tr.setStoredMarks(pending.marks);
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
