import type { LayoutMode } from "../types";

const NODE_LAYOUT_GEOMETRY_FIELDS = [
  "layoutMode",
  "mindMapSide",
  "layoutFoldCount",
  "layoutFoldBreakAfter",
  "layoutWrapAfter",
  "layoutSizeOverride",
  "listManualOverride",
  "listDensity",
  "listFoldRootMode",
  "treeManualOverride",
  "matrixDensity",
  "matrixDensityUserSet",
  "matrixCompositionMode",
  "matrixOuterBorderVisible",
  "matrixGridVisible",
  "matrixBorderFillGaps",
  "matrixBorderColor",
  "matrixLevelFillColors",
  "matrixOrientation",
  "matrixChildFlow",
  "matrixPackCompactGroups",
  "matrixIncompleteRowMode",
  "matrixEmptySlots",
  "matrixFillCellLabels",
  "matrixSiblingGap",
  "matrixWidthOverride",
  "matrixHeightOverride",
  "matrixTableWidthOverride",
  "matrixTableHeightOverride",
  "matrixTableSizeLocked",
  "matrixIntrinsicSize",
  "matrixCell",
  "matrixCellRole",
  "matrixRootId",
  "matrixColumn",
  "matrixColumnWidth",
  "matrixRowStart",
  "matrixRowSpan",
  "radialWeight",
  "radialCenterRatio",
  "radialRingWidths",
  "radialDebugLabelBoxes",
  "radialTextRotation",
  "radialChartDiameter",
  "radialRingWidth",
] as const;

const MATRIX_BRANCH_LAYOUT_OVERRIDE_FIELDS = [
  "layoutFoldCount",
  "layoutFoldBreakAfter",
  "layoutWrapAfter",
  "matrixOrientation",
  "matrixChildFlow",
  "matrixSiblingGap",
  "matrixWidthOverride",
  "matrixHeightOverride",
] as const;

const MATRIX_ROOT_LAYOUT_OVERRIDE_FIELDS = [
  "matrixCompositionMode",
  "matrixPackCompactGroups",
  "matrixIncompleteRowMode",
  "matrixFillCellLabels",
  "matrixTableWidthOverride",
  "matrixTableHeightOverride",
  "matrixTableSizeLocked",
] as const;

const EDGE_LAYOUT_ROUTING_FIELDS = [
  "layoutMode",
  "curveStyle",
  "manualRoute",
  "preserveHandles",
  "waypoints",
  "waypointOrigin",
  "labelPosition",
  "labelPathEdgeId",
  "labelOffset",
  "toolbarOffset",
  "junctionPreservedWaypoints",
  "junctionUserWaypoints",
] as const;

function omitFields(
  data: Record<string, unknown>,
  fields: readonly string[]
): Record<string, unknown> {
  let next = data;
  for (const field of fields) {
    if (!Object.prototype.hasOwnProperty.call(next, field)) continue;
    if (next === data) next = { ...data };
    delete next[field];
  }
  return next;
}

/**
 * Keep authored content, styling, and hierarchy while discarding geometry
 * owned by the source chart. The target layout must derive a fresh diagram
 * from parent/child relationships instead of inheriting old arrangement state.
 */
export function clearLayoutNodeGeometry(
  data: Record<string, unknown>
): Record<string, unknown> {
  return omitFields(data, NODE_LAYOUT_GEOMETRY_FIELDS);
}

/**
 * Restore automatic Matrix arrangement without touching authored content,
 * hierarchy, colors, or generated presentation fields needed until reflow.
 */
export function clearMatrixLayoutOverrides(
  data: Record<string, unknown>,
  isRoot = false
): Record<string, unknown> {
  let next = omitFields(data, MATRIX_BRANCH_LAYOUT_OVERRIDE_FIELDS);
  if (!isRoot) return next;

  next = omitFields(next, MATRIX_ROOT_LAYOUT_OVERRIDE_FIELDS);
  if (data.matrixOuterBorderVisible === false) {
    next = omitFields(next, ["matrixOuterBorderVisible"]);
  }
  if (data.matrixGridVisible === false) {
    next = omitFields(next, ["matrixGridVisible"]);
  }
  if (data.matrixDensityUserSet === true) {
    next = omitFields(next, ["matrixDensity", "matrixDensityUserSet"]);
  }
  return next;
}

const ROUNDED_SHAPE_DEFAULT_LAYOUTS = new Set<LayoutMode>([
  "mindMap",
  "horizontal",
  "vertical",
  "list",
  "topDown",
  "linear",
  "matrix",
]);

/**
 * Apply a target chart's initial shape once during conversion. Reflows do not
 * call this helper, so a shape selected afterward remains fully user-owned.
 */
export function applyLayoutConversionShapeDefault(
  data: Record<string, unknown>,
  nodeType: string | undefined,
  targetMode: LayoutMode
): Record<string, unknown> {
  if (nodeType !== "shape" || !ROUNDED_SHAPE_DEFAULT_LAYOUTS.has(targetMode)) return data;
  const { borderRadius: _borderRadius, ...rest } = data;
  void _borderRadius;
  return {
    ...rest,
    shapeType: "rounded",
    cornerRadiusPercent: 40,
  };
}

/** Remove route anchors owned by the source chart while retaining edge content and style. */
export function clearLayoutEdgeRouting(
  data: Record<string, unknown>
): Record<string, unknown> {
  return omitFields(data, EDGE_LAYOUT_ROUTING_FIELDS);
}

/** A generated matrix frame belongs to the converted root or a nested root in its subtree. */
export function matrixFrameBelongsToLayoutScope(
  frameRootId: string,
  layoutRootId: string,
  scopeIds: ReadonlySet<string>
): boolean {
  return frameRootId === layoutRootId || scopeIds.has(frameRootId);
}

interface LayoutNodeLike {
  id: string;
  type?: string;
  data?: unknown;
}

/** Drop persisted generated frames whose owning root is no longer a Matrix layout. */
export function removeStaleGeneratedMatrixFrames<T extends LayoutNodeLike>(
  nodes: readonly T[]
): T[] {
  const activeMatrixRoots = new Set(nodes
    .filter((node) => {
      const data = (node.data ?? {}) as Record<string, unknown>;
      return data.layoutMode === "matrix";
    })
    .map((node) => node.id));

  return nodes.filter((node) => {
    const data = (node.data ?? {}) as Record<string, unknown>;
    const frameRootId = node.type === "frame" && typeof data.matrixFrameFor === "string"
      ? data.matrixFrameFor
      : null;
    if (!frameRootId || frameRootId === "__board__") return true;
    return activeMatrixRoots.has(frameRootId);
  });
}
