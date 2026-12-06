import type { Node } from "@xyflow/react";
import { matrixBranchBorders } from "./matrix-branch-borders";
import { createNodeRect, getNodeRect, type NodeRect } from "./geometry";
import {
  MATRIX_GRID_STROKE_WIDTH,
  matrixCellBorderRadius,
  matrixCellDivisionPadding,
  matrixGapFillPath,
  matrixGridStrokeWidth,
} from "./matrix-presentation";
import {
  getTextStyle,
  resolveBorderColor,
  resolveBorderStyle,
  resolveBorderWidth,
  resolveFillColor,
  resolveLayoutFillGradient,
  resolveSurfaceEffectData,
} from "../style-utils";
import {
  surfaceEffectExportShadowLayers,
  surfaceEffectExportStyle,
  surfaceEffectStyle,
} from "../canvas/surface-effects";
import type {
  FrameNodeData,
  MatrixFoldRepeatedCell,
  MatrixFoldSectionPresentation,
  MatrixGeneratedEmptySlot,
} from "../types";

type MatrixGridLine = NonNullable<FrameNodeData["matrixGridLines"]>[number];
type AxisSegment = {
  position: number;
  start: number;
  end: number;
  color?: string;
  depth: number;
  leadingSide: boolean;
  order: number;
};
const GRID_ALIGNMENT_TOLERANCE = 0.5;

export function matrixPresentationRect(node: Node): NodeRect {
  const data = (node.data ?? {}) as Record<string, unknown>;
  const override = data.layoutSizeOverride as Partial<{
    mode: string;
    width: number;
    height: number;
  }> | undefined;
  if (override?.mode !== "matrix" || !override.width || !override.height) {
    return getNodeRect(node);
  }
  return getNodeRect({
    ...node,
    width: undefined,
    height: undefined,
    measured: undefined,
    style: {
      ...(node.style ?? {}),
      width: override.width,
      height: override.height,
    },
  });
}

function enclosingRect(nodes: readonly Node[], padding: number): NodeRect | null {
  if (!nodes.length) return null;
  const rects = nodes.map(matrixPresentationRect);
  const left = Math.min(...rects.map((rect) => rect.left)) - padding;
  const top = Math.min(...rects.map((rect) => rect.top)) - padding;
  const right = Math.max(...rects.map((rect) => rect.right)) + padding;
  const bottom = Math.max(...rects.map((rect) => rect.bottom)) + padding;
  return createNodeRect(
    "matrix-frame-bounds",
    left,
    top,
    right - left,
    bottom - top
  );
}

function visualColors(node: Node | undefined): {
  fillColor?: string;
  borderColor?: string;
  borderStyle?: "solid" | "dashed" | "dotted";
  depth?: number;
} {
  const data = (node?.data ?? {}) as Record<string, unknown>;
  const style = (data.layoutVisualStyle ?? {}) as {
    fillColor?: string;
    paletteFillColor?: string;
    borderColor?: string;
    borderStyle?: "solid" | "dashed" | "dotted";
    depth?: number;
  };
  return { ...style, fillColor: style.paletteFillColor ?? style.fillColor };
}

