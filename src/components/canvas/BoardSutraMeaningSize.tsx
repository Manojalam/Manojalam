"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useCanvasStore } from "@/store/canvas-store";
import { useUIStore } from "@/store/ui-store";
import { normalizeBoardSutraMeanings } from "@/lib/canvas/normalize-sutra-meanings";

/** One undoable update of stored board content, including off-screen cells. */
export function BoardSutraMeaningSize() {
  const viewer = useCanvasStore(state => state.board?.accessRole === "viewer");
  const presentation = useUIStore(state => state.presentationMode);
  const [message, setMessage] = useState("");
  const apply = () => {
    const state = useCanvasStore.getState();
    if (state.board?.accessRole === "viewer" || useUIStore.getState().presentationMode) return;
    const result = normalizeBoardSutraMeanings(state.nodes, 80,
      new Set(state.layers.filter(layer => layer.locked).map(layer => layer.id)));
    useUIStore.getState().updateAppSettings({ sutraMeaningScale: 80 });
    const skipped = result.skippedLockedNodes ? ` Skipped ${result.skippedLockedNodes} locked objects.` : "";
    if (!result.changedNodeIds.length) {
      setMessage((result.meaningCount ? "Recognized meanings already use 80% of their sūtra size." : "No sūtrārtha was recognized in editable objects on this board.") + skipped);
      return;
    }
    state.pushHistory();
    state.setNodes(result.nodes);
    for (const id of result.changedNodeIds) state.scheduleMatrixReflow(id);
    setMessage(`Updated sūtrārtha in ${result.changedNodeIds.length} objects to 80% of their sūtra size.${skipped}`);
    toast.success("Sūtrārtha sizes updated across the board", {
      action: { label: "Undo", onClick: () => useCanvasStore.getState().undo() },
    });
  };
  return <section aria-label="Board sūtrārtha size" className="space-y-2 border-b p-3 text-xs">
    <h3 className="text-sm font-semibold">Sūtrārtha size — whole board</h3>
    <p className="text-muted-foreground">Set every meaning to 80% of its own sūtra’s size. Includes existing meanings in Matrix cells, tables, and cards.</p>
    <button type="button" disabled={viewer || presentation} onClick={apply}
      className="w-full rounded border border-primary bg-primary/10 px-3 py-2 font-medium text-primary disabled:opacity-50">
      Apply 80% to all meanings on this board
    </button>
    <p className="text-muted-foreground">Keeps sūtra sizes and meaning positions. Also sets 80% for new meanings. Locked objects are skipped.</p>
    {message && <p role="status">{message}</p>}
  </section>;
}
