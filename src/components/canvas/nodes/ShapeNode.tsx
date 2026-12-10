"use client";

import { renderedBorderColor } from "@/lib/canvas/node-border-color";
import { SvgSurfacePaint } from "../SvgSurfacePaint";
import { textEntryPoint } from "@/lib/canvas/text-entry";

import { memo, useState, useEffect, useRef, useCallback, useMemo, useId, type CSSProperties, type ReactNode } from "react";
import { NodeResizer, useStore, type NodeProps } from "@xyflow/react";
import { Layers2, Plus } from "lucide-react";
import { cn, generateId } from "@/lib/utils";
import { NodeHandles } from "./NodeHandles";
import {
  getFittedTextPresentation, resolveFillColor,
  resolveBorderWidth, resolveFillOpacity, resolveNodeBorderRadius,
  colorWithOpacity, resolveBorderStyle, textMeasurementKey,
  themeAwareNodeFillColor, resolveLayoutFillGradient, resolveSurfaceEffectData,
} from "@/lib/style-utils";
import {
  shapeLabelBox,
  shapeSurfaceBorderRadius,
  shapeTextFlowLayout,
  resolveShapeTextPadding,
  shouldRenderShapeTextFlow,
  shouldUseShapeLabelContour,
  type ContentMeasurement,
} from "@/lib/canvas/shape-fitting";
import type {
  ShapeNodeData,
  InternalFillRegion,
  BorderLayer,
  ConcentricShapeLayer,
  RadialChartData,
  RadialChartRing,
  RadialChartSegment,
  ShapeType,
  TextVerticalAlign,
} from "@/lib/types";
import { useCanvasStore } from "@/store/canvas-store";
import { useUIStore } from "@/store/ui-store";
import { RichTextEditor } from "../RichTextEditor";
import { SampleCardContent } from "../SampleCardContent";
import { InternalFillLayer } from "../InternalFillLayer";
import { BorderLayers } from "../BorderLayers";
import { NodeQuickActions } from "./NodeQuickActions";
import { HierarchyNumberBadge } from "./HierarchyNumberBadge";
import { useNodeTextEditRequest } from "./useNodeTextEditRequest";
import { useNodeManualResize } from "./useNodeManualResize";
import {
  objectRotationStyle,
  resolveObjectRotation,
} from "@/lib/canvas/object-rotation";
import { resolveLabelBoxGuideVisibility } from "@/lib/canvas/label-box-guides";
import { normalizeTextRotation, textRotationStyle } from "@/lib/canvas/text-rotation";
import { matrixCellBorderRadius } from "@/lib/layout/matrix-presentation";
import { useMatrixSharedBorder } from "./useMatrixSharedBorder";
import { layoutPresentationShapeType } from "@/lib/layout/layout-presentation";
import {
  surfaceEffectExportShadowLayers,
  surfaceEffectExportStyle,
  surfaceEffectFilter,
  surfaceEffectStyle,
} from "@/lib/canvas/surface-effects";
import {
  FLOWER_SHAPE,
  isSvgShapeType,
  normalizeShapePetalCount,
  PREDEFINED_PROCESS_SHAPE,
  SHAPE_POLYGON_CLIP_PATHS,
  SHAPE_POLYGON_POINTS,
  SHAPE_SVG_PATHS,
} from "@/lib/canvas/shape-connection-geometry";

const SQUARE_ASPECT_SHAPES = new Set(["circle", "diamond", "star", "flower"]);
const CONCENTRIC_INSET_STEP = 6;

function resolveTextVerticalAlign(value: unknown): TextVerticalAlign {
  return value === "top" || value === "bottom" ? value : "middle";
}

function dashArray(style: string, w: number): string | undefined {
  if (style === "dashed") return `${w * 2.5} ${w * 1.5}`;
  if (style === "dotted") return `0.1 ${w * 2}`;
  return undefined;
}

function concentricInset(index: number, total: number): number {
  const step = Math.min(CONCENTRIC_INSET_STEP, 48 / Math.max(1, total + 1));
  return step * (index + 1);
}

function layerFillColor(layer: ConcentricShapeLayer): string | undefined {
  if (!layer.fillColor || layer.fillColor === "transparent") return "transparent";
  return colorWithOpacity(layer.fillColor, layer.fillOpacity ?? 0.16);
}

function selectedShapeStroke(shapeType: string, path: ReactNode, selected?: boolean) {
  if (!selected || shapeType === "flower") return null;
  return path;
}

type PolarPoint = { x: number; y: number };

function polarPoint(cx: number, cy: number, radius: number, angleDeg: number): PolarPoint {
  const angle = (angleDeg - 90) * Math.PI / 180;
  return {
    x: cx + radius * Math.cos(angle),
    y: cy + radius * Math.sin(angle),
  };
}

function annularSectorPath(innerRadius: number, outerRadius: number, startAngle: number, endAngle: number): string {
  const largeArc = endAngle - startAngle > 180 ? 1 : 0;
  const outerStart = polarPoint(50, 50, outerRadius, startAngle);
  const outerEnd = polarPoint(50, 50, outerRadius, endAngle);
  const innerEnd = polarPoint(50, 50, innerRadius, endAngle);
  const innerStart = polarPoint(50, 50, innerRadius, startAngle);

  if (innerRadius <= 0) {
    return [
      `M 50 50`,
      `L ${outerStart.x} ${outerStart.y}`,
      `A ${outerRadius} ${outerRadius} 0 ${largeArc} 1 ${outerEnd.x} ${outerEnd.y}`,
      "Z",
    ].join(" ");
  }

  return [
    `M ${outerStart.x} ${outerStart.y}`,
    `A ${outerRadius} ${outerRadius} 0 ${largeArc} 1 ${outerEnd.x} ${outerEnd.y}`,
    `L ${innerEnd.x} ${innerEnd.y}`,
    `A ${innerRadius} ${innerRadius} 0 ${largeArc} 0 ${innerStart.x} ${innerStart.y}`,
    "Z",
  ].join(" ");
}

const graphemeSegmenter = typeof Intl.Segmenter === "function"
  ? new Intl.Segmenter("sa", { granularity: "grapheme" })
  : null;

function textMeasureUnits(text: string): number {
  if (!text) return 0;
  return graphemeSegmenter
    ? Array.from(graphemeSegmenter.segment(text)).length
    : Array.from(text).length;
}

function isDevanagariText(text: string): boolean {
  return /[\u0900-\u097f]/.test(text);
}

function textLayoutMetrics(lines: string[], fontSize: number): { width: number; height: number; lineAdvance: number } {
  const devanagari = lines.some(isDevanagariText);
  const widthFactor = devanagari ? 0.62 : 0.54;
  const lineAdvance = fontSize * (devanagari ? 1.36 : 1.12);
  const glyphHeight = fontSize * (devanagari ? 1.18 : 1);
  return {
    width: Math.max(0, ...lines.map((line) => textMeasureUnits(line) * fontSize * widthFactor)),
    height: glyphHeight + Math.max(0, lines.length - 1) * lineAdvance,
    lineAdvance,
  };
}

function wrapTextLines(text: string | undefined, maxChars: number, maxLines = Number.POSITIVE_INFINITY): string[] {
  if (!text?.trim()) return [];
  const safeMaxChars = Math.max(1, Math.floor(maxChars));
  const sourceLines = text
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const lines: string[] = [];

  for (const sourceLine of sourceLines) {
    const words = sourceLine.split(/\s+/).filter(Boolean);
    let current = "";

    for (const word of words) {
      const next = current ? `${current} ${word}` : word;
      if (textMeasureUnits(next) > safeMaxChars && current) {
        lines.push(current);
        current = word;
      } else {
        current = next;
      }
    }

    if (current) {
      lines.push(current);
    }
  }

  return lines.slice(0, Number.isFinite(maxLines) ? maxLines : lines.length);
}

// Chart text is rendered in a 100-unit SVG viewBox. Keep inspector "px" values
// granular instead of treating every control step as a full SVG unit.
const RADIAL_FONT_CONTROL_SCALE = 0.25;

function radialControlFontSize(fontSize: number | undefined): number | undefined {
  return fontSize && fontSize > 0 ? fontSize * RADIAL_FONT_CONTROL_SCALE : undefined;
}

type SectorLabelFit = {
  lines: string[];
  fontSize: number;
  lineAdvance: number;
  point: PolarPoint;
  availableWidth: number;
  availableHeight: number;
  rotation: number;
};

