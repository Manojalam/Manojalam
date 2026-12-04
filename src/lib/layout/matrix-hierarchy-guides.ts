import type { Edge, Node } from "@xyflow/react";
import { buildHierarchy } from "./hierarchy";
import { matrixPresentationRect as getNodeRect } from "./matrix-frames";
import { matrixCellDivisionPadding } from "./matrix-presentation";

type Box = { left: number; right: number; top: number; bottom: number };

/** Outline the union, including disconnected Fold pieces, without enclosing strangers. */
export function matrixBranchContour(boxes: Box[]): string {
  const segments: string[] = [];
  for (const box of boxes) {
    for (const [horizontal, fixed, start, end, outward] of [
      [true, box.top, box.left, box.right, -1], [true, box.bottom, box.left, box.right, 1],
      [false, box.left, box.top, box.bottom, -1], [false, box.right, box.top, box.bottom, 1],
    ] as const) {
      const sample = fixed + outward * .01;
      const covered = boxes.filter((other) => horizontal
        ? sample > other.top && sample < other.bottom
        : sample > other.left && sample < other.right)
        .map((other) => horizontal ? [other.left, other.right] : [other.top, other.bottom])
        .filter(([from, to]) => to > start && from < end).sort((a, b) => a[0] - b[0]);
      const emit = (from: number, to: number) => {
        if (to - from > .01) segments.push(horizontal ? `M${from},${fixed}H${to}` : `M${fixed},${from}V${to}`);
      };
      let cursor = start;
      for (const [from, to] of covered) {
        emit(cursor, Math.min(from, end));
        cursor = Math.max(cursor, to);
        if (cursor >= end) break;
      }
      emit(cursor, end);
    }
  }
  return [...new Set(segments)].join(" ");
}

export function matrixHierarchyGuides(nodes: Node[], edges: Edge[], selectedIds: string[]) {
  const visible = nodes.filter((node) => !node.hidden && node.type !== "frame");
  const byId = new Map(visible.map((node) => [node.id, node]));
  const hierarchy = buildHierarchy(visible, edges);
  const roots = new Map<string, { rootId: string; depth: number }>();
  for (const node of visible) {
    let cursor: string | null = node.id;
    let depth = 0;
    const seen = new Set<string>();
    while (cursor && !seen.has(cursor)) {
      seen.add(cursor);
      const parent = byId.get(cursor);
      if (parent?.data.layoutMode === "matrix") {
        if (parent.data.matrixHierarchyGuides !== false) roots.set(node.id, { rootId: cursor, depth });
        break;
      }
      cursor = hierarchy.get(cursor)?.parentId ?? null;
      depth++;
    }
  }
  const branches = [...roots].flatMap(([id, owner]) => {
    if (!owner.depth || !hierarchy.get(id)?.childIds.length) return [];
    const ids = new Set<string>();
    const collect = (current: string) => {
      if (ids.has(current) || roots.get(current)?.rootId !== owner.rootId) return;
      ids.add(current);
      for (const child of hierarchy.get(current)?.childIds ?? []) collect(child);
    };
    collect(id);
    const gap = matrixCellDivisionPadding(byId.get(owner.rootId)?.data.matrixDensity);
    const boxes = [...ids].map((child) => {
      const r = getNodeRect(byId.get(child)!);
      return { left: r.left - gap, right: r.right + gap, top: r.top - gap, bottom: r.bottom + gap };
    });
    return [{ id, depth: owner.depth, path: matrixBranchContour(boxes) }];
  });
  const selected = selectedIds.length === 1 && roots.has(selectedIds[0]) ? selectedIds[0] : null;
  const path: Array<{ id: string; label: string }> = [];
  const highlights: Array<{ id: string; role: "parent" | "selected" | "child"; rect: ReturnType<typeof getNodeRect> }> = [];
  if (selected) {
    const rootId = roots.get(selected)!.rootId;
    const add = (id: string, role: "parent" | "selected" | "child") => {
      if (roots.get(id)?.rootId === rootId && byId.has(id)) highlights.push({ id, role, rect: getNodeRect(byId.get(id)!) });
    };
    add(selected, "selected");
    const parentId = hierarchy.get(selected)?.parentId;
    if (parentId) add(parentId, "parent");
    for (const child of hierarchy.get(selected)?.childIds ?? []) add(child, "child");
    let cursor: string | null = selected;
    const seen = new Set<string>();
    while (cursor && !seen.has(cursor)) {
      seen.add(cursor);
      const node = byId.get(cursor);
      if (!node) break;
      const label = String(node.data.text ?? node.data.title ?? "Untitled cell").replace(/<[^>]*>/g, "").trim();
      path.unshift({ id: cursor, label: label || "Empty cell" });
      if (cursor === rootId) break;
      cursor = hierarchy.get(cursor)?.parentId ?? null;
    }
  }
  return { branches, highlights, path };
}
