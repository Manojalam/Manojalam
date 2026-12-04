"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useCanvasStore } from "@/store/canvas-store";
import { clipboardSelection, type ManojalamClipboardPayload } from "@/lib/canvas/clipboard";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

const PASTE_REQUEST = "vidya:paste-objects";
export function requestObjectPaste(payload: ManojalamClipboardPayload) {
  window.dispatchEvent(new CustomEvent(PASTE_REQUEST, { detail: payload }));
}

function paste(payload: ManojalamClipboardPayload, includeDescendants: boolean) {
  useCanvasStore.getState().paste(payload, { includeDescendants, parentId: null });
  toast.success("Pasted copied objects.", { action: { label: "Undo", onClick: () => useCanvasStore.getState().undo() } });
}

export function ObjectPasteDialog() {
  const [pending, setPending] = useState<ManojalamClipboardPayload | null>(null);
  useEffect(() => {
    const request = (event: Event) => {
      const payload = (event as CustomEvent<ManojalamClipboardPayload>).detail;
      const only = clipboardSelection(payload, false);
      if (only.nodes.length < payload.nodes.length) setPending(structuredClone(payload));
      else paste(payload, true);
    };
    window.addEventListener(PASTE_REQUEST, request);
    return () => window.removeEventListener(PASTE_REQUEST, request);
  }, []);
  const selectedCount = pending ? clipboardSelection(pending, false).nodes.length : 0;
  return <Dialog open={!!pending} onOpenChange={(open) => { if (!open) setPending(null); }}>
    <DialogContent>
      <DialogHeader>
        <DialogTitle>Paste with descendants?</DialogTitle>
        <DialogDescription>Choose whether to include the children and deeper descendants of the copied objects. Content, links and formatting are preserved.</DialogDescription>
      </DialogHeader>
      <Button onClick={() => { if (pending) paste(pending, true); setPending(null); }}>With descendants ({pending?.nodes.length ?? 0} objects)</Button>
      <Button variant="outline" onClick={() => { if (pending) paste(pending, false); setPending(null); }}>Without descendants ({selectedCount} objects)</Button>
      <Button variant="ghost" onClick={() => setPending(null)}>Cancel</Button>
    </DialogContent>
  </Dialog>;
}
