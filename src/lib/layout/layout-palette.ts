import type { Edge, Node } from "@xyflow/react";
import type {
  LayoutColorPattern,
  FrameNodeData,
  LayoutMode,
  LayoutVisualStyle,
  RadialColorScheme,
  VidyaEdgeData,
} from "../types";
import { isMetallicColor } from "../canvas/custom-colors";
import { resolveBorderColor } from "../canvas/node-border-color";
import { reclaimAutomaticTextColor } from "../canvas/sticker-text-protection";
import {
  normalizeSurfaceEffect,
  surfaceEffectPresetPatch,
} from "../canvas/surface-effects";
import {
  automaticLayoutBorderColor,
  automaticLayoutTextColor,
  DEFAULT_LAYOUT_BRANCH_LIGHTNESS,
  DEFAULT_RADIAL_COLOR_SCHEME,
  LAYOUT_TEXT_COLOR_VERSION,
  layoutBranchAnchorColor,
  layoutBorderLineStyle,
  layoutColorPattern,
  layoutColorPatternProgress,
  layoutRootPaletteGradient,
  layoutRootPaletteColors,
  layoutTextTreatment,
  radialColorScheme,
  radialSectorColors,
  uniformLayoutTextColor,
} from "../radial-layout";
import { getLayoutOwnedSubtree, getSubtree, type Hierarchy } from "./hierarchy";
import { layoutFontSizeFor } from "./layout-presentation";

const AUTOMATIC_COLOR_MODES = new Set<LayoutMode>([
  "freeForm",
  "fromParentFreeForm",
  "mindMap",
  "horizontal",
  "vertical",
  "list",
  "topDown",
  "linear",
  "matrix",
]);

export interface ApplyLayoutPaletteOptions {
  resetOverrides?: boolean;
  resetBorderOverrides?: boolean;
  resetTextOverrides?: boolean;
}

export interface LayoutPaletteResult {
  nodes: Node[];
  edges: Edge[];
}

/** Matrix level colors are local fill overrides, indexed from the chart root. */
export function matrixLevelFillColors(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).flatMap(([key, color]) => {
    const depth = Number(key);
    return /^\d+$/.test(key) && Number.isSafeInteger(depth)
      && typeof color === "string" && color.trim()
      ? [[String(depth), color.trim()]] : [];
  }));
}

export interface DescendantFillOverrideReset {
  nodes: Node[];
  resetNodeIds: string[];
}

export function resetDescendantLayoutFillOverrides(
  nodes: Node[],
  hierarchy: Hierarchy,
  ancestorId: string
): DescendantFillOverrideReset {
  const descendantIds = new Set(getSubtree(ancestorId, hierarchy).filter((nodeId) => nodeId !== ancestorId));
  const resetNodeIds = nodes
    .filter((node) => (
      descendantIds.has(node.id)
      && (((node.data ?? {}) as Record<string, unknown>).layoutAutoFill === false
        || ((node.data ?? {}) as Record<string, unknown>).layoutDescendantFillColor !== undefined)
    ))
    .map((node) => node.id);
  if (!resetNodeIds.length) return { nodes, resetNodeIds };

  const resetNodeIdSet = new Set(resetNodeIds);
  return {
    nodes: nodes.map((node) => {
      if (!resetNodeIdSet.has(node.id)) return node;
      const {
        layoutAutoFill: _layoutAutoFill,
        layoutDescendantFillColor: _layoutDescendantFillColor,
        ...data
      } = (node.data ?? {}) as Record<string, unknown>;
      void _layoutAutoFill;
      void _layoutDescendantFillColor;
      return { ...node, data };
    }),
    resetNodeIds,
  };
}

export function supportsAutomaticLayoutColors(mode: LayoutMode | undefined): mode is LayoutMode {
  return mode !== undefined && AUTOMATIC_COLOR_MODES.has(mode);
}

export function selectedLayoutColorScheme(value: unknown): RadialColorScheme {
  return radialColorScheme(value ?? DEFAULT_RADIAL_COLOR_SCHEME).id;
}

export function layoutBorderWidthFor(
  mode: LayoutMode,
  depth: number,
  widthValue?: unknown
): number {
  if (mode === "matrix") return 0;
  if (typeof widthValue === "number" && Number.isFinite(widthValue)) {
    return Math.max(0.5, Math.min(6, widthValue));
  }
  if (mode === "list") return depth === 0 ? 2.5 : depth === 1 ? 2 : 1.5;
  return depth === 0 ? 2.5 : 1.75;
}

