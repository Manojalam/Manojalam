"use client";

import { useCanvasStore } from "@/store/canvas-store";

/** Let the Matrix paint one shared border without changing authored cell styles. */
export function useMatrixSharedBorder(nodeId: string, data: Record<string, unknown>): boolean {
  const rootId = data.layoutMode === "matrix" ? nodeId
    : typeof data.matrixRootId === "string" ? data.matrixRootId : null;
  return useCanvasStore((state) => data.matrixCell === true && rootId !== null
    && state.nodes.find((node) => node.id === rootId)?.data.matrixBorderFillGaps === true);
}