function generatedEmptySlotNodes(
  root: Node | undefined,
  slots: readonly MatrixGeneratedEmptySlot[],
  scopedNodes: readonly Node[]
): Node[] {
  if (!root || !slots.length) return [];
  const rootRect = matrixPresentationRect(root);
  return slots.flatMap((slot, index) => {
    if (
      ![slot.x, slot.y, slot.width, slot.height].every(Number.isFinite)
      || slot.width <= 0
      || slot.height <= 0
    ) return [];
    const slotRect = createNodeRect("slot", rootRect.left + slot.x, rootRect.top + slot.y, slot.width, slot.height);
    // Old saved boards lack source IDs. Prefer a peer aligned with this row,
    // then the nearest body cell; never borrow a different table's palette.
    const peers = scopedNodes.filter((node) => node.id !== root.id && node.data.matrixCell === true);
    const source = peers.find((node) => node.id === slot.sourceNodeId)
      ?? [...peers].sort((a, b) => {
        const score = (node: Node) => {
          const rect = matrixPresentationRect(node);
          const sameRow = Math.abs(rect.centerY - slotRect.centerY) <= GRID_ALIGNMENT_TOLERANCE;
          return (sameRow ? 0 : 1e9) + Math.hypot(rect.centerX - slotRect.centerX, rect.centerY - slotRect.centerY);
        };
        return score(a) - score(b);
      })[0]
      ?? root;
    const sourceData = source.data as Record<string, unknown>;
    return [{
      id: `matrix-empty-slot-${root.id}-${index}`,
      type: "frame",
      position: {
        x: rootRect.left + slot.x,
        y: rootRect.top + slot.y,
      },
      data: {
        matrixEmptySlot: true,
        matrixHierarchySourceId: source.id,
        background: resolveFillColor(sourceData),
        backgroundImage: resolveLayoutFillGradient(sourceData),
      },
      style: { width: slot.width, height: slot.height },
      selectable: false,
      draggable: false,
    } satisfies Node];
  });
}

type RepeatedPresentationNode = {
  node: Node;
  source: Node;
  cell: MatrixFoldRepeatedCell;
};

function generatedRepeatedCellNodes(
  root: Node,
  section: MatrixFoldSectionPresentation,
  byId: Map<string, Node>,
  sectionIndex: number,
  cells: readonly MatrixFoldRepeatedCell[] = section.repeatedCells
): RepeatedPresentationNode[] {
  const rootRect = matrixPresentationRect(root);
  return cells.flatMap((cell, cellIndex) => {
    const source = byId.get(cell.sourceNodeId);
    if (
      !source
      || ![cell.x, cell.y, cell.width, cell.height].every(Number.isFinite)
      || cell.width <= 0
      || cell.height <= 0
    ) return [];
    return [{
      source,
      cell,
      node: {
        id: `matrix-fold-repeat-${root.id}-${sectionIndex}-${cellIndex}`,
        type: source.type,
        position: {
          x: rootRect.left + cell.x,
          y: rootRect.top + cell.y,
        },
        data: {
          ...(source.data ?? {}),
          matrixHierarchySourceId: source.id,
          layoutSizeOverride: {
            mode: "matrix",
            width: cell.width,
            height: cell.height,
          },
          matrixCell: true,
          matrixCellRole: cell.role,
        },
        style: { ...(source.style ?? {}), width: cell.width, height: cell.height },
        selectable: false,
        draggable: false,
      } satisfies Node,
    }];
  });
}

function repeatedCellText(source: Node): { html?: string; text: string } {
  const data = (source.data ?? {}) as Record<string, unknown>;
  const html = typeof data.richText === "string" && data.richText.trim()
    ? data.richText
    : undefined;
  const text = [
    "text",
    "title",
    "topic",
    "label",
    "devanagari",
    "iast",
    "translation",
    "rule",
  ]
    .map((field) => data[field])
    .find((value): value is string => typeof value === "string" && value.trim().length > 0)
    ?? "";
  return { html, text };
}

