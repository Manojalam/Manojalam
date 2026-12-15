"use client";

import { useEffect } from "react";
import type { TextEntryTarget } from "@/lib/canvas/text-entry";

export function useNodeTextEditRequest(nodeId: string, beginEditing: (target: TextEntryTarget | null) => void): void {
  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<{ nodeId?: string; fieldInstance?: string }>).detail;
      if (detail?.nodeId === nodeId) beginEditing(detail.fieldInstance ? { fieldInstance: detail.fieldInstance } : null);
    };
    window.addEventListener("vidya:edit-node", handler);
    return () => window.removeEventListener("vidya:edit-node", handler);
  }, [beginEditing, nodeId]);
}