function branchIndexes(rootId: string, hierarchy: Hierarchy): Map<string, number> {
  const indexes = new Map<string, number>([[rootId, -1]]);
  const rootChildren = hierarchy.get(rootId)?.childIds ?? [];
  rootChildren.forEach((childId, branchIndex) => {
    const visit = (id: string) => {
      if (indexes.has(id)) return;
      indexes.set(id, branchIndex);
      for (const descendantId of hierarchy.get(id)?.childIds ?? []) visit(descendantId);
    };
    visit(childId);
  });
  return indexes;
}

const LAYOUT_METALLIC_SETTINGS = normalizeSurfaceEffect(
  surfaceEffectPresetPatch("metallic")
);

function layoutMetallicEffect(
  pattern: LayoutColorPattern,
  branchIndex: number,
  branchCount: number,
  startColor?: string,
  endColor?: string
): Partial<LayoutVisualStyle> {
  const startIsMetallic = isMetallicColor(startColor);
  const endIsMetallic = isMetallicColor(endColor);
  let metallicAmount = startIsMetallic ? 1 : 0;

  if (pattern === "alternating" || pattern === "duotone" || pattern === "sectioned") {
    const progress = layoutColorPatternProgress(pattern, branchIndex, branchCount);
    metallicAmount = (startIsMetallic ? 1 - progress : 0)
      + (endIsMetallic ? progress : 0);
  }

  if (metallicAmount <= 0) return {};
  return {
    surfaceEffect: LAYOUT_METALLIC_SETTINGS.preset,
    surfaceEffectDepth: LAYOUT_METALLIC_SETTINGS.depth,
    surfaceEffectStrength: Math.round(
      LAYOUT_METALLIC_SETTINGS.strength * metallicAmount * 100
    ) / 100,
    surfaceEffectAngle: LAYOUT_METALLIC_SETTINGS.angle,
  };
}

type ManualFillAnchor = {
  color: string;
  depth: number;
};

type MatrixLevelFillContext = {
  rootDepth: number;
  colors: Record<string, string>;
};