function measuredLineWidth(text: string, fontSize: number): number {
  return textMeasureUnits(text) * fontSize * (isDevanagariText(text) ? 0.62 : 0.54);
}

function explicitTextLines(text: string): string[] {
  return text
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.trim().replace(/\s+/g, " "))
    .filter(Boolean);
}

function wrapLinesToWidth(text: string, availableWidth: number, fontSize: number): string[] {
  const result: string[] = [];
  for (const sourceLine of explicitTextLines(text)) {
    if (measuredLineWidth(sourceLine, fontSize) <= availableWidth) {
      result.push(sourceLine);
      continue;
    }

    const words = sourceLine.split(/\s+/).filter(Boolean);
    let current = "";
    for (const word of words) {
      const next = current ? `${current} ${word}` : word;
      if (current && measuredLineWidth(next, fontSize) > availableWidth) {
        result.push(current);
        current = word;
      } else {
        current = next;
      }
    }
    if (current) result.push(current);
  }
  return result;
}

function wordSafeLabelContent(text: string): ReactNode[] {
  return text.split(/(\s+)/).map((part, index) => {
    if (!part) return null;
    return /^\s+$/.test(part)
      ? part
      : <span key={`${index}-${part}`} style={{ whiteSpace: "nowrap" }}>{part}</span>;
  });
}

function fitSectorLabel(
  text: string | undefined,
  innerRadius: number,
  outerRadius: number,
  startAngle: number,
  endAngle: number,
  manualRotation: number,
  preferredFontSize?: number,
  maximizeFontSize = false
): SectorLabelFit {
  const label = text?.trim() ?? "";
  const midAngle = (startAngle + endAngle) / 2;
  const labelRadius = (innerRadius + outerRadius) / 2;
  const point = polarPoint(50, 50, labelRadius, midAngle);
  const angleSpan = Math.max(0, ((endAngle - startAngle) * Math.PI) / 180);
  const arcLength = Math.max(0, labelRadius * angleSpan);
  const radialLength = Math.max(0, outerRadius - innerRadius);
  const useRadialAxis = radialLength > arcLength;
  const availableWidth = useRadialAxis ? radialLength : arcLength;
  const availableHeight = useRadialAxis ? arcLength : radialLength;
  // Chart angles start at twelve o'clock. Tangential text follows midAngle;
  // radial text is perpendicular and uses the wedge's center ray.
  const rotation = (useRadialAxis ? midAngle - 90 : midAngle) + manualRotation;
  if (!label) {
    return { lines: [], fontSize: preferredFontSize ?? 0, lineAdvance: 0, point, availableWidth, availableHeight, rotation };
  }

  const preferred = preferredFontSize ?? Math.max(3.2, Math.min(10, availableHeight * 0.42));
  const minimumReadableFontSize = Math.max(0.8, Math.min(1.4, availableHeight * 0.12));
  const unwrappedLines = explicitTextLines(label);
  const maximum = maximizeFontSize
    ? Math.min(96, availableHeight / (isDevanagariText(label) ? 1.18 : 1))
    : preferred;

  for (let fontSize = maximum; fontSize >= minimumReadableFontSize; fontSize -= 0.15) {
    const unwrappedMetrics = textLayoutMetrics(unwrappedLines, fontSize);
    if (unwrappedMetrics.width <= availableWidth && unwrappedMetrics.height <= availableHeight) {
      return { lines: unwrappedLines, fontSize, lineAdvance: unwrappedMetrics.lineAdvance, point, availableWidth, availableHeight, rotation };
    }

    const wrappedLines = wrapLinesToWidth(label, availableWidth, fontSize);
    const wrappedMetrics = textLayoutMetrics(wrappedLines, fontSize);
    const everyLineFits = wrappedLines.every((line) => measuredLineWidth(line, fontSize) <= availableWidth);
    if (everyLineFits && wrappedMetrics.height <= availableHeight) {
      return { lines: wrappedLines, fontSize, lineAdvance: wrappedMetrics.lineAdvance, point, availableWidth, availableHeight, rotation };
    }
  }

  return {
    lines: [],
    fontSize: minimumReadableFontSize,
    lineAdvance: minimumReadableFontSize * (isDevanagariText(label) ? 1.36 : 1.12),
    point,
    availableWidth,
    availableHeight,
    rotation,
  };
}

function fitCenterText(
  text: string | undefined,
  radius: number,
  preferredFontSize?: number,
  maximizeFontSize = false
): { lines: string[]; fontSize: number; lineAdvance: number } {
  if (!text?.trim() || radius <= 0) {
    const fontSize = preferredFontSize ?? Math.max(3, radius * 0.34);
    return { lines: [], fontSize, lineAdvance: fontSize * 1.12 };
  }

  const preferred = preferredFontSize ?? Math.max(3, Math.min(12, radius * 0.38));
  const availableWidth = Math.max(2, radius * 1.62);
  const availableHeight = Math.max(2, radius * 1.55);
  const maximum = maximizeFontSize
    ? Math.min(96, availableHeight / (isDevanagariText(text) ? 1.18 : 1))
    : preferred;

  for (let fontSize = maximum; fontSize >= 0.55; fontSize -= 0.15) {
    const charsPerLine = Math.max(1, Math.floor(availableWidth / Math.max(0.36, fontSize * 0.54)));
    const lines = wrapTextLines(text, charsPerLine);
    const metrics = textLayoutMetrics(lines, fontSize);
    if (metrics.width <= availableWidth && metrics.height <= availableHeight) {
      return { lines, fontSize, lineAdvance: metrics.lineAdvance };
    }
  }

  const fallbackLines = wrapTextLines(text, Math.max(1, Math.floor(availableWidth / 0.35)));
  const unitWidth = Math.max(1, ...fallbackLines.map(textMeasureUnits));
  const devanagari = fallbackLines.some(isDevanagariText);
  const widthFit = availableWidth / (unitWidth * (devanagari ? 0.62 : 0.54));
  const heightFactor = (devanagari ? 1.18 : 1) + Math.max(0, fallbackLines.length - 1) * (devanagari ? 1.36 : 1.12);
  const fontSize = Math.max(0.35, Math.min(0.55, widthFit, availableHeight / heightFactor));
  return { lines: fallbackLines, fontSize, lineAdvance: fontSize * (devanagari ? 1.36 : 1.12) };
}

function chartRingSegments(ring: RadialChartRing): RadialChartSegment[] {
  const count = Math.max(0, Math.min(360, Math.round(ring.segmentCount ?? 1)));
  const segments = ring.segments ?? [];
  return Array.from({ length: count }, (_, index) => segments[index] ?? { id: `segment-${index + 1}` });
}

function segmentAllocationCount(segment: RadialChartSegment): number {
  const count = segment.childCount === 0 ? segment.mergedChildCount ?? 1 : segment.childCount ?? 1;
  return Math.max(1, Math.round(count));
}

function normalizeRelationshipRingCounts(rings: RadialChartRing[]): RadialChartRing[] {
  const normalized = rings.map((ring) => ({ ...ring }));
  for (let ringIndex = 0; ringIndex < normalized.length - 1; ringIndex += 1) {
    const parents = chartRingSegments(normalized[ringIndex]);
    if (!parents.some((segment) => segment.childCount != null)) continue;
    const childCount = parents.reduce(
      (sum, segment) => sum + segmentAllocationCount(segment),
      0
    );
    const nextRing = normalized[ringIndex + 1];
    normalized[ringIndex + 1] = { ...nextRing, segmentCount: childCount };
  }
  return normalized;
}

type SegmentAngle = { start: number; end: number };

