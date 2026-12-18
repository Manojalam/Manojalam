"use client";

import { Copy } from "lucide-react";
import { toast } from "sonner";
import { objectTextCopy, textClipboardFormats, type TextCopy } from "@/lib/canvas/copy-object-text";
import { selectedSearchCells } from "@/lib/canvas/search-navigation";
import { pendingTemplateEdits } from "@/lib/canvas/text-editing-session";
import { useCanvasStore } from "@/store/canvas-store";
import { useUIStore } from "@/store/ui-store";

export async function writeTextClipboard(copy: TextCopy) {
  const formats = textClipboardFormats(copy);
  if (navigator.clipboard?.write && typeof ClipboardItem !== "undefined" && formats["text/html"]) {
    await navigator.clipboard.write([new ClipboardItem({
      "text/plain": new Blob([copy.text], { type: "text/plain" }),
      "text/html": new Blob([formats["text/html"]], { type: "text/html" }),
    })]);
  } else await navigator.clipboard.writeText(copy.text);
}

export async function copyText(copy: TextCopy) {
  if (!copy.text.trim()) { toast.info("No text to copy."); return; }
  try {
    await writeTextClipboard(copy);
    toast.success("Text copied.");
  } catch {
    toast.error("Could not copy text. Check clipboard permission in this browser.");
  }
}

export function CopyTextButton({ nodeId }: { nodeId: string }) {
  return <button type="button" aria-label="Copy text" title="Copy text from the selected object or cells"
    className="rounded-md p-2 hover:bg-accent"
    onMouseDown={event => event.preventDefault()}
    onClick={() => {
      pendingTemplateEdits.flush();
      const state = useCanvasStore.getState();
      const node = state.nodes.find(item => item.id === nodeId);
      if (!node) return;
      const selection = selectedSearchCells(node, useUIStore.getState());
      void copyText(objectTextCopy(node, state.settings.cardTemplates ?? [], selection?.cells));
    }}><Copy size={15} /></button>;
}
