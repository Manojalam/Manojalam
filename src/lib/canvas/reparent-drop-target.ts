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

/** Only a single Matrix branch gesture may change hierarchy on drop. */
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
  const dragged = nodes.find(node => node.id === draggedNodeId);
  const rootId = dragged?.data.matrixRootId;
  if (!dragged || isLocked(dragged) || moveOnly || selectedNodeIds.length > 1
    || typeof rootId !== "string" || rootId === draggedNodeId || movingIds.has(rootId)) return null;
  return findReparentDropTarget(nodes, edges, draggedNodeId, movingIds, pointer,
    candidate => !isLocked(candidate)
      && (candidate.id === rootId || candidate.data.matrixRootId === rootId));
}
