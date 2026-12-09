import type { Viewport } from "@xyflow/react";

const key = (boardId: string) => `manojalam:board-viewport:${boardId}`;

function isViewport(value: unknown): value is Viewport {
  if (!value || typeof value !== "object") return false;
  const view = value as Partial<Viewport>;
  return typeof view.x === "number" && Number.isFinite(view.x)
    && typeof view.y === "number" && Number.isFinite(view.y)
    && typeof view.zoom === "number" && Number.isFinite(view.zoom) && view.zoom > 0;
}

/** Each browser tab remembers its own view without creating a cloud revision. */
export function readBoardViewport(boardId: string, fallback: Viewport): Viewport {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(key(boardId)) ?? "null");
    if (isViewport(value)) return value;
  } catch { /* Storage can be unavailable or contain an older invalid value. */ }
  return fallback;
}

export function writeBoardViewport(boardId: string, viewport: Viewport): void {
  if (!isViewport(viewport)) return;
  try { sessionStorage.setItem(key(boardId), JSON.stringify(viewport)); }
  catch { /* View navigation must still work when browser storage is blocked. */ }
}
