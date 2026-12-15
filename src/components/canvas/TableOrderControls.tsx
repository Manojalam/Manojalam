"use client";

import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp } from "lucide-react";
import { useCanvasStore } from "@/store/canvas-store";
import { useUIStore } from "@/store/ui-store";
import { canMoveTableAxis, readTable, type TableAddress } from "@/lib/canvas/table";

export function TableOrderControls({ nodeId, axis: onlyAxis, docked, target }: { nodeId: string; axis?: "row" | "column"; docked?: boolean; target?: TableAddress }) {
  const node = useCanvasStore(state => state.nodes.find(node => node.id === nodeId));
  const locked = useCanvasStore(state => state.board?.accessRole === "viewer" || state.layers.some(layer => layer.id === node?.data.layerId && layer.locked));
  const active = useUIStore(state => state.tableTextCell);
  const cell = target ?? (active?.nodeId === nodeId ? active : null);
  if (!node || !cell) return docked ? null : <p className="px-3 pb-2 text-xs text-muted-foreground">Select a cell to move its row or column.</p>;
  const table = readTable(node.data.table);
  return <div role="group" className={docked ? "grid grid-cols-2 gap-1.5" : "grid grid-cols-2 gap-1 px-3 pb-2"} aria-label="Move table rows and columns">
    {([
      ["row", -1, "Move row up", ArrowUp], ["row", 1, "Move row down", ArrowDown],
      ["column", -1, "Move column left", ArrowLeft], ["column", 1, "Move column right", ArrowRight],
    ] as const).filter(([axis]) => !onlyAxis || axis === onlyAxis).map(([axis, direction, label, Icon]) => {
      const canMove = canMoveTableAxis(table, axis, cell, direction);
      return <button key={label} type="button" aria-label={label} disabled={locked || !!node.data.locked || !canMove}
        title={!canMove ? "Cannot move past the section edge or split a merged group" : axis === "row" ? `${label} with all attached columns. Merged groups stay together.` : label}
        className="flex items-center justify-center gap-1 rounded border px-2 py-1 text-xs disabled:opacity-40" onMouseDown={event => event.preventDefault()}
        onClick={() => window.dispatchEvent(new CustomEvent("vidya:move-table-axis", { detail: { nodeIds: [nodeId], axis, direction, cell } }))}>
        <Icon size={14} aria-hidden="true" />{docked && onlyAxis ? label.replace(`${axis} `, "") : label}
      </button>;
    })}
  </div>;
}
