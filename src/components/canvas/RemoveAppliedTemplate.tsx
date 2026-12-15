"use client";
import { toast } from "sonner";
import { CircleMinus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useCanvasStore } from "@/store/canvas-store";
import type { TableAddress } from "@/lib/canvas/table";

export function RemoveAppliedTemplate({ nodeId, cell, field, disabled, onRemoved, compact }: { nodeId: string; cell?: TableAddress; field?: string; disabled?: boolean; onRemoved: () => void; compact?: boolean }) {
  const readonly = useCanvasStore(state => {
    const node = state.nodes.find(item => item.id === nodeId);
    return !node || !!node.data.locked || state.board?.accessRole === "viewer" || state.layers.some(layer => layer.id === node.data.layerId && layer.locked);
  });
  const container = field ? "field" : cell ? "cell" : "object";
  return <div className="space-y-1">
    <Button type="button" size="sm" variant={compact ? "ghost" : "outline"} disabled={disabled || readonly}
      className={compact ? "h-auto w-full justify-start whitespace-normal px-2 py-2 text-left text-foreground/75 hover:text-destructive" : undefined}
      onClick={() => {
      if (!useCanvasStore.getState().removeAppliedTemplate(nodeId, field ? { field } : cell)) return;
      onRemoved();
      toast.success(`Template and contents removed from this ${container}.`, { action: { label: "Undo", onClick: () => useCanvasStore.getState().undo() } });
    }}>{compact && <CircleMinus aria-hidden />}Remove template and contents{compact ? " from " + container : ""}</Button>
    {!compact && <p className="text-xs text-muted-foreground">{field ? "Keeps the field’s original text." : `Leaves this ${container} empty.`} Keeps the saved template design. Undo restores everything.</p>}
  </div>;
}