function repeatedCellRenderData(
  repeated: RepeatedPresentationNode,
  bounds: NodeRect
): NonNullable<FrameNodeData["matrixRepeatedCells"]>[number] {
  const rect = matrixPresentationRect(repeated.node);
  const data = (repeated.source.data ?? {}) as Record<string, unknown>;
  const background = resolveFillColor(data);
  const textStyle = getTextStyle(data, background);
  const content = repeatedCellText(repeated.source);
  const borderColor = resolveBorderColor(data);
  const effectStyle = surfaceEffectStyle(resolveSurfaceEffectData(data), borderColor, resolveLayoutFillGradient(data));
  const exportEffectStyle = surfaceEffectExportStyle(resolveSurfaceEffectData(data), borderColor, resolveLayoutFillGradient(data));
  const exportShadowLayers = surfaceEffectExportShadowLayers(resolveSurfaceEffectData(data), borderColor);
  const textAlign = data.textAlign === "left"
    || data.textAlign === "right"
    || data.textAlign === "justify"
    ? data.textAlign
    : "center";
  return {
    key: repeated.node.id,
    sourceNodeId: repeated.cell.sourceNodeId,
    role: repeated.cell.role,
    x: rect.left - bounds.left,
    y: rect.top - bounds.top,
    width: rect.width,
    height: rect.height,
    html: content.html,
    text: content.text,
    background,
    backgroundImage: effectStyle.backgroundImage,
    backgroundBlendMode: effectStyle.backgroundBlendMode,
    backdropFilter: effectStyle.backdropFilter,
    boxShadow: effectStyle.boxShadow,
    exportSurfaceEffectShadowLayers: exportShadowLayers.length
      ? JSON.stringify(exportShadowLayers)
      : undefined,
    exportSurfaceEffectShadow: exportEffectStyle.boxShadow,
    borderColor,
    borderStyle: resolveBorderStyle(data),
    borderWidth: resolveBorderWidth(data),
    color: typeof textStyle.color === "string" ? textStyle.color : undefined,
    fontSize: typeof textStyle.fontSize === "string" ? textStyle.fontSize : undefined,
    fontFamily: typeof textStyle.fontFamily === "string" ? textStyle.fontFamily : undefined,
    fontStyle: typeof textStyle.fontStyle === "string" ? textStyle.fontStyle : undefined,
    fontWeight: typeof textStyle.fontWeight === "string" || typeof textStyle.fontWeight === "number"
      ? textStyle.fontWeight
      : undefined,
    textAlign,
  };
}

function preferredAxisSegment(segments: readonly AxisSegment[]): AxisSegment {
  return [...segments].sort((first, second) => {
    const firstHasColor = typeof first.color === "string";
    const secondHasColor = typeof second.color === "string";
    if (firstHasColor !== secondHasColor) return firstHasColor ? -1 : 1;
    if (first.depth !== second.depth) return first.depth - second.depth;
    if (first.leadingSide !== second.leadingSide) return first.leadingSide ? -1 : 1;
    return first.order - second.order;
  })[0];
}

function mergeAxisSegments(segments: readonly AxisSegment[]): AxisSegment[] {
  const groups = new Map<number, AxisSegment[]>();
  for (const segment of segments) {
    const position = Math.round(segment.position * 2) / 2;
    groups.set(position, [...(groups.get(position) ?? []), {
      ...segment,
      position,
      start: Math.min(segment.start, segment.end),
      end: Math.max(segment.start, segment.end),
    }]);
  }

  const merged: AxisSegment[] = [];
  for (const [position, intervals] of groups) {
    const points = Array.from(new Set(
      intervals.flatMap((interval) => [interval.start, interval.end])
    )).sort((first, second) => first - second);
    for (let index = 0; index < points.length - 1; index += 1) {
      const start = points[index];
      const end = points[index + 1];
      if (end - start <= GRID_ALIGNMENT_TOLERANCE) continue;
      const midpoint = (start + end) / 2;
      const contributors = intervals.filter((interval) =>
        midpoint >= interval.start - GRID_ALIGNMENT_TOLERANCE
        && midpoint <= interval.end + GRID_ALIGNMENT_TOLERANCE
      );
      if (!contributors.length) continue;
      const preferred = preferredAxisSegment(contributors);
      const previous = merged.at(-1);
      if (
        previous
        && previous.position === position
        && previous.color === preferred.color
        && Math.abs(previous.end - start) <= GRID_ALIGNMENT_TOLERANCE
      ) {
        previous.end = end;
      } else {
        merged.push({
          ...preferred,
          position,
          start,
          end,
        });
      }
    }
  }
  return merged;
}

function rangesOverlap(
  firstStart: number,
  firstEnd: number,
  secondStart: number,
  secondEnd: number
): boolean {
  return Math.min(firstEnd, secondEnd) - Math.max(firstStart, secondStart)
    > GRID_ALIGNMENT_TOLERANCE;
}

