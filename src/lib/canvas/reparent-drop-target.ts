import type { Edge, Node } from "@xyflow/react";
import { getNodeRect } from "../layout/geometry";
import { buildHierarchy, getSubtree } from "../layout/hierarchy";

export interface CanvasPoint {
  x: number;
  y: number;
}

function isExternalNote(node: Node): boolean {
  return (node.data as { externalNote?: unknown } | undefined)?.externalNote === true;
}

/** Find the smallest valid parent under the pointer receiving the dragged branch. */
export function findReparentDropTarget(
  nodes: Node[],
  edges: Edge[],
  draggedNodeId: string,
  movingIds: ReadonlySet<string>,
  pointer: CanvasPoint,
  acceptsParent: (node: Node) => boolean = () => true
): string | null {
  const draggedNode = nodes.find((node) => node.id === draggedNodeId);
  if (!draggedNode || draggedNode.hidden || isExternalNote(draggedNode)) return null;

  const hierarchy = buildHierarchy(nodes, edges);
  const descendants = new Set(getSubtree(draggedNodeId, hierarchy));
  const unsupportedParentTypes = new Set(["frame", "junction", "sunburst", "relationshipDiagram"]);

  return nodes
    .filter((candidate) => {
      if (!acceptsParent(candidate)) return false;
      if (candidate.hidden || movingIds.has(candidate.id) || descendants.has(candidate.id)) return false;
      if (unsupportedParentTypes.has(candidate.type ?? "")) return false;
      if (isExternalNote(candidate)) return false;
      const rect = getNodeRect(candidate);
      return pointer.x >= rect.left && pointer.x <= rect.right
        && pointer.y >= rect.top && pointer.y <= rect.bottom;
    })
    .sort((a, b) => {
      const aRect = getNodeRect(a);
      const bRect = getNodeRect(b);
      return aRect.width * aRect.height - bRect.width * bRect.height;
    })[0]?.id ?? null;
}

/** Selected descendants stay with their selected ancestor, not alongside it. */
export function matrixReparentBranchIds(nodes: Node[], edges: Edge[], selectedIds: readonly string[]): string[] {
  const hierarchy = buildHierarchy(nodes, edges);
  const selected = new Set(selectedIds);
  return selectedIds.filter(id => {
    const seen = new Set([id]);
    let parent = hierarchy.get(id)?.parentId;
    while (parent && !seen.has(parent)) {
      if (selected.has(parent)) return false;
      seen.add(parent);
      parent = hierarchy.get(parent)?.parentId;
    }
    return true;
  });
}

/** Matrix cells may join a Matrix; ordinary overlapping shapes must not link. */
export function findMatrixReparentDropTarget(
  nodes: Node[],
  edges: Edge[],
  draggedNodeId: string,
  movingIds: ReadonlySet<string>,
  pointer: CanvasPoint,
  selectedNodeIds: readonly string[],
  moveOnly: boolean,
  isLocked: (node: Node) => boolean
): string | null {
  if (moveOnly) return null;
  const sources = selectedNodeIds.includes(draggedNodeId) ? selectedNodeIds : [draggedNodeId];
  const byId = new Map(nodes.map(node => [node.id, node]));
  const hierarchy = buildHierarchy(nodes, edges);
  const excluded = new Set(movingIds);
  for (const id of sources) {
    const node = byId.get(id);
    if (!node || node.hidden || isLocked(node) || isExternalNote(node)
      || node.data.layoutMode === "matrix" || node.data.matrixRootId === id
      || (node.data.matrixCell !== true && typeof node.data.matrixRootId !== "string")) return null;
    for (const descendant of getSubtree(id, hierarchy)) {
      if (byId.get(descendant) && isLocked(byId.get(descendant)!)) return null;
      excluded.add(descendant);
    }
  }
  return findReparentDropTarget(nodes, edges, draggedNodeId, excluded, pointer, candidate => {
    if (isLocked(candidate)) return false;
    const rootId = candidate.data.layoutMode === "matrix" ? candidate.id : candidate.data.matrixRootId;
    if (typeof rootId !== "string" || excluded.has(rootId) || !byId.has(rootId)) return false;
    // Detached copies can join any Matrix; existing cells stay within their Matrix.
    return sources.every(id => !byId.get(id)?.data.matrixRootId || byId.get(id)?.data.matrixRootId === rootId);
  });
}
