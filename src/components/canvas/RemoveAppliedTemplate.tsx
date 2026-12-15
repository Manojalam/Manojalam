"use client";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useCanvasStore } from "@/store/canvas-store";
import type { TableAddress } from "@/lib/canvas/table";

export function RemoveAppliedTemplate({ nodeId, cell, field, disabled, onRemoved }: { nodeId: string; cell?: TableAddress; field?: string; disabled?: boolean; onRemoved: () => void }) {
  const readonly = useCanvasStore(state => {
    const node = state.nodes.find(item => item.id === nodeId);
    return !node || !!node.data.locked || state.board?.accessRole === "viewer" || state.layers.some(layer => layer.id === node.data.layerId && layer.locked);
  });
  const container = field ? "field" : cell ? "cell" : "object";
  return <div className="space-y-1">
    <Button type="button" size="sm" variant="outline" disabled={disabled || readonly} onClick={() => {
      if (!useCanvasStore.getState().removeAppliedTemplate(nodeId, field ? { field } : cell)) return;
      onRemoved();
      toast.success(`Template and contents removed from this ${container}.`, { action: { label: "Undo", onClick: () => useCanvasStore.getState().undo() } });
    }}>Remove template and contents</Button>
    <p className="text-xs text-muted-foreground">{field ? "Keeps the field’s original text." : `Leaves this ${container} empty.`} Keeps the saved template design. Undo restores everything.</p>
  </div>;
}
