"use client";

import { useState } from "react";
import { Scaling } from "lucide-react";
import { toast } from "sonner";
import { useCanvasStore } from "@/store/canvas-store";
import { useUIStore } from "@/store/ui-store";
import { normalizeBoardSutraMeanings } from "@/lib/canvas/normalize-sutra-meanings";
import { PropertyGroup } from "./PropertyGroup";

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
  return <PropertyGroup label="Board-wide sūtrārtha size" icon={Scaling} description="Set all meanings to 80% of the sūtra size">
    <section aria-label="Board sūtrārtha size" className="space-y-2 text-xs leading-relaxed">
      <p className="text-foreground/75">Set existing and new meanings to 80% of each sūtra’s size. Positions stay the same. Locked objects are skipped.</p>
      <button type="button" disabled={viewer || presentation} onClick={apply}
        className="w-full rounded-md border border-primary/40 bg-primary/10 px-3 py-2 font-medium hover:bg-primary/15 disabled:opacity-50">
        Apply 80% to all meanings on this board
      </button>
      {message && <p role="status">{message}</p>}
    </section>
  </PropertyGroup>;
}