function radialRingAngles(rings: RadialChartRing[], chartRotation: number): SegmentAngle[][] {
  const segmentRings = rings.map(chartRingSegments);
  const childRanges = segmentRings.slice(0, -1).map((segments, ringIndex) => {
    const counts = segments.map(segmentAllocationCount);
    const linked = segments.some((segment) => segment.childCount != null) &&
      counts.reduce((sum, count) => sum + count, 0) === segmentRings[ringIndex + 1].length;
    let cursor = 0;
    return linked ? counts.map((count) => {
      const range = { start: cursor, count };
      cursor += count;
      return range;
    }) : null;
  });

  const weights = segmentRings.map((segments) => segments.map(() => 1));
  for (let ringIndex = segmentRings.length - 2; ringIndex >= 0; ringIndex -= 1) {
    const ranges = childRanges[ringIndex];
    if (!ranges) continue;
    weights[ringIndex] = ranges.map((range) =>
      Math.max(1, weights[ringIndex + 1].slice(range.start, range.start + range.count).reduce((sum, weight) => sum + weight, 0))
    );
  }

  const result: SegmentAngle[][] = [];
  segmentRings.forEach((segments, ringIndex) => {
    const parentRanges = childRanges[ringIndex - 1];
    if (ringIndex > 0 && parentRanges) {
      const angles: SegmentAngle[] = [];
      parentRanges.forEach((range, parentIndex) => {
        const parentAngle = result[ringIndex - 1][parentIndex];
        const childWeights = weights[ringIndex].slice(range.start, range.start + range.count);
        const totalWeight = childWeights.reduce((sum, weight) => sum + weight, 0);
        let cursor = parentAngle.start;
        childWeights.forEach((weight) => {
          const span = (parentAngle.end - parentAngle.start) * (weight / totalWeight);
          angles.push({ start: cursor, end: cursor + span });
          cursor += span;
        });
      });
      result.push(angles);
      return;
    }

    const totalWeight = weights[ringIndex].reduce((sum, weight) => sum + weight, 0);
    let cursor = chartRotation + (rings[ringIndex].rotation ?? 0);
    result.push(segments.map((_, segmentIndex) => {
      const span = 360 * (weights[ringIndex][segmentIndex] / totalWeight);
      const angle = { start: cursor, end: cursor + span };
      cursor += span;
      return angle;
    }));
  });

  return result;
}

function mergedChildIndices(rings: RadialChartRing[]): Set<number>[] {
  const hidden = rings.map(() => new Set<number>());
  rings.slice(0, -1).forEach((ring, ringIndex) => {
    let childIndex = 0;
    chartRingSegments(ring).forEach((segment) => {
      const logicalCount = segmentAllocationCount(segment);
      if (segment.childCount === 0) {
        for (let offset = 0; offset < logicalCount; offset += 1) hidden[ringIndex + 1].add(childIndex + offset);
      }
      childIndex += logicalCount;
    });
  });
  return hidden;
}

type MergedChildSource = { ringIndex: number; segmentIndex: number; segment: RadialChartSegment };

function mergedChildSources(rings: RadialChartRing[]): Map<number, MergedChildSource>[] {
  const sources = rings.map(() => new Map<number, MergedChildSource>());
  rings.slice(0, -1).forEach((ring, ringIndex) => {
    let childIndex = 0;
    chartRingSegments(ring).forEach((segment, segmentIndex) => {
      const logicalCount = segmentAllocationCount(segment);
      if (segment.childCount === 0) {
        for (let offset = 0; offset < logicalCount; offset += 1) {
          sources[ringIndex + 1].set(childIndex + offset, { ringIndex, segmentIndex, segment });
        }
      }
      childIndex += logicalCount;
    });
  });
  return sources;
}

function visibleMergedAncestor(
  sources: Map<number, MergedChildSource>[],
  ringIndex: number,
  segmentIndex: number
): RadialChartSegment | undefined {
  const source = sources[ringIndex]?.get(segmentIndex);
  if (!source) return undefined;
  return visibleMergedAncestor(sources, source.ringIndex, source.segmentIndex) ?? source.segment;
}

function radialRingBands(rings: RadialChartRing[], centerRadius: number, outerRadius = 49) {
  const weights = rings.map((ring) => Math.max(0.1, Math.min(10, ring.thickness ?? 1)));
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
  let cursor = centerRadius;
  return weights.map((weight) => {
    const width = (outerRadius - centerRadius) * (weight / totalWeight);
    const band = { innerRadius: cursor, outerRadius: cursor + width, width };
    cursor += width;
    return band;
  });
}

type ChartTextEdit =
  | { kind: "segment"; ringIndex: number; segmentIndex: number; x: number; y: number; width: number; height: number; rotation: number; value: string; textColor?: string }
  | { kind: "center"; x: number; y: number; width: number; height: number; rotation: number; value: string; textColor?: string };

function updateRadialSegmentText(chart: RadialChartData, ringIndex: number, segmentIndex: number, text: string): RadialChartData {
  const rings = chart.rings ?? [];
  return {
    ...chart,
    rings: rings.map((ring, idx) => {
      if (idx !== ringIndex) return ring;
      const segments = chartRingSegments(ring).map((segment, sIdx) =>
        sIdx === segmentIndex ? { ...segment, text } : segment
      );
      return { ...ring, segments };
    }),
  };
}

