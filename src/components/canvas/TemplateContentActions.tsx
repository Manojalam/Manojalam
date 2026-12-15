"use client";

import { toast } from "sonner";
import { useCanvasStore } from "@/store/canvas-store";
import { useUIStore } from "@/store/ui-store";
import { cardSections, clearTemplateValues, extraRowFieldId, normalizeCardTemplates, recoverCardSections } from "@/lib/canvas/card-templates";
import { pendingTemplateEdits } from "@/lib/canvas/text-editing-session";
import { getCellTemplate, readTable, tablePlainText, updateCellSections, type TableAddress } from "@/lib/canvas/table";
import type { CardSection } from "@/lib/types";

/** Keep section management available without mounting another editor for each answer. */
export function TemplateContentActions({ nodeId, cell }: { nodeId: string; cell?: TableAddress }) {
  const sectionId = useUIStore(state => {
    const target = state.templateTextTarget;
    return target?.nodeId === nodeId && target.columnId === cell?.columnId && target.rowId === cell?.rowId
      ? target.sectionId : undefined;
  });
  const node = useCanvasStore(state => state.nodes.find(item => item.id === nodeId));
  const templateList = useCanvasStore(state => state.settings.cardTemplates);
  const locked = useCanvasStore(state => state.board?.accessRole === "viewer" || state.layers.some(layer => layer.id === node?.data.layerId && layer.locked));
  const presenting = useUIStore(state => state.presentationMode);
  if (!node || locked || presenting || node.data.locked || node.data.freeCardLayout) return null;
  const applied = cell ? getCellTemplate(readTable(node.data.table), cell.columnId, cell.rowId) : undefined;
  const template = applied?.template ?? templateList?.find(item => item.id === node.data.cardTemplateId) ?? normalizeCardTemplates([node.data.cardTemplateSnapshot])[0];
  if (!template) return null;
  const sections = applied?.sections ?? cardSections(node.data);
  const index = Math.max(0, sections.findIndex(section => section.id === sectionId));
  const section = sections[index];
  if (!section) return null;
  const select = (id: string) => useUIStore.setState({
    templateTextTarget: { nodeId, ...cell, sectionId: id, repeatId: "", fieldId: "" },
  });
  const open = (id: string, fieldId = "") => {
    pendingTemplateEdits.flush();
    select(id);
    window.dispatchEvent(new CustomEvent(cell ? "vidya:fill-template" : "vidya:edit-node", {
      detail: { nodeId, ...cell, fieldInstance: JSON.stringify([id, "", fieldId]) },
    }));
  };
  const write = (change: (items: CardSection[]) => CardSection[] | undefined) => {
    // An answer may have been typed just before the action. Always base the
    // section change on the committed contents of this object or cell.
    pendingTemplateEdits.flush();
    const state = useCanvasStore.getState();
    const owner = state.nodes.find(item => item.id === nodeId);
    if (!owner || owner.data.locked || owner.data.freeCardLayout || state.board?.accessRole === "viewer"
      || state.layers.some(layer => layer.id === owner.data.layerId && layer.locked) || useUIStore.getState().presentationMode) return;
    if (!cell) {
      if (owner.data.cardTemplateId !== template.id) return;
      const next = change(cardSections(owner.data));
      if (next) state.updateCardSections(nodeId, next);
      return next;
    }
    const current = readTable(owner.data.table);
    const content = getCellTemplate(current, cell.columnId, cell.rowId);
    if (content?.template.id !== template.id) return;
    const next = change(content.sections);
    if (!next) return;
    const table = updateCellSections(current, cell.columnId, cell.rowId, next);
    state.pushHistory();
    state.updateNodeData(nodeId, { table, text: tablePlainText(table) });
    return next;
  };
  const move = (offset: number) => {
    const moved = write(items => {
      const from = items.findIndex(item => item.id === section.id);
      if (from < 0 || !items[from + offset]) return;
      const next = [...items];
      next.splice(from, 1);
      next.splice(from + offset, 0, items[from]);
      return next;
    });
    if (moved) select(section.id);
  };
  return <div className="grid grid-cols-2 gap-1.5 text-xs [&_button]:col-span-2 [&_button]:rounded-md [&_button]:bg-foreground/5 [&_button]:px-2 [&_button]:py-2 [&_button]:text-left [&_button]:hover:bg-accent [&_button]:disabled:opacity-40">
      {sections.length > 1 && <>
        <select aria-label="Manage section" title="Choose a section to edit in the object" className="col-span-2 h-8 rounded-md border border-foreground/15 bg-card px-2" value="" onChange={event => open(event.target.value)}>
          <option value="" disabled hidden>Section {index + 1} of {sections.length}</option>
          {sections.map((item, i) => <option key={item.id} value={item.id}>Section {i + 1}</option>)}
        </select>
        <button type="button" className="col-span-1!" disabled={!index} onClick={() => move(-1)}>Move up</button>
        <button type="button" className="col-span-1!" disabled={index === sections.length - 1} onClick={() => move(1)}>Move down</button>
        {!cell && <button type="button" onClick={() => useCanvasStore.getState().moveCardSectionsToNewBox(nodeId, section.id)}>Move from this section to new box</button>}
      </>}
      <button type="button" onClick={() => {
        const id = crypto.randomUUID();
        if (write(items => [...items, { id, values: {}, extraRows: [] }])) open(id);
      }}>Add another section</button>
      <button type="button" onClick={() => {
        const next = write(items => items.map(item => item.id === section.id ? { ...item, extraRows: [...item.extraRows, ""] } : item));
        const updated = next?.find(item => item.id === section.id);
        if (updated) open(updated.id, extraRowFieldId(updated.extraRows.length - 1));
      }}>Add my own row</button>
      {sections.some(item => item.editedText) && <button type="button" onClick={() => {
        write(items => {
          const result = recoverCardSections(template, items);
          toast.info(result.recoveredCount ? `Recovered ${result.recoveredCount} fields.` : "No additional fields recognized.");
          return result.recoveredCount ? result.sections : undefined;
        });
      }}>Recognize object text</button>}
      <button type="button" onClick={() => {
        if (write(clearTemplateValues)) toast.success("Cleared template values.", { action: { label: "Undo", onClick: () => useCanvasStore.getState().undo() } });
      }}>Clear template values</button>
      {!cell && <button type="button" onClick={() => useCanvasStore.getState().detachCardTemplate(nodeId)}>Detach template, keep text</button>}
  </div>;
}
