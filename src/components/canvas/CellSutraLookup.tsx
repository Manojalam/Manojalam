"use client";

import { toast } from "sonner";
import { useCanvasStore } from "@/store/canvas-store";
import { useUIStore } from "@/store/ui-store";
import { supportsContentTemplate } from "@/lib/canvas/apply-content-template";
import { TEXT_TOOL_EVENT, type TextToolAction } from "@/lib/text-tools";
import { SutraLookup } from "./SutraLookup";

/** The same entry point for selected objects and table cells, even before editing. */
export function CellSutraLookup() {
  const nodes = useCanvasStore(state => state.nodes);
  const ids = useCanvasStore(state => state.selectedNodeIds);
  const layers = useCanvasStore(state => state.layers);
  const viewer = useCanvasStore(state => state.board?.accessRole === "viewer");
  const cell = useUIStore(state => state.tableTextCell);
  const node = ids.length === 1 ? nodes.find(item => item.id === ids[0]) : undefined;
  if (!node || !supportsContentTemplate(node)) return null;
  const target = node.type === "table" ? cell?.nodeId === node.id ? cell : null : undefined;
  const disabled = viewer || node.data.locked || layers.some(layer => layer.id === node.data.layerId && layer.locked);
  return <section data-universal-text-tools="sutra-lookup" aria-label="Sūtra lookup" className="border-b p-3">
    <h3 className="mb-2 text-sm font-semibold">Sūtra lookup</h3>
    {disabled ? <p className="text-xs text-muted-foreground">Select an editable cell or object to insert a sūtra.</p>
      : target === null ? <p className="text-xs text-muted-foreground">Select a table cell, including an empty cell, to insert a sūtra.</p>
      : <SutraLookup key={`${node.id}:${target?.rowId ?? ""}:${target?.columnId ?? ""}`} label="selected cell or object" insertion onChoose={({ text, href, delimiter }) => {
        const state = useCanvasStore.getState();
        const current = state.nodes.find(item => item.id === node.id);
        if (!current || state.selectedNodeIds.length !== 1 || state.selectedNodeIds[0] !== node.id || current.data.locked || state.board?.accessRole === "viewer" || state.layers.some(layer => layer.id === current.data.layerId && layer.locked)) return;
        const root = document.querySelector(`[data-testid="rf__node-${CSS.escape(node.id)}"]`);
        const container = target ? Array.from(root?.querySelectorAll<HTMLElement>('[data-row][data-column]') ?? []).find(item => item.dataset.row === target.rowId && item.dataset.column === target.columnId) : root;
        const editors = container?.querySelectorAll<HTMLElement>('.tiptap.ProseMirror');
        const editor = editors?.length === 1 ? editors[0] : container?.querySelector<HTMLElement>('.tiptap.ProseMirror[contenteditable="true"]');
        if (!editor) { toast.error("Click inside the field where you want to insert the sūtra."); return; }
        editor.dispatchEvent(new CustomEvent<TextToolAction>(TEXT_TOOL_EVENT, { bubbles: true, detail: { type: "insert-sutra", value: text, href, delimiter, allowInactive: true } }));
      }} />}
  </section>;
}
