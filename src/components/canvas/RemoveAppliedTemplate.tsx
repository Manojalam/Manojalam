"use client";
import { useUIStore } from "@/store/ui-store";
import type { CanvasTable } from "@/lib/canvas/table";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useCanvasStore } from "@/store/canvas-store";
import type { TableAddress } from "@/lib/canvas/table";

export function RemoveAppliedTemplate({ nodeId, cell, disabled, onRemoved }: { nodeId: string; cell?: TableAddress; disabled?: boolean; onRemoved: () => void }) {
  const readonly = useCanvasStore(state => {
    const node = state.nodes.find(item => item.id === nodeId);
    return !node || !!node.data.locked || state.board?.accessRole === "viewer" || state.layers.some(layer => layer.id === node.data.layerId && layer.locked);
  });
  const container = cell ? "cell" : "object";
  return <div className="space-y-1">
    <Button type="button" size="sm" variant="outline" disabled={disabled || readonly} onClick={() => {
      if (!useCanvasStore.getState().removeAppliedTemplate(nodeId, cell)) return;
      onRemoved();
      toast.success(`Template and contents removed from this ${container}.`, { action: { label: "Undo", onClick: () => useCanvasStore.getState().undo() } });
    }}>Remove template and contents</Button>
    <p className="text-xs text-muted-foreground">Leaves this {container} empty. Keeps the {container} and saved template design. Undo restores everything.</p>
  </div>;
}

export function RemoveSelectedTemplates() {
  const ids = useCanvasStore(state => state.selectedNodeIds);
  const cells = useUIStore(state => state.selectedTableCells);
  const available = useCanvasStore(state => {
    if (state.board?.accessRole === "viewer" || !ids.length) return false;
    return state.nodes.some(node => {
      if (!ids.includes(node.id) || node.data.locked || state.layers.some(layer => layer.locked && layer.id === node.data.layerId)) return false;
      if (node.type !== "table") return ids.length > 1 && !!(node.data.cardTemplateId || node.data.cardTemplateSnapshot);
      const table = node.data.table as CanvasTable | undefined;
      return table?.rows?.some(row => row.templates && Object.keys(row.templates).length);
    });
  });
  if (!available) return null;
  const range = ids.length === 1 ? cells.filter(cell => cell.nodeId === ids[0]) : [];
  const scope = ids.length === 1 ? "entire table" : `${ids.length} selected objects, including entire tables`;
  const remove = (selectionOnly: boolean) => {
    const target = selectionOnly ? `${range.length} selected cells` : scope;
    if (!window.confirm(`Remove applied templates and all contents from templated cells and objects in the ${target}? Locked items, cells and objects without templates, and saved designs will be kept.`)) return;
    const count = useCanvasStore.getState().removeSelectedTemplates(selectionOnly ? range : undefined);
    if (!count) {
      toast.info("No editable templates in this selection.");
      return;
    }
    toast.success(`Removed ${count} applied template${count === 1 ? "" : "s"} and contents.`, {
      action: { label: "Undo", onClick: () => useCanvasStore.getState().undo() },
    });
  };
  return <div className="space-y-2 border-b p-3">
    <p className="text-sm font-medium">Remove templates and contents</p>
    <p className="text-xs text-muted-foreground">Empties only templated cells and objects. Keeps saved designs, layout and locked items. Undo restores the batch.</p>
    <div className="flex flex-wrap gap-2">
      {range.length > 1 && <Button size="sm" variant="outline" onClick={() => remove(true)}>Clear {range.length} selected cells</Button>}
      <Button size="sm" variant="outline" onClick={() => remove(false)}>
        {ids.length === 1 ? "Clear entire table" : `Clear ${ids.length} selected objects`}
      </Button>
    </div>
  </div>;
}