/**
 * Resolve the rectangular grid cell surrounding one inset Matrix shape.
 * Facing sides meet halfway across any custom gap, while exposed sides retain
 * the normal density-aware inset. This produces one shared divider instead of
 * two parallel outlines and still preserves every authored cell boundary.
 */
function matrixDivisionRect(
  rect: NodeRect,
  rects: readonly NodeRect[],
  bounds: NodeRect,
  padding: number
): Pick<NodeRect, "left" | "top" | "right" | "bottom"> {
  const horizontalPeers = rects.filter((candidate) =>
    candidate.id !== rect.id
    && rangesOverlap(rect.top, rect.bottom, candidate.top, candidate.bottom)
  );
  const verticalPeers = rects.filter((candidate) =>
    candidate.id !== rect.id
    && rangesOverlap(rect.left, rect.right, candidate.left, candidate.right)
  );
  const leftNeighborEdge = Math.max(
    ...horizontalPeers
      .filter((candidate) => candidate.right <= rect.left + GRID_ALIGNMENT_TOLERANCE)
      .map((candidate) => candidate.right),
    Number.NEGATIVE_INFINITY
  );
  const rightNeighborEdge = Math.min(
    ...horizontalPeers
      .filter((candidate) => candidate.left >= rect.right - GRID_ALIGNMENT_TOLERANCE)
      .map((candidate) => candidate.left),
    Number.POSITIVE_INFINITY
  );
  const topNeighborEdge = Math.max(
    ...verticalPeers
      .filter((candidate) => candidate.bottom <= rect.top + GRID_ALIGNMENT_TOLERANCE)
      .map((candidate) => candidate.bottom),
    Number.NEGATIVE_INFINITY
  );
  const bottomNeighborEdge = Math.min(
    ...verticalPeers
      .filter((candidate) => candidate.top >= rect.bottom - GRID_ALIGNMENT_TOLERANCE)
      .map((candidate) => candidate.top),
    Number.POSITIVE_INFINITY
  );

  return {
    left: Number.isFinite(leftNeighborEdge)
      ? (leftNeighborEdge + rect.left) / 2
      : Math.max(bounds.left, rect.left - padding),
    right: Number.isFinite(rightNeighborEdge)
      ? (rect.right + rightNeighborEdge) / 2
      : Math.min(bounds.right, rect.right + padding),
    top: Number.isFinite(topNeighborEdge)
      ? (topNeighborEdge + rect.top) / 2
      : Math.max(bounds.top, rect.top - padding),
    bottom: Number.isFinite(bottomNeighborEdge)
      ? (rect.bottom + bottomNeighborEdge) / 2
      : Math.min(bounds.bottom, rect.bottom + padding),
  };
}

function matrixGridLines(
  scopedNodes: readonly Node[],
  bounds: NodeRect,
  padding: number
): MatrixGridLine[] {
  const entries = scopedNodes.map((node, order) => {
    const colors = visualColors(node);
    return {
      rect: matrixPresentationRect(node),
      color: typeof colors.borderColor === "string" ? colors.borderColor : undefined,
      depth: typeof colors.depth === "number" && Number.isFinite(colors.depth)
        ? Math.max(0, colors.depth)
        : Number.POSITIVE_INFINITY,
      order,
    };
  });
  const rects = entries.map((entry) => entry.rect);
  const vertical: AxisSegment[] = [];
  const horizontal: AxisSegment[] = [];
  for (const entry of entries) {
    const { rect, color, depth, order } = entry;
    const division = matrixDivisionRect(rect, rects, bounds, padding);
    vertical.push(
      {
        position: division.left,
        start: division.top,
        end: division.bottom,
        color,
        depth,
        leadingSide: true,
        order,
      },
      {
        position: division.right,
        start: division.top,
        end: division.bottom,
        color,
        depth,
        leadingSide: false,
        order,
      }
    );
    horizontal.push(
      {
        position: division.top,
        start: division.left,
        end: division.right,
        color,
        depth,
        leadingSide: true,
        order,
      },
      {
        position: division.bottom,
        start: division.left,
        end: division.right,
        color,
        depth,
        leadingSide: false,
        order,
      }
    );
  }

  const internalVertical = mergeAxisSegments(vertical)
    .filter((line) =>
      Math.abs(line.position - bounds.left) > GRID_ALIGNMENT_TOLERANCE
      && Math.abs(line.position - bounds.right) > GRID_ALIGNMENT_TOLERANCE
    )
    .map<MatrixGridLine>((line) => ({
      x1: line.position - bounds.left,
      y1: line.start - bounds.top,
      x2: line.position - bounds.left,
      y2: line.end - bounds.top,
      ...(line.color ? { color: line.color } : {}),
    }));
  const internalHorizontal = mergeAxisSegments(horizontal)
    .filter((line) =>
      Math.abs(line.position - bounds.top) > GRID_ALIGNMENT_TOLERANCE
      && Math.abs(line.position - bounds.bottom) > GRID_ALIGNMENT_TOLERANCE
    )
    .map<MatrixGridLine>((line) => ({
      x1: line.start - bounds.left,
      y1: line.position - bounds.top,
      x2: line.end - bounds.left,
      y2: line.position - bounds.top,
      ...(line.color ? { color: line.color } : {}),
    }));
  return [...internalHorizontal, ...internalVertical];
}