function RadialChartLayer({
  chart,
  borderColor,
  maximizeText,
  showLabelBoxGuides = false,
  editingText,
  onSegmentEdit,
  onCenterEdit,
}: {
  chart?: RadialChartData;
  borderColor: string;
  maximizeText?: boolean;
  showLabelBoxGuides?: boolean;
  editingText?: ChartTextEdit | null;
  onSegmentEdit?: (edit: ChartTextEdit & { kind: "segment" }) => void;
  onCenterEdit?: (edit: ChartTextEdit & { kind: "center" }) => void;
}) {
  const rawClipId = useId();
  const clipId = `radial-chart-clip-${rawClipId.replace(/:/g, "")}`;
  const centerClipId = `${clipId}-center`;

  if (!chart?.enabled) return null;
  const drawLabelBoxGuides = resolveLabelBoxGuideVisibility(showLabelBoxGuides);
  const rings = normalizeRelationshipRingCounts(
    chart.rings?.length ? chart.rings : [{ id: "ring-1", segmentCount: 6 }]
  );
  const centerRadius = Math.max(0, Math.min(42, chart.centerRadius ?? 14));
  const outerRadius = 49;
  const bands = radialRingBands(rings, centerRadius, outerRadius);
  const rotation = chart.rotation ?? 0;
  const segmentBorderColor = chart.segmentBorderColor ?? borderColor;
  const segmentBorderWidth = Math.max(0, chart.segmentBorderWidth ?? 0.8);
  const centerTextFit = fitCenterText(
    chart.centerText,
    centerRadius,
    radialControlFontSize(chart.centerFontSize),
    maximizeText
  );
  const ringAngles = radialRingAngles(rings, rotation);
  const hiddenSegments = mergedChildIndices(rings);
  const mergedSources = mergedChildSources(rings);

  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 z-[2] h-full w-full">
      <defs>
        <clipPath id={clipId}>
          <circle cx="50" cy="50" r="49.5" />
        </clipPath>
        <clipPath id={centerClipId}>
          <circle cx="50" cy="50" r={centerRadius} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        {rings.map((ring, ringIndex) => {
          const { innerRadius, outerRadius: segmentOuterRadius } = bands[ringIndex];
          const segments = chartRingSegments(ring);
          return segments.map((segment, segmentIndex) => {
            const hiddenByParentMerge = hiddenSegments[ringIndex].has(segmentIndex);
            if (hiddenByParentMerge && segment.childCount !== 0) return null;
            const inheritedSegment = hiddenByParentMerge
              ? visibleMergedAncestor(mergedSources, ringIndex, segmentIndex)
              : undefined;
            const { start, end } = ringAngles[ringIndex][segmentIndex];
            const renderedOuterRadius = segment.childCount === 0 && bands[ringIndex + 1]
              ? bands[ringIndex + 1].outerRadius
              : segmentOuterRadius;
            const manualTextRotation = segment.textRotation ?? 0;
            const labelFit = fitSectorLabel(
              segment.text,
              innerRadius,
              renderedOuterRadius,
              start,
              end,
              manualTextRotation,
              radialControlFontSize(segment.fontSize),
              maximizeText
            );
            const { lines, fontSize, lineAdvance, point: textPoint } = labelFit;
            const isEditingSegment =
              editingText?.kind === "segment" &&
              editingText.ringIndex === ringIndex &&
              editingText.segmentIndex === segmentIndex;
            const renderedInnerRadius = hiddenByParentMerge
              ? Math.max(0, innerRadius - Math.max(0.45, segmentBorderWidth) * 1.1)
              : innerRadius;
            const segmentPath = annularSectorPath(renderedInnerRadius, renderedOuterRadius, start, end);
            const segmentClipId = `${clipId}-segment-${ringIndex}-${segmentIndex}`;
            return (
              <g key={`${ring.id}-${segment.id}-${segmentIndex}`}>
                <clipPath id={segmentClipId}>
                  <path d={segmentPath} />
                </clipPath>
                <path
                  d={segmentPath}
                  className="nodrag nopan cursor-text"
                  fill={inheritedSegment?.fillColor ?? segment.fillColor ?? (ringIndex % 2 ? "rgba(255,255,255,0.28)" : "rgba(255,255,255,0.12)")}
                  stroke={hiddenByParentMerge ? "none" : segmentBorderWidth > 0 ? segmentBorderColor : "none"}
                  strokeWidth={hiddenByParentMerge ? 0 : segmentBorderWidth}
                  pointerEvents="auto"
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={(event) => {
                    event.stopPropagation();
                    onSegmentEdit?.({
                      kind: "segment",
                      ringIndex,
                      segmentIndex,
                      x: textPoint.x,
                      y: textPoint.y,
                      width: Math.max(110, labelFit.availableWidth * 4),
                      height: Math.max(36, labelFit.availableHeight * 4),
                      rotation: labelFit.rotation,
                      value: segment.text ?? "",
                      textColor: segment.textColor ?? "#111827",
                    });
                  }}
                >
                  {segment.text?.trim() && <title>{segment.text}</title>}
                </path>
                {drawLabelBoxGuides && (
                  <g clipPath={`url(#${segmentClipId})`} pointerEvents="none" data-export-ignore>
                    <rect
                      x={textPoint.x - labelFit.availableWidth / 2}
                      y={textPoint.y - labelFit.availableHeight / 2}
                      width={labelFit.availableWidth}
                      height={labelFit.availableHeight}
                      fill="rgba(236,72,153,0.08)"
                      stroke="#db2777"
                      strokeWidth="0.18"
                      strokeDasharray="0.8 0.5"
                      transform={`rotate(${labelFit.rotation} ${textPoint.x} ${textPoint.y})`}
                    />
                  </g>
                )}
                {lines.length > 0 && !isEditingSegment && !(segment.childCount === 0 && !hiddenByParentMerge) && (
                  <foreignObject
                    x={textPoint.x - labelFit.availableWidth / 2}
                    y={textPoint.y - labelFit.availableHeight / 2}
                    width={labelFit.availableWidth}
                    height={labelFit.availableHeight}
                    transform={`rotate(${labelFit.rotation} ${textPoint.x} ${textPoint.y})`}
                    clipPath={`url(#${segmentClipId})`}
                    pointerEvents="none"
                  >
                    <div
                      className="radial-sector-label"
                      style={{
                        width: "100%",
                        height: "100%",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        overflow: "hidden",
                        color: segment.textColor ?? "#111827",
                        fontSize,
                        fontFamily: segment.fontFamily,
                        lineHeight: fontSize > 0 ? lineAdvance / fontSize : 1.12,
                        fontWeight: segment.fontWeight === "bold"
                          ? 700
                          : segment.fontWeight === "normal" ? 400 : ringIndex === 0 ? 700 : 500,
                        fontStyle: segment.fontStyle,
                        textAlign: "center",
                        whiteSpace: "pre-wrap",
                        overflowWrap: "normal",
                        wordBreak: "normal",
                        hyphens: "none",
                      }}
                    >
                      {wordSafeLabelContent(segment.text ?? "")}
                    </div>
                  </foreignObject>
                )}
              </g>
            );
          });
        })}
      </g>
      {/* Child fills are painted after their parents. Redraw merged outlines last so
          both radial sides remain crisp across the full merged band. */}
      <g clipPath={`url(#${clipId})`} fill="none" pointerEvents="none">
        {rings.flatMap((ring, ringIndex) => {
          const band = bands[ringIndex];
          return chartRingSegments(ring).map((segment, segmentIndex) => {
            if (segment.childCount !== 0 || hiddenSegments[ringIndex].has(segmentIndex)) return null;
            const { start, end } = ringAngles[ringIndex][segmentIndex];
            const mergedOuterRadius = bands[ringIndex + 1]?.outerRadius ?? band.outerRadius;
            return (
              <path
                key={`merged-outline-${ring.id}-${segment.id}-${segmentIndex}`}
                d={annularSectorPath(band.innerRadius, mergedOuterRadius, start, end)}
                stroke={segmentBorderWidth > 0 ? segmentBorderColor : "none"}
                strokeWidth={segmentBorderWidth}
                strokeLinejoin="round"
              />
            );
          });
        })}
      </g>
      <g clipPath={`url(#${clipId})`} pointerEvents="none">
        {rings.flatMap((ring, ringIndex) => {
          const { innerRadius, outerRadius: segmentOuterRadius } = bands[ringIndex];
          return chartRingSegments(ring).map((segment, segmentIndex) => {
            if (segment.childCount !== 0 || hiddenSegments[ringIndex].has(segmentIndex) || !segment.text?.trim()) return null;
            if (editingText?.kind === "segment" && editingText.ringIndex === ringIndex && editingText.segmentIndex === segmentIndex) return null;
            const { start, end } = ringAngles[ringIndex][segmentIndex];
            const renderedOuterRadius = bands[ringIndex + 1]?.outerRadius ?? segmentOuterRadius;
            const manualTextRotation = segment.textRotation ?? 0;
            const labelFit = fitSectorLabel(
              segment.text,
              innerRadius,
              renderedOuterRadius,
              start,
              end,
              manualTextRotation,
              radialControlFontSize(segment.fontSize),
              maximizeText
            );
            const { lines, fontSize, lineAdvance, point: textPoint, rotation: labelRotation } = labelFit;
            if (!lines.length) return null;
            const segmentClipId = `${clipId}-segment-${ringIndex}-${segmentIndex}`;
            return (
              <foreignObject
                key={`merged-label-${ring.id}-${segment.id}`}
                x={textPoint.x - labelFit.availableWidth / 2}
                y={textPoint.y - labelFit.availableHeight / 2}
                width={labelFit.availableWidth}
                height={labelFit.availableHeight}
                clipPath={`url(#${segmentClipId})`}
                pointerEvents="none"
                transform={`rotate(${labelRotation} ${textPoint.x} ${textPoint.y})`}
              >
                <div
                  className="radial-sector-label"
                  style={{
                    width: "100%",
                    height: "100%",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    overflow: "hidden",
                    color: segment.textColor ?? "#111827",
                    fontSize,
                    fontFamily: segment.fontFamily,
                    lineHeight: fontSize > 0 ? lineAdvance / fontSize : 1.12,
                    fontWeight: segment.fontWeight === "bold"
                      ? 700
                      : segment.fontWeight === "normal" ? 400 : ringIndex === 0 ? 700 : 500,
                    fontStyle: segment.fontStyle,
                    textAlign: "center",
                    whiteSpace: "pre-wrap",
                    overflowWrap: "normal",
                    wordBreak: "normal",
                    hyphens: "none",
                  }}
                >
                  {wordSafeLabelContent(segment.text ?? "")}
                </div>
              </foreignObject>
            );
          });
        })}
      </g>
      {centerRadius > 0 && (
        <>
          <circle
            cx="50"
            cy="50"
            r={centerRadius}
            className="nodrag nopan cursor-text"
            fill={chart.centerColor ?? "rgba(255,255,255,0.9)"}
            stroke={segmentBorderWidth > 0 ? segmentBorderColor : borderColor}
            strokeWidth={Math.max(0.45, segmentBorderWidth)}
            pointerEvents="auto"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation();
              onCenterEdit?.({
                kind: "center",
                x: 50,
                y: 50,
                width: Math.max(72, centerRadius * 4.5),
                height: Math.max(56, centerRadius * 3.4),
                rotation: 0,
                value: chart.centerText ?? "",
                textColor: chart.centerTextColor ?? "#111827",
              });
            }}
          />
          {drawLabelBoxGuides && (
            <circle
              cx="50"
              cy="50"
              r={Math.max(1, centerRadius - 0.8)}
              fill="rgba(236,72,153,0.08)"
              stroke="#db2777"
              strokeWidth="0.18"
              strokeDasharray="0.8 0.5"
              pointerEvents="none"
              data-export-ignore
            />
          )}
          {centerTextFit.lines.length > 0 && editingText?.kind !== "center" && (
            <g clipPath={`url(#${centerClipId})`}>
              <text
                x="50"
                y="50"
                pointerEvents="none"
                textAnchor="middle"
                dominantBaseline="middle"
                fill={chart.centerTextColor ?? "#111827"}
                fontSize={centerTextFit.fontSize}
                fontFamily={chart.centerFontFamily}
                fontWeight={chart.centerFontWeight === "bold"
                  ? 700
                  : chart.centerFontWeight === "normal" ? 400 : 700}
                fontStyle={chart.centerFontStyle}
              >
                {centerTextFit.lines.map((line, lineIndex) => (
                  <tspan
                    key={lineIndex}
                    x="50"
                    dy={lineIndex === 0 ? -((centerTextFit.lines.length - 1) * centerTextFit.lineAdvance) / 2 : centerTextFit.lineAdvance}
                  >
                    {line}
                  </tspan>
                ))}
              </text>
            </g>
          )}
        </>
      )}
    </svg>
  );
}

