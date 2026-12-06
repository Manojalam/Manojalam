import type { Edge, Node } from "@xyflow/react";
import { buildHierarchy, getLayoutOwnedSubtree } from "./hierarchy";
import {
  applyLayoutPalette,
  layoutFillScopePatch,
  matrixLevelFillColors,
  type LayoutPaletteResult,
} from "./layout-palette";
import { refreshMatrixFramePresentation } from "./matrix-frames";

export { matrixLevelFillColors } from "./layout-palette";

/** Change one level's fill while preserving cell geometry and other levels. */
export function applyMatrixLevelFillColor(
  nodes: Node[],
  edges: Edge[],
  rootId: string,
  depth: number,
  color?: string
): LayoutPaletteResult {
  const root = nodes.find(node => node.id === rootId);
  if (!root || root.data.layoutMode !== "matrix" || !Number.isSafeInteger(depth) || depth < 0) {
    return { nodes, edges };
  }
  const nextColor = color?.trim() || undefined;
  const levelFills = matrixLevelFillColors(root.data.matrixLevelFillColors);
  if (nextColor) levelFills[String(depth)] = nextColor;
  else delete levelFills[String(depth)];
  const hierarchy = buildHierarchy(nodes, edges);
  const rootDepth = hierarchy.get(rootId)?.depth ?? 0;
  const scopeIds = new Set(getLayoutOwnedSubtree(rootId, hierarchy, nodes));
  const prepared = nodes.map(node => {
    const matchesLevel = scopeIds.has(node.id)
      && (hierarchy.get(node.id)?.depth ?? rootDepth) - rootDepth === depth;
    if (node.id !== rootId && (!nextColor || !matchesLevel)) return node;
    return {
      ...node,
      data: {
        ...node.data,
        ...(node.id === rootId ? {
          matrixLevelFillColors: Object.keys(levelFills).length ? levelFills : undefined,
        } : {}),
        ...(nextColor && matchesLevel ? {
          ...layoutFillScopePatch(node.data, "cell"),
          layoutAutoFill: undefined,
        } : {}),
      },
    };
  });
  const styled = applyLayoutPalette(
    prepared, edges, hierarchy, rootId, "matrix",
    root.data.layoutColorScheme ?? root.data.radialColorScheme
  );
  return { nodes: refreshMatrixFramePresentation(styled.nodes, rootId), edges: styled.edges };
}