function buildMatrixFrameNode(
  root: Node,
  rootId: string,
  presentationNodes: readonly Node[],
  repeatedNodes: readonly RepeatedPresentationNode[],
  frameId: string,
  hierarchyNodes: readonly Node[],
  verticalLimits?: { top?: number; bottom?: number }
): Node | null {
  const rootColors = visualColors(root);
  const rootData = (root.data ?? {}) as Record<string, unknown>;
  const customGridColor = typeof rootData.matrixBorderColor === "string" && rootData.matrixBorderColor.trim()
    ? rootData.matrixBorderColor.trim() : undefined;
  const fillGaps = rootData.matrixBorderFillGaps === true;
  const gridBorderColor = customGridColor ?? resolveBorderColor(rootData)
    ?? rootColors.borderColor
    ?? "#334155";
  const gridBorderStyle = rootData.layoutAutoBorder !== false && rootColors.borderStyle
    ? rootColors.borderStyle
    : resolveBorderStyle(rootData);
  const gridPadding = matrixCellDivisionPadding(rootData.matrixDensity);
  const paddedBounds = enclosingRect(presentationNodes, gridPadding);
  if (!paddedBounds) return null;
  const frameTop = Math.max(paddedBounds.top, verticalLimits?.top ?? paddedBounds.top);
  const frameBottom = Math.min(paddedBounds.bottom, verticalLimits?.bottom ?? paddedBounds.bottom);
  const outerBounds = createNodeRect(paddedBounds.id, paddedBounds.left, frameTop, paddedBounds.width, frameBottom - frameTop);
  if (outerBounds.height <= 0) return null;
  const gridVisible = rootData.matrixGridVisible !== false;
  const outerBorderVisible = rootData.matrixOuterBorderVisible !== false;
  const lines = gridVisible
    ? matrixGridLines(presentationNodes, outerBounds, gridPadding).map((line) =>
        customGridColor || fillGaps ? { ...line, color: gridBorderColor } : line)
    : [];
  const gapFillPath = fillGaps ? matrixGapFillPath(
    { width: outerBounds.width, height: outerBounds.height },
    presentationNodes.map((node) => {
      const rect = matrixPresentationRect(node);
      return {
        x: rect.left - outerBounds.left,
        y: rect.top - outerBounds.top,
        width: rect.width,
        height: rect.height,
        radius: node.data.matrixEmptySlot === true
          ? 0 : matrixCellBorderRadius(node.data.matrixCellRole as string | undefined),
      };
    }),
    gridVisible,
    outerBorderVisible
  ) : undefined;
  let hierarchyLines: MatrixGridLine[] = [];
  if (!fillGaps && (rootData.matrixHierarchyBorders === true || hierarchyNodes.some(node => node.data.matrixChildrenGroupBorder === true))) {
    const rects = presentationNodes.map(matrixPresentationRect);
    const borders = matrixBranchBorders(hierarchyNodes, rootId, presentationNodes.map((node, index) => ({
      sourceId: String(node.data.matrixHierarchySourceId ?? node.id),
      box: matrixDivisionRect(rects[index], rects, outerBounds, gridPadding),
    })), 2);
    hierarchyLines = borders.map((line) => ({ ...line,
      x1: line.x1 - outerBounds.left, x2: line.x2 - outerBounds.left,
      y1: line.y1 - outerBounds.top, y2: line.y2 - outerBounds.top,
      color: gridBorderColor,
    }));
  }
  return {
    id: frameId,
    type: "frame",
    position: { x: outerBounds.left, y: outerBounds.top },
    data: {
      title: "",
      color: gridBorderColor,
      background: fillGaps ? "transparent" : rootColors.fillColor
        ? `color-mix(in srgb, ${rootColors.fillColor} 2%, transparent)`
        : "rgba(15, 23, 42, 0.01)",
      borderStyle: gridBorderStyle,
      borderWidth: matrixGridStrokeWidth(
        rootData.layoutBorderWidth ?? MATRIX_GRID_STROKE_WIDTH
      ),
      locked: true,
      matrixFrameFor: rootId,
      matrixOuterBorderVisible: outerBorderVisible,
      matrixGridVisible: gridVisible,
      matrixGridLines: lines,
      ...(gapFillPath ? { matrixGapFillPath: gapFillPath } : {}),
      matrixHierarchyLines: hierarchyLines,
      matrixEmptyCells: presentationNodes.filter((node) =>
        rootData.matrixEmptySlotFill !== false && node.data.matrixEmptySlot === true
      ).map((node) => {
        const rect = matrixPresentationRect(node);
        return {
          key: node.id,
          x: rect.left - outerBounds.left,
          y: rect.top - outerBounds.top,
          width: rect.width,
          height: rect.height,
          background: node.data.background,
          backgroundImage: node.data.backgroundImage,
        };
      }),
      matrixRepeatedCells: repeatedNodes.map((repeated) => ({
        ...repeatedCellRenderData(repeated, outerBounds),
        ...(fillGaps ? { borderWidth: 0 } : {}),
      })),
      tags: [],
    },
    style: { width: outerBounds.width, height: outerBounds.height },
    zIndex: -10,
    selectable: false,
    draggable: false,
    deletable: false,
    focusable: false,
  };
}