function SvgShapeSurface({
  shapeType,
  fillColor,
  paint,
  borderColor,
  borderWidth,
  borderStyle,
  selected,
  petalCount,
}: {
  shapeType: string;
  fillColor?: string;
  paint?: CSSProperties;
  borderColor: string;
  borderWidth: number;
  borderStyle: string;
  selected?: boolean;
  petalCount?: number;
}) {
  const paintId = `surface-${useId().replace(/:/g, "")}`;
  const paintedFill = paint?.backgroundImage ? "transparent" : fillColor ?? "transparent";
  const clipOutline = SHAPE_POLYGON_POINTS[shapeType as ShapeType]
    ? <polygon points={SHAPE_POLYGON_POINTS[shapeType as ShapeType]} />
    : shapeType === "flower" ? <>
      {Array.from({ length: normalizeShapePetalCount(petalCount) }, (_, i) => <ellipse key={i}
        cx={FLOWER_SHAPE.centerX} cy={FLOWER_SHAPE.petalCenterY}
        rx={FLOWER_SHAPE.petalRadiusX} ry={FLOWER_SHAPE.petalRadiusY}
        transform={`rotate(${360 * i / normalizeShapePetalCount(petalCount)} ${FLOWER_SHAPE.centerX} ${FLOWER_SHAPE.centerY})`} />)}
      <circle cx={FLOWER_SHAPE.centerX} cy={FLOWER_SHAPE.centerY} r={FLOWER_SHAPE.centerRadius} />
    </> : shapeType === "predefinedProcess"
      ? <rect x={PREDEFINED_PROCESS_SHAPE.x} y={PREDEFINED_PROCESS_SHAPE.y} width={PREDEFINED_PROCESS_SHAPE.width} height={PREDEFINED_PROCESS_SHAPE.height} rx={PREDEFINED_PROCESS_SHAPE.radius} />
      : <path d={SHAPE_SVG_PATHS[shapeType as ShapeType]} />;
  const paintDefinition = <SvgSurfacePaint id={paintId} fill={fillColor} paint={paint} outline={clipOutline} />;
  const strokeWidth = borderWidth > 0 ? borderWidth : 0;
  const stroke = borderWidth > 0 ? borderColor : "none";
  const strokeDasharray = dashArray(borderStyle, Math.max(1, borderWidth));
  const commonStroke = {
    stroke,
    strokeWidth,
    strokeDasharray,
    vectorEffect: "non-scaling-stroke" as const,
    strokeLinejoin: "round" as const,
    strokeLinecap: "round" as const,
  };
  const selectedStroke = {
    fill: "none",
    stroke: "#4262ff",
    strokeWidth: 2,
    strokeDasharray: "4 3",
    vectorEffect: "non-scaling-stroke" as const,
    strokeLinejoin: "round" as const,
    strokeLinecap: "round" as const,
  };

  if (SHAPE_POLYGON_POINTS[shapeType as ShapeType]) {
    const points = SHAPE_POLYGON_POINTS[shapeType as ShapeType];
    return (
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
        {paintDefinition}
        <polygon points={points} fill={paintedFill} {...commonStroke} />
        {selected && <polygon points={points} {...selectedStroke} />}
      </svg>
    );
  }

  const path = SHAPE_SVG_PATHS[shapeType as ShapeType];

  if (shapeType === "flower") {
    const petals = Array.from({ length: normalizeShapePetalCount(petalCount) }, (_, i) => i);
    return (
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
        {paintDefinition}
        {petals.map((petal) => (
          <ellipse
            key={petal}
            cx={FLOWER_SHAPE.centerX}
            cy={FLOWER_SHAPE.petalCenterY}
            rx={FLOWER_SHAPE.petalRadiusX}
            ry={FLOWER_SHAPE.petalRadiusY}
            transform={`rotate(${(360 / petals.length) * petal} ${FLOWER_SHAPE.centerX} ${FLOWER_SHAPE.centerY})`}
            fill={paintedFill}
            {...commonStroke}
          />
        ))}
        <circle
          cx={FLOWER_SHAPE.centerX}
          cy={FLOWER_SHAPE.centerY}
          r={FLOWER_SHAPE.centerRadius}
          fill={paintedFill}
          {...commonStroke}
        />
        {selected && <circle cx="50" cy="50" r="47" {...selectedStroke} />}
      </svg>
    );
  }

  if (shapeType === "predefinedProcess") {
    return (
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
        {paintDefinition}
        <rect
          x={PREDEFINED_PROCESS_SHAPE.x}
          y={PREDEFINED_PROCESS_SHAPE.y}
          width={PREDEFINED_PROCESS_SHAPE.width}
          height={PREDEFINED_PROCESS_SHAPE.height}
          rx={PREDEFINED_PROCESS_SHAPE.radius}
          fill={paintedFill}
          {...commonStroke}
        />
        <line
          x1="20"
          y1={PREDEFINED_PROCESS_SHAPE.y}
          x2="20"
          y2={PREDEFINED_PROCESS_SHAPE.y + PREDEFINED_PROCESS_SHAPE.height}
          {...commonStroke}
        />
        <line
          x1="80"
          y1={PREDEFINED_PROCESS_SHAPE.y}
          x2="80"
          y2={PREDEFINED_PROCESS_SHAPE.y + PREDEFINED_PROCESS_SHAPE.height}
          {...commonStroke}
        />
        {selected && (
          <rect
            x={PREDEFINED_PROCESS_SHAPE.x}
            y={PREDEFINED_PROCESS_SHAPE.y}
            width={PREDEFINED_PROCESS_SHAPE.width}
            height={PREDEFINED_PROCESS_SHAPE.height}
            rx={PREDEFINED_PROCESS_SHAPE.radius}
            {...selectedStroke}
          />
        )}
      </svg>
    );
  }

  if (shapeType === "database") {
    return (
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
        {paintDefinition}
        <path d={path} fill={paintedFill} {...commonStroke} />
        <path d="M10 22 C10 36 90 36 90 22" fill="none" {...commonStroke} />
        {selected && <path d={path} {...selectedStroke} />}
      </svg>
    );
  }

  if (path) {
    return (
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
        {paintDefinition}
        <path d={path} fill={paintedFill} {...commonStroke} />
        {shapeType === "document" && <path d="M6 80 C18 92 28 72 46 83 C66 94 76 66 94 76" fill="none" {...commonStroke} />}
        {shapeType === "leaf" && <path d="M50 10 C46 32 48 68 50 92" fill="none" {...commonStroke} />}
        {selectedShapeStroke(shapeType, <path d={path} {...selectedStroke} />, selected)}
      </svg>
    );
  }

  return null;
}

export function ShapeSurface({
  shapeType,
  fillColor,
  fillGradient,
  borderColor,
  borderWidth,
  borderStyle,
  borderRadius,
  selected,
  petalCount,
  effectData,
}: {
  shapeType: string;
  fillColor?: string;
  fillGradient?: string;
  borderColor: string;
  borderWidth: number;
  borderStyle: string;
  borderRadius: number;
  selected?: boolean;
  petalCount?: number;
  effectData?: Record<string, unknown>;
}) {
  const renderedFillColor = themeAwareNodeFillColor(fillColor);
  const effectStyle = effectData ? surfaceEffectStyle(effectData, borderColor, fillGradient) : {};
  const exportEffectStyle = surfaceEffectExportStyle(effectData ?? {}, borderColor, fillGradient);
  const exportShadowLayers = surfaceEffectExportShadowLayers(effectData ?? {}, borderColor);
  if (isSvgShapeType(shapeType)) {
    return (
      <div
        className="pointer-events-none absolute inset-0"
        style={{ filter: effectData ? surfaceEffectFilter(effectData, borderColor) : undefined }}
      >
        <SvgShapeSurface
          shapeType={shapeType}
          fillColor={renderedFillColor}
          paint={{ ...effectStyle, backgroundImage: effectStyle.backgroundImage ?? fillGradient }}
          borderColor={borderColor}
          borderWidth={borderWidth}
          borderStyle={borderStyle}
          selected={selected}
          petalCount={petalCount}
        />
      </div>
    );
  }

  const shapeStyle: CSSProperties = {
    borderRadius: shapeSurfaceBorderRadius(shapeType, borderRadius),
  };
  return (
    <>
      <div
        className="absolute inset-0"
        data-export-surface-effect-shadow-layers={
          exportShadowLayers.length ? JSON.stringify(exportShadowLayers) : undefined
        }
        data-export-surface-effect-shadow={exportEffectStyle.boxShadow}
        style={{
          ...shapeStyle,
          backgroundColor: renderedFillColor,
          backgroundImage: fillGradient,
          backgroundClip: "padding-box",
          border: `${borderWidth}px ${borderStyle} ${borderColor}`,
          overflow: "hidden",
          ...effectStyle,
        }}
      />
      {selected && <div className="absolute inset-0 ring-2 ring-primary ring-offset-1" style={shapeStyle} />}
    </>
  );
}

