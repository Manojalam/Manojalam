"use client";

import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp } from "lucide-react";
import { useCanvasStore } from "@/store/canvas-store";
import { useUIStore } from "@/store/ui-store";
import { moveTableColumn, moveTableRow, normalizeTable } from "@/lib/canvas/table";

export function TableOrderControls({ nodeId, axis: onlyAxis }: { nodeId: string; axis?: "row" | "column" }) {
  const node = useCanvasStore(state => state.nodes.find(node => node.id === nodeId));
  const locked = useCanvasStore(state => state.board?.accessRole === "viewer" || state.layers.some(layer => layer.id === node?.data.layerId && layer.locked));
  const cell = useUIStore(state => state.tableTextCell);
  if (!node || cell?.nodeId !== nodeId) return <p className="px-3 pb-2 text-xs text-muted-foreground">Select a cell to move its row or column.</p>;
  const table = normalizeTable(node.data.table);
  return <div className="grid grid-cols-2 gap-1 px-3 pb-2" aria-label="Move table rows and columns">
    {([
      ["row", -1, "Move row up", ArrowUp], ["row", 1, "Move row down", ArrowDown],
      ["column", -1, "Move column left", ArrowLeft], ["column", 1, "Move column right", ArrowRight],
    ] as const).filter(([axis]) => !onlyAxis || axis === onlyAxis).map(([axis, direction, label, Icon]) => {
      const next = axis === "row" ? moveTableRow(table, cell.rowId, direction, cell.columnId) : moveTableColumn(table, cell.columnId, direction);
      return <button key={label} type="button" aria-label={label} disabled={locked || !!node.data.locked || next === table}
        title={next === table ? "At the section edge, or no intact group can move here" : axis === "row" ? `${label} with all attached columns; merged groups stay together` : label}
        className="flex items-center justify-center gap-1 rounded border px-2 py-1 text-xs disabled:opacity-40" onMouseDown={event => event.preventDefault()}
        onClick={() => window.dispatchEvent(new CustomEvent("vidya:move-table-axis", { detail: { nodeIds: [nodeId], axis, direction, cell } }))}>
        <Icon size={14} />{label}
      </button>;
    })}
  </div>;
}