/** Builds independent Matrix grids, including presentation-only Fold repetitions. */
export function buildMatrixFrameNodes(
  scopedNodes: readonly Node[],
  rootId: string
): Node[] {
  if (!scopedNodes.length) return [];
  const byId = new Map(scopedNodes.map((node) => [node.id, node]));
  const root = byId.get(rootId);
  if (!root) return [];
  const rootData = (root.data ?? {}) as Record<string, unknown>;
  const storedEmptySlots = Array.isArray(rootData.matrixEmptySlots)
    ? rootData.matrixEmptySlots as MatrixGeneratedEmptySlot[]
    : [];
  const emptySlotNodes = generatedEmptySlotNodes(root, storedEmptySlots, scopedNodes);
  const storedFoldSections = Array.isArray(rootData.matrixFoldSections)
    ? rootData.matrixFoldSections as MatrixFoldSectionPresentation[]
    : [];
  if (!storedFoldSections.length) {
    const frame = buildMatrixFrameNode(
      root,
      rootId,
      [...scopedNodes, ...emptySlotNodes],
      [],
      `matrix-frame-${rootId}`,
      scopedNodes
    );
    return frame ? [frame] : [];
  }

  const rootRect = matrixPresentationRect(root);
  const dividedRoot = rootData.matrixFoldRootMode === "divided";
  const sectionFrames = storedFoldSections.flatMap((section, sectionIndex) => {
    if (
      ![section.x, section.y, section.width, section.height].every(Number.isFinite)
      || section.width <= 0
      || section.height <= 0
    ) return [];
    const sectionBounds = createNodeRect(
      `matrix-fold-section-${rootId}-${sectionIndex}`,
      rootRect.left + section.x,
      rootRect.top + section.y,
      section.width,
      section.height
    );
    const insideSection = (node: Node) => {
      const rect = matrixPresentationRect(node);
      return rect.centerX >= sectionBounds.left - GRID_ALIGNMENT_TOLERANCE
        && rect.centerX <= sectionBounds.right + GRID_ALIGNMENT_TOLERANCE
        && rect.centerY >= sectionBounds.top - GRID_ALIGNMENT_TOLERANCE
        && rect.centerY <= sectionBounds.bottom + GRID_ALIGNMENT_TOLERANCE;
    };
    const repeatedNodes = generatedRepeatedCellNodes(root, section, byId, sectionIndex);
    const sectionRepeatedNodes = dividedRoot ? repeatedNodes : repeatedNodes.filter((repeated) =>
      repeated.cell.role !== "header");
    const authoredSectionNodes = scopedNodes.filter((node) => node.id !== rootId && insideSection(node));
    const presentationNodes = [
      ...(dividedRoot && sectionIndex === 0 ? [root] : []),
      ...authoredSectionNodes,
      ...emptySlotNodes.filter(insideSection),
      ...sectionRepeatedNodes.map((repeated) => repeated.node),
    ];
    const bodyFrame = buildMatrixFrameNode(
      root,
      rootId,
      presentationNodes,
      sectionRepeatedNodes,
      `matrix-frame-${rootId}-${sectionIndex}`,
      scopedNodes,
      !dividedRoot && sectionBounds.top >= rootRect.bottom
        ? { top: (rootRect.bottom + sectionBounds.top) / 2 }
        : undefined
    );
    const sectionNodeIds = authoredSectionNodes
      .filter((node) => node.id !== rootId)
      .map((node) => node.id);
    if (dividedRoot && sectionIndex === 0) sectionNodeIds.unshift(rootId);
    if (bodyFrame) {
      bodyFrame.data = {
        ...(bodyFrame.data ?? {}),
        matrixFoldSectionIndex: sectionIndex,
        matrixFoldSectionNodeIds: sectionNodeIds,
        matrixFoldSectionSelectorOffset: {
          x: sectionBounds.left - bodyFrame.position.x + 8,
          y: rootRect.top - bodyFrame.position.y + 8,
        },
      };
    }
    return bodyFrame ? [bodyFrame] : [];
  });
  if (dividedRoot) return sectionFrames;
  // A shared header spans the folds, but its border must not enclose the empty
  // space between their bodies. Keep it separate from every section's frame.
  const headerFrame = buildMatrixFrameNode(
    root,
    rootId,
    [root],
    [],
    `matrix-shared-root-${rootId}`,
    scopedNodes,
    sectionFrames.length ? { bottom: Math.min(...sectionFrames.map(frame => frame.position.y)) } : undefined
  );
  return [...sectionFrames, ...(headerFrame ? [headerFrame] : [])];
}

/** Rebuild this Matrix's decoration without changing layout or nested Matrix frames. */
export function refreshMatrixFramePresentation(nodes: Node[], rootId: string): Node[] {
  const updated = nodes.filter((node) => node.data.matrixFrameFor !== rootId);
  const scoped = updated.filter((node) => !node.hidden && node.type !== "frame"
    && (node.id === rootId || node.data.matrixRootId === rootId));
  return [...updated, ...buildMatrixFrameNodes(scoped, rootId)];
}

/** Refresh only presentation frames; toggling borders must never run a layout pass. */
export function setMatrixHierarchyBorders(nodes: Node[], rootId: string, enabled: boolean): Node[] {
  const updated = nodes.map((node) => node.id === rootId
    ? { ...node, data: { ...node.data, matrixHierarchyBorders: enabled } } : node);
  return refreshMatrixFramePresentation(updated, rootId);
}
