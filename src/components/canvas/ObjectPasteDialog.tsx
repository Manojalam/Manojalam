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
  const [pending, setPending] = useState<{ payload: ManojalamClipboardPayload; parentId: string | null } | null>(null);
  useEffect(() => {
    const request = (event: Event) => {
      const payload = (event as CustomEvent<ManojalamClipboardPayload>).detail;
      const only = clipboardSelection(payload, false);
      const state = useCanvasStore.getState();
      const candidate = objectPasteParent(state.nodes, state.selectedNodeIds);
      const parent = candidate && !state.layers.some(layer => layer.id === candidate.data.layerId && layer.locked) ? candidate : undefined;
      if (only.nodes.length < payload.nodes.length) {
        setPending({ payload: structuredClone(payload), parentId: parent?.id ?? null });
      } else paste(payload, true, parent?.id ?? null);
    };
    window.addEventListener(PASTE_REQUEST, request);
    return () => window.removeEventListener(PASTE_REQUEST, request);
  }, []);
  const selectedCount = pending ? clipboardSelection(pending.payload, false).nodes.length : 0;
  const confirm = (includeDescendants: boolean) => {
    if (pending) paste(pending.payload, includeDescendants, pending.parentId);
    setPending(null);
  };
  return <Dialog open={!!pending} onOpenChange={(open) => { if (!open) setPending(null); }}>
    <DialogContent>
      <DialogHeader>
        <DialogTitle>Paste with descendants?</DialogTitle>
        <DialogDescription>Choose whether to include the children and deeper descendants of the copied objects. Content, links and formatting are preserved.</DialogDescription>
      </DialogHeader>
      <Button onClick={() => confirm(true)}>With descendants ({pending?.payload.nodes.length ?? 0} objects)</Button>
      <Button variant="outline" onClick={() => confirm(false)}>Without descendants ({selectedCount} objects)</Button>
      <Button variant="ghost" onClick={() => setPending(null)}>Cancel</Button>
    </DialogContent>
  </Dialog>;
}