function layoutAnchorColor(value: unknown): string | null {
  const color = typeof value === "string" ? value.trim() : "";
  if (/^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/i.test(color)) return color;
  if (/^hsla?\(/i.test(color)) return color;
  return null;
}

function manualLayoutFillColor(data: Record<string, unknown>): string | null {
  if (data.layoutAutoFill !== false) return null;
  return layoutAnchorColor(typeof data.fillColor === "string" ? data.fillColor : data.color);
}

/** Keep a branch's previous shade when subsequent fill edits target only its parent. */
export function layoutFillScopePatch(
  data: Record<string, unknown>,
  scope: "cell" | "branch"
): { layoutFillScope: "cell" | "branch"; layoutDescendantFillColor: string | undefined } {
  return {
    layoutFillScope: scope,
    layoutDescendantFillColor: scope === "branch"
      ? undefined
      : data.layoutFillScope === "cell"
        ? layoutAnchorColor(data.layoutDescendantFillColor) ?? undefined
        : manualLayoutFillColor(data) ?? undefined,
  };
}

function manualFillAnchors(
  rootId: string,
  hierarchy: Hierarchy,
  nodes: readonly Node[],
  mode: LayoutMode,
  levelFills?: MatrixLevelFillContext
): { anchors: Map<string, ManualFillAnchor>; localBaselineAnchors: Map<string, ManualFillAnchor | null> } {
  const dataById = new Map(nodes.map((node) => [
    node.id,
    (node.data ?? {}) as Record<string, unknown>,
  ]));
  const anchors = new Map<string, ManualFillAnchor>();
  const localBaselineAnchors = new Map<string, ManualFillAnchor | null>();
  const rootDepth = hierarchy.get(rootId)?.depth ?? 0;
  const visited = new Set<string>();

  const visit = (nodeId: string, inherited: ManualFillAnchor | null) => {
    if (visited.has(nodeId)) return;
    visited.add(nodeId);
    const depth = Math.max(0, (hierarchy.get(nodeId)?.depth ?? rootDepth) - rootDepth);
    const data = dataById.get(nodeId) ?? {};
    const cellOnly = mode === "matrix" && data.layoutFillScope === "cell";
    const previousColor = cellOnly ? layoutAnchorColor(data.layoutDescendantFillColor) : null;
    const manualColor = manualLayoutFillColor(data);
    const levelDepth = (hierarchy.get(nodeId)?.depth ?? rootDepth) - (levelFills?.rootDepth ?? rootDepth);
    // Reclaiming a manual parent for a level fill changes only its fill. Its
    // previous anchor still supplies the border/backdrop and descendant shades.
    const baselineColor = previousColor && levelFills?.colors[String(levelDepth)] ? previousColor : null;
    const anchor = manualColor || baselineColor ? { color: (manualColor ?? baselineColor)!, depth } : inherited;
    if (anchor) anchors.set(nodeId, anchor);
    const descendantAnchor = cellOnly
      ? previousColor ? { color: previousColor, depth } : inherited
      : anchor;
    if (cellOnly && (manualColor || previousColor)) localBaselineAnchors.set(nodeId, descendantAnchor);
    // The chart header is styled independently of its branch palette.
    // A manual branch fill can still seed shades within that branch.
    for (const childId of hierarchy.get(nodeId)?.childIds ?? []) {
      visit(childId, nodeId === rootId ? null : descendantAnchor);
    }
  };

  visit(rootId, null);
  return { anchors, localBaselineAnchors };
}

export function buildLayoutVisualStyles(
  rootId: string,
  hierarchy: Hierarchy,
  mode: LayoutMode,
  schemeId: RadialColorScheme,
  nodes: readonly Node[] = [],
  inheritedLevelFills?: MatrixLevelFillContext
): Map<string, LayoutVisualStyle> {
  const scheme = radialColorScheme(schemeId);
  const rootDepth = hierarchy.get(rootId)?.depth ?? 0;
  const branches = branchIndexes(rootId, hierarchy);
  const branchCount = Math.max(1, hierarchy.get(rootId)?.childIds.length ?? 0);
  const rootData = (nodes.find((node) => node.id === rootId)?.data ?? {}) as Record<string, unknown>;
  const levelFills = mode === "matrix" ? inheritedLevelFills ?? {
    rootDepth,
    colors: matrixLevelFillColors(rootData.matrixLevelFillColors),
  } : undefined;
  const layoutStartColor = typeof rootData.layoutStartColor === "string"
    ? rootData.layoutStartColor
    : undefined;
  const colorPattern = layoutColorPattern(
    rootData.layoutColorPattern ?? rootData.matrixRowColorPattern,
    mode === "matrix" ? "flow" : "curated"
  );
  const layoutEndColor = typeof rootData.layoutEndColor === "string"
    ? rootData.layoutEndColor
    : typeof rootData.matrixRowEndColor === "string" ? rootData.matrixRowEndColor
    : undefined;
  const branchLightness = mode === "matrix"
    ? DEFAULT_LAYOUT_BRANCH_LIGHTNESS
    : scheme.lightness;
  const singleColor = colorPattern === "single";
  const singleFill = singleColor
    ? layoutBranchAnchorColor(scheme, 0, branchCount, layoutStartColor,
        colorPattern, layoutEndColor, branchLightness)
    : undefined;
  const borderTreatment = rootData.layoutBorderTreatment;
  const borderLineStyle = layoutBorderLineStyle(rootData.layoutBorderStyle);
  const borderWidthValue = rootData.layoutBorderWidth;
  const textTreatment = layoutTextTreatment(rootData.layoutTextTreatment);
  const { anchors: fillAnchors, localBaselineAnchors } = manualFillAnchors(rootId, hierarchy, nodes, mode, levelFills);
  const localBaselineFills = new Map<string, string>();
  const styles = new Map<string, LayoutVisualStyle>();
  const layoutNodeIds = nodes.length
    ? getLayoutOwnedSubtree(rootId, hierarchy, nodes)
    : getSubtree(rootId, hierarchy);

  for (const nodeId of layoutNodeIds) {
    const info = hierarchy.get(nodeId);
    const depth = Math.max(0, (info?.depth ?? rootDepth) - rootDepth);
    const branchIndex = Math.max(0, branches.get(nodeId) ?? 0);
    const fillAnchor = fillAnchors.get(nodeId);
    const manualColor = fillAnchor?.depth === depth ? fillAnchor.color : undefined;
    if (nodeId === rootId) {
      const rootFill = manualColor ?? singleFill;
      const rootColors = rootFill
        ? radialSectorColors(scheme, 0, 1, 0, 1, rootFill, rootFill)
        : null;
      const fillColor = rootColors?.fill ?? scheme.rootFill;
      const coordinatedBorder = rootColors?.border ?? scheme.rootBorder;
      styles.set(nodeId, {
        rootId,
        mode,
        scheme: scheme.id,
        depth,
        branchIndex: -1,
        fillColor,
        ...(singleColor && !manualColor
          ? layoutMetallicEffect(colorPattern, 0, branchCount, layoutStartColor)
          : {}),
        ...(!rootColors && mode === "matrix"
          ? {
              fillGradient: layoutRootPaletteGradient(
                scheme,
                branchCount,
                layoutStartColor,
                colorPattern,
                layoutEndColor,
                branchLightness
              ),
            }
          : {}),
        borderColor: automaticLayoutBorderColor(
          fillColor,
          coordinatedBorder,
          borderTreatment,
          depth
        ),
        textColor: automaticLayoutTextColor(
          rootColors?.text ?? (mode === "matrix"
            ? uniformLayoutTextColor(layoutRootPaletteColors(scheme, branchCount,
                layoutStartColor, colorPattern, layoutEndColor, branchLightness))
            : scheme.rootText),
          layoutStartColor ?? scheme.rootBorder,
          textTreatment,
          depth
        ),
        accentColor: coordinatedBorder,
        borderWidth: layoutBorderWidthFor(mode, depth, borderWidthValue),
        borderStyle: borderLineStyle,
        fontSize: layoutFontSizeFor(mode, depth),
      });
      continue;
    }

    const parentChildren = info?.parentId
      ? hierarchy.get(info.parentId)?.childIds ?? []
      : [];
    const matrixDepthBand = mode === "matrix";
    const branchColorFor = (anchor: ManualFillAnchor | null | undefined) => anchor?.color
      ?? layoutBranchAnchorColor(
        scheme,
        branchIndex,
        branchCount,
        layoutStartColor,
        colorPattern,
        layoutEndColor,
        branchLightness
      );
    const colorsFor = (anchor: ManualFillAnchor | null | undefined) => {
      const base = branchColorFor(anchor);
      return radialSectorColors(
        scheme,
        branchIndex,
        anchor ? depth - anchor.depth + 1 : depth,
        anchor || matrixDepthBand ? 0 : Math.max(0, info?.siblingIndex ?? 0),
        anchor || matrixDepthBand ? 1 : Math.max(1, parentChildren.length),
        base,
        anchor?.depth === depth ? anchor.color : singleColor ? base : undefined,
        !!anchor,
        matrixDepthBand && !anchor
      );
    };
    const branchBaseColor = branchColorFor(fillAnchor);
    const layoutSurfaceEffect = !fillAnchor
      ? layoutMetallicEffect(
          colorPattern,
          branchIndex,
          branchCount,
          layoutStartColor,
          layoutEndColor
        )
      : {};
    const colors = colorsFor(fillAnchor);
    if (localBaselineAnchors.has(nodeId)) {
      localBaselineFills.set(nodeId, colorsFor(localBaselineAnchors.get(nodeId)).fill);
    }
    styles.set(nodeId, {
      rootId,
      mode,
      scheme: scheme.id,
      depth,
      branchIndex,
      fillColor: colors.fill,
      ...layoutSurfaceEffect,
      borderColor: automaticLayoutBorderColor(
        colors.fill,
        colors.border,
        borderTreatment,
        depth
      ),
      textColor: automaticLayoutTextColor(
        colors.text,
        branchBaseColor,
        textTreatment,
        depth
      ),
      accentColor: colors.border,
      borderWidth: layoutBorderWidthFor(mode, depth, borderWidthValue),
      borderStyle: borderLineStyle,
      fontSize: layoutFontSizeFor(mode, depth),
    });
  }

  if (textTreatment === "uniform-level") {
    const stylesByDepth = new Map<number, Array<{ style: LayoutVisualStyle; baselineFill?: string }>>();
    for (const [nodeId, style] of styles) {
      if (style.depth <= 0) continue;
      stylesByDepth.set(style.depth, [
        ...(stylesByDepth.get(style.depth) ?? []),
        { style, baselineFill: localBaselineFills.get(nodeId) },
      ]);
    }
    for (const levelStyles of stylesByDepth.values()) {
      const textColor = uniformLayoutTextColor(
        levelStyles.map(({ style, baselineFill }) => baselineFill ?? style.fillColor),
        levelStyles[0]?.style.textColor
      );
      // A cell-only color gets its own contrast. Its previous palette color
      // remains the shared level's reference so relatives do not change.
      for (const { style, baselineFill } of levelStyles) {
        if (baselineFill === undefined) style.textColor = textColor;
      }
    }
  }

  // A Matrix child can own a palette without becoming a separate layout root.
  // Rebuild its colors on every reflow/load, retaining the chart's geometry.
  if (mode === "matrix") {
    const scopeRoots = layoutNodeIds.filter((id) => id !== rootId &&
      (nodes.find((node) => node.id === id)?.data as Record<string, unknown> | undefined)?.layoutPaletteScope === true);
    for (const id of scopeRoots) {
      // The nearest scope handles its own nested scopes recursively.
      let parentId = hierarchy.get(id)?.parentId;
      let nested = false;
      while (parentId && parentId !== rootId) {
        if (scopeRoots.includes(parentId)) { nested = true; break; }
        parentId = hierarchy.get(parentId)?.parentId;
      }
      if (nested) continue;
      const data = nodes.find((node) => node.id === id)?.data as Record<string, unknown>;
      const scoped = buildLayoutVisualStyles(id, hierarchy, mode, selectedLayoutColorScheme(data.layoutColorScheme ?? schemeId), nodes, levelFills);
      for (const [nodeId, style] of scoped) {
        const original = styles.get(nodeId);
        if (!original) continue;
        styles.set(nodeId, { ...style, rootId, depth: original.depth, fontSize: original.fontSize });
      }
    }

    // Apply level fills last so scoped palettes cannot replace a chart-level
    // choice. They never become branch anchors or recolor the shared borders.
    const dataById = new Map(nodes.map(node => [node.id, node.data]));
    for (const [nodeId, style] of inheritedLevelFills ? [] : styles) {
      const color = levelFills?.colors[String(style.depth)];
      if (!color || dataById.get(nodeId)?.layoutAutoFill === false) continue;
      styles.set(nodeId, {
        ...style,
        paletteFillColor: style.fillColor,
        fillColor: color,
        fillGradient: undefined,
        textColor: automaticLayoutTextColor(
          uniformLayoutTextColor([color], style.textColor),
          color,
          textTreatment,
          style.depth
        ),
      });
    }
  }

  return styles;
}

export function layoutPaletteTarget(nodes: Node[], hierarchy: Hierarchy, targetId: string): { rootId: string; mode: LayoutMode; inheritedData: Record<string, unknown> } | null {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const visited = new Set<string>();
  let id: string | null = targetId;
  let inheritedData: Record<string, unknown> | null = null;
  while (id && !visited.has(id)) {
    visited.add(id);
    const data = (byId.get(id)?.data ?? {}) as Record<string, unknown>;
    if (!inheritedData && data.layoutPaletteScope === true) inheritedData = data;
    const mode = data.layoutMode as LayoutMode;
    if (supportsAutomaticLayoutColors(mode)) {
      if (id !== targetId && mode !== "matrix") return null;
      return { rootId: id, mode, inheritedData: inheritedData ?? data };
    }
    id = hierarchy.get(id)?.parentId ?? null;
  }
  return null;
}

const PALETTE_FIELDS = ["layoutColorScheme", "layoutStartColor", "layoutEndColor", "layoutColorPattern", "matrixRowColorPattern", "matrixRowEndColor", "layoutBorderTreatment", "layoutBorderStyle", "layoutBorderWidth", "layoutTextTreatment"] as const;

export function applyScopedLayoutPalette(nodes: Node[], edges: Edge[], hierarchy: Hierarchy, targetId: string, patch: Record<string, unknown>, options: ApplyLayoutPaletteOptions = {}): (LayoutPaletteResult & { rootId: string; mode: LayoutMode }) | null {
  const target = layoutPaletteTarget(nodes, hierarchy, targetId);
  if (!target) return null;
  const scopeIds = new Set(getLayoutOwnedSubtree(targetId, hierarchy, nodes));
  const branch = target.rootId !== targetId;
  const inherited = Object.fromEntries(PALETTE_FIELDS.map((field) => [field, target.inheritedData[field]]));
  // Choosing one color explicitly replaces existing fill exceptions in this
  // scope, including a custom header. Keep authored text and borders intact.
  const resetSingleFills = target.mode === "matrix"
    && layoutColorPattern(patch.layoutColorPattern
      ?? inherited.layoutColorPattern ?? inherited.matrixRowColorPattern) === "single"
    && ("layoutColorPattern" in patch || "layoutStartColor" in patch || "layoutColorScheme" in patch);
  const prepared = nodes.map((node) => {
    if (!scopeIds.has(node.id)) return node;
    const data = (node.data ?? {}) as Record<string, unknown>;
    const resetText = options.resetOverrides || options.resetTextOverrides;
    return { ...node, data: {
      ...(resetText ? reclaimAutomaticTextColor(data) : data),
      ...(options.resetOverrides ? { layoutAutoFill: undefined, layoutDescendantFillColor: undefined, layoutAutoBorder: undefined, layoutAutoText: undefined, ...(node.id !== targetId ? { layoutPaletteScope: undefined } : {}) } : {}),
      ...(resetSingleFills ? { layoutAutoFill: undefined, layoutDescendantFillColor: undefined, ...(node.id !== targetId ? { layoutPaletteScope: undefined } : {}) } : {}),
      ...(options.resetBorderOverrides ? { layoutAutoBorder: undefined } : {}),
      ...(options.resetTextOverrides ? { layoutAutoText: undefined } : {}),
      ...(node.id === targetId ? { ...inherited, ...patch, ...(branch ? { layoutPaletteScope: true } : {}), layoutTextColorVersion: LAYOUT_TEXT_COLOR_VERSION } : {}),
    } };
  });
  const rootData = prepared.find((node) => node.id === target.rootId)?.data as Record<string, unknown>;
  return { ...applyLayoutPalette(prepared, edges, hierarchy, target.rootId, target.mode, rootData.layoutColorScheme ?? rootData.radialColorScheme), rootId: target.rootId, mode: target.mode };
}

function markerColor(markerEnd: Edge["markerEnd"]): string | null {
  if (!markerEnd || typeof markerEnd !== "object") return null;
  return typeof markerEnd.color === "string" ? markerEnd.color : null;
}

function markerWithColor(markerEnd: Edge["markerEnd"], color: string | null): Edge["markerEnd"] {
  if (!markerEnd || typeof markerEnd !== "object") return markerEnd;
  const { color: _color, ...rest } = markerEnd;
  void _color;
  return color ? { ...rest, color } : rest;
}

function clearOwnedNodeStyle(node: Node, rootId: string): Node {
  const data = (node.data ?? {}) as Record<string, unknown>;
  const style = data.layoutVisualStyle as Partial<LayoutVisualStyle> | undefined;
  if (style?.rootId !== rootId) return node;
  const { layoutVisualStyle: _layoutVisualStyle, ...nextData } = data;
  void _layoutVisualStyle;
  return { ...node, data: nextData };
}

function clearOwnedEdgeStyle(edge: Edge, rootId: string): Edge {
  const data = (edge.data ?? {}) as VidyaEdgeData;
  if (data.layoutColorRootId !== rootId) return edge;
  const {
    layoutColor: _layoutColor,
    layoutColorRootId: _layoutColorRootId,
    layoutOriginalMarkerColor,
    ...nextData
  } = data;
  void _layoutColor;
  void _layoutColorRootId;
  const restoredMarkerColor = typeof data.color === "string" ? data.color : layoutOriginalMarkerColor ?? null;
  return { ...edge, data: nextData, markerEnd: markerWithColor(edge.markerEnd, restoredMarkerColor) };
}

export function applyLayoutPalette(
  nodes: Node[],
  edges: Edge[],
  hierarchy: Hierarchy,
  rootId: string,
  mode: LayoutMode,
  schemeValue: unknown,
  options: ApplyLayoutPaletteOptions = {}
): LayoutPaletteResult {
  const scopeIds = new Set(getSubtree(rootId, hierarchy));
  if (!supportsAutomaticLayoutColors(mode)) {
    return {
      nodes: nodes.map((node) => clearOwnedNodeStyle(node, rootId)),
      edges: edges.map((edge) => clearOwnedEdgeStyle(edge, rootId)),
    };
  }

  const scheme = selectedLayoutColorScheme(schemeValue);
  const resetOverrides = options.resetOverrides === true;
  const resetBorderOverrides = options.resetBorderOverrides === true;
  const resetTextOverrides = options.resetTextOverrides === true;
  const visualStyles = buildLayoutVisualStyles(
    rootId,
    hierarchy,
    mode,
    scheme,
    resetOverrides ? [] : nodes
  );
  const rootData = (nodes.find((node) => node.id === rootId)?.data ?? {}) as Record<string, unknown>;
  const matrixBorderColor = typeof rootData.matrixBorderColor === "string" && rootData.matrixBorderColor.trim()
    ? rootData.matrixBorderColor.trim() : undefined;
  const fillMatrixGaps = rootData.matrixBorderFillGaps === true;
  const nextNodes = nodes.map((node) => {
    const visualStyle = visualStyles.get(node.id);
    if (visualStyle) {
      const data = (node.data ?? {}) as Record<string, unknown>;
      const preparedData = resetOverrides || resetTextOverrides
        ? reclaimAutomaticTextColor(data)
        : data;
      const overridePatch = resetOverrides
        ? {
            layoutAutoFill: undefined,
            layoutDescendantFillColor: undefined,
            layoutAutoBorder: undefined,
            layoutAutoText: undefined,
          }
        : {
            ...(resetBorderOverrides ? { layoutAutoBorder: undefined } : {}),
            ...(resetTextOverrides ? { layoutAutoText: undefined } : {}),
          };
      return {
        ...node,
        data: {
          ...preparedData,
          ...overridePatch,
          ...(node.id === rootId
            ? {
                layoutColorScheme: scheme,
                layoutTextColorVersion: LAYOUT_TEXT_COLOR_VERSION,
              }
            : {}),
          layoutVisualStyle: visualStyle,
        },
      };
    }

    const clearedNode = clearOwnedNodeStyle(node, rootId);
    const data = (clearedNode.data ?? {}) as Record<string, unknown>;
    if (data.matrixFrameFor !== rootId) return clearedNode;
    const rootStyle = visualStyles.get(rootId);
    if (!rootStyle) return node;
    const borderColor = matrixBorderColor ?? resolveBorderColor({
      ...rootData,
      ...(resetOverrides || resetBorderOverrides ? { layoutAutoBorder: undefined } : {}),
      layoutVisualStyle: rootStyle,
    }) ?? rootStyle.borderColor;
    const uniformBorder = matrixBorderColor !== undefined || fillMatrixGaps;
    const recolorLines = (lines: FrameNodeData["matrixGridLines"]) =>
      uniformBorder && lines ? lines.map((line) => ({ ...line, color: borderColor })) : lines;
    return {
      ...clearedNode,
      data: {
        ...data,
        color: borderColor,
        background: fillMatrixGaps ? "transparent" : `color-mix(in srgb, ${rootStyle.paletteFillColor ?? rootStyle.fillColor} 8%, transparent)`,
        ...(uniformBorder ? {
          matrixGridLines: recolorLines(data.matrixGridLines as FrameNodeData["matrixGridLines"]),
          matrixHierarchyLines: recolorLines(data.matrixHierarchyLines as FrameNodeData["matrixHierarchyLines"]),
        } : {}),
      },
    };
  });

  const nextEdges = edges.map((edge) => {
    const hierarchyEdge = scopeIds.has(edge.source)
      && scopeIds.has(edge.target)
      && hierarchy.get(edge.target)?.parentId === edge.source;
    if (!hierarchyEdge) return clearOwnedEdgeStyle(edge, rootId);
    const targetStyle = visualStyles.get(edge.target);
    if (!targetStyle) return edge;
    const data = (edge.data ?? {}) as VidyaEdgeData;
    const color = data.color ?? targetStyle.accentColor;
    const originalMarkerColor = "layoutOriginalMarkerColor" in data
      ? data.layoutOriginalMarkerColor ?? null
      : markerColor(edge.markerEnd);
    return {
      ...edge,
      markerEnd: markerWithColor(edge.markerEnd, color),
      data: {
        ...data,
        layoutColor: targetStyle.accentColor,
        layoutColorRootId: rootId,
        layoutOriginalMarkerColor: originalMarkerColor,
      },
    };
  });

  return { nodes: nextNodes, edges: nextEdges };
}
