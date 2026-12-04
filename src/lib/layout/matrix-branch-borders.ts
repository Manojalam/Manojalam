import type { Node } from "@xyflow/react";
import { buildHierarchy } from "./hierarchy";

export type Box = { left: number; right: number; top: number; bottom: number };
export type BorderSegment = { x1: number; y1: number; x2: number; y2: number; strokeWidth?: number; branchId?: string };

/** Outline the union without enclosing unrelated cells between disconnected pieces. */
export function matrixBranchContour(boxes: Box[]): BorderSegment[] {
  const segments: BorderSegment[] = [];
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
        if (to - from > .01) segments.push(horizontal
          ? { x1: from, y1: fixed, x2: to, y2: fixed }
          : { x1: fixed, y1: from, x2: fixed, y2: to });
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
  return [...new Map(segments.map((line) => [JSON.stringify(line), line])).values()];
}

/** Use logical ancestry, but only cells physically present in this Fold section. */
export function matrixBranchBorders(nodes: readonly Node[], rootId: string, entries: Array<{ sourceId: string; box: Box }>, baseWidth: number): BorderSegment[] {
  const hierarchy = buildHierarchy([...nodes], []);
  const byId = new Map(nodes.map(node => [node.id, node]));
  const allGroups = byId.get(rootId)?.data.matrixHierarchyBorders === true;
  const ancestors = new Map<string, Set<string>>();
  for (const entry of entries) {
    const ids = new Set<string>();
    let cursor: string | null = entry.sourceId;
    while (cursor && !ids.has(cursor)) {
      ids.add(cursor);
      if (cursor === rootId) break;
      cursor = hierarchy.get(cursor)?.parentId ?? null;
    }
    ancestors.set(entry.sourceId, ids);
  }
  // Draw deepest branches first so major group boundaries retain their weight.
  return [...hierarchy.values()].filter((item) => item.childIds.length && (byId.get(item.id)?.data.matrixChildrenGroupBorder === true || (allGroups && byId.get(item.id)?.data.matrixChildrenGroupBorder !== false)))
    .sort((a, b) => b.depth - a.depth).flatMap((item) => {
      const boxes = entries.filter((entry) => entry.sourceId !== item.id && ancestors.get(entry.sourceId)?.has(item.id)).map((entry) => entry.box);
      if (!boxes.length) return [];
      const storedWidth = byId.get(item.id)?.data.matrixChildrenBorderWidth;
      const strokeWidth = typeof storedWidth === "number" && Number.isFinite(storedWidth) ? Math.max(.5, Math.min(12, storedWidth)) : Math.max(2, baseWidth);
      // One complete enclosure around the children, including gaps between them.
      const box = { left: Math.min(...boxes.map(b => b.left)), right: Math.max(...boxes.map(b => b.right)), top: Math.min(...boxes.map(b => b.top)), bottom: Math.max(...boxes.map(b => b.bottom)) };
      return matrixBranchContour([box]).map((line) => ({ ...line, strokeWidth, branchId: item.id }));
    });
}
