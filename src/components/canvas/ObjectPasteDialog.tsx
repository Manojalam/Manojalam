"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useCanvasStore } from "@/store/canvas-store";
import { clipboardSelection, objectPasteParent, type ManojalamClipboardPayload } from "@/lib/canvas/clipboard";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

const PASTE_REQUEST = "vidya:paste-objects";
export function requestObjectPaste(payload: ManojalamClipboardPayload) {
  window.dispatchEvent(new CustomEvent(PASTE_REQUEST, { detail: payload }));
}

function paste(payload: ManojalamClipboardPayload, includeDescendants: boolean, parentId: string | null) {
  if (!useCanvasStore.getState().paste(payload, { includeDescendants, parentId })) {
    toast.error("Cannot paste into this destination. Select an unlocked parent and try again.");
    return;
  }
  toast.success(parentId ? "Pasted as a child of the selected object." : "Pasted onto the board.", { action: { label: "Undo", onClick: () => useCanvasStore.getState().undo() } });
}

export function ObjectPasteDialog() {
  const [pending, setPending] = useState<{ payload: ManojalamClipboardPayload; parentId: string | null; parentLabel: string } | null>(null);
  const [intoParent, setIntoParent] = useState(false);
  useEffect(() => {
    const request = (event: Event) => {
      const payload = (event as CustomEvent<ManojalamClipboardPayload>).detail;
      const only = clipboardSelection(payload, false);
      const state = useCanvasStore.getState();
      const candidate = objectPasteParent(state.nodes, state.selectedNodeIds);
      const parent = candidate && !state.layers.some(layer => layer.id === candidate.data.layerId && layer.locked) ? candidate : undefined;
      // Copying and immediately pasting still duplicates onto the board. Selecting
      // another destination before Paste defaults to attaching the copied roots.
      const into = !!parent && !payload.nodes.some(node => node.id === parent.id);
      if (only.nodes.length < payload.nodes.length || into) {
        setIntoParent(into);
        setPending({ payload: structuredClone(payload), parentId: parent?.id ?? null, parentLabel: String(parent?.data.text ?? "").trim().slice(0, 100) || "Selected object" });
      } else paste(payload, true, null);
    };
    window.addEventListener(PASTE_REQUEST, request);
    return () => window.removeEventListener(PASTE_REQUEST, request);
  }, []);
  const selectedCount = pending ? clipboardSelection(pending.payload, false).nodes.length : 0;
  const hasDescendants = !!pending && selectedCount < pending.payload.nodes.length;
  const confirm = (includeDescendants: boolean) => {
    if (pending) paste(pending.payload, includeDescendants, intoParent ? pending.parentId : null);
    setPending(null);
  };
  return <Dialog open={!!pending} onOpenChange={(open) => { if (!open) setPending(null); }}>
    <DialogContent>
      <DialogHeader>
        <DialogTitle>{hasDescendants ? "Paste with descendants?" : "Paste copied objects"}</DialogTitle>
        <DialogDescription>Choose whether to include the children and deeper descendants of the copied objects. Content, links and formatting are preserved.</DialogDescription>
      </DialogHeader>
      <fieldset className="space-y-2 rounded border p-3">
        <legend className="px-1 text-sm font-medium">Paste destination</legend>
        {pending?.parentId && <label className="flex items-start gap-2 text-sm"><input type="radio" name="paste-destination" checked={intoParent} onChange={() => setIntoParent(true)} /><span>As a child of: {pending.parentLabel}</span></label>}
        <label className="flex items-center gap-2 text-sm"><input type="radio" name="paste-destination" checked={!intoParent} onChange={() => setIntoParent(false)} />Onto board (no parent)</label>
      </fieldset>
      <Button onClick={() => confirm(true)}>{hasDescendants ? `With descendants (${pending?.payload.nodes.length ?? 0} objects)` : "Paste"}</Button>
      {hasDescendants && <Button variant="outline" onClick={() => confirm(false)}>Without descendants ({selectedCount} objects)</Button>}
      <Button variant="ghost" onClick={() => setPending(null)}>Cancel</Button>
    </DialogContent>
  </Dialog>;
}
