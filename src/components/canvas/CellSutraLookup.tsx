"use client";

import { MousePointerClick, SlidersHorizontal } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { useCanvasStore } from "@/store/canvas-store";
import { useUIStore } from "@/store/ui-store";
import { supportsContentTemplate } from "@/lib/canvas/apply-content-template";
import { TEXT_TOOL_EVENT, type TextToolAction } from "@/lib/text-tools";
import { SutraLookup } from "./SutraLookup";
import { ExistingSutraMeanings } from "./ExistingSutraMeanings";
import { PropertyGroup } from "./PropertyGroup";
import { nextSutraMatrixCell, type SutraAdvance } from "@/lib/canvas/sutra-next-cell";

function InsertionOptions({ destination }: { destination: "table" | "matrix" | "object" }) {
  const delimiter = useUIStore(state => state.appSettings.sutraDelimiter);
  const advance = useUIStore(state => state.appSettings.sutraAdvance);
  const hasCells = destination !== "object";
  return <PropertyGroup label="Insertion options" icon={SlidersHorizontal} defaultOpen rememberKey="sutra-insertion"
    description={hasCells ? "Separator and next cell" : "Separator between sūtras"}>
    <label className="flex items-center justify-between gap-2 text-xs font-medium">
      Separator between sūtras
      <Input aria-label="Separator between sūtras for selected cell or object" value={delimiter} maxLength={80}
        placeholder="None" className="h-8 w-20 bg-background text-center"
        onChange={event => useUIStore.getState().updateAppSettings({ sutraDelimiter: event.target.value })} />
    </label>
    {hasCells && <label className="block text-xs font-medium">
      After inserting a sūtra
      <select aria-label="After inserting a sūtra" className="mt-1.5 block h-8 w-full rounded-md border border-input bg-background px-2 font-normal" value={advance}
        onChange={event => useUIStore.getState().updateAppSettings({ sutraAdvance: event.target.value as SutraAdvance })}>
        <option value="stay">Stay in this cell</option>
        <option value="across">Move right, then to the next row</option>
        <option value="down">Move down</option>
      </select>
      {advance !== "stay" && <span className="mt-1.5 block font-normal leading-relaxed text-foreground/75">
        {destination === "table" ? "Adds a row if needed. Focus stays in search." : "Stays within this group. Focus stays in search."}
      </span>}
    </label>}
  </PropertyGroup>;
}

/** The same entry point for selected objects and table cells, even before editing. */
export function CellSutraLookup() {
  const node = useCanvasStore(state => state.selectedNodeIds.length === 1
    ? state.nodes.find(item => item.id === state.selectedNodeIds[0]) : undefined);
  const layerLocked = useCanvasStore(state => state.layers.some(layer => layer.id === node?.data.layerId && layer.locked));
  const viewer = useCanvasStore(state => state.board?.accessRole === "viewer");
  const cell = useUIStore(state => state.tableTextCell);
  const advance = useUIStore(state => state.appSettings.sutraAdvance);
  const target = node?.type === "table" ? cell?.nodeId === node.id ? cell : null : undefined;
  if (!node || !supportsContentTemplate(node) || viewer || layerLocked || node.data.locked || target === null) {
    const hint = viewer ? "You need edit access to insert sūtras."
      : layerLocked ? "Unlock the layer to insert a sūtra."
      : node?.data.locked ? "Unlock this object to insert a sūtra."
      : target === null ? "Choose a table cell to insert a sūtra or edit a meaning."
      : "Select one text object or cell to insert a sūtra or edit a meaning.";
    return <section data-universal-text-tools="sutra-lookup" aria-label="Sūtra lookup" className="flex items-start gap-2.5 border-b border-foreground/10 p-3">
      <MousePointerClick size={16} aria-hidden className="mt-0.5 shrink-0 text-primary" />
      <p className="text-xs leading-relaxed text-foreground/80">{hint}</p>
    </section>;
  }
  return <section data-universal-text-tools="sutra-lookup" aria-label="Sūtra lookup">
    <SutraLookup label="selected cell or object" insertion panel onChoose={({ text, href, delimiter, meaning, meaningPosition, meaningScale }) => {
        const state = useCanvasStore.getState();
        const current = state.nodes.find(item => item.id === node.id);
        if (!current || state.selectedNodeIds.length !== 1 || state.selectedNodeIds[0] !== node.id || current.data.locked || state.board?.accessRole === "viewer" || state.layers.some(layer => layer.id === current.data.layerId && layer.locked)) return;
        const root = document.querySelector(`[data-testid="rf__node-${CSS.escape(node.id)}"]`);
        const container = target ? Array.from(root?.querySelectorAll<HTMLElement>('[data-row][data-column]') ?? []).find(item => item.dataset.row === target.rowId && item.dataset.column === target.columnId) : root;
        const editors = container?.querySelectorAll<HTMLElement>('.tiptap.ProseMirror');
        const editor = editors?.length === 1 ? editors[0] : container?.querySelector<HTMLElement>('.tiptap.ProseMirror[contenteditable="true"]');
        if (!editor) { toast.error("Click inside the field where you want to insert the sūtra."); return; }
        editor.dispatchEvent(new CustomEvent<TextToolAction>(TEXT_TOOL_EVENT, { bubbles: true, detail: { type: "insert-sutra", value: text, href, delimiter, meaning, meaningPosition, meaningScale, allowInactive: true } }));
        if (advance === "stay") return;
        if (target) {
          window.dispatchEvent(new CustomEvent("vidya:select-sutra-table-cell", { detail: { nodeIds: [node.id], from: target, direction: advance } }));
        } else if (current.data.matrixCell) {
          const next = nextSutraMatrixCell(state.nodes, current, advance);
          if (!next) { toast.info("Reached the last child in this group. Staying here."); return; }
          if (next.data.locked || state.layers.some(layer => layer.id === next.data.layerId && layer.locked)) { toast.info("The next cell is locked. Staying here."); return; }
          useCanvasStore.setState(state => ({ nodes: state.nodes.map(item => ({ ...item, selected: item.id === next.id })), selectedNodeIds: [next.id], selectedEdgeIds: [] }));
          useUIStore.setState({ propertiesTab: "sutra" });
          const nextElement = document.querySelector(`[data-testid="rf__node-${CSS.escape(next.id)}"]`);
          const bounds = nextElement?.getBoundingClientRect();
          const canvas = nextElement?.closest(".react-flow")?.getBoundingClientRect();
          if (!bounds || !canvas || bounds.right < canvas.left || bounds.left > canvas.right || bounds.bottom < canvas.top || bounds.top > canvas.bottom) {
            window.dispatchEvent(new CustomEvent("vidya:fitview", { detail: { nodeIds: [next.id], forceFit: true } }));
          }
        }
      }} />
    <InsertionOptions destination={target ? "table" : node.data.matrixCell ? "matrix" : "object"} />
    <ExistingSutraMeanings key={`${node.id}:${target?.rowId ?? ""}:${target?.columnId ?? ""}`} nodeId={node.id} rowId={target?.rowId} columnId={target?.columnId} />
  </section>;
}