function ShapeNodeComponent({ id, data, selected, width, height }: NodeProps) {
  const d  = data as ShapeNodeData;
  const dd = d as Record<string, unknown>;
  const updateNodeData = useCanvasStore((s) => s.updateNodeData);
  const fitNodeToContent = useCanvasStore((s) => s.fitNodeToContent);
  const pushHistory    = useCanvasStore((s) => s.pushHistory);
  const createChildNode = useCanvasStore((s) => s.createChildNode);
  const showLabelBoxGuides = useCanvasStore((s) => s.settings.showLabelBoxGuides === true);

  const drawingModeNodeId   = useUIStore((s) => s.drawingModeNodeId);
  const drawingRegionColor  = useUIStore((s) => s.drawingRegionColor);
  const drawingRegionOpacity = useUIStore((s) => s.drawingRegionOpacity);
  const isDrawing           = drawingModeNodeId === id;

  const matrixCell = dd.matrixCell === true;
  const shapeType = (d.shapeType ?? "rounded") as string;
  const presentationMode = matrixCell ? "matrix" : d.layoutSizeOverride?.mode;
  // Layouts own placement and generated size, while the authored shape remains
  // directly editable in every chart form.
  const renderedShapeType = layoutPresentationShapeType(presentationMode, shapeType);
  const svgShape = isSvgShapeType(renderedShapeType);

  const fillColor    = resolveFillColor(dd);
  const fillGradient = resolveLayoutFillGradient(dd);
  const surfaceEffectData = resolveSurfaceEffectData(dd);
  const borderColor  = renderedBorderColor("shape", dd)!;
  const matrixRole   = dd.matrixCellRole as string | undefined;
  const resolvedBorderWidth = resolveBorderWidth(dd);
  const sharedMatrixBorder = useMatrixSharedBorder(id, dd);
  const bWidth       = sharedMatrixBorder ? 0 : resolvedBorderWidth;
  const bStyle       = resolveBorderStyle(dd);
  const nodeSize = {
    width: typeof width === "number" && width > 0 ? width : 180,
    height: typeof height === "number" && height > 0 ? height : 80,
  };
  const bRadius      = ["circle", "ellipse", "capsule"].includes(renderedShapeType)
    ? Math.min(nodeSize.width, nodeSize.height) / 2
    : matrixCell && renderedShapeType === "rounded"
      ? matrixCellBorderRadius(matrixRole)
      : resolveNodeBorderRadius(
          dd,
          nodeSize,
          renderedShapeType === "rectangle" ? 0 : 40
        );
  const borderLayers = (dd.borderLayers as BorderLayer[]) ?? [];
  const fillOpacity  = resolveFillOpacity(dd);
  const fillRegions  = (dd.internalFillRegions as InternalFillRegion[]) ?? [];
  const petalCount   = normalizeShapePetalCount(d.petalCount);
  const radialChart  = matrixCell ? undefined : d.radialChart;
  const concentricLayers = useMemo(
    () => (d.concentricLayers ?? []) as ConcentricShapeLayer[],
    [d.concentricLayers]
  );

  const [editing, setEditing] = useState(false);
  const [editFocusPoint, setEditFocusPoint] = useState<{ clientX: number; clientY: number } | null>(null);
  const [chartTextEdit, setChartTextEdit] = useState<ChartTextEdit | null>(null);
  const initialContent = (dd.richText as string) || (d.text as string) || "";
  const presentationKey = textMeasurementKey(dd);
  const intrinsicContentSize = (dd.matrixIntrinsicSize ?? dd.intrinsicContentSize) as
    | Partial<ContentMeasurement>
    | undefined;
  const currentIntrinsicContentSize = intrinsicContentSize?.presentationKey === presentationKey
    ? intrinsicContentSize
    : undefined;
  const textPadding = resolveShapeTextPadding(dd.textPadding, nodeSize);
  const flowOptions = { cornerRadius: bRadius, petalCount, padding: textPadding };
  const flowLayout = shapeTextFlowLayout(renderedShapeType, nodeSize, flowOptions);
  const plainLabelText = typeof d.text === "string"
    ? d.text
    : initialContent
        .replace(/<br\s*\/?\s*>/gi, "\n")
        .replace(/<\/(?:p|div|h[1-6]|li)>/gi, "\n")
        .replace(/<[^>]+>/g, " ");
  // Every authored shape label uses the same padded contour. The profile
  // changes with the shape, while alignment and fitting stay shared.
  const contourTextFlow = !matrixCell && shouldUseShapeLabelContour(
    renderedShapeType,
    nodeSize,
    currentIntrinsicContentSize,
    plainLabelText,
    flowOptions
  );
  // Display follows the exact shape contour. Editing intentionally keeps the
  // same padded label box but removes exclusion floats so caret movement,
  // selection, and wrapping remain stable and rectangular for every shape.
  const renderContourTextFlow = !matrixCell && shouldRenderShapeTextFlow(
    renderedShapeType,
    nodeSize,
    currentIntrinsicContentSize,
    editing,
    plainLabelText,
    flowOptions
  );
  const labelBox = contourTextFlow
    ? flowLayout.box
    : shapeLabelBox(renderedShapeType, nodeSize, "shape");
  const flowVerticalInset = 0;
  const availableTextSize = renderContourTextFlow ? {
    width: flowLayout.capacity.width,
    height: Math.max(8, flowLayout.capacity.height - flowVerticalInset * 2),
  } : {
    width: labelBox.width,
    height: labelBox.height,
  };
  const textPresentation = getFittedTextPresentation(dd, availableTextSize.width, 14, {
    availableHeight: availableTextSize.height,
    // The browser's exclusion polygons perform the final fit for contour text.
    // Pre-shrinking that text into the average rectangular capacity made large
    // fonts look tiny inside otherwise spacious diamonds and curved shapes.
    constrain: !renderContourTextFlow,
    backgroundColor: fillColor,
  });
  const textVerticalAlign = resolveTextVerticalAlign(dd.textVerticalAlign);
  const wholeTextAlign = (dd.textAlign === "left"
    || dd.textAlign === "right"
    || dd.textAlign === "justify"
    || dd.textAlign === "center")
    ? dd.textAlign
    : undefined;
  const shapeTextAlignClass = wholeTextAlign
    ? wholeTextAlign === "left"
      ? "[&_.ProseMirror]:text-left"
      : wholeTextAlign === "right"
        ? "[&_.ProseMirror]:text-right"
        : wholeTextAlign === "justify"
          ? "[&_.ProseMirror]:text-justify"
          : "[&_.ProseMirror]:text-center"
    : "[&_.ProseMirror]:text-center";
  const measuredFlowContent = currentIntrinsicContentSize
    && typeof currentIntrinsicContentSize.measurementWidth === "number"
    && Math.abs(currentIntrinsicContentSize.measurementWidth - availableTextSize.width) <= 1
    ? currentIntrinsicContentSize
    : undefined;
  const fallbackLineCount = Math.max(
    1,
    initialContent.split(/\r?\n/u).length,
    (initialContent.match(/<(?:p|div|h[1-6]|li)\b/gi) ?? []).length,
    (initialContent.match(/<br\s*\/?\s*>/gi) ?? []).length + 1
  );
  const estimatedTextHeight = Math.min(
    availableTextSize.height,
    (measuredFlowContent?.height
      ?? textPresentation.authoredFontSize * fallbackLineCount * 1.42)
      * textPresentation.scale
  );
  const flowVerticalOffset = renderContourTextFlow
    ? textVerticalAlign === "top"
      ? flowVerticalInset
      : textVerticalAlign === "bottom"
        ? flowVerticalInset + Math.max(0, labelBox.height - flowVerticalInset * 2 - estimatedTextHeight)
        : flowVerticalInset + Math.max(0, (labelBox.height - flowVerticalInset * 2 - estimatedTextHeight) / 2)
    : 0;
  const resizeControls = useNodeManualResize(id);
  const editHistoryCaptured = useRef(false);
  const editDirty = useRef(false);
  const captureTextHistory = useCallback(() => {
    if (!editHistoryCaptured.current) {
      pushHistory();
      editHistoryCaptured.current = true;
    }
    editDirty.current = true;
  }, [pushHistory]);

  const beginRequestedEdit = useCallback(() => {
    if (d.locked || (d.sampleTemplateId && !d.freeCardLayout)) return;
    if (!isDrawing) {
      setEditFocusPoint(null);
      setEditing(true);
    }
  }, [isDrawing, setEditing, d.locked, d.sampleTemplateId, d.freeCardLayout]);
  useNodeTextEditRequest(id, beginRequestedEdit);

  const finishEditing = useCallback(() => {
    if (editDirty.current) {
      pushHistory();
      editDirty.current = false;
    }
    editHistoryCaptured.current = false;
    setEditing(false);
  }, [pushHistory, setEditing]);

  useEffect(() => {
    if (!selected && editing) {
      const frame = requestAnimationFrame(finishEditing);
      return () => cancelAnimationFrame(frame);
    }
  }, [selected, editing, finishEditing]);

  const shapeStyle: CSSProperties = SHAPE_POLYGON_CLIP_PATHS[renderedShapeType as ShapeType]
    ? { clipPath: SHAPE_POLYGON_CLIP_PATHS[renderedShapeType as ShapeType] }
    : { borderRadius: bRadius };
  const activeChartTextEdit = selected && radialChart?.enabled ? chartTextEdit : null;
  // Only the active chart editor needs screen-space sizing. Ordinary shapes
  // must not rerender their rich text whenever the canvas pans or zooms.
  const chartEditorZoom = useStore(state => activeChartTextEdit ? state.transform[2] : 1);
  const chartEditorScale = activeChartTextEdit
    ? Math.min(5, Math.max(1, 1 / Math.max(0.2, chartEditorZoom)))
    : 1;
  const visualRotationStyle: CSSProperties = objectRotationStyle("shape", dd);
  const objectRotation = resolveObjectRotation("shape", dd);
  const textRotation = normalizeTextRotation(dd.textRotation);

  const addConcentricLayer = useCallback(() => {
    pushHistory();
    const nextLayer: ConcentricShapeLayer = {
      id: generateId(),
      shapeType: shapeType as ShapeType,
      fillColor: "transparent",
      borderColor,
      borderWidth: Math.max(1, bWidth),
      borderStyle: (bStyle as ConcentricShapeLayer["borderStyle"]) ?? "solid",
      text: "",
      textColor: (dd.textColor as string | undefined) ?? "#111827",
      fontSize: typeof dd.fontSize === "number" ? dd.fontSize : 14,
    };
    updateNodeData(id, { concentricLayers: [...concentricLayers, nextLayer] });
  }, [bStyle, bWidth, borderColor, concentricLayers, dd.fontSize, dd.textColor, id, pushHistory, shapeType, updateNodeData]);

  const updateChartEditText = useCallback((value: string) => {
    if (!activeChartTextEdit) return;
    const latest = useCanvasStore.getState().nodes.find((node) => node.id === id)?.data as ShapeNodeData | undefined;
    const chart = latest?.radialChart ?? radialChart;
    if (!chart) return;
    const nextChart = activeChartTextEdit.kind === "center"
      ? { ...chart, centerText: value }
      : updateRadialSegmentText(chart, activeChartTextEdit.ringIndex, activeChartTextEdit.segmentIndex, value);
    setChartTextEdit({ ...activeChartTextEdit, value } as ChartTextEdit);
    updateNodeData(id, { radialChart: nextChart });
  }, [activeChartTextEdit, id, radialChart, setChartTextEdit, updateNodeData]);

  return (
    <>
      {selected && (d.cardTemplateId || d.sampleTemplateId) && !d.locked && <button
        type="button"
        data-export-ignore
        aria-label="Move object"
        title="Drag to move the object"
        className="nopan absolute bottom-full left-0 z-30 mb-2 rounded-md border border-border bg-popover px-3 py-1 text-xs text-popover-foreground shadow-sm cursor-grab active:cursor-grabbing"
        onPointerDown={() => {
          (document.activeElement as HTMLElement | null)?.blur();
          finishEditing();
        }}
      >Move object</button>}
      <NodeResizer
        minWidth={60}
        minHeight={60}
        isVisible={selected && !isDrawing}
        keepAspectRatio={SQUARE_ASPECT_SHAPES.has(renderedShapeType)}
        lineStyle={{ borderRadius: bRadius }}
        onResizeStart={resizeControls.onResizeStart}
        onResizeEnd={resizeControls.onResizeEnd}
      />

      <div
        className="group relative flex h-full w-full items-center justify-center"
        onDoubleClick={(event) => {
            if ((event.target as HTMLElement).closest("[contenteditable=true], input, textarea")) return;
          event.stopPropagation();
          if (d.locked || (d.sampleTemplateId && !d.freeCardLayout)) return;
          if (isDrawing || radialChart?.enabled) return;
          editHistoryCaptured.current = false;
          editDirty.current = false;
          setEditFocusPoint(textEntryPoint(event));
          setEditing(true);
        }}
      >
        <NodeHandles
          nodeId={id}
          color={borderColor}
          selected={selected}
          shapeType={renderedShapeType}
          width={nodeSize.width}
          height={nodeSize.height}
          borderRadius={bRadius}
          petalCount={petalCount}
          rotation={objectRotation}
        />
        <NodeQuickActions nodeId={id} color={borderColor} selected={selected} />

        {/* Add connected child */}
        {!isDrawing && (
          <button
            data-export-ignore
            type="button"
            aria-label="Add connected child"
            className={cn(
              "absolute -right-3.5 -bottom-3.5 z-20 hidden h-7 w-7 items-center justify-center rounded-full border-2 border-background shadow-md transition-transform hover:scale-110 group-hover:flex"
            )}
            style={{ backgroundColor: borderColor }}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(e) => { e.stopPropagation(); createChildNode(id); }}
            title="Add connected child"
          >
            <Plus className="h-3.5 w-3.5 text-white" />
          </button>
        )}
        <div className="absolute inset-0" style={visualRotationStyle}>
          {!matrixCell && !svgShape && <BorderLayers layers={borderLayers} primaryWidth={bWidth} baseRadius={bRadius} />}

          <ShapeSurface
            shapeType={renderedShapeType}
            fillColor={fillColor}
            fillGradient={fillGradient}
            borderColor={borderColor}
            borderWidth={bWidth}
            borderStyle={bStyle}
            borderRadius={bRadius}
            selected={selected}
            petalCount={petalCount}
            effectData={surfaceEffectData}
          />
          <HierarchyNumberBadge
            number={typeof dd.hierarchyNumber === "string" ? dd.hierarchyNumber : undefined}
          />

          {showLabelBoxGuides && !radialChart?.enabled && (
            <div
              data-export-ignore
              data-shape-label-guide={renderedShapeType}
              aria-hidden="true"
              className="pointer-events-none absolute z-[9]"
              style={{ inset: textPadding }}
            >
              <ShapeSurface
                shapeType={renderedShapeType}
                fillColor="rgba(236, 72, 153, 0.08)"
                borderColor="#db2777"
                borderWidth={1}
                borderStyle="dashed"
                borderRadius={Math.max(0, bRadius - textPadding)}
                petalCount={petalCount}
              />
            </div>
          )}

          {/* Internal fill regions — clipped inside shape */}
          {!matrixCell && (
            <div className="absolute inset-0 overflow-hidden" style={shapeStyle}>
              <InternalFillLayer
                regions={fillRegions}
                isDrawingMode={isDrawing}
                drawingColor={drawingRegionColor}
                drawingOpacity={drawingRegionOpacity}
                fillOpacity={fillOpacity}
                interactive={selected && !isDrawing}
                onRegionAdded={(r) => updateNodeData(id, { internalFillRegions: [...fillRegions, r] })}
                onRegionUpdated={(rid, patch) => updateNodeData(id, {
                  internalFillRegions: fillRegions.map((x) => x.id === rid ? { ...x, ...patch } : x),
                })}
              />
            </div>
          )}

          <RadialChartLayer
            chart={radialChart}
            borderColor={borderColor}
            maximizeText={dd.maximizeText === true}
            showLabelBoxGuides={showLabelBoxGuides}
            editingText={activeChartTextEdit}
            onSegmentEdit={(edit) => {
              editHistoryCaptured.current = false;
              editDirty.current = false;
              pushHistory();
              setEditing(false);
              setChartTextEdit(edit);
            }}
            onCenterEdit={(edit) => {
              editHistoryCaptured.current = false;
              editDirty.current = false;
              pushHistory();
              setEditing(false);
              setChartTextEdit(edit);
            }}
          />

          {activeChartTextEdit && (
            <textarea
              autoFocus
              aria-label={activeChartTextEdit.kind === "center" ? "Edit chart center text" : "Edit chart segment text"}
              name={activeChartTextEdit.kind === "center" ? "radial-chart-inline-center" : "radial-chart-inline-segment"}
              rows={3}
              className="nodrag nopan absolute z-[40] resize-none overflow-hidden border-0 bg-transparent text-center font-bold outline-none ring-0"
              value={activeChartTextEdit.value}
              style={{
                left: `${activeChartTextEdit.x}%`,
                top: `${activeChartTextEdit.y}%`,
                width: Math.max(170, activeChartTextEdit.width) * chartEditorScale,
                height: Math.max(48, activeChartTextEdit.height) * chartEditorScale,
                minHeight: Math.max(48, activeChartTextEdit.height) * chartEditorScale,
                maxHeight: Math.max(48, activeChartTextEdit.height) * chartEditorScale,
                padding: `${4 * chartEditorScale}px ${6 * chartEditorScale}px`,
                color: activeChartTextEdit.textColor ?? "#111827",
                fontSize: 14 * chartEditorScale,
                lineHeight: `${19 * chartEditorScale}px`,
                boxShadow: "none",
                caretColor: activeChartTextEdit.textColor ?? "#111827",
                transform: `translate(-50%, -50%) rotate(${activeChartTextEdit.rotation}deg)`,
                transformOrigin: "center",
              }}
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => event.stopPropagation()}
              onChange={(event) => updateChartEditText(event.target.value)}
              onBlur={() => setChartTextEdit(null)}
              onKeyDown={(event) => {
                event.stopPropagation();
                if (event.key === "Escape" || (event.key === "Enter" && (event.metaKey || event.ctrlKey))) {
                  event.currentTarget.blur();
                }
              }}
            />
          )}

          {!matrixCell && concentricLayers.map((layer, index) => {
            const inset = concentricInset(index, concentricLayers.length);
            const innerShape = layer.shapeType ?? (shapeType as ShapeType);
            return (
              <div
                key={layer.id}
                className="pointer-events-none absolute"
                style={{ inset: `${inset}%` }}
              >
                <ShapeSurface
                  shapeType={innerShape}
                  fillColor={layerFillColor(layer)}
                  borderColor={layer.borderColor ?? borderColor}
                  borderWidth={layer.borderWidth ?? Math.max(1, bWidth)}
                  borderStyle={layer.borderStyle ?? bStyle}
                  borderRadius={Math.max(0, bRadius - inset)}
                  petalCount={petalCount}
                />
                {layer.text && (
                  <div
                    className="absolute inset-x-[12%] top-[8%] z-10 truncate text-center font-medium"
                    style={{
                      color: layer.textColor ?? "#111827",
                      fontSize: layer.fontSize ? `${layer.fontSize}px` : undefined,
                      fontFamily: layer.fontFamily,
                      fontWeight: layer.fontWeight,
                      fontStyle: layer.fontStyle,
                    }}
                  >
                    {layer.text}
                  </div>
                )}
              </div>
            );
          })}

          {!radialChart?.enabled && (
            <div
              onPointerDownCapture={event => {
                if (!d.cardTemplateId || d.locked || event.button !== 0 || editing || (event.target as HTMLElement).closest("a[href], button, [data-template-toggle]")) return;
                const access = useCanvasStore.getState();
                if (access.board?.accessRole === "viewer" || access.layers.some(layer => layer.id === d.layerId && layer.locked)) return;
                event.stopPropagation();
                if (!selected) {
                  const state = useCanvasStore.getState();
                  useCanvasStore.setState({ nodes: state.nodes.map(node => ({ ...node, selected: node.id === id })), selectedNodeIds: [id], selectedEdgeIds: [] });
                }
                setEditFocusPoint({ clientX: event.clientX, clientY: event.clientY });
                setEditing(true);
              }}
              className={cn(
                "absolute inset-0 z-10 box-border text-center text-sm font-medium text-foreground",
                editing || d.cardTemplateId ? "nodrag nopan cursor-text" : "cursor-grab active:cursor-grabbing"
              )}
            >
              <div
                data-shape-label-content="true"
                data-node-owner={id}
                className="absolute"
                style={{
                  left: `${labelBox.x}px`,
                  top: `${labelBox.y}px`,
                  width: `${labelBox.width}px`,
                  height: `${labelBox.height}px`,
                }}
              >
                <div
                  className={cn(
                    "h-full w-full",
                    renderContourTextFlow ? "block overflow-hidden" : "flex items-center justify-center"
                  )}
                  style={{
                    ...textPresentation.style,
                    ...textRotationStyle(textRotation),
                    alignItems: textVerticalAlign === "top"
                      ? "flex-start"
                      : textVerticalAlign === "bottom" ? "flex-end" : "center",
                  }}
                >
                  <div className={cn(
                    "w-full max-h-full",
                    matrixCell && editing && "overflow-y-auto overscroll-contain nowheel",
                    renderContourTextFlow && "h-full max-h-none"
                  )}>
                    {d.sampleTemplateId && !d.freeCardLayout ? <SampleCardContent nodeId={id} /> : <RichTextEditor
                      nodeId={id}
                      initialContent={initialContent}
                      editable={editing}
                      initialFocusPoint={editFocusPoint}
                      measurementKey={presentationKey}
                      measurementWidth={availableTextSize.width}
                      measurementFontSize={textPresentation.authoredFontSize}
                      contentScale={textPresentation.scale}
                      constrainToShapeGuide
                      allowGuideScaleCorrection={
                        matrixCell
                          ? dd.matrixFillCellLabels === true
                          : dd.maximizeText === true
                      }
                      guideVerticalAlign={textVerticalAlign}
                      guideVerticalInset={flowVerticalInset}
                      guideRotation={textRotation}
                      shapeTextFlow={renderContourTextFlow ? {
                        leftExclusion: flowLayout.leftExclusion,
                        rightExclusion: flowLayout.rightExclusion,
                        verticalOffset: flowVerticalOffset,
                        verticalAlign: textVerticalAlign,
                        verticalInset: flowVerticalInset,
                        rotation: textRotation,
                        guideWidth: labelBox.width,
                        guideHeight: labelBox.height,
                      } : undefined}
                      placeholder="Double-click…"
                      className={cn(
                        shapeTextAlignClass,
                        textPresentation.singleWord && "single-word-fit",
                        textPresentation.constrained && !textPresentation.singleWord && "bounded-text-fit"
                      )}
                      blockAlign={wholeTextAlign}
                      onChange={(html) => {
                        const access = useCanvasStore.getState();
                        if (d.locked || access.board?.accessRole === "viewer" || access.layers.some(layer => layer.id === d.layerId && layer.locked) || useUIStore.getState().presentationMode) return;
                        captureTextHistory();
                        const plain = html.replace(/<[^>]+>/g, "").trim();
                        updateNodeData(id, { richText: html, text: plain });
                      }}
                      onContentSizeChange={(size, reason) => fitNodeToContent(id, size, reason)}
                      onBlur={finishEditing}
                    />}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {selected && !editing && !isDrawing && !matrixCell && (
          <button
            data-export-ignore
            className="nodrag nopan absolute -left-3.5 -bottom-3.5 z-30 flex h-7 w-7 items-center justify-center rounded-full border-2 border-background shadow-md transition-transform hover:scale-110 disabled:cursor-not-allowed disabled:opacity-50"
            style={{ backgroundColor: borderColor }}
            title="Add concentric inner shape"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation();
              addConcentricLayer();
            }}
          >
            <Layers2 className="h-3.5 w-3.5 text-white" />
          </button>
        )}
      </div>
    </>
  );
}

export const ShapeNode = memo(ShapeNodeComponent);
