"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useCanvasStore } from "@/store/canvas-store";
import { useUIStore } from "@/store/ui-store";
import { cardSections, clearTemplateValues, normalizeCardTemplates, recoverCardSections } from "@/lib/canvas/card-templates";
import { getCellTemplate, readTable, tablePlainText, updateCellSections, type TableAddress } from "@/lib/canvas/table";
import type { CardSection } from "@/lib/types";

/** Keep section management available without mounting another editor for each answer. */
export function TemplateContentActions({ nodeId, cell }: { nodeId: string; cell?: TableAddress }) {
  const [sectionId, setSectionId] = useState("");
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
  const write = (next: CardSection[]) => {
    const state = useCanvasStore.getState();
    if (!cell) return state.updateCardSections(nodeId, next);
    const current = readTable(state.nodes.find(item => item.id === nodeId)?.data.table);
    if (getCellTemplate(current, cell.columnId, cell.rowId)?.template.id !== template.id) return;
    const table = updateCellSections(current, cell.columnId, cell.rowId, next);
    state.pushHistory();
    state.updateNodeData(nodeId, { table, text: tablePlainText(table) });
  };
  const move = (offset: number) => {
    const next = [...sections];
    next.splice(index, 1);
    next.splice(index + offset, 0, section);
    setSectionId(section.id);
    write(next);
  };
  return <div className="grid grid-cols-2 gap-1.5 text-xs [&_button]:col-span-2 [&_button]:rounded-md [&_button]:bg-foreground/5 [&_button]:px-2 [&_button]:py-2 [&_button]:text-left [&_button]:hover:bg-accent [&_button]:disabled:opacity-40">
      {sections.length > 1 && <>
        <select aria-label="Manage section" className="col-span-2 h-8 rounded-md border border-foreground/15 bg-card px-2" value={section.id} onChange={event => setSectionId(event.target.value)}>
          {sections.map((item, i) => <option key={item.id} value={item.id}>Section {i + 1}</option>)}
        </select>
        <button type="button" className="col-span-1!" disabled={!index} onClick={() => move(-1)}>Move up</button>
        <button type="button" className="col-span-1!" disabled={index === sections.length - 1} onClick={() => move(1)}>Move down</button>
        {!cell && <button type="button" onClick={() => useCanvasStore.getState().moveCardSectionsToNewBox(nodeId, section.id)}>Move from this section to new box</button>}
      </>}
      <button type="button" onClick={() => {
        const id = crypto.randomUUID();
        setSectionId(id);
        write([...sections, { id, values: {}, extraRows: [] }]);
      }}>Add another section</button>
      <button type="button" onClick={() => write(sections.map(item => item === section ? { ...item, extraRows: [...item.extraRows, ""] } : item))}>Add my own row</button>
      {sections.some(item => item.editedText) && <button type="button" onClick={() => {
        const result = recoverCardSections(template, sections);
        if (result.recoveredCount) write(result.sections);
        toast.info(result.recoveredCount ? `Recovered ${result.recoveredCount} fields.` : "No additional fields recognized.");
      }}>Recognize object text</button>}
      <button type="button" onClick={() => {
        write(clearTemplateValues(sections));
        toast.success("Cleared template values.", { action: { label: "Undo", onClick: () => useCanvasStore.getState().undo() } });
      }}>Clear template values</button>
      {!cell && <button type="button" onClick={() => useCanvasStore.getState().detachCardTemplate(nodeId)}>Detach template, keep text</button>}
  </div>;
}
