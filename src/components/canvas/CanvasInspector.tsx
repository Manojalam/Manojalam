"use client";

import { objectPropertiesLabel, supportsShapePadding } from "@/lib/canvas/property-tabs";
import { applyMatrixDimensions, copyMatrixDimensions, resetMatrixDimensions, type MatrixDimensions } from "@/lib/canvas/matrix-dimensions";
import { TextVerticalAlignment } from "./TextVerticalAlignment";
import { InlineTextControls } from "./InlineTextControls";
import { objectCapabilities } from "@/lib/canvas/object-capabilities";
import { normalizeWholeTextFormat } from "@/lib/canvas/whole-text-format";

import { BoardStyleTemplatesPanel } from "./BoardStyleTemplatesPanel";
import { TemplateLauncher } from "./TemplateLauncher";

import { PARAGRAPH_FIELDS, PARAGRAPH_KEYS, isParagraphField, paragraphFormatPatch, paragraphValue, storedParagraphValue } from "@/lib/canvas/paragraph-layout";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Trash2, ChevronDown, ChevronRight, Eraser, Lock, Unlock,
  AlignLeft, AlignCenter, AlignRight, AlignJustify,
  Bold, Italic, List, ListOrdered, Plus, Minus, Pencil, StopCircle, Copy, Rows3, ArrowDown, ArrowLeft, ArrowRight, Share2,
  ArrowUp,
  AlignStartVertical, AlignCenterVertical, AlignEndVertical,
  AlignStartHorizontal, AlignCenterHorizontal, AlignEndHorizontal,
  AlignVerticalDistributeCenter, AlignHorizontalDistributeCenter,
  ArrowLeftRight, FileImage, FileText, FileType2, Link2, Maximize2, Palette, RotateCcw, Unlink2,
  RefreshCw, Sparkles, Ungroup,
} from "lucide-react";
import { MarkerType } from "@xyflow/react";
import { useTheme } from "next-themes";
import { toast } from "sonner";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { renderedBorderColor } from "@/lib/canvas/node-border-color";
import { colorSwatchMatches } from "@/lib/canvas/custom-colors";
import { useCanvasStore } from "@/store/canvas-store";
import { useUIStore } from "@/store/ui-store";
import { DEFAULT_BOARD_SETTINGS, SANSKRIT_TAG_SUGGESTIONS } from "@/lib/types";
import {
  LAYOUT_OPTIONS,
  getNodeDimensions,
  getNodeRect,
  resetNodeDimensions,
  type LayoutMode,
} from "@/lib/layout";
import { buildHierarchy, getSubtree } from "@/lib/layout/hierarchy";
import { MatrixLevelLayoutControls } from "./MatrixLevelLayoutControls";
import { withMatrixLevelDefaults } from "@/lib/layout/matrix-level-layout";
import { buildMatrixLeafRows } from "@/lib/layout/matrix-layout";
import {
  layoutBorderWidthFor,
  layoutPaletteTarget,
  supportsAutomaticLayoutColors,
} from "@/lib/layout/layout-palette";
import { resolveLayoutFontSize } from "@/lib/layout/layout-presentation";
import { matrixGridStrokeWidth } from "@/lib/layout/matrix-presentation";
import type {
  BorderLayer,
  ConcentricShapeLayer,
  InternalFillRegion,
  LayoutBorderLineStyle,
  LayoutBorderTreatment,
  LayoutColorPattern,
  LayoutTextTreatment,
  RadialChartData,
  RadialChartRing,
  RadialChartSegment,
  ShapeType,
  InlineTextFormatKey,
  RadialColorScheme,
  RelationshipDiagramSpec,
  RelationshipDiagramPalette,
  RelationshipDiagramItemStyle,
  AutoSizeMode,
  TextCalloutDirection,
  TextFrameStyle,
  VidyaEdgeData,
} from "@/lib/types";
import type { Edge, Node } from "@xyflow/react";
import { cn } from "@/lib/utils";
import { ColorSwatchPicker } from "./ColorSwatchPicker";
import { ClearableColorInput } from "./ClearableColorInput";
import { FONT_OPTIONS, groupFontsByCategory } from "@/lib/fonts";
import { generateId } from "@/lib/utils";
import {
  automaticLayoutBorderColor,
  automaticLayoutTextColor,
  DEFAULT_LAYOUT_BRANCH_LIGHTNESS,
  LAYOUT_TEXT_COLOR_VERSION,
  RADIAL_COLOR_SCHEMES,
  layoutBranchAnchorColor,
  layoutBorderLineStyle,
  layoutBorderTreatment,
  layoutColorPattern,
  layoutRootPaletteGradient,
  layoutTextTreatment,
  radialColorScheme,
  radialSectorColors,
  uniformLayoutTextColor,
  type RadialColorSchemeDefinition,
} from "@/lib/radial-layout";
import {
  legacyRadiusToPercent,
  maximumShapeTextPadding,
  resolveShapeTextPadding,
} from "@/lib/canvas/shape-fitting";
import { resolveAutoSizeMode } from "@/lib/canvas/node-sizing";
import {
  resolvedBoardColor,
  usesAutomaticBoardColor,
  type BoardColorTheme,
} from "@/lib/canvas/board-colors";
import {
  BOARD_TEXTURE_PRESETS,
  boardTextureStyle,
} from "@/lib/canvas/board-textures";
import { participatesInHierarchyNumbering } from "@/lib/canvas/hierarchy-numbering";
import { relationshipDiagramSourceIds } from "@/lib/canvas/chart-selection";
import {
  descendantSelectionLevels,
  sameLevelMatrixSelection,
} from "@/lib/canvas/matrix-selection";
import {
  buildRelationshipGroupsForSpec,
  MAX_FLOWER_LAYERS,
  normalizeRelationshipDiagramSpec,
} from "@/lib/relationship-diagram";
import {
  relationshipDiagramItemColor,
  relationshipDiagramItemStyle,
} from "@/lib/relationship-diagram-colors";
import {
  alignSelection,
  arrangeSelectionInColumns,
  arrangeSelectionInRows,
  compactEqualSpacing,
  pushNodesBelowSelectionGrowth,
  pushNodesRightOfSelectionGrowth,
  type SelectionAlignment,
} from "@/lib/canvas/selection-geometry";
import { ConnectorLabelPresets } from "./edges/ConnectorLabelPresets";
import { connectorLabelPresetUpdate } from "@/lib/canvas/connector-label-presets";
import { ConnectorPathStylePreview } from "./edges/ConnectorPathStylePicker";
import { smartRerouteBoardEdges } from "@/lib/canvas/smart-reroute";
import {
  routeTidiedFlowchartEdges,
  tidyFlowchart,
  type FlowchartTidyDirection,
} from "@/lib/canvas/flowchart-tidy";
import {
  CONNECTOR_PATH_STYLES,
  resolveConnectorPathStyle,
} from "@/lib/canvas/connector-path-style";
import {
  findConnectorLabelOwnerEdge,
  findLogicalConnectorEdgeIds,
  reverseLogicalConnectors,
} from "@/lib/canvas/connector-junction";
import {
  applyConnectorLabelStyleUpdate,
  DEFAULT_CONNECTOR_LABEL_COLOR,
  DEFAULT_CONNECTOR_LABEL_FONT_SIZE,
  MAX_CONNECTOR_LABEL_FONT_SIZE,
  MIN_CONNECTOR_LABEL_FONT_SIZE,
  type ConnectorLabelStyleUpdate,
} from "@/lib/canvas/connector-label-style";
import {
  MAX_BOARD_FONT_SIZE,
  MIN_BOARD_FONT_SIZE,
  normalizeWholeBoxFontSize,
  supportsBoardTypography,
} from "@/lib/canvas/board-typography";
import {
  resolveObjectRotation,
  supportsObjectRotation,
} from "@/lib/canvas/object-rotation";
import { isMetallicColor, rememberCustomColor } from "@/lib/canvas/custom-colors";
import {
  normalizeWholeTextHighlight,
  protectEnclosedStickerTextStyles,
  reclaimAutomaticTextColor,
} from "@/lib/canvas/sticker-text-protection";
import {
  borderMatchedFillColor,
  borderMatchedFillPatch,
  resolveBorderColor,
  resolveBorderStyle,
  resolveSurfaceEffectData,
  resolveBorderWidth,
  resolveEffectiveFillOpacity,
  resolveFillSourceColor,
} from "@/lib/style-utils";
import { FoldBranchControls } from "./FoldBranchControls";
import { RelationshipDiagramItemMediaMenu } from "./RelationshipDiagramItemMediaMenu";
import { surfaceEffectLayerPatch } from "@/lib/canvas/surface-effects";
import { SurfaceEffectsControl } from "./SurfaceEffectsControl";
import {
  defaultTextCalloutAnchor,
  normalizeTextCalloutAnchor,
  normalizeTextCalloutDirection,
  normalizeTextFrameStyle,
} from "@/lib/canvas/text-callout";
import { normalizeTextCalloutOwnerAnchor } from "@/lib/canvas/node-note";
import { supportsShapeTransform } from "@/lib/canvas/shape-transform";
import {
  selectionNodeTextStylePatch,
  selectionNodeTextStyleValue,
  supportsSelectionTextStyle,
  type SelectionTextStyleKey,
} from "@/lib/canvas/selection-text-style";

// ── Constants ──────────────────────────────────────────────────────────────

const SHAPE_TYPES = [
  { label: "Rounded",    value: "rounded"   },
  { label: "Rectangle",  value: "rectangle" },
  { label: "Circle",     value: "circle"    },
  { label: "Ellipse",    value: "ellipse"   },
  { label: "Diamond",    value: "diamond"   },
  { label: "Capsule",    value: "capsule"   },
  { label: "Data",       value: "parallelogram" },
  { label: "Manual",     value: "trapezoid" },
  { label: "Document",   value: "document" },
  { label: "Database",   value: "database" },
  { label: "Predef.",    value: "predefinedProcess" },
  { label: "Delay",      value: "delay" },
  { label: "Cloud",      value: "cloud" },
  { label: "Off-page",   value: "offPageConnector" },
  { label: "Triangle",   value: "triangle"  },
  { label: "Hexagon",    value: "hexagon"   },
  { label: "Star",       value: "star"      },
  { label: "Arrow",      value: "arrow"     },
  { label: "Flower",     value: "flower"    },
  { label: "Leaf",       value: "leaf"      },
  { label: "Callout",    value: "callout"   },
];

const CONCENTRIC_INSET_STEP = 6;
const RADIAL_SEGMENT_COLORS = [
  "#c7d2fe", "#bfdbfe", "#a7f3d0", "#fde68a", "#fecaca", "#fbcfe8",
  "#ddd6fe", "#bae6fd", "#d9f99d", "#fed7aa", "#ccfbf1", "#e9d5ff",
];
const RADIAL_CHART_MIN_SIZE = 420;

function hasPositiveDimensionOverride(value: unknown): boolean {
  const numeric = typeof value === "number"
    ? value
    : typeof value === "string" ? Number.parseFloat(value) : Number.NaN;
  return Number.isFinite(numeric) && numeric > 0;
}

function concentricInset(index: number, total: number): number {
  const step = Math.min(CONCENTRIC_INSET_STEP, 48 / Math.max(1, total + 1));
  return step * (index + 1);
}

function hexInputColor(value: unknown, fallback: string): string {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
}

function normalizeRadialSegments(ring: RadialChartRing, count = ring.segmentCount): RadialChartSegment[] {
  const safeCount = Math.max(0, Math.min(360, Math.round(count ?? 1)));
  const existing = ring.segments ?? [];
  return Array.from({ length: safeCount }, (_, index) => existing[index] ?? {
    id: generateId(),
    text: "",
    fillColor: RADIAL_SEGMENT_COLORS[index % RADIAL_SEGMENT_COLORS.length],
    textColor: "#111827",
  });
}

function radialSegmentAllocationCount(segment: RadialChartSegment): number {
  const count = segment.childCount === 0 ? segment.mergedChildCount ?? 1 : segment.childCount ?? 1;
  return Math.max(1, Math.round(count));
}

type RadialParentAssignment = {
  parentIndex: number;
  parent: RadialChartSegment;
  childIndex: number;
  childCount: number;
};

function radialParentAssignments(rings: RadialChartRing[], ringIndex: number): RadialParentAssignment[] {
  if (ringIndex <= 0) return [];
  const parents = normalizeRadialSegments(rings[ringIndex - 1]);
  return parents.flatMap((parent, parentIndex) => {
    const childCount = radialSegmentAllocationCount(parent);
    return Array.from({ length: childCount }, (_, childIndex) => ({
      parentIndex,
      parent,
      childIndex,
      childCount,
    }));
  });
}

function normalizeRadialRelationships(rings: RadialChartRing[]): RadialChartRing[] {
  const normalized = rings.map((ring) => ({ ...ring, segments: normalizeRadialSegments(ring) }));
  for (let ringIndex = 0; ringIndex < normalized.length - 1; ringIndex += 1) {
    const parents = normalizeRadialSegments(normalized[ringIndex]);
    if (!parents.some((segment) => segment.childCount != null)) continue;
    const childCount = parents.reduce(
      (sum, segment) => sum + radialSegmentAllocationCount(segment),
      0
    );
    const nextRing = normalized[ringIndex + 1];
    normalized[ringIndex + 1] = {
      ...nextRing,
      segmentCount: childCount,
      segments: normalizeRadialSegments(nextRing, childCount),
    };
  }
  return normalized;
}

function ChildCountInput({
  value,
  ariaLabel,
  name,
  onCommit,
  minValue = 0,
}: {
  value: number;
  ariaLabel: string;
  name: string;
  onCommit: (value: number) => void;
  minValue?: number;
}) {
  const [draft, setDraft] = useState(String(value));

  useEffect(() => {
    const frame = requestAnimationFrame(() => setDraft(String(value)));
    return () => cancelAnimationFrame(frame);
  }, [value]);

  const commit = () => {
    const parsed = Number.parseInt(draft, 10);
    const nextValue = Number.isFinite(parsed) ? Math.max(minValue, Math.min(360, parsed)) : value;
    setDraft(String(nextValue));
    if (nextValue !== value) onCommit(nextValue);
  };

  return (
    <Input
      aria-label={ariaLabel}
      name={name}
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      value={draft}
      className="h-7 text-xs"
      onChange={(event) => {
        const nextDraft = event.target.value;
        if (!/^\d*$/.test(nextDraft)) return;
        setDraft(nextDraft);
        if (minValue === 0 && nextDraft === "0" && value !== 0) onCommit(0);
      }}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
        if (event.key === "Escape") setDraft(String(value));
      }}
    />
  );
}

function createDefaultRadialChart(centerText = ""): RadialChartData {
  const innerRing: RadialChartRing = { id: generateId(), segmentCount: 4 };
  const outerRing: RadialChartRing = { id: generateId(), segmentCount: 12 };
  return {
    enabled: true,
    rotation: 0,
    segmentBorderColor: "#ffffff",
    segmentBorderWidth: 0.8,
    centerText,
    centerColor: "#ffffff",
    centerTextColor: "#111827",
    centerRadius: 14,
    rings: [
      { ...innerRing, segments: normalizeRadialSegments(innerRing) },
      { ...outerRing, segments: normalizeRadialSegments(outerRing) },
    ],
  };
}

function normalizeRadialChart(chart: RadialChartData | undefined, centerText = ""): RadialChartData {
  if (!chart?.rings?.length) return createDefaultRadialChart(centerText);
  return {
    ...chart,
    enabled: chart.enabled ?? true,
    rotation: chart.rotation ?? 0,
    segmentBorderColor: chart.segmentBorderColor ?? "#ffffff",
    segmentBorderWidth: chart.segmentBorderWidth ?? 0.8,
    centerRadius: chart.centerRadius ?? 14,
    centerText: chart.centerText ?? centerText,
    centerColor: chart.centerColor ?? "#ffffff",
    centerTextColor: chart.centerTextColor ?? "#111827",
    centerFontSize: chart.centerFontSize && chart.centerFontSize > 0 ? chart.centerFontSize : undefined,
    rings: normalizeRadialRelationships(chart.rings.map((ring) => ({
      ...ring,
      segmentCount: Math.max(0, Math.min(360, Math.round(ring.segmentCount ?? 1))),
      segments: normalizeRadialSegments(ring),
    }))),
  };
}

const CONVERT_TYPES = [
  { label: "Mind-map",  value: "mindmap" },
  { label: "Text box",  value: "text"    },
  { label: "Sticky",    value: "sticky"  },
  { label: "Shape",     value: "shape"   },
];

// ── Section wrapper ────────────────────────────────────────────────────────

const rememberedInspectorSections = new Map<string, boolean>();
let matrixDimensionsClipboard: MatrixDimensions | null = null;

function Section({ label, children, visible = true, preserveTextSelection = false, defaultOpen = false, flat = false }: {
  label: string;
  children: React.ReactNode;
  visible?: boolean;
  preserveTextSelection?: boolean;
  defaultOpen?: boolean;
  flat?: boolean;
}) {
  const [open, setOpen] = useState(() => rememberedInspectorSections.get(label) ?? defaultOpen);
  if (!visible) return null;
  return (
    <div>
      {!flat && <button onClick={() => setOpen((o) => { rememberedInspectorSections.set(label, !o); return !o; })}
        className="flex w-full items-center justify-between px-3 py-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground">
        {label}
        {open ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
      </button>}
      {(flat || open) && (
        <div
          data-universal-text-tools={preserveTextSelection ? "inspector" : undefined}
          onMouseDown={event => { if (preserveTextSelection && (event.target as HTMLElement).closest("button")) event.preventDefault(); }}
          className={cn("space-y-2.5 px-3 pb-3", flat && "pt-3")}
        >
          {children}
        </div>
      )}
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="shrink-0 text-xs text-muted-foreground">{label}</span>
      <div className="flex items-center gap-1">{children}</div>
    </div>
  );
}

function IconBtn({ active, onClick, title, children }: {
  active?: boolean; onClick: () => void; title: string; children: React.ReactNode;
}) {
  return (
    <button title={title} onClick={onClick}
      className={cn("flex h-7 w-7 items-center justify-center rounded-md border text-xs transition-colors",
        active ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background hover:bg-muted text-foreground")}>
      {children}
    </button>
  );
}

function clampControlValue(value: number, min: number, max?: number): number {
  return Math.max(min, max === undefined ? value : Math.min(max, value));
}

function ExactNumberField({
  value,
  mixed = false,
  min,
  max,
  label,
  onCommit,
}: {
  value?: number;
  mixed?: boolean;
  min: number;
  max?: number;
  label: string;
  onCommit: (value: number | undefined) => void;
}) {
  const displayedValue = typeof value === "number"
    ? String(Math.round(value * 10) / 10)
    : "";
  const [draftValue, setDraftValue] = useState(displayedValue);
  const [editing, setEditing] = useState(false);
  const changedWhileEditingRef = useRef(false);
  const cancelNextBlurRef = useRef(false);

  return (
    <Input
      type="number"
      inputMode="decimal"
      aria-label={label}
      min={min}
      max={max}
      step={1}
      value={editing ? draftValue : displayedValue}
      placeholder={mixed ? "Mixed" : "Auto"}
      className="h-7 px-2 text-[10px]"
      onFocus={() => {
        changedWhileEditingRef.current = false;
        cancelNextBlurRef.current = false;
        setDraftValue(displayedValue);
        setEditing(true);
      }}
      onChange={(event) => {
        changedWhileEditingRef.current = true;
        setDraftValue(event.currentTarget.value);
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
        if (event.key === "Escape") {
          event.preventDefault();
          changedWhileEditingRef.current = false;
          cancelNextBlurRef.current = true;
          setDraftValue(displayedValue);
          event.currentTarget.blur();
        }
      }}
      onBlur={(event) => {
        if (cancelNextBlurRef.current) {
          cancelNextBlurRef.current = false;
          setEditing(false);
          return;
        }
        if (!changedWhileEditingRef.current) {
          setEditing(false);
          return;
        }

        const raw = event.currentTarget.value.trim();
        if (!raw) {
          if (value !== undefined || mixed) onCommit(undefined);
          setEditing(false);
          return;
        }
        const parsed = Number.parseFloat(raw);
        if (!Number.isFinite(parsed)) {
          setDraftValue(displayedValue);
          setEditing(false);
          return;
        }
        const next = clampControlValue(parsed, min, max);
        setDraftValue(String(next));
        setEditing(false);
        if (value === undefined || Math.abs(next - value) > 0.05 || mixed) onCommit(next);
      }}
    />
  );
}

function SliderControl({
  value,
  onChange,
  onChangeStart,
  onChangeEnd,
  min = 0,
  max = 100,
  step = 1,
  suffix = "",
  mixed = false,
}: {
  value: number;
  onChange: (v: number) => void;
  onChangeStart?: () => void;
  onChangeEnd?: () => void;
  min?: number;
  max?: number;
  step?: number;
  suffix?: string;
  mixed?: boolean;
}) {
  const apply = (next: number) => onChange(clampControlValue(next, min, max));
  const displayPrecision = step >= 1 ? 0 : Math.min(3, Math.ceil(-Math.log10(step)));
  const displayValue = Number(value.toFixed(displayPrecision));
  const applyStep = (next: number) => {
    onChangeStart?.();
    apply(next);
    onChangeEnd?.();
  };
  return (
    <div className="flex items-center gap-1.5">
      <button onClick={() => applyStep(value - step)}
        className="flex h-6 w-6 items-center justify-center rounded border border-border hover:bg-muted text-xs"><Minus className="h-3 w-3" /></button>
      <input
        aria-label="Adjust value"
        name="slider-control"
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-valuetext={mixed ? "Mixed values" : `${displayValue}${suffix}`}
        onChange={(e) => apply(Number(e.target.value))}
        onPointerDown={onChangeStart}
        onPointerUp={onChangeEnd}
        onPointerCancel={onChangeEnd}
        onKeyDown={(event) => {
          if (!event.repeat) onChangeStart?.();
        }}
        onKeyUp={onChangeEnd}
        className="flex-1 h-1.5 accent-primary"
      />
      <button onClick={() => applyStep(value + step)}
        className="flex h-6 w-6 items-center justify-center rounded border border-border hover:bg-muted text-xs"><Plus className="h-3 w-3" /></button>
      <Input key={displayValue} aria-label="Exact value" title={suffix || "Exact value"} type="number" min={min} max={max} step="any" defaultValue={mixed ? "" : displayValue} placeholder={mixed ? "Mixed" : undefined} className="h-7 w-16 px-1 text-xs" onKeyDown={event => { if (event.key === "Enter") event.currentTarget.blur(); }} onBlur={event => { const next = Number(event.target.value); if (event.target.value !== "" && Number.isFinite(next) && next !== value) applyStep(next); }} />
    </div>
  );
}

/** Thickness control: slider + −/+ buttons */
function ThicknessControl({
  value,
  onChange,
  onChangeStart,
  onChangeEnd,
  min = 0,
  max = 20,
  step = 1,
  mixed = false,
}: {
  value: number;
  onChange: (v: number) => void;
  onChangeStart?: () => void;
  onChangeEnd?: () => void;
  min?: number;
  max?: number;
  step?: number;
  mixed?: boolean;
}) {
  const precision = step >= 1 ? 0 : Math.min(3, Math.ceil(-Math.log10(step)));
  const apply = (next: number) => onChange(Number(clampControlValue(next, min, max).toFixed(precision)));
  const applyStep = (next: number) => {
    onChangeStart?.();
    apply(next);
    onChangeEnd?.();
  };
  return (
    <div className="flex items-center gap-1.5">
      <button onClick={() => applyStep(value - step)}
        className="flex h-6 w-6 items-center justify-center rounded border border-border hover:bg-muted text-xs"><Minus className="h-3 w-3" /></button>
      <input type="range" min={min} max={max} step={step} value={value}
        aria-label="Adjust thickness"
        name="thickness-control"
        onChange={(e) => apply(Number(e.target.value))}
        onPointerDown={onChangeStart}
        onPointerUp={onChangeEnd}
        onPointerCancel={onChangeEnd}
        onKeyDown={(event) => { if (!event.repeat) onChangeStart?.(); }}
        onKeyUp={onChangeEnd}
        className="flex-1 h-1.5 accent-primary" />
      <button onClick={() => applyStep(value + step)}
        className="flex h-6 w-6 items-center justify-center rounded border border-border hover:bg-muted text-xs"><Plus className="h-3 w-3" /></button>
      <Input key={value} aria-label="Exact thickness" type="number" min={min} max={max} step="any" defaultValue={mixed ? "" : value} placeholder={mixed ? "Mixed" : undefined} className="h-7 w-16 px-1 text-xs" onKeyDown={event => { if (event.key === "Enter") event.currentTarget.blur(); }} onBlur={event => { const next = Number(event.target.value); if (event.target.value !== "" && Number.isFinite(next) && next !== value) { onChangeStart?.(); onChange(clampControlValue(next, min, max)); onChangeEnd?.(); } }} />
    </div>
  );
}

function supportsCornerRadius(node: Node): boolean {
  const nodeType = node.type ?? "";
  if (["mindmap", "sticky", "text"].includes(nodeType)) return true;
  if (nodeType !== "shape") return false;
  const shapeType = ((node.data as Record<string, unknown>).shapeType as string | undefined) ?? "";
  return ["rounded", "rectangle"].includes(shapeType);
}

function supportsSurfaceEffects(node: Node): boolean {
  return ["mindmap", "shape", "sticky", "text", "table", "sanskrit", "shloka", "grammar", "frame", "relationshipDiagram"].includes(node.type ?? "");
}

const CONTENT_SIZED_COLUMN_NODE_TYPES = new Set(["mindmap", "shape", "sticky", "text"]);
const FIXED_ASPECT_COLUMN_SHAPES = new Set(["circle", "diamond", "star", "flower"]);

function supportsFreeformSelectionSize(node: Node): boolean {
  if (!CONTENT_SIZED_COLUMN_NODE_TYPES.has(node.type ?? "")) return false;
  const data = (node.data ?? {}) as Record<string, unknown>;
  return data.matrixCell !== true && !data.layoutSizeOverride && !data.radialChart;
}

function supportsSelectedBoxDimensions(node: Node): boolean {
  if (!CONTENT_SIZED_COLUMN_NODE_TYPES.has(node.type ?? "")) return false;
  const data = (node.data ?? {}) as Record<string, unknown>;
  const layoutSizeOverride = data.layoutSizeOverride as Partial<{ mode: LayoutMode }> | undefined;
  return data.matrixCell !== true
    && layoutSizeOverride?.mode !== "matrix"
    && !data.radialChart;
}

function hasFixedAspectRatio(node: Node): boolean {
  const data = (node.data ?? {}) as Record<string, unknown>;
  return node.type === "shape"
    && FIXED_ASPECT_COLUMN_SHAPES.has(String(data.shapeType ?? ""));
}

function cornerRadiusPercentForNode(node: Node, fallback?: number): number {
  const data = (node.data ?? {}) as Record<string, unknown>;
  const shapeType = data.shapeType as string | undefined;
  const defaultPercent = fallback ?? (
    node.type === "sticky" ? 20
      : node.type === "text" ? 32
        : node.type === "shape" && shapeType === "rectangle" ? 0
          : 40
  );
  if (typeof data.cornerRadiusPercent === "number" && Number.isFinite(data.cornerRadiusPercent)) {
    return clampControlValue(data.cornerRadiusPercent, 0, 100);
  }
  return legacyRadiusToPercent(data.borderRadius, getNodeDimensions(node), defaultPercent);
}

function inspectorNodeTitle(node: Node | undefined | null): string {
  if (!node) return "None";
  const data = (node.data ?? {}) as Record<string, unknown>;
  const fields = ["text", "title", "topic", "label", "devanagari", "iast", "translation", "rule"];
  const title = fields
    .map((field) => data[field])
    .find((value): value is string => typeof value === "string" && value.trim().length > 0);
  return title?.replace(/\s+/g, " ").trim().slice(0, 44) || node.id.slice(0, 8);
}

function inspectorLayoutLabel(value: unknown): string {
  if (typeof value !== "string") return "Free Form";
  if (value === "topDown") return "Vertical";
  return LAYOUT_OPTIONS.find((option) => option.mode === value)?.label ?? "Free Form";
}

const LAYOUT_COLOR_PATTERN_OPTIONS: Array<{
  value: LayoutColorPattern;
  label: string;
}> = [
  { value: "flow", label: "Flow" },
  { value: "gentle", label: "Gentle Flow" },
  { value: "duotone", label: "Two-color Blend" },
  { value: "alternating", label: "Alternating Pair" },
  { value: "curated", label: "Curated Palette" },
  { value: "sectioned", label: "Sectioned Palette" },
];

const LAYOUT_BORDER_TREATMENT_OPTIONS: Array<{
  value: LayoutBorderTreatment;
  label: string;
}> = [
  { value: "coordinated", label: "Coordinated" },
  { value: "hierarchy", label: "Hierarchy" },
  { value: "soft", label: "Soft" },
  { value: "neutral", label: "Neutral" },
  { value: "none", label: "None" },
];

const LAYOUT_TEXT_TREATMENT_OPTIONS: Array<{
  value: LayoutTextTreatment;
  label: string;
}> = [
  { value: "uniform-level", label: "Uniform by level" },
  { value: "contrast", label: "Fill contrast" },
  { value: "hierarchy", label: "Hierarchy colors" },
  { value: "uniform-dark", label: "Uniform dark" },
  { value: "uniform-light", label: "Uniform light" },
];

function LayoutColorPatternControls({
  itemKind,
  scheme,
  pattern,
  startColor,
  endColor,
  onPatternChange,
  onStartColorChange,
  onEndColorChange,
}: {
  itemKind: "row" | "branch";
  scheme: RadialColorSchemeDefinition;
  pattern: LayoutColorPattern;
  startColor?: string;
  endColor?: string;
  onPatternChange: (pattern: LayoutColorPattern) => void;
  onStartColorChange: (color?: string) => void;
  onEndColorChange: (color?: string) => void;
}) {
  const matrixRows = itemKind === "row";
  const targetLightness = matrixRows
    ? DEFAULT_LAYOUT_BRANCH_LIGHTNESS
    : scheme.lightness;
  const showsEndColor = pattern === "duotone"
    || pattern === "alternating"
    || pattern === "sectioned";

  return (
    <div className="rounded-md border border-border bg-muted/20 p-2">
      <div>
        <Label className="text-[10px] font-medium">
          {matrixRows ? "Row" : "Branch"} color pattern
        </Label>
        <p className="mt-1 text-[9px] leading-snug text-muted-foreground">
          {matrixRows
            ? "Changes row hues only. The existing column fade stays the same."
            : "Changes top-level branch hues. Descendants keep coordinated depth tones."}
        </p>
        <Select
          value={pattern}
          onValueChange={(value) => onPatternChange(value as LayoutColorPattern)}
        >
          <SelectTrigger className="mt-2 h-7 text-[10px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {LAYOUT_COLOR_PATTERN_OPTIONS.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <Separator className="my-2" />
      <div className="flex items-center justify-between gap-2">
        <Label className="text-[10px] font-medium">
          {matrixRows ? "First child row color" : "First branch color"}
        </Label>
        <span className="text-[9px] text-muted-foreground">
          {startColor ? "Custom" : "Palette default"}
        </span>
      </div>
      <p className="mt-1 text-[9px] leading-snug text-muted-foreground">
        {matrixRows
          ? "The root summarizes the full palette; its first child row uses this exact shade."
          : "Sets the exact first branch color; descendants use related shades."}
      </p>
      <div className="mt-2 overflow-hidden rounded border border-border/70">
        {matrixRows && (
          <span
            className="block h-2 w-full"
            aria-label="Root palette summary preview"
            style={{
              backgroundImage: layoutRootPaletteGradient(
                scheme,
                8,
                startColor,
                pattern,
                endColor,
                targetLightness
              ),
            }}
          />
        )}
        <span className="flex h-4 w-full" aria-label="Automatic branch color flow preview">
          {Array.from({ length: 8 }, (_, branchIndex) => (
            <span
              key={branchIndex}
              className="h-full flex-1"
              style={{
                backgroundColor: layoutBranchAnchorColor(
                  scheme,
                  branchIndex,
                  8,
                  startColor,
                  pattern,
                  endColor,
                  targetLightness
                ),
              }}
            />
          ))}
        </span>
      </div>
      <div className="mt-2">
        <ColorSwatchPicker
          value={startColor}
          size="sm"
          onChange={onStartColorChange}
          onClear={() => onStartColorChange()}
        />
      </div>
      {showsEndColor && (
        <div className="mt-2 rounded border border-border/70 bg-background/60 p-2">
          <div className="flex items-center justify-between gap-2">
            <Label className="text-[10px] font-medium">
              {pattern === "duotone"
                ? `Last ${itemKind} color`
                : pattern === "alternating"
                  ? `Alternate ${itemKind} color`
                  : "Final section color"}
            </Label>
            <span className="text-[9px] text-muted-foreground">
              {endColor ? "Custom" : "Palette default"}
            </span>
          </div>
          <p className="mt-1 text-[9px] leading-snug text-muted-foreground">
            {pattern === "duotone"
              ? `${matrixRows ? "Rows" : "Branches"} blend toward this color.`
              : pattern === "alternating"
                ? `Every second ${itemKind} uses this exact shade.`
                : `Neighboring ${matrixRows ? "rows" : "branches"} form up to four color sections between these colors.`}
          </p>
          <div className="mt-2">
            <ColorSwatchPicker
              value={endColor}
              size="sm"
              defaultSectionsOpen={false}
              onChange={onEndColorChange}
              onClear={() => onEndColorChange()}
            />
          </div>
        </div>
      )}
    </div>
  );
}

function LayoutTextControls({
  scheme,
  treatment,
  onTreatmentChange,
}: {
  scheme: RadialColorSchemeDefinition;
  treatment: LayoutTextTreatment;
  onTreatmentChange: (treatment: LayoutTextTreatment) => void;
}) {
  return (
    <div className="rounded-md border border-border bg-muted/20 p-2">
      <Label className="text-[10px] font-medium">Automatic text colors</Label>
      <p className="mt-1 text-[9px] leading-snug text-muted-foreground">
        Uniform by level keeps each row or ring consistent. The root remains independently readable.
      </p>
      <div
        className="mt-2 grid grid-cols-2 gap-1.5"
        role="radiogroup"
        aria-label="Automatic chart text color treatment"
      >
        {LAYOUT_TEXT_TREATMENT_OPTIONS.map((option) => {
          const preview = [0, 1].map((branchIndex) => {
            const colors = radialSectorColors(
              scheme,
              branchIndex,
              1,
              0,
              1
            );
            return {
              fill: option.value === "hierarchy" ? "transparent" : colors.fill,
              text: automaticLayoutTextColor(
                colors.text,
                colors.fill,
                option.value,
                1
              ),
            };
          });
          if (option.value === "uniform-level") {
            const sharedText = uniformLayoutTextColor(
              preview.map((item) => item.fill),
              preview[0]?.text
            );
            preview.forEach((item) => { item.text = sharedText; });
          }
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={treatment === option.value}
              onClick={() => onTreatmentChange(option.value)}
              className={cn(
                "rounded-md border bg-background p-1.5 text-left transition-colors hover:border-primary/60",
                treatment === option.value
                  ? "border-primary bg-primary/5 ring-1 ring-primary/25"
                  : "border-border"
              )}
            >
              <span className="mb-1 grid h-5 grid-cols-2 gap-1">
                {preview.map((item, index) => (
                  <span
                    key={index}
                    className="flex items-center justify-center rounded-[4px] border border-border/70 text-[11px] font-semibold"
                    style={{
                      backgroundColor: item.fill,
                      color: item.text,
                    }}
                  >
                    अ
                  </span>
                ))}
              </span>
              <span className="block text-[9px] font-medium text-foreground">
                {option.label}
              </span>
            </button>
          );
        })}
      </div>
      <p className="mt-2 text-[9px] leading-snug text-muted-foreground">
        Choosing a treatment applies it to the whole chart. Later item edits remain manual until a treatment is chosen again.
      </p>
    </div>
  );
}

function LayoutBorderControls({
  scheme,
  treatment,
  lineStyle,
  borderWidth,
  onTreatmentChange,
  onLineStyleChange,
  onBorderWidthChange,
}: {
  scheme: RadialColorSchemeDefinition;
  treatment: LayoutBorderTreatment;
  lineStyle: LayoutBorderLineStyle;
  borderWidth?: number;
  onTreatmentChange: (treatment: LayoutBorderTreatment) => void;
  onLineStyleChange: (style: LayoutBorderLineStyle) => void;
  onBorderWidthChange?: (width: number) => void;
}) {
  return (
    <div className="rounded-md border border-border bg-muted/20 p-2">
      <Label className="text-[10px] font-medium">Chart borders</Label>
      <p className="mt-1 text-[9px] leading-snug text-muted-foreground">
        Changes automatic border color, thickness, and line pattern. Spacing and layout stay fixed.
      </p>
      <div
        className="mt-2 grid grid-cols-2 gap-1.5"
        role="radiogroup"
        aria-label="Automatic chart border treatment"
      >
        {LAYOUT_BORDER_TREATMENT_OPTIONS.map((option) => {
          const preview = [0, 1].map((branchIndex) => {
            const colors = radialSectorColors(
              scheme,
              branchIndex,
              branchIndex + 1,
              0,
              1
            );
            return {
              fill: colors.fill,
              border: automaticLayoutBorderColor(
                colors.fill,
                colors.border,
                option.value,
                branchIndex + 1
              ),
            };
          });
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={treatment === option.value}
              onClick={() => onTreatmentChange(option.value)}
              className={cn(
                "rounded-md border bg-background p-1.5 text-left transition-colors hover:border-primary/60",
                treatment === option.value
                  ? "border-primary bg-primary/5 ring-1 ring-primary/25"
                  : "border-border"
              )}
            >
              <span className="mb-1 flex h-4 items-center gap-1">
                {preview.map((item, index) => (
                  <span
                    key={index}
                    className="h-4 flex-1 rounded-[4px]"
                    style={{
                      backgroundColor: item.fill,
                      borderColor: item.border,
                      borderStyle: lineStyle,
                      borderWidth: Math.max(1, Math.min(4, borderWidth ?? 2)),
                    }}
                  />
                ))}
              </span>
              <span className="block text-[9px] font-medium text-foreground">
                {option.label}
              </span>
            </button>
          );
        })}
      </div>
      <div className="mt-2">
        <p className="mb-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
          Line pattern
        </p>
        <BorderStylePicker value={lineStyle} onChange={onLineStyleChange} />
      </div>
      {typeof borderWidth === "number" && onBorderWidthChange && (
        <div className="mt-2">
          <p className="mb-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
            Line thickness
          </p>
          <div
            className="grid grid-cols-5 gap-1"
            role="radiogroup"
            aria-label="Automatic chart border thickness"
          >
            {[1, 2, 2.5, 3, 4].map((width) => (
              <button
                key={width}
                type="button"
                role="radio"
                aria-checked={borderWidth === width}
                onClick={() => onBorderWidthChange(width)}
                className={cn(
                  "h-7 rounded border text-[9px] transition-colors hover:border-primary/60",
                  borderWidth === width
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border bg-background text-muted-foreground"
                )}
              >
                {width}px
              </button>
            ))}
          </div>
        </div>
      )}
      <p className="mt-2 text-[9px] leading-snug text-muted-foreground">
        Applying a setting here updates automatic borders throughout this hierarchy. You can still edit an individual item afterward.
      </p>
    </div>
  );
}


export function fieldPatch(data: Record<string, unknown>, key: string, value: unknown): Record<string, unknown> {
  if (key === "fillColor" && value === undefined) {
    return data.layoutVisualStyle
      ? { fillColor: undefined, fillOpacity: undefined, layoutAutoFill: undefined }
      : { fillColor: "transparent" };
  }
  let patch: Record<string, unknown>;
  if (isParagraphField(key)) patch = paragraphFormatPatch(data, key, value);
  else if (key === "fontSize") patch = normalizeWholeBoxFontSize(data, Number(value));
  else if (key === "textHighlightColor") patch = normalizeWholeTextHighlight(data, value);
  else if (key === "textVerticalAlign") patch = {
    textVerticalAlign: value === "top" || value === "bottom" ? value : "middle",
  };
  else if (["fontFamily", "fontWeight", "fontStyle", "textColor", "textAlign"].includes(key)) {
    patch = normalizeWholeTextFormat(
      data,
      key as "fontFamily" | "fontWeight" | "fontStyle" | "textColor" | "textAlign",
      value
    );
  } else patch = { [key]: value };

  if (!data.layoutVisualStyle) return patch;
  if (data.layoutAutoFill !== false && key === "fillColor") {
    patch.fillOpacity = resolveEffectiveFillOpacity(data);
  }
  if (data.layoutAutoFill !== false && key === "fillOpacity") {
    const currentFillColor = resolveFillSourceColor(data);
    if (currentFillColor) patch.fillColor = currentFillColor;
  }
  if (["fillColor", "fillOpacity", "color"].includes(key)) patch.layoutAutoFill = false;
  if (["borderColor", "borderWidth", "borderStyle", "color"].includes(key)) patch.layoutAutoBorder = false;
  if (key === "textColor") patch.layoutAutoText = false;
  if (key === "fontSize") patch.layoutAutoTypography = false;
  return patch;
}

const INLINE_TEXT_FIELDS = new Set<InlineTextFormatKey>([
  ...PARAGRAPH_KEYS,
  "underline", "strike", "superscript", "subscript",
  "fontWeight",
  "fontStyle",
  "fontSize",
  "fontFamily",
  "textColor",
  "textHighlightColor",
  "textAlign",
]);

export type InspectorTab = "style" | "text" | "shape" | "layout" | "data" | "specific";

const INSPECTOR_TABS: Array<{ id: InspectorTab; label: string }> = [
  { id: "style", label: "Style" },
  { id: "text", label: "Text" },
  { id: "shape", label: "Size" },
  { id: "layout", label: "Structure" },
  { id: "data", label: "Data" },
];

const TEXT_FRAME_OPTIONS: ReadonlyArray<{ id: TextFrameStyle; label: string }> = [
  { id: "plain", label: "Plain" },
  { id: "speech", label: "Speech" },
  { id: "thought", label: "Thought" },
];

const TEXT_CALLOUT_DIRECTIONS: ReadonlyArray<{
  id: TextCalloutDirection;
  label: string;
}> = [
  { id: "top", label: "Top" },
  { id: "right", label: "Right" },
  { id: "bottom", label: "Bottom" },
  { id: "left", label: "Left" },
];

function InspectorTabs({ value, onChange, type, hideSize = false }: { value: InspectorTab; onChange: (tab: InspectorTab) => void; type?: string; hideSize?: boolean }) {
  const capabilities = objectCapabilities(type);
  return <div className="sticky top-0 z-10 grid grid-cols-5 gap-1 border-b bg-background p-2" aria-label="Object properties tabs">
    {INSPECTOR_TABS.filter(tab => (tab.id !== "text" || capabilities.text) && (tab.id !== "shape" || (capabilities.dimensions && !hideSize))).map(tab => <button key={tab.id} type="button" data-universal-text-tools="inspector-tab" onMouseDown={event => event.preventDefault()} onClick={() => onChange(tab.id)} aria-pressed={value === tab.id} className="rounded-md px-1.5 py-1.5 text-[10px] font-medium aria-pressed:bg-primary aria-pressed:text-primary-foreground">{tab.label}</button>)}
  </div>;
}

function TextFramePreview({ style }: { style: TextFrameStyle }) {
  if (style === "plain") {
    return <span className="text-[11px] font-semibold leading-none">Aa</span>;
  }
  if (style === "thought") {
    return (
      <svg viewBox="0 0 28 22" className="h-5 w-7" aria-hidden="true">
        <rect x="2" y="2" width="22" height="14" rx="5" fill="none" stroke="currentColor" strokeWidth="1.4" />
        <circle cx="19" cy="18" r="2" fill="none" stroke="currentColor" strokeWidth="1.2" />
        <circle cx="23.5" cy="20.5" r="1" fill="currentColor" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 28 22" className="h-5 w-7" aria-hidden="true">
      <path d="M2 2 H26 V16 H17 L14 21 L11 16 H2 Z" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
    </svg>
  );
}

/** Border style selector: Solid | Dashed | Dotted */
function BorderStylePicker({ value, onChange }: {
  value?: string; onChange: (v: "solid" | "dashed" | "dotted") => void;
}) {
  return (
    <div className="flex gap-1">
      {(["solid", "dashed", "dotted"] as const).map((s) => (
        <button key={s} onClick={() => onChange(s)}
          className={cn("rounded border px-2 py-0.5 text-[10px] capitalize flex-1 hover:bg-muted",
            (value ?? "solid") === s ? "border-primary bg-primary/10 text-primary" : "border-border")}>
          {s}
        </button>
      ))}
    </div>
  );
}

function ConnectionInspectorSections({
  tab,
  connectionEdges,
  commonValue,
  commonLabelValue,
  onChange,
  onLabelStyleChange,
  onWidthChange,
  onWidthChangeStart,
  onReverse,
  onDelete,
}: {
  tab?: InspectorTab;
  connectionEdges: Edge[];
  commonValue: (key: string) => unknown;
  commonLabelValue: (key: string) => unknown;
  onChange: (key: string, value: unknown, captureHistory?: boolean) => void;
  onLabelStyleChange: (update: ConnectorLabelStyleUpdate, captureHistory?: boolean) => void;
  onWidthChange?: (value: number) => void;
  onWidthChangeStart?: () => void;
  onReverse: () => void;
  onDelete: () => void;
}) {
  const widths = connectionEdges.map((edge) => {
    const width = ((edge.data ?? {}) as Record<string, unknown>).width;
    return typeof width === "number" && Number.isFinite(width) ? width : 2;
  });
  const widthMixed = widths.some((width) => Math.abs(width - widths[0]) > 0.001);
  const allListEdges = connectionEdges.every((edge) => (
    ((edge.data ?? {}) as Record<string, unknown>).layoutMode === "list"
  ));
  const arrowStarts = connectionEdges.map((edge) => {
    const configured = ((edge.data ?? {}) as Record<string, unknown>).arrowStart;
    return typeof configured === "boolean" ? configured : edge.markerStart !== undefined;
  });
  const arrowEnds = connectionEdges.map((edge) => {
    const configured = ((edge.data ?? {}) as Record<string, unknown>).arrowEnd;
    return typeof configured === "boolean" ? configured : allListEdges ? false : edge.markerEnd !== undefined;
  });
  const endpointMode = arrowStarts.every((value) => value === arrowStarts[0])
    && arrowEnds.every((value) => value === arrowEnds[0])
    ? arrowStarts[0]
      ? arrowEnds[0] ? "both" : "start"
      : arrowEnds[0] ? "end" : "none"
    : "mixed";
  const pathStyles = connectionEdges.map((edge) => (
    resolveConnectorPathStyle((edge.data ?? {}) as VidyaEdgeData)
  ));
  const pathStyle = pathStyles.every((value) => value === pathStyles[0])
    ? pathStyles[0]
    : undefined;
  const curveStyles = connectionEdges.map((edge) => (
    ((edge.data ?? {}) as VidyaEdgeData).curveStyle ?? "step"
  ));
  const curveStyle = curveStyles.every((value) => value === curveStyles[0])
    ? curveStyles[0]
    : undefined;
  const label = typeof commonLabelValue("label") === "string" ? commonLabelValue("label") as string : "";
  const labelColor = typeof commonLabelValue("labelColor") === "string"
    ? commonLabelValue("labelColor") as string
    : DEFAULT_CONNECTOR_LABEL_COLOR;
  const labelColorSynced = commonLabelValue("labelColorSynced") === true;
  const labelFontFamily = typeof commonLabelValue("labelFontFamily") === "string"
    ? commonLabelValue("labelFontFamily") as string
    : "__default_font__";
  const labelFontSize = typeof commonLabelValue("labelFontSize") === "number"
    ? commonLabelValue("labelFontSize") as number
    : DEFAULT_CONNECTOR_LABEL_FONT_SIZE;
  const labelFontWeight = commonLabelValue("labelFontWeight") === "bold" ? "bold" : "normal";
  const labelFontStyle = commonLabelValue("labelFontStyle") === "italic" ? "italic" : "normal";
  return (
    <>
      <Section label={`Connection path (${connectionEdges.length})`} visible={!tab || tab === "layout"} defaultOpen>
        <div className="grid grid-cols-3 gap-1">
          {([
            ["step", "Elbow"],
            ["smooth", "Curved"],
            ["straight", "Straight"],
          ] as const).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={curveStyle === value}
              onClick={() => onChange("curveStyle", value)}
              className={cn(
                "rounded-md border px-2 py-1.5 text-[10px] transition-colors",
                curveStyle === value
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border hover:bg-muted"
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <div>
          <p className="mb-1.5 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Line style</p>
          <div className="grid grid-cols-4 gap-1">
            {CONNECTOR_PATH_STYLES.map((option) => (
              <button
                key={option.value}
                type="button"
                title={option.label}
                aria-label={`${option.label} connection path`}
                aria-pressed={pathStyle === option.value}
                onClick={() => onChange("pathStyle", option.value)}
                className={cn(
                  "flex h-11 flex-col items-center justify-center gap-1 rounded-md border text-[9px] transition-colors",
                  pathStyle === option.value
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border hover:bg-muted"
                )}
              >
                <ConnectorPathStylePreview style={option.value} />
                {option.label}
              </button>
            ))}
          </div>
        </div>
        <div>
          <p className="mb-1.5 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Endpoints</p>
          <div className="grid grid-cols-4 gap-1">
            {([[
              "none", "Line",
            ], [
              "start", "Start",
            ], [
              "end", "End",
            ], [
              "both", "Both",
            ]] as const).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => onChange("arrowMode", value)}
                className={cn(
                  "rounded-md border px-1 py-1.5 text-[9px] transition-colors",
                  endpointMode === value
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border hover:bg-muted"
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <Button type="button" variant="outline" size="sm" className="h-8 w-full text-[10px]" onClick={onReverse}>
          <ArrowLeftRight className="mr-1.5 h-3.5 w-3.5" />
          Reverse {connectionEdges.length === 1 ? "direction" : `${connectionEdges.length} directions`}
        </Button>
      </Section>
      <Section label="Connection appearance" visible={!tab || tab === "style"} defaultOpen>
        <div>
          <p className="mb-1.5 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Color</p>
          <ColorSwatchPicker
            value={(commonValue("color") as string) ?? "#94a3b8"}
            onChange={(value) => onChange("color", value)}
            onClear={() => onChange("color", undefined)}
            size="sm"
          />
        </div>
        <div>
          <p className="mb-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Thickness</p>
          <ThicknessControl
            value={widthMixed ? 2 : widths[0]}
            onChange={(value) => (onWidthChange ?? ((next) => onChange("width", next)))(value)}
            onChangeStart={onWidthChangeStart}
            min={0.5}
            max={12}
            step={0.5}
            mixed={widthMixed}
          />
        </div>
        <Button type="button" variant="outline" size="sm" className="h-7 w-full text-[10px] text-destructive hover:text-destructive" onClick={onDelete}>
          <Trash2 className="mr-1.5 h-3.5 w-3.5" />
          Delete {connectionEdges.length === 1 ? "connection" : `${connectionEdges.length} connections`}
        </Button>
      </Section>
      <Section label="Connection label" visible={!tab || tab === "text"} flat={!!tab} defaultOpen>
        {connectionEdges.length === 1 && (
          <div>
            <Label htmlFor="connection-label" className="text-xs">Label</Label>
            <Input
              id="connection-label"
              name="connection-label"
              value={label}
              placeholder="e.g. Yes, No, Approved"
              onFocus={onWidthChangeStart}
              onChange={(event) => onLabelStyleChange({ label: event.target.value }, false)}
              className="mt-1 h-8 text-xs"
              style={{
                color: labelColor,
                fontFamily: labelFontFamily === "__default_font__" ? undefined : labelFontFamily,
                fontWeight: labelFontWeight,
                fontStyle: labelFontStyle,
              }}
            />
            <div className="mt-1.5 grid grid-cols-4 gap-1">
              <ConnectorLabelPresets
                variant="grid"
                maxVisible={7}
                currentLabel={label}
                onSelect={(preset) => onLabelStyleChange(connectorLabelPresetUpdate(preset))}
              />
            </div>
          </div>
        )}
        <div>
          <p className="mb-1.5 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Text color</p>
          <ColorSwatchPicker
            value={labelColor}
            onChange={(value) => onLabelStyleChange({ labelColor: value })}
            onClear={() => onLabelStyleChange({ labelColor: null })}
            size="sm"
          />
        </div>
        <div className="flex items-center justify-between gap-3 rounded-md border p-2">
          <div className="flex items-center gap-2">
            {labelColorSynced ? <Link2 className="h-3.5 w-3.5 text-primary" /> : <Unlink2 className="h-3.5 w-3.5 text-muted-foreground" />}
            <div>
              <p className="text-[11px] font-medium">Sync label + connector</p>
              <p className="text-[9px] text-muted-foreground">Label color controls both; turn off to override</p>
            </div>
          </div>
          <Switch
            checked={labelColorSynced}
            aria-label="Sync label and connector color"
            onCheckedChange={(checked) => onLabelStyleChange({ labelColorSynced: checked })}
          />
        </div>
        <div>
          <p className="mb-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Font</p>
          <Select
            value={labelFontFamily}
            onValueChange={(value) => onLabelStyleChange({
              labelFontFamily: value === "__default_font__" ? "" : value,
            })}
          >
            <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Default font" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="__default_font__">Default font</SelectItem>
              {[...groupFontsByCategory(FONT_OPTIONS).entries()].map(([category, fonts]) => (
                <div key={category}>
                  <div className="px-2 py-1 text-[10px] font-medium text-muted-foreground">{category}</div>
                  {fonts.map((font) => (
                    <SelectItem key={font.value} value={font.value}>
                      <span style={{ fontFamily: font.value }}>{font.label}</span>
                    </SelectItem>
                  ))}
                </div>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <p className="mb-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Font size</p>
          <SliderControl
            value={labelFontSize}
            onChange={(value) => onLabelStyleChange({ labelFontSize: value }, false)}
            onChangeStart={onWidthChangeStart}
            min={MIN_CONNECTOR_LABEL_FONT_SIZE}
            max={MAX_CONNECTOR_LABEL_FONT_SIZE}
            suffix="px"
          />
        </div>
        <div className="grid grid-cols-2 gap-1">
          <Button
            type="button"
            variant={labelFontWeight === "bold" ? "default" : "outline"}
            size="sm"
            className="h-7 text-[10px]"
            onClick={() => onLabelStyleChange({ labelFontWeight: labelFontWeight === "bold" ? "normal" : "bold" })}
          >
            <Bold className="mr-1 h-3.5 w-3.5" /> Bold
          </Button>
          <Button
            type="button"
            variant={labelFontStyle === "italic" ? "default" : "outline"}
            size="sm"
            className="h-7 text-[10px]"
            onClick={() => onLabelStyleChange({ labelFontStyle: labelFontStyle === "italic" ? "normal" : "italic" })}
          >
            <Italic className="mr-1 h-3.5 w-3.5" /> Italic
          </Button>
        </div>
      </Section>
    </>
  );
}

// ── Main inspector ─────────────────────────────────────────────────────────

export function CanvasInspector({ compact = false, initialTab = "style", boardOnly = false, showTemplates = true, tab, onTabChange, embedded = false }: { compact?: boolean; initialTab?: InspectorTab; boardOnly?: boolean; showTemplates?: boolean; tab?: InspectorTab; onTabChange?: (tab: InspectorTab) => void; embedded?: boolean }) {
  const [automaticColorScope, setAutomaticColorScope] = useState<"branch" | "chart">("branch");
  const [copiedMatrixDimensions, setCopiedMatrixDimensions] = useState<MatrixDimensions | null>(() => matrixDimensionsClipboard);
  const { resolvedTheme } = useTheme();
  const boardTheme: BoardColorTheme = resolvedTheme === "dark" ? "dark" : "light";
  const [localTab, setLocalTab] = useState<InspectorTab>(initialTab);
  const singleNodeTab = tab ?? localTab;
  const setSingleNodeTab = useCallback((value: InspectorTab) => { if (onTabChange) onTabChange(value); else setLocalTab(value); }, [onTabChange]);
  const [openRadialParentGroups, setOpenRadialParentGroups] = useState<Set<string>>(() => new Set());
  const [bulkChildCount, setBulkChildCount] = useState(3);
  const [resetManualRoutes, setResetManualRoutes] = useState(false);
  const [tidyDirection, setTidyDirection] = useState<"columns" | "rows">("columns");
  const [tidyLaneCount, setTidyLaneCount] = useState(2);
  const [tidyEqualizeCrossAxis, setTidyEqualizeCrossAxis] = useState(false);
  const [wholeFlowchartDirection, setWholeFlowchartDirection] = useState<FlowchartTidyDirection>("auto");
  const [canvasSettingsOpen, setCanvasSettingsOpen] = useState(boardOnly);
  const nodes           = useCanvasStore((s) => s.nodes);
  const edges           = useCanvasStore((s) => s.edges);
  const relationships   = useCanvasStore((s) => s.relationships);
  const actualSelectedNodeIds = useCanvasStore((s) => s.selectedNodeIds);
  const selectedNodeIds = boardOnly ? [] : actualSelectedNodeIds;
  const actualSelectedEdgeIds = useCanvasStore((s) => s.selectedEdgeIds);
  const selectedEdgeIds = boardOnly ? [] : actualSelectedEdgeIds;
  const settings        = useCanvasStore((s) => s.settings);
  const resolvedCanvasBackgroundColor = resolvedBoardColor(
    settings.canvasBackgroundColor,
    "canvas",
    boardTheme,
    settings.canvasBackgroundMode
  );
  const setSettings     = useCanvasStore((s) => s.setSettings);
  const setBoardFontSize = useCanvasStore((s) => s.setBoardFontSize);
  const updateNodeData  = useCanvasStore((s) => s.updateNodeData);
  const updateRelationshipDiagramSpec = useCanvasStore((s) => s.updateRelationshipDiagramSpec);
  const setNodeLocked = useCanvasStore((s) => s.setNodeLocked);
  const resizeNodeToFitBounds = useCanvasStore((s) => s.resizeNodeToFitBounds);
  const fitNodeToStoredContent = useCanvasStore((s) => s.fitNodeToStoredContent);
  const setNodeAutoSizeMode = useCanvasStore((s) => s.setNodeAutoSizeMode);
  const setNodeSize = useCanvasStore((s) => s.setNodeSize);
  const deleteSelected  = useCanvasStore((s) => s.deleteSelected);
  const deleteEdges     = useCanvasStore((s) => s.deleteEdges);
  const clearConnectorJunction = useCanvasStore((s) => s.clearConnectorJunction);
  const duplicateSelected = useCanvasStore((s) => s.duplicateSelected);
  const clearSelectedContent = useCanvasStore((s) => s.clearSelectedContent);
  const createChildNode = useCanvasStore((s) => s.createChildNode);
  const createChildNodes = useCanvasStore((s) => s.createChildNodes);
  const createSiblingNode = useCanvasStore((s) => s.createSiblingNode);
  const moveSiblingNode = useCanvasStore((s) => s.moveSiblingNode);
  const applyLayout = useCanvasStore((s) => s.applyLayout);
  const applyLayoutColorScheme = useCanvasStore((s) => s.applyLayoutColorScheme);
  const applyLayoutStartColor = useCanvasStore((s) => s.applyLayoutStartColor);
  const applyLayoutColorPattern = useCanvasStore((s) => s.applyLayoutColorPattern);
  const applyLayoutEndColor = useCanvasStore((s) => s.applyLayoutEndColor);
  const applyLayoutPalettePatch = useCanvasStore((s) => s.applyLayoutPalettePatch);
  const resetMatrixDescendantFillOverrides = useCanvasStore((s) => s.resetMatrixDescendantFillOverrides);
  const pushHistory     = useCanvasStore((s) => s.pushHistory);
  const convertNode     = useCanvasStore((s) => s.convertNode);
  const convertNodes    = useCanvasStore((s) => s.convertNodes);
  const setBoardSettings = (patch: Parameters<typeof setSettings>[0]) => {
    pushHistory();
    setSettings(patch);
  };
  const setBoardFontSizeWithHistory = (fontSize: number) => {
    pushHistory();
    setBoardFontSize(fontSize);
  };

  const drawingModeNodeId  = useUIStore((s) => s.drawingModeNodeId);
  const setDrawingModeNodeId = useUIStore((s) => s.setDrawingModeNodeId);
  const drawingRegionColor = useUIStore((s) => s.drawingRegionColor);
  const setDrawingRegionColor = useUIStore((s) => s.setDrawingRegionColor);
  const drawingRegionOpacity = useUIStore((s) => s.drawingRegionOpacity);
  const setDrawingRegionOpacity = useUIStore((s) => s.setDrawingRegionOpacity);
  const setLayoutPanelOpen = useUIStore((s) => s.setLayoutPanelOpen);
  const activeTextSelection = useUIStore((s) => s.activeTextSelection);
  const openRelationshipDiagram = useUIStore((s) => s.openRelationshipDiagram);
  const openBoardExport = useUIStore((s) => s.openBoardExport);
  const relationshipDiagramItemSelection = useUIStore(
    (s) => s.relationshipDiagramItemSelection
  );
  const setRelationshipDiagramItemSelection = useUIStore(
    (s) => s.setRelationshipDiagramItemSelection
  );

  const selectedNodes = selectedNodeIds.length
    ? nodes.filter((n) => selectedNodeIds.includes(n.id))
    : [];
  const selectedMatrixCells = selectedNodes.filter((node) => {
    const data = (node.data ?? {}) as Record<string, unknown>;
    return data.matrixCell === true || data.layoutMode === "matrix";
  });
  const isMatrixCellMultiSelection = selectedNodes.length > 1
    && selectedMatrixCells.length === selectedNodes.length;
  const selectedNode = selectedNodes.length === 1 ? selectedNodes[0] : null;
  const selectedHierarchyNumberNodes = selectedNodes.filter(participatesInHierarchyNumbering);
  const selectedTextNodes = selectedNodes.filter(supportsSelectionTextStyle);
  const selectedTextLayoutNodes = selectedTextNodes.filter((node) =>
    ["mindmap", "sticky", "text", "shape", "sunburst"].includes(node.type ?? "")
  );
  const selectedShapeNodes = selectedNodes.filter(supportsShapePadding);
  const selectedShapeTransformNodes = selectedNodes.filter(supportsShapeTransform);
  const allShapeNodes = nodes.filter((node) => supportsShapePadding(node) && !node.hidden);
  const selectedShapePaddingMax = selectedShapeNodes.length
    ? Math.floor(Math.min(...selectedShapeNodes.map((node) => maximumShapeTextPadding(getNodeDimensions(node)))))
    : 0;
  const firstSelectedShapePadding = selectedShapeNodes.length
    ? resolveShapeTextPadding(
        (selectedShapeNodes[0].data as Record<string, unknown> | undefined)?.textPadding,
        getNodeDimensions(selectedShapeNodes[0])
      )
    : 0;
  const selectedShapePaddingIsMixed = selectedShapeNodes.some((node) => {
    const value = resolveShapeTextPadding(
      (node.data as Record<string, unknown> | undefined)?.textPadding,
      getNodeDimensions(node)
    );
    return Math.abs(value - firstSelectedShapePadding) > 0.5;
  });
  const selectedRelationshipSourceIds = relationshipDiagramSourceIds(
    selectedNodes
      .filter((node) => !["sunburst", "frame", "relationshipDiagram", "junction"].includes(node.type ?? ""))
      .map((node) => node.id),
    relationships
  );
  const radialSelectionKeys = new Set(selectedNodes.map((node) =>
    ((node.data ?? {}) as Record<string, unknown>).sunburstHiddenFor
  ).filter((value): value is string => typeof value === "string"));
  const isRadialMultiSelection = selectedNodes.length > 1
    && radialSelectionKeys.size === 1
    && selectedNodes.every((node) => typeof ((node.data ?? {}) as Record<string, unknown>).sunburstHiddenFor === "string");
  const multiRadialChartRootId = isRadialMultiSelection
    ? (() => {
        const chartKey = Array.from(radialSelectionKeys)[0];
        const chart = nodes.find((node) =>
          node.type === "sunburst"
          && (node.data as Record<string, unknown>).sunburstFor === chartKey
        );
        const rootId = (chart?.data as Record<string, unknown> | undefined)?.rootId;
        return typeof rootId === "string" ? rootId : undefined;
      })()
    : undefined;
  const selectedEdges = edges.filter((edge) => selectedEdgeIds.includes(edge.id));
  const selectedNodeIdSet = new Set(selectedNodes.map((node) => node.id));
  const enclosedSelectionEdges = selectedNodes.length > 1
    ? edges.filter((edge) => !edge.hidden && selectedNodeIdSet.has(edge.source) && selectedNodeIdSet.has(edge.target))
    : [];
  const editableSelectionEdges = selectedEdges.length ? selectedEdges : enclosedSelectionEdges;
  const hierarchy = buildHierarchy(nodes, edges);
  const selectedMatrixLevel = isMatrixCellMultiSelection
    ? sameLevelMatrixSelection(selectedMatrixCells, nodes, hierarchy)
    : null;
  const selectedHierarchy = selectedNode ? hierarchy.get(selectedNode.id) : null;
  const parentNode = selectedHierarchy?.parentId
    ? nodes.find((node) => node.id === selectedHierarchy.parentId)
    : null;
  const siblingIds = selectedHierarchy?.parentId
    ? hierarchy.get(selectedHierarchy.parentId)?.childIds ?? []
    : [];
  const selectedSiblingIndex = selectedNode ? siblingIds.indexOf(selectedNode.id) : -1;
  const canMoveSiblingEarlier = selectedSiblingIndex > 0;
  const canMoveSiblingLater = selectedSiblingIndex >= 0 && selectedSiblingIndex < siblingIds.length - 1;
  const childIds = selectedHierarchy?.childIds ?? [];
  const selectedDescendantLevels = selectedNode
    ? descendantSelectionLevels(selectedNode.id, hierarchy)
    : [];
  const descendantIds = selectedDescendantLevels.flatMap((level) => level.nodeIds);

  // ALL hooks before any early return
  const d = (selectedNode?.data ?? {}) as Record<string, unknown>;
  const matrixRootId = d.layoutMode === "matrix"
    ? selectedNode?.id ?? null
    : typeof d.matrixRootId === "string" ? d.matrixRootId : null;
  const matrixRootNode = matrixRootId
    ? nodes.find((node) => node.id === matrixRootId) ?? null
    : null;
  const matrixBranchIds = matrixRootNode ? getSubtree(matrixRootNode.id, hierarchy) : [];
  const matrixNodes = matrixBranchIds
    .map((nodeId) => nodes.find((node) => node.id === nodeId))
    .filter((node): node is Node => !!node);
  const matrixBranchIdSet = new Set(matrixBranchIds);
  const selectedMatrixBranchNodes = selectedNode && matrixRootNode
    ? getSubtree(selectedNode.id, hierarchy)
        .filter((nodeId) => matrixBranchIdSet.has(nodeId))
        .map((nodeId) => nodes.find((node) => node.id === nodeId))
        .filter((node): node is Node => !!node)
    : [];
  const selectedMatrixDescendantNodes = selectedMatrixBranchNodes.filter((node) => node.id !== selectedNode?.id);
  const matrixDescendantFillOverrideCount = selectedMatrixDescendantNodes.filter((node) => (
    ((node.data ?? {}) as Record<string, unknown>).layoutAutoFill === false
  )).length;
  const matrixHeightOverrideCount = selectedMatrixBranchNodes.filter((node) => (
    hasPositiveDimensionOverride((node.data as Record<string, unknown> | undefined)?.matrixHeightOverride)
  )).length;
  const matrixWidthOverrideCount = selectedMatrixBranchNodes.filter((node) => (
    hasPositiveDimensionOverride((node.data as Record<string, unknown> | undefined)?.matrixWidthOverride)
  )).length;
  const selectedMatrixDimensions = selectedNode && matrixRootNode
    ? getNodeDimensions(selectedNode)
    : null;
  const selectedMatrixWidth = selectedMatrixDimensions
    ? (hasPositiveDimensionOverride(d.matrixWidthOverride)
        ? Number(d.matrixWidthOverride)
        : selectedMatrixDimensions.width)
    : undefined;
  const selectedMatrixHeight = selectedMatrixDimensions
    ? (hasPositiveDimensionOverride(d.matrixHeightOverride)
        ? Number(d.matrixHeightOverride)
        : selectedMatrixDimensions.height)
    : undefined;
  const matrixRects = matrixBranchIds
    .map((nodeId) => nodes.find((node) => node.id === nodeId))
    .filter((node): node is Node => !!node && !node.hidden)
    .map(getNodeRect);
  const matrixRenderedWidth = matrixRects.length
    ? Math.max(...matrixRects.map((rect) => rect.right)) - Math.min(...matrixRects.map((rect) => rect.left))
    : undefined;
  const matrixRenderedHeight = matrixRects.length
    ? Math.max(...matrixRects.map((rect) => rect.bottom)) - Math.min(...matrixRects.map((rect) => rect.top))
    : undefined;
  const matrixRootData = (matrixRootNode?.data ?? {}) as Record<string, unknown>;
  const matrixFontSizes = matrixNodes.map((node) => {
    const value = resolveLayoutFontSize((node.data ?? {}) as Record<string, unknown>);
    return typeof value === "number" && Number.isFinite(value) ? value : null;
  });
  const firstMatrixFontSize = matrixFontSizes.find((value): value is number => value !== null)
    ?? settings.defaultFontSize;
  const matrixFontSizeMixed = matrixFontSizes.some((value) => value !== firstMatrixFontSize);
  const matrixTableSizeLocked = matrixRootData.matrixTableSizeLocked === true;
  const matrixTableWidth = hasPositiveDimensionOverride(matrixRootData.matrixTableWidthOverride)
    ? Number(matrixRootData.matrixTableWidthOverride)
    : matrixRenderedWidth;
  const matrixTableHeight = hasPositiveDimensionOverride(matrixRootData.matrixTableHeightOverride)
    ? Number(matrixRootData.matrixTableHeightOverride)
    : matrixRenderedHeight;
  const resolvedMatrixNodes = matrixRootNode
    ? withMatrixLevelDefaults(matrixRootNode.id, hierarchy, new Map(nodes.map((node) => [node.id, node])))
    : new Map();
  const explicitMatrixOrientation = d.matrixOrientation === "horizontal" || d.matrixOrientation === "vertical"
    ? d.matrixOrientation
    : null;
  let effectiveMatrixOrientation: "horizontal" | "vertical" = "horizontal";
  if (selectedNode && matrixRootNode) {
    const lineage: string[] = [];
    let cursor: string | null = selectedNode.id;
    const seen = new Set<string>();
    while (cursor && !seen.has(cursor)) {
      seen.add(cursor);
      lineage.unshift(cursor);
      if (cursor === matrixRootNode.id) break;
      cursor = hierarchy.get(cursor)?.parentId ?? null;
    }
    for (const nodeId of lineage) {
      const orientation = resolvedMatrixNodes.get(nodeId)?.data.matrixOrientation;
      if (orientation === "horizontal" || orientation === "vertical") effectiveMatrixOrientation = orientation;
    }
  }
  const explicitMatrixChildFlow = d.matrixChildFlow === "row" || d.matrixChildFlow === "column"
    ? d.matrixChildFlow
    : null;
  const effectiveMatrixChildFlow = explicitMatrixChildFlow
    ?? (selectedNode ? resolvedMatrixNodes.get(selectedNode.id)?.data.matrixChildFlow : undefined)
    ?? (effectiveMatrixOrientation === "horizontal" ? "column" : "row");
  const resetSelectedMatrixBranchSize = (axis: "height" | "width") => {
    if (!matrixRootNode || !selectedMatrixBranchNodes.length) return;
    const field = axis === "height" ? "matrixHeightOverride" : "matrixWidthOverride";
    const affectedNodes = selectedMatrixBranchNodes.filter((node) => (
      hasPositiveDimensionOverride((node.data as Record<string, unknown> | undefined)?.[field])
    ));
    if (!affectedNodes.length) return;
    pushHistory();
    affectedNodes.forEach((node) => updateNodeData(node.id, { [field]: undefined }));
    requestAnimationFrame(() => window.dispatchEvent(new CustomEvent("vidya:apply-measured-layout", {
      detail: { mode: "matrix", rootId: matrixRootNode.id, nodeIds: matrixBranchIds },
    })));
    toast.success(`Returned ${affectedNodes.length} Matrix ${axis} override${affectedNodes.length === 1 ? "" : "s"} to automatic sizing.`);
  };
  const requestMatrixReflow = (rootId: string) => {
    requestAnimationFrame(() => window.dispatchEvent(new CustomEvent("vidya:apply-measured-layout", {
      detail: { mode: "matrix", rootId, nodeIds: getSubtree(rootId, hierarchy) },
    })));
  };
  const setMatrixFontSize = (value: number) => {
    if (!matrixRootNode) return;
    matrixNodes.forEach((node) => {
      const data = (node.data ?? {}) as Record<string, unknown>;
      updateNodeData(node.id, {
        ...fieldPatch(data, "fontSize", value),
        // Matrix Auto-fit is chart-wide; discard legacy per-cell scaling.
        maximizeText: undefined,
      });
    });
    requestMatrixReflow(matrixRootNode.id);
  };
  const commitSelectedMatrixCellSize = (
    axis: "width" | "height",
    value: number | undefined,
    targetNodes: Node[] = selectedNode ? [selectedNode] : []
  ) => {
    if (!targetNodes.length) return;
    const field = axis === "width" ? "matrixWidthOverride" : "matrixHeightOverride";
    pushHistory();
    targetNodes.forEach((node) => updateNodeData(node.id, { [field]: value }));
    const rootIds = new Set(targetNodes.flatMap((node) => {
      const data = (node.data ?? {}) as Record<string, unknown>;
      const rootId = data.layoutMode === "matrix"
        ? node.id
        : typeof data.matrixRootId === "string" ? data.matrixRootId : null;
      return rootId ? [rootId] : [];
    }));
    // A measured-layout event intentionally replaces the previous pending
    // request. Multi-selection can span several independent Matrix roots, so
    // use the store queue that batches and reflows every affected root.
    rootIds.forEach((rootId) => useCanvasStore.getState().scheduleMatrixReflow(rootId));
  };
  const structuredLayoutRootNode = (() => {
    if (matrixRootNode) return matrixRootNode;
    if (!selectedNode) return null;
    const byId = new Map(nodes.map((node) => [node.id, node]));
    const seen = new Set<string>();
    let currentId: string | null = selectedNode.id;
    while (currentId && !seen.has(currentId)) {
      seen.add(currentId);
      const candidate = byId.get(currentId) ?? null;
      const mode = ((candidate?.data ?? {}) as Record<string, unknown>).layoutMode as LayoutMode | undefined;
      if (candidate && supportsAutomaticLayoutColors(mode)) {
        return candidate;
      }
      currentId = hierarchy.get(currentId)?.parentId ?? null;
    }
    return null;
  })();
  const specificLabel = objectPropertiesLabel(selectedNode ?? undefined, nodes, edges);
  const hierarchyTab = embedded ? (specificLabel === "Shape" ? "shape" : specificLabel && specificLabel !== "Table" ? "specific" : "data") : "layout";
  const dimensionsTab = embedded ? (["Table", "Matrix", "Radial", "Diagram"].includes(specificLabel ?? "") ? "specific" : "layout") : "shape";
  const structuredLayoutRootData = (structuredLayoutRootNode?.data ?? {}) as Record<string, unknown>;
  const structuredLayoutMode = structuredLayoutRootData.layoutMode as LayoutMode | undefined;
  const canColorSelectedBranch = structuredLayoutMode === "matrix" && !!selectedNode && selectedNode.id !== structuredLayoutRootNode?.id;
  const colorSelectedBranch = canColorSelectedBranch && automaticColorScope === "branch";
  const structuredColorTargetId = colorSelectedBranch ? selectedNode!.id : structuredLayoutRootNode?.id ?? "";
  const scopedPaletteData = layoutPaletteTarget(nodes, hierarchy, structuredColorTargetId)?.inheritedData ?? structuredLayoutRootData;
  const listRootNode = structuredLayoutMode === "list" ? structuredLayoutRootNode : null;
  const listBranchIds = listRootNode ? getSubtree(listRootNode.id, hierarchy) : [];
  const activeStructuredColorScheme = radialColorScheme(
    scopedPaletteData.layoutColorScheme ?? scopedPaletteData.radialColorScheme
  ).id;
  const activeStructuredScheme = radialColorScheme(activeStructuredColorScheme);
  const activeLayoutStartColor = typeof scopedPaletteData.layoutStartColor === "string"
    ? scopedPaletteData.layoutStartColor
    : undefined;
  const activeLayoutColorPattern = layoutColorPattern(
    scopedPaletteData.layoutColorPattern
      ?? scopedPaletteData.matrixRowColorPattern,
    structuredLayoutMode === "matrix" ? "flow" : "curated"
  );
  const activeLayoutEndColor = typeof scopedPaletteData.layoutEndColor === "string"
    ? scopedPaletteData.layoutEndColor
    : typeof scopedPaletteData.matrixRowEndColor === "string"
      ? scopedPaletteData.matrixRowEndColor
    : undefined;
  const activeLayoutBorderTreatment = layoutBorderTreatment(
    scopedPaletteData.layoutBorderTreatment
  );
  const activeLayoutTextTreatment = layoutTextTreatment(
    scopedPaletteData.layoutTextTreatment
  );
  const activeLayoutBorderStyle = layoutBorderLineStyle(
    scopedPaletteData.layoutBorderStyle
  );
  const activeLayoutBorderWidth = structuredLayoutMode === "matrix"
    ? matrixGridStrokeWidth(scopedPaletteData.layoutBorderWidth)
    : layoutBorderWidthFor(
        structuredLayoutMode ?? "freeForm",
        0,
        scopedPaletteData.layoutBorderWidth
      );
  const foldsMatrixTerminalRows = !!selectedNode
    && !!matrixRootNode
    && selectedNode.id === matrixRootNode.id;
  const foldItemIds = foldsMatrixTerminalRows
    ? buildMatrixLeafRows(
        selectedNode.id,
        hierarchy,
        new Map(nodes.map((node) => [node.id, node]))
      ).flatMap((row) => row.path.at(-1) ?? [])
    : childIds;
  const canFoldSelectedBranch = !!structuredLayoutRootNode && foldItemIds.length > 1;
  const isRadialLayoutSector = typeof d.sunburstHiddenFor === "string";
  const radialChartNode = isRadialLayoutSector
    ? nodes.find((node) => node.type === "sunburst" && (node.data as Record<string, unknown>).sunburstFor === d.sunburstHiddenFor)
    : null;
  const radialRootId = typeof (radialChartNode?.data as Record<string, unknown> | undefined)?.rootId === "string"
    ? (radialChartNode?.data as Record<string, unknown>).rootId as string
    : null;
  const radialRootNode = radialRootId ? nodes.find((node) => node.id === radialRootId) ?? null : null;
  const radialRootData = (radialRootNode?.data ?? {}) as Record<string, unknown>;
  const radialChartData = (radialChartNode?.data ?? {}) as Record<string, unknown>;
  const selectedIsRadialRoot = !!radialRootId && selectedNode?.id === radialRootId;
  const selectedRadialDepth = (() => {
    if (!radialRootId || !selectedNode) return 0;
    let depth = 0;
    let currentId: string | null | undefined = selectedNode.id;
    const visited = new Set<string>();
    while (currentId && currentId !== radialRootId && !visited.has(currentId)) {
      visited.add(currentId);
      depth += 1;
      currentId = hierarchy.get(currentId)?.parentId;
    }
    return currentId === radialRootId ? depth : 0;
  })();
  const radialDepthCount = (() => {
    if (!radialRootId) return 0;
    let maximum = 0;
    const visited = new Set<string>();
    const walk = (nodeId: string, depth: number) => {
      if (visited.has(nodeId)) return;
      visited.add(nodeId);
      maximum = Math.max(maximum, depth);
      for (const childId of hierarchy.get(nodeId)?.childIds ?? []) walk(childId, depth + 1);
    };
    walk(radialRootId, 0);
    return maximum;
  })();
  const radialRingWeights = Array.from({ length: Math.max(1, radialDepthCount) }, (_, index) => {
    const source = Array.isArray(radialRootData.radialRingWidths)
      ? Number(radialRootData.radialRingWidths[index] ?? 1)
      : 1;
    return clampControlValue(Number.isFinite(source) ? source : 1, 0.000001, 1000000);
  });
  const selectedRingWeight = selectedRadialDepth > 0 ? radialRingWeights[selectedRadialDepth - 1] ?? 1 : 1;
  const radialRingWeightTotal = radialRingWeights.reduce((sum, weight) => sum + weight, 0);
  const radialChartSize = typeof radialChartData.chartSize === "number" ? radialChartData.chartSize : 1000;
  const resizeHierarchyRadialChart = (diameter: number) => {
    if (!radialChartNode || !Number.isFinite(diameter)) return;
    const nextDiameter = Math.max(RADIAL_CHART_MIN_SIZE, Math.min(4096, Math.round(diameter)));
    if (Math.abs(nextDiameter - radialChartSize) < 1) return;
    setNodeSize(radialChartNode.id, { width: nextDiameter, height: nextDiameter });
  };
  const radialOuterRadius = Math.max(1, radialChartSize / 2 - 22);
  const radialCenterRatio = clampControlValue(
    typeof radialRootData.radialCenterRatio === "number" ? radialRootData.radialCenterRatio : 28,
    14,
    58
  ) / 100;
  const radialAvailableRadius = Math.max(1, radialOuterRadius * (1 - radialCenterRatio));
  const radialMinimumBand = Math.min(28, radialAvailableRadius / (2 * Math.max(1, radialDepthCount)));
  const radialFlexibleRadius = Math.max(0, radialAvailableRadius - radialMinimumBand * Math.max(1, radialDepthCount));
  const selectedBandWidth = radialMinimumBand
    + radialFlexibleRadius * (selectedRingWeight / Math.max(0.01, radialRingWeightTotal));
  const selectedRingMinShare = Math.max(5, Math.ceil((radialMinimumBand / radialAvailableRadius) * 100));
  const selectedRingMaxShare = Math.min(
    80,
    Math.floor(((radialMinimumBand + radialFlexibleRadius) / radialAvailableRadius) * 100)
  );
  const selectedRingShare = clampControlValue(
    Math.round((selectedBandWidth / radialAvailableRadius) * 100),
    selectedRingMinShare,
    selectedRingMaxShare
  );
  const activeRadialColorScheme = radialColorScheme(radialRootData.radialColorScheme);
  const activeRadialColorPattern = layoutColorPattern(
    radialRootData.layoutColorPattern,
    "curated"
  );
  const activeRadialStartColor = typeof radialRootData.layoutStartColor === "string"
    ? radialRootData.layoutStartColor
    : undefined;
  const activeRadialEndColor = typeof radialRootData.layoutEndColor === "string"
    ? radialRootData.layoutEndColor
    : undefined;
  const activeRadialBorderTreatment = layoutBorderTreatment(
    radialRootData.layoutBorderTreatment
  );
  const activeRadialTextTreatment = layoutTextTreatment(
    radialRootData.layoutTextTreatment
  );
  const activeRadialBorderStyle = layoutBorderLineStyle(
    radialRootData.layoutBorderStyle
  );
  const selectedTextEditor = selectedNode && activeTextSelection?.nodeId === selectedNode.id ? activeTextSelection : null;
  const selectedTextRange = selectedNode && activeTextSelection?.nodeId === selectedNode.id && activeTextSelection.hasSelection
    ? activeTextSelection
    : null;

  useEffect(() => {
    if (!selectedTextRange?.hasSelection) return;
    const frame = requestAnimationFrame(() => setSingleNodeTab("text"));
    return () => cancelAnimationFrame(frame);
  }, [selectedTextRange?.nodeId, selectedTextRange?.hasSelection, setSingleNodeTab]);

  useEffect(() => {
    if (!isRadialLayoutSector || singleNodeTab !== "shape") return;
    const frame = requestAnimationFrame(() => setSingleNodeTab("style"));
    return () => cancelAnimationFrame(frame);
  }, [isRadialLayoutSector, singleNodeTab, setSingleNodeTab]);

  const setField = (key: string, value: unknown) => {
    if (!selectedNode) return;
    if (key === "locked") {
      setNodeLocked(selectedNode.id, value === true);
      return;
    }
    const state = useCanvasStore.getState();
    if (state.board?.accessRole === "viewer" || selectedNode.data.locked || state.layers.some(layer => layer.id === selectedNode.data.layerId && layer.locked)) return;
    if (selectedNode.type === "table" && key === "textAlign" && !selectedTextRange) {
      const event = new CustomEvent("vidya:align-table-cells", { cancelable: true, detail: { nodeIds: [selectedNode.id], value } });
      window.dispatchEvent(event);
      if (event.defaultPrevented) return;
    }
    pushHistory();
    if (selectedTextRange && INLINE_TEXT_FIELDS.has(key as InlineTextFormatKey)) {
      window.dispatchEvent(new CustomEvent("vidya:apply-inline-text-format", {
        detail: { nodeId: selectedNode.id, key, value },
      }));
      return;
    }
    if (isRadialLayoutSector && key === "textColor") {
      updateNodeData(selectedNode.id, { radialTextColor: value });
      return;
    }
    const patch = selectedNode.type === "frame" && key === "textHighlightColor"
      ? { textHighlightColor: value }
      : fieldPatch(d, key, value);
    if (key === "fillColor" && isMetallicColor(value)) {
      Object.assign(patch, surfaceEffectLayerPatch(resolveSurfaceEffectData(d), "metallic", true));
    }
    if (selectedNode.type === "shape" && key === "borderColor") {
      const fillPatch = borderMatchedFillPatch(d, value);
      if (fillPatch.fillColor !== undefined) {
        updateNodeData(selectedNode.id, patch);
        pushHistory();
        updateNodeData(selectedNode.id, fillPatch);
        return;
      }
    }
    updateNodeData(selectedNode.id, ["fontFamily", "fontSize", "fontWeight", "fontStyle", "textColor"].includes(key)
      ? selectionNodeTextStylePatch(selectedNode, key as SelectionTextStyleKey, value, patch) : patch);
  };

  const commonValue = (key: string) => {
    if (!selectedNodes.length) return undefined;
    const selectionValue = (node: Node): unknown => {
      const data = (node.data ?? {}) as Record<string, unknown>;
      if (!isRadialMultiSelection) {
        if (key === "fillColor") return resolveFillSourceColor(data);
        if (key === "fillOpacity") return resolveEffectiveFillOpacity(data);
        return data[key];
      }
      if (key === "textColor") return data.radialTextColor ?? data.textColor;
      if (key === "fillColor") return data.radialFillColor;
      if (key === "borderColor") return data.radialBorderColor;
      if (key === "borderWidth") return data.radialBorderWidth;
      if (key === "borderStyle") return data.radialBorderStyle;
      return data[key];
    };
    const first = selectionValue(selectedNodes[0]);
    return selectedNodes.every((node) => selectionValue(node) === first)
      ? first
      : undefined;
  };

  const setSelectedField = (key: string, value: unknown) => {
    if (!selectedNodes.length) return;
    pushHistory();
    const autoFillUpdates: Array<{ nodeId: string; patch: Record<string, unknown> }> = [];
    for (const node of selectedNodes) {
      const data = (node.data ?? {}) as Record<string, unknown>;
      const patch = fieldPatch(data, key, value);
      if (!isRadialMultiSelection && key === "fillColor" && isMetallicColor(value)) {
        Object.assign(patch, surfaceEffectLayerPatch(resolveSurfaceEffectData(data), "metallic", true));
      }
      if (!isRadialMultiSelection && node.type === "shape" && key === "borderColor") {
        const fillPatch = borderMatchedFillPatch(data, value);
        if (fillPatch.fillColor !== undefined) {
          autoFillUpdates.push({
            nodeId: node.id,
            patch: fillPatch,
          });
        }
      }
      if (isRadialMultiSelection && key === "textColor") {
        delete patch.textColor;
        patch.radialTextColor = value;
      } else if (isRadialMultiSelection && key === "fillColor") {
        delete patch.fillColor;
        patch.radialFillColor = value;
      } else if (isRadialMultiSelection && key === "borderColor") {
        delete patch.borderColor;
        patch.radialBorderColor = value;
      } else if (isRadialMultiSelection && key === "borderWidth") {
        delete patch.borderWidth;
        patch.radialBorderWidth = value;
      } else if (isRadialMultiSelection && key === "borderStyle") {
        delete patch.borderStyle;
        patch.radialBorderStyle = value;
      }
      updateNodeData(node.id, patch);
    }
    if (autoFillUpdates.length) {
      // Keep the border edit and generated fill as separate undo steps so the
      // first Ctrl/Cmd+Z removes only the automatic fill.
      pushHistory();
      for (const update of autoFillUpdates) updateNodeData(update.nodeId, update.patch);
    }
  };

  const setSelectedHierarchyNumberVisibility = (visible: boolean) => {
    if (!selectedHierarchyNumberNodes.length) return;
    const selectedIds = new Set(selectedHierarchyNumberNodes.map((node) => node.id));
    pushHistory();
    useCanvasStore.setState((state) => ({
      nodes: state.nodes.map((node) => {
        if (!selectedIds.has(node.id)) return node;
        const data = { ...(node.data ?? {}) } as Record<string, unknown>;
        if (visible) delete data.hideHierarchyNumber;
        else data.hideHierarchyNumber = true;
        return { ...node, data };
      }),
      saveStatus: "unsaved",
    }));
  };

  const syncSelectedFillToBorder = (targets: Node[]) => {
    const updates = targets.flatMap((node) => {
      const data = (node.data ?? {}) as Record<string, unknown>;
      const patch = borderMatchedFillPatch(data, resolveBorderColor(data), true);
      return patch.fillColor === undefined ? [] : [{ nodeId: node.id, patch }];
    });
    if (!updates.length) return;
    pushHistory();
    for (const update of updates) updateNodeData(update.nodeId, update.patch);
  };

  const updateShapePadding = (targets: Node[], value: number | undefined) => {
    const targetIds = new Set(targets.filter(supportsShapePadding).map((node) => node.id));
    if (!targetIds.size) return;
    pushHistory();
    useCanvasStore.setState((state) => ({
      nodes: state.nodes.map((node) => targetIds.has(node.id)
        ? { ...node, data: { ...(node.data ?? {}), textPadding: value } }
        : node),
      saveStatus: "unsaved",
    }));
  };

  const updateShapePaddingDuringDrag = (targets: Node[], value: number) => {
    const targetIds = new Set(targets.filter(supportsShapePadding).map((node) => node.id));
    if (!targetIds.size) return;
    useCanvasStore.setState((state) => ({
      nodes: state.nodes.map((node) => targetIds.has(node.id)
        ? { ...node, data: { ...(node.data ?? {}), textPadding: value } }
        : node),
      saveStatus: "unsaved",
    }));
  };

  const applyRadialColorScheme = (scheme: RadialColorScheme) => {
    if (!radialRootId) return;
    pushHistory();
    updateNodeData(radialRootId, { radialColorScheme: scheme });
  };
  const applyRadialPalettePatch = (patch: Record<string, unknown>) => {
    if (!radialRootId) return;
    pushHistory();
    updateNodeData(radialRootId, patch);
  };
  const applyRadialTextTreatment = (layoutTextTreatment: LayoutTextTreatment) => {
    if (!radialRootId) return;
    const scopeIds = new Set(getSubtree(radialRootId, hierarchy));
    pushHistory();
    useCanvasStore.setState((state) => ({
      nodes: state.nodes.map((node) => {
        if (node.id === radialRootId) {
          return {
            ...node,
            data: {
              ...reclaimAutomaticTextColor((node.data ?? {}) as Record<string, unknown>),
              layoutTextTreatment,
              layoutTextColorVersion: LAYOUT_TEXT_COLOR_VERSION,
            },
          };
        }
        if (node.id === radialChartNode?.id) {
          return {
            ...node,
            data: reclaimAutomaticTextColor((node.data ?? {}) as Record<string, unknown>),
          };
        }
        if (!scopeIds.has(node.id)) return node;
        return {
          ...node,
          data: reclaimAutomaticTextColor((node.data ?? {}) as Record<string, unknown>),
        };
      }),
      saveStatus: "unsaved",
    }));
  };

  const selectNodesById = (ids: string[]) => {
    const idSet = new Set(ids);
    useCanvasStore.setState((state) => ({
      nodes: state.nodes.map((node) => ({ ...node, selected: idSet.has(node.id) })),
      edges: state.edges.map((edge) => (edge.selected ? { ...edge, selected: false } : edge)),
      selectedNodeIds: ids,
      selectedEdgeIds: [],
    }));
  };

  const repairHierarchyFromArrows = () => {
    if (!nodes.length) return;
    pushHistory();
    const repaired = buildHierarchy(nodes, edges);
    useCanvasStore.setState({
      nodes: nodes.map((node) => {
        const info = repaired.get(node.id);
        if (!info) return node;
        return {
          ...node,
          data: {
            ...(node.data as Record<string, unknown>),
            parentId: info.parentId,
            childOrder: info.childIds,
          },
        };
      }),
      saveStatus: "unsaved",
    });
    toast.success("Repaired hierarchy from arrows.", {
      action: { label: "Undo", onClick: () => useCanvasStore.getState().undo() },
    });
  };

  const rerouteAllArrows = () => {
    if (!edges.length) return;
    const result = smartRerouteBoardEdges(nodes, edges, {
      resetManualAdjustments: resetManualRoutes,
    });
    if (result.changedCount > 0) {
      pushHistory();
      useCanvasStore.setState({ edges: result.edges, saveStatus: "unsaved" });
    } else {
      // Refresh render-time obstacle routes even when metadata was already clean.
      useCanvasStore.setState({ edges: [...result.edges] });
    }
    const detail = [
      !resetManualRoutes && result.preservedManualCount
        ? `Kept ${result.preservedManualCount} manually adjusted connector${result.preservedManualCount === 1 ? "" : "s"}.`
        : null,
      result.unresolvedCount
        ? `Skipped ${result.unresolvedCount} connector${result.unresolvedCount === 1 ? "" : "s"} with a missing endpoint.`
        : null,
      result.changedCount === 0 ? "Routes were already optimized." : null,
    ].filter(Boolean).join(" ");
    toast.success(
      `${resetManualRoutes ? "Reset and smart-routed" : "Smart-routed"} ${result.reroutedCount} connector${result.reroutedCount === 1 ? "" : "s"}.`,
      {
        description: detail || undefined,
        ...(result.changedCount > 0
          ? { action: { label: "Undo", onClick: () => useCanvasStore.getState().undo() } }
          : {}),
      }
    );
  };

  const tidyWholeFlowchart = () => {
    const layout = tidyFlowchart(nodes, edges, { direction: wholeFlowchartDirection });
    if (layout.layoutNodeIds.length < 2) {
      toast.error("Connect at least two flowchart objects before using Tidy up.");
      return;
    }

    const layoutIds = new Set(layout.layoutNodeIds);
    const routeEdgeIndices = edges.flatMap((edge, index) => (
      !edge.hidden && layoutIds.has(edge.source) && layoutIds.has(edge.target) ? [index] : []
    ));
    const preparedEdges = routeEdgeIndices.map((index) => {
      const edge = edges[index];
      const sourceRank = layout.rankByNodeId[edge.source];
      const targetRank = layout.rankByNodeId[edge.target];
      const adjacent = targetRank - sourceRank === 1;
      const layoutMode: LayoutMode = adjacent
        ? layout.direction === "vertical" ? "topDown" : "horizontal"
        : "freeForm";
      return {
        ...edge,
        data: {
          ...(edge.data ?? {}),
          layoutMode,
          manualRoute: !adjacent,
        },
      };
    });
    const rerouted = smartRerouteBoardEdges(layout.nodes, preparedEdges, {
      resetManualAdjustments: true,
    });
    const plannedRoutes = routeTidiedFlowchartEdges(layout.nodes, rerouted.edges, layout);
    const routeEdgeIndexSet = new Set(routeEdgeIndices);
    let reroutedIndex = 0;
    const nextEdges = edges.map((edge, index) => (
      routeEdgeIndexSet.has(index) ? plannedRoutes.edges[reroutedIndex++] : edge
    ));

    pushHistory();
    useCanvasStore.setState({
      nodes: layout.nodes,
      edges: nextEdges,
      saveStatus: "unsaved",
    });

    const details = [
      `${layout.direction === "vertical" ? "Top-to-bottom" : "Left-to-right"} layers`,
      layout.componentCount > 1 ? `${layout.componentCount} connected groups packed separately` : null,
      layout.lockedNodeCount ? `${layout.lockedNodeCount} locked object${layout.lockedNodeCount === 1 ? "" : "s"} kept in place` : null,
      layout.movedNoteCount ? `${layout.movedNoteCount} attached note${layout.movedNoteCount === 1 ? "" : "s"} spaced with its source` : null,
      plannedRoutes.semanticBranchCount ? `${plannedRoutes.semanticBranchCount} labeled decision branch${plannedRoutes.semanticBranchCount === 1 ? "" : "es"} separated` : null,
      plannedRoutes.laneRoutedCount ? `${plannedRoutes.laneRoutedCount} cross-link${plannedRoutes.laneRoutedCount === 1 ? "" : "s"} moved to outer lanes` : null,
    ].filter(Boolean).join(" · ");
    toast.success(`Tidied ${layout.layoutNodeIds.length} flowchart object${layout.layoutNodeIds.length === 1 ? "" : "s"}.`, {
      description: `${details}. Connector labels were re-anchored to rebuilt paths; styles were preserved.`,
      action: { label: "Undo", onClick: () => useCanvasStore.getState().undo() },
    });
  };

  const renderWholeFlowchartSettings = () => (
    <div className="space-y-2">
      <p className="text-[9px] leading-snug text-muted-foreground">
        Arrange the whole connected flowchart into clear layers. Card-only tidying remains under Arrange when several cards are selected.
      </p>
      <div className="grid grid-cols-3 gap-1">
        {([
          ["auto", "Auto"],
          ["vertical", "Down"],
          ["horizontal", "Across"],
        ] as const).map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={wholeFlowchartDirection === value}
            onClick={() => setWholeFlowchartDirection(value)}
            className={cn(
              "rounded-md border px-1.5 py-1.5 text-[9px]",
              wholeFlowchartDirection === value
                ? "border-primary bg-primary/10 text-primary"
                : "border-border bg-background text-muted-foreground hover:bg-muted"
            )}
          >
            {label}
          </button>
        ))}
      </div>
      <Button
        type="button"
        size="sm"
        disabled={!edges.some((edge) => !edge.hidden)}
        onClick={tidyWholeFlowchart}
        className="h-8 w-full gap-1.5 text-[10px]"
      >
        <Sparkles className="h-3.5 w-3.5" />
        Tidy whole flowchart
      </Button>
      <p className="text-[9px] leading-snug text-muted-foreground">
        Locked objects stay fixed. Attached notes keep their relative position. Undo restores placement and connector bends.
      </p>
    </div>
  );

  const setSelectedEdgeField = (key: string, value: unknown, captureHistory = true) => {
    if (!editableSelectionEdges.length) return;
    if (captureHistory) pushHistory();
    if (key === "color") {
      useCanvasStore.setState((state) => ({
        edges: editableSelectionEdges.reduce(
          (currentEdges, edge) => applyConnectorLabelStyleUpdate(currentEdges, edge.id, {
            connectorColor: typeof value === "string" && value ? value : null,
          }),
          state.edges
        ),
        saveStatus: "unsaved",
      }));
      return;
    }
    const selectedIds = new Set(key === "pathStyle"
      ? editableSelectionEdges.flatMap((edge) => findLogicalConnectorEdgeIds(edges, edge.id))
      : editableSelectionEdges.map((edge) => edge.id));
    useCanvasStore.setState((state) => ({
      edges: state.edges.map((edge) => {
        if (!selectedIds.has(edge.id)) return edge;
        const markerColor = ((((edge.data ?? {}) as Record<string, unknown>).color as string | undefined) ?? "#6366f1");
        if (key === "arrowMode") {
          const start = value === "start" || value === "both";
          const end = value === "end" || value === "both";
          return {
            ...edge,
            markerStart: start ? { type: MarkerType.ArrowClosed, color: markerColor } : undefined,
            markerEnd: end ? { type: MarkerType.ArrowClosed, color: markerColor } : undefined,
            data: { ...(edge.data ?? {}), arrowStart: start, arrowEnd: end },
          };
        }
        if (key === "arrowStart") {
          return {
            ...edge,
            markerStart: value ? { type: MarkerType.ArrowClosed, color: markerColor } : undefined,
            data: { ...(edge.data ?? {}), arrowStart: value },
          };
        }
        if (key === "arrowEnd") {
          return {
            ...edge,
            markerEnd: value ? {
              type: MarkerType.ArrowClosed,
              color: markerColor,
            } : undefined,
            data: { ...(edge.data ?? {}), arrowEnd: value },
          };
        }
        if (key === "pathStyle") {
          const data = { ...(edge.data ?? {}), pathStyle: value } as Record<string, unknown>;
          delete data.dashed;
          return { ...edge, data };
        }
        return { ...edge, data: { ...(edge.data ?? {}), [key]: value } };
      }),
      saveStatus: "unsaved",
    }));
  };

  const setSelectedEdgeLabelStyle = (
    update: ConnectorLabelStyleUpdate,
    captureHistory = true
  ) => {
    if (!editableSelectionEdges.length) return;
    if (captureHistory) pushHistory();
    useCanvasStore.setState((state) => ({
      edges: editableSelectionEdges.reduce(
        (currentEdges, edge) => applyConnectorLabelStyleUpdate(currentEdges, edge.id, update),
        state.edges
      ),
      saveStatus: "unsaved",
    }));
  };

  const commonEdgeValue = (key: string) => {
    const first = ((editableSelectionEdges[0]?.data ?? {}) as Record<string, unknown>)[key];
    return editableSelectionEdges.every((edge) => ((edge.data ?? {}) as Record<string, unknown>)[key] === first)
      ? first
      : undefined;
  };

  const commonEdgeLabelValue = (key: string) => {
    const values = editableSelectionEdges.map((edge) => {
      const owner = findConnectorLabelOwnerEdge(edges, edge.id) ?? edge;
      return ((owner.data ?? {}) as Record<string, unknown>)[key];
    });
    return values.every((value) => value === values[0]) ? values[0] : undefined;
  };

  const commonSelectionTextValue = (key: SelectionTextStyleKey) => {
    const edgeKey = key === "textColor"
      ? "labelColor"
      : key === "fontFamily"
        ? "labelFontFamily"
        : key === "fontSize"
          ? "labelFontSize"
          : key === "fontWeight" ? "labelFontWeight" : "labelFontStyle";
    const values = [
      ...selectedTextNodes.map((node) => selectionNodeTextStyleValue(node, key)),
      ...editableSelectionEdges.map((edge) => {
        const owner = findConnectorLabelOwnerEdge(edges, edge.id) ?? edge;
        return ((owner.data ?? {}) as Record<string, unknown>)[edgeKey];
      }),
    ];
    return values.length && values.every((value) => value === values[0])
      ? values[0]
      : undefined;
  };

  const setSelectionTextField = (key: SelectionTextStyleKey, value: unknown) => {
    if (!selectedTextNodes.length && !editableSelectionEdges.length) return;
    pushHistory();
    for (const node of selectedTextNodes) {
      const data = (node.data ?? {}) as Record<string, unknown>;
      const basePatch = fieldPatch(data, key, value);
      updateNodeData(
        node.id,
        selectionNodeTextStylePatch(node, key, value, basePatch)
      );
    }
    if (!editableSelectionEdges.length) return;
    const update: ConnectorLabelStyleUpdate = key === "textColor"
      ? { labelColor: typeof value === "string" ? value : null }
      : key === "fontFamily"
        ? { labelFontFamily: typeof value === "string" ? value : "" }
        : key === "fontSize"
          ? { labelFontSize: Number(value) }
          : key === "fontWeight"
            ? { labelFontWeight: value === "bold" ? "bold" : "normal" }
            : { labelFontStyle: value === "italic" ? "italic" : "normal" };
    useCanvasStore.setState((state) => ({
      edges: editableSelectionEdges.reduce(
        (currentEdges, edge) => applyConnectorLabelStyleUpdate(
          currentEdges,
          edge.id,
          update
        ),
        state.edges
      ),
      saveStatus: "unsaved",
    }));
  };

  const commonSelectedTextNodeValue = (key: string) => {
    const values = selectedTextLayoutNodes.map((node) => {
      const data = (node.data ?? {}) as Record<string, unknown>;
      return key === "textColor" && typeof data.sunburstHiddenFor === "string"
        ? data.radialTextColor ?? data.textColor
        : data[key];
    });
    return values.length && values.every((value) => value === values[0])
      ? values[0]
      : undefined;
  };

  const setSelectedTextNodeField = (key: string, value: unknown) => {
    if (!selectedTextLayoutNodes.length) return;
    pushHistory();
    for (const node of selectedTextLayoutNodes) {
      updateNodeData(
        node.id,
        fieldPatch((node.data ?? {}) as Record<string, unknown>, key, value)
      );
    }
  };

  const deleteEditableConnections = () => {
    deleteEdges(editableSelectionEdges.map((edge) => edge.id));
  };

  const reverseEditableConnections = () => {
    const state = useCanvasStore.getState();
    const reversed = reverseLogicalConnectors(
      state.edges,
      editableSelectionEdges.map((edge) => edge.id)
    );
    if (reversed === state.edges) return;
    state.pushHistory();
    useCanvasStore.setState({ edges: reversed, saveStatus: "unsaved" });
  };

  if (selectedNodes.length > 1 || (selectedNodes.length > 0 && selectedEdges.length > 0)) {
    const commonSelectionFontSize = commonSelectionTextValue("fontSize");
    const commonFontSize = typeof commonSelectionFontSize === "number"
      ? commonSelectionFontSize
      : 14;
    const commonSelectionFontFamily = commonSelectionTextValue("fontFamily");
    const commonFontFamily = typeof commonSelectionFontFamily === "string"
      ? commonSelectionFontFamily
      : "";
    const commonFillColorValue = commonValue("fillColor");
    const effectiveFillOpacities = selectedNodes.map((node) =>
      resolveEffectiveFillOpacity((node.data ?? {}) as Record<string, unknown>)
    );
    const fillOpacityMixed = !isRadialMultiSelection
      && effectiveFillOpacities.some((opacity) => opacity !== effectiveFillOpacities[0]);
    const commonFillOpacity = effectiveFillOpacities[0] ?? 0.18;
    const effectiveFillColors = selectedNodes.map((node) =>
      resolveFillSourceColor((node.data ?? {}) as Record<string, unknown>)
    );
    const fillColorMixed = !isRadialMultiSelection
      && effectiveFillColors.some((color) => color !== effectiveFillColors[0]);
    const commonBorderWidth = typeof commonValue("borderWidth") === "number"
      ? commonValue("borderWidth") as number
      : isRadialMultiSelection ? 1 : 2;
    const commonBorderStyle = typeof commonValue("borderStyle") === "string" ? commonValue("borderStyle") as string : "solid";
    const surfaceEffectNodes = selectedNodes.filter(supportsSurfaceEffects);
    const multiFontGroups = groupFontsByCategory(FONT_OPTIONS);
    const radiusNodes = selectedNodes.filter(supportsCornerRadius);
    const firstRadius = radiusNodes.length ? cornerRadiusPercentForNode(radiusNodes[0]) : undefined;
    const commonBorderRadius = typeof firstRadius === "number" && radiusNodes.every((node) =>
      Math.abs(cornerRadiusPercentForNode(node) - firstRadius) < 0.5
    ) ? firstRadius : 40;
    const setSelectedRadius = (value: number) => {
      if (!radiusNodes.length) return;
      for (const node of radiusNodes) updateNodeData(node.id, { cornerRadiusPercent: value, borderRadius: undefined });
    };
    const clearSelectedRadialColors = () => {
      if (!isRadialMultiSelection) return;
      pushHistory();
      for (const node of selectedNodes) {
        updateNodeData(node.id, {
          radialFillColor: undefined,
          radialTextColor: undefined,
          radialBorderColor: undefined,
          radialBorderWidth: undefined,
          radialBorderStyle: undefined,
        });
      }
    };
    const updateSelectedGeometry = (positions: Map<string, { x: number; y: number }>) => {
      if (!positions.size) return;
      pushHistory();
      useCanvasStore.setState((state) => ({
        nodes: state.nodes.map((node) => {
          const position = positions.get(node.id);
          return position ? { ...node, position } : node;
        }),
        saveStatus: "unsaved",
      }));
    };
    const alignSelectedNodes = (mode: SelectionAlignment) => {
      updateSelectedGeometry(alignSelection(selectedNodes, mode));
    };
    const spaceSelectedNodes = (axis: "x" | "y") => {
      updateSelectedGeometry(compactEqualSpacing(selectedNodes, axis));
    };
    const canSetPairGap = selectedNodes.length === 2 && selectedNodes.every((node) =>
      !node.data.locked && !useCanvasStore.getState().layers.some((layer) => layer.id === node.data.layerId && layer.locked)
    );
    const pairGap = (axis: "x" | "y") => {
      const rects = selectedNodes.map(getNodeRect).sort((a, b) =>
        axis === "x" ? a.centerX - b.centerX : a.centerY - b.centerY
      );
      return axis === "x" ? rects[1].left - rects[0].right : rects[1].top - rects[0].bottom;
    };
    const canMatchSelectionSize = selectedNodes.every(supportsSelectedBoxDimensions);
    const canEqualizeTidySize = selectedNodes.every(supportsFreeformSelectionSize);
    const selectedBoxSizes = selectedNodes.map((node) => getNodeDimensions(node));
    const commonSelectedBoxWidth = selectedBoxSizes.length
      && selectedBoxSizes.every((size) => Math.abs(size.width - selectedBoxSizes[0].width) < 0.05)
      ? selectedBoxSizes[0].width
      : undefined;
    const commonSelectedBoxHeight = selectedBoxSizes.length
      && selectedBoxSizes.every((size) => Math.abs(size.height - selectedBoxSizes[0].height) < 0.05)
      ? selectedBoxSizes[0].height
      : undefined;
    const applySelectedSizes = (
      targetSizes: ReadonlyMap<string, { width: number; height: number }>,
      successMessage: string
    ) => {
      if (!targetSizes.size) return;
      const baselineNodes = useCanvasStore.getState().nodes;
      const selectedIds = new Set(targetSizes.keys());
      const flowNodes = baselineNodes.filter(supportsSelectedBoxDimensions);
      const vertical = pushNodesBelowSelectionGrowth(
        flowNodes,
        new Map([...targetSizes].map(([id, size]) => [id, size.height]))
      );
      const horizontal = pushNodesRightOfSelectionGrowth(
        flowNodes,
        new Map([...targetSizes].map(([id, size]) => [id, size.width]))
      );
      const immediatePositions = new Map<string, { x: number; y: number }>();
      for (const node of flowNodes) {
        const verticalPosition = vertical.get(node.id);
        const horizontalPosition = horizontal.get(node.id);
        if (!verticalPosition && !horizontalPosition) continue;
        immediatePositions.set(node.id, {
          x: horizontalPosition?.x ?? node.position.x,
          y: verticalPosition?.y ?? node.position.y,
        });
      }

      pushHistory();
      useCanvasStore.setState((state) => ({
        nodes: state.nodes.map((node) => {
          const position = immediatePositions.get(node.id);
          const target = targetSizes.get(node.id);
          if (!target) return position ? { ...node, position } : node;
          return resetNodeDimensions({
            ...node,
            ...(position ? { position } : {}),
            data: {
              ...(node.data ?? {}),
              autoSizeMode: "fixed" as AutoSizeMode,
              userSize: target,
            },
          }, target.width, target.height);
        }),
        saveStatus: "unsaved",
      }));

      requestAnimationFrame(() => {
        window.dispatchEvent(new CustomEvent("vidya:update-node-internals", {
          detail: { nodeIds: [...selectedIds] },
        }));
      });
      const state = useCanvasStore.getState();
      for (const nodeId of selectedIds) {
        state.scheduleListReflow(nodeId);
        state.scheduleMatrixReflow(nodeId);
        state.scheduleStructuredReflow(nodeId);
      }
      toast.success(successMessage, {
        action: { label: "Undo", onClick: () => useCanvasStore.getState().undo() },
      });
    };
    const setSelectedBoxDimension = (axis: "width" | "height", value: number | undefined) => {
      if (!canMatchSelectionSize || value === undefined) return;
      const targetSizes = new Map(selectedNodes.map((node) => {
        const size = getNodeDimensions(node);
        const fixedAspect = hasFixedAspectRatio(node);
        return [node.id, axis === "width"
          ? { width: value, height: fixedAspect ? value : size.height }
          : { width: fixedAspect ? value : size.width, height: value }] as const;
      }));
      applySelectedSizes(
        targetSizes,
        `Set ${axis} for ${selectedNodes.length} selected boxes.`
      );
    };
    const matchSelectedSize = (mode: "width" | "height" | "both") => {
      if (!canMatchSelectionSize) return;
      const selectedIds = new Set(selectedNodes.map((node) => node.id));
      const baselineNodes = useCanvasStore.getState().nodes;
      const dimensions = baselineNodes
        .filter(supportsSelectedBoxDimensions)
        .filter((node) => selectedIds.has(node.id))
        .map((node) => ({
          node,
          size: getNodeDimensions(node),
        }));
      if (!dimensions.length) return;
      const widest = Math.max(...dimensions.map(({ size }) => size.width));
      const tallest = Math.max(...dimensions.map(({ size }) => size.height));
      const commonSide = Math.max(widest, tallest);
      const targetSizes = new Map(dimensions.map(({ node, size }) => {
        const fixedAspect = hasFixedAspectRatio(node);
        const width = fixedAspect
          ? (mode === "height" ? tallest : mode === "both" ? commonSide : widest)
          : mode === "both"
            ? widest
            : mode === "width"
              ? widest
              : size.width;
        const height = fixedAspect
          ? width
          : mode === "both"
            ? tallest
            : mode === "height"
              ? tallest
              : size.height;
        return [node.id, { width, height }] as const;
      }));
      const label = mode === "width"
        ? "width"
        : mode === "height"
          ? "height"
          : "width and height";
      applySelectedSizes(targetSizes, `Matched ${label} for ${selectedNodes.length} objects.`);
    };
    const effectiveTidyLaneCount = Math.max(
      1,
      Math.min(selectedNodes.length, tidyLaneCount)
    );
    const tidySelectedArrangement = () => {
      const equalizeSizes = tidyEqualizeCrossAxis && canEqualizeTidySize;
      const widest = Math.max(...selectedNodes.map((node) => getNodeDimensions(node).width));
      const tallest = Math.max(...selectedNodes.map((node) => getNodeDimensions(node).height));
      const targetSizes = new Map<string, { width: number; height: number }>();
      const arrangementNodes = equalizeSizes
        ? selectedNodes.map((node) => {
          const current = getNodeDimensions(node);
          const target = tidyDirection === "columns"
            ? { width: widest, height: current.height }
            : { width: current.width, height: tallest };
          targetSizes.set(node.id, target);
          return resetNodeDimensions(node, target.width, target.height);
        })
        : selectedNodes;
      const plan = tidyDirection === "columns"
        ? arrangeSelectionInColumns(arrangementNodes, {
          columnCount: effectiveTidyLaneCount,
        })
        : arrangeSelectionInRows(arrangementNodes, {
          rowCount: effectiveTidyLaneCount,
        });
      if (!plan.positions.size) return;

      pushHistory();
      useCanvasStore.setState((state) => ({
        nodes: state.nodes.map((node) => {
          const position = plan.positions.get(node.id);
          if (!position) return node;
          const target = targetSizes.get(node.id);
          if (!target) return { ...node, position };
          return resetNodeDimensions({
            ...node,
            position,
            data: {
              ...(node.data ?? {}),
              autoSizeMode: "fixed" as AutoSizeMode,
              userSize: target,
            },
          }, target.width, target.height);
        }),
        saveStatus: "unsaved",
      }));

      toast.success(
        `Tidied ${selectedNodes.length} cards into ${effectiveTidyLaneCount} ${tidyDirection.slice(0, -1)}${
          effectiveTidyLaneCount === 1 ? "" : "s"
        }${equalizeSizes ? ` with equal ${tidyDirection === "columns" ? "widths" : "heights"}` : ""}.`,
        { action: { label: "Undo", onClick: () => useCanvasStore.getState().undo() } }
      );
    };
    const selectedMatrixWidthValues = selectedMatrixCells.map((node) => {
      const data = (node.data ?? {}) as Record<string, unknown>;
      return hasPositiveDimensionOverride(data.matrixWidthOverride)
        ? Number(data.matrixWidthOverride)
        : getNodeDimensions(node).width;
    });
    const selectedMatrixHeightValues = selectedMatrixCells.map((node) => {
      const data = (node.data ?? {}) as Record<string, unknown>;
      return hasPositiveDimensionOverride(data.matrixHeightOverride)
        ? Number(data.matrixHeightOverride)
        : getNodeDimensions(node).height;
    });
    const commonMatrixWidth = selectedMatrixWidthValues.length
      && selectedMatrixWidthValues.every((value) => Math.abs(value - selectedMatrixWidthValues[0]) < 0.05)
      ? selectedMatrixWidthValues[0]
      : undefined;
    const commonMatrixHeight = selectedMatrixHeightValues.length
      && selectedMatrixHeightValues.every((value) => Math.abs(value - selectedMatrixHeightValues[0]) < 0.05)
      ? selectedMatrixHeightValues[0]
      : undefined;
    const matrixLevelParents = selectedMatrixLevel
      ? selectedMatrixLevel.parentIds
          .map((parentId) => nodes.find((node) => node.id === parentId))
          .filter((node): node is Node => !!node)
      : [];
    const matrixLevelChildFlows = matrixLevelParents.map((node) => {
      const value = ((node.data ?? {}) as Record<string, unknown>).matrixChildFlow;
      return value === "row" || value === "column" ? value : "auto";
    });
    const commonMatrixLevelChildFlow = matrixLevelChildFlows.length
      && matrixLevelChildFlows.every((value) => value === matrixLevelChildFlows[0])
      ? matrixLevelChildFlows[0]
      : "mixed";
    const matrixLevelSiblingGaps = matrixLevelParents.map((node) => {
      const value = ((node.data ?? {}) as Record<string, unknown>).matrixSiblingGap;
      return typeof value === "number" ? value : undefined;
    });
    const commonMatrixLevelSiblingGap = matrixLevelSiblingGaps.length
      && matrixLevelSiblingGaps.every((value) => value === matrixLevelSiblingGaps[0])
      ? matrixLevelSiblingGaps[0]
      : undefined;
    const matrixLevelSiblingGapIsMixed = matrixLevelSiblingGaps.some(
      (value) => value !== matrixLevelSiblingGaps[0]
    );
    const updateMatrixLevelParents = (patch: Record<string, unknown>) => {
      if (!selectedMatrixLevel || !matrixLevelParents.length) return;
      pushHistory();
      matrixLevelParents.forEach((parent) => updateNodeData(parent.id, patch));
      useCanvasStore.getState().scheduleMatrixReflow(selectedMatrixLevel.rootId);
    };
    const commonSelectedShapeType = selectedShapeTransformNodes.length
      && selectedShapeTransformNodes.every((node) =>
        ((node.data ?? {}) as Record<string, unknown>).shapeType
          === ((selectedShapeTransformNodes[0].data ?? {}) as Record<string, unknown>).shapeType
      )
      ? ((selectedShapeTransformNodes[0].data ?? {}) as Record<string, unknown>).shapeType
      : undefined;
    const applySelectedShapeType = (shapeType: ShapeType) => {
      if (!selectedShapeTransformNodes.length) return;
      convertNodes(
        selectedShapeTransformNodes.map((node) => node.id),
        "shape",
        {
          shapeType,
          borderRadius: undefined,
          ...(shapeType === "rectangle" ? { cornerRadiusPercent: 0 } : {}),
          ...(shapeType === "rounded" ? { cornerRadiusPercent: 40 } : {}),
          ...(shapeType === "flower" ? { petalCount: 8 } : {}),
        }
      );
      toast.success(`Changed ${selectedShapeTransformNodes.length} selected object${
        selectedShapeTransformNodes.length === 1 ? "" : "s"
      } to ${SHAPE_TYPES.find((shape) => shape.value === shapeType)?.label ?? shapeType}.`, {
        action: { label: "Undo", onClick: () => useCanvasStore.getState().undo() },
      });
    };

    return (
      <aside className="vidya-float-panel canvas-inspector-panel flex w-72 max-w-[calc(100vw-1rem)] flex-col">
        <div className="flex items-center justify-between border-b px-3 py-2.5">
          <div>
            <h3 className="text-sm font-semibold text-foreground">
              {isRadialMultiSelection ? "Radial sectors" : "Selection"}
            </h3>
            <p className="text-[10px] text-muted-foreground">
              {selectedNodes.length} {isRadialMultiSelection ? "sections" : "objects"}
              {editableSelectionEdges.length > 0 ? ` · ${editableSelectionEdges.length} connection${editableSelectionEdges.length === 1 ? "" : "s"}` : ""}
            </p>
          </div>
          <div className="flex gap-1">
            {!isRadialMultiSelection && (
              <>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  title="Duplicate with style and content"
                  onClick={() => duplicateSelected()}
                >
                  <Copy className="h-3.5 w-3.5" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 text-destructive hover:bg-destructive/10"
                  title="Clear content from selected objects"
                  onClick={clearSelectedContent}
                >
                  <Eraser className="h-3.5 w-3.5" />
                </Button>
              </>
            )}
            <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive hover:bg-destructive/10" title="Delete" onClick={() => deleteSelected()}>
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>

        <div className="flex-1 divide-y overflow-y-auto">
          {showTemplates && <BoardStyleTemplatesPanel />}
          {selectedRelationshipSourceIds.length > 0 && <div className="p-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 w-full justify-start gap-2 text-xs"
              onClick={() => openRelationshipDiagram({
                mode: "create",
                sourceNodeIds: selectedRelationshipSourceIds,
                ...(multiRadialChartRootId ? { chartRootNodeId: multiRadialChartRootId } : {}),
              })}
            >
              <Share2 className="h-3.5 w-3.5" />
              Generate relationship diagram
            </Button>
          </div>}
          {selectedHierarchyNumberNodes.length > 0 && (
            <Section label="Numbering" visible={!embedded || singleNodeTab === "data"} defaultOpen>
              <p className="text-[9px] leading-snug text-muted-foreground">
                Applies to {selectedHierarchyNumberNodes.length} hierarchy object{selectedHierarchyNumberNodes.length === 1 ? "" : "s"}.
                Hidden objects keep their structural position.
              </p>
              <div className="grid grid-cols-2 gap-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 text-[10px]"
                  onClick={() => setSelectedHierarchyNumberVisibility(true)}
                >
                  Show numbers
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 text-[10px]"
                  onClick={() => setSelectedHierarchyNumberVisibility(false)}
                >
                  Hide numbers
                </Button>
              </div>
              <p className="text-[9px] leading-snug text-muted-foreground">
                Start numbering from a layout root or inner branch in its Hierarchy settings.
              </p>
            </Section>
          )}
          {!isRadialMultiSelection && selectedNodes.length > 1 && canMatchSelectionSize && (
            <Section label="Selected box dimensions" visible={!embedded || singleNodeTab === "layout"} defaultOpen>
              <p className="text-[9px] leading-snug text-muted-foreground">
                Enter an exact dimension for all {selectedNodes.length} selected boxes. The other dimension stays unchanged, and structured layouts reflow automatically.
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                <label className="space-y-1 text-[9px] font-medium text-muted-foreground">
                  <span>Width (px)</span>
                  <ExactNumberField
                    label="Selected boxes width"
                    value={commonSelectedBoxWidth}
                    mixed={commonSelectedBoxWidth === undefined}
                    min={60}
                    max={4096}
                    onCommit={(value) => setSelectedBoxDimension("width", value)}
                  />
                </label>
                <label className="space-y-1 text-[9px] font-medium text-muted-foreground">
                  <span>Height (px)</span>
                  <ExactNumberField
                    label="Selected boxes height"
                    value={commonSelectedBoxHeight}
                    mixed={commonSelectedBoxHeight === undefined}
                    min={40}
                    max={6000}
                    onCommit={(value) => setSelectedBoxDimension("height", value)}
                  />
                </label>
              </div>
              {selectedNodes.some(hasFixedAspectRatio) && (
                <p className="text-[9px] leading-snug text-muted-foreground">
                  Circles, diamonds, stars, and flowers keep equal width and height.
                </p>
              )}
            </Section>
          )}
          {!isRadialMultiSelection && selectedNodes.length > 1 && (
            <Section label="Arrange" visible={!embedded || singleNodeTab === "layout"} defaultOpen>
              <div className="space-y-2 rounded-lg border border-border bg-muted/25 p-2">
                <div>
                  <p className="text-[10px] font-medium text-foreground">Tidy selection</p>
                  <p className="text-[9px] leading-snug text-muted-foreground">
                    Builds a compact layout; optional equal sizing changes only the direction-specific dimension.
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-1">
                  {(["columns", "rows"] as const).map((direction) => (
                    <button
                      key={direction}
                      type="button"
                      aria-pressed={tidyDirection === direction}
                      onClick={() => setTidyDirection(direction)}
                      className={cn(
                        "h-7 rounded-md border text-[10px] font-medium capitalize transition-colors",
                        tidyDirection === direction
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-background hover:bg-muted"
                      )}
                    >
                      {direction}
                    </button>
                  ))}
                </div>
                <div>
                  <p className="mb-1 text-[9px] font-medium uppercase tracking-wider text-muted-foreground">
                    Number of {tidyDirection}
                  </p>
                  <div className="grid grid-cols-4 gap-1">
                    {[1, 2, 3, 4].map((count) => (
                      <button
                        key={count}
                        type="button"
                        disabled={count > selectedNodes.length}
                        aria-pressed={effectiveTidyLaneCount === count}
                        onClick={() => setTidyLaneCount(count)}
                        className={cn(
                          "h-7 rounded-md border text-[10px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-35",
                          effectiveTidyLaneCount === count
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border bg-background hover:bg-muted"
                        )}
                      >
                        {count}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex items-center justify-between gap-3 rounded-md border border-border bg-background p-2">
                  <div>
                    <p className="text-[10px] font-medium text-foreground">
                      Equal {tidyDirection === "columns" ? "width" : "height"}
                    </p>
                    <p className="text-[9px] leading-snug text-muted-foreground">
                      {tidyDirection === "columns"
                        ? "Uses the widest selected card; every height stays unchanged."
                        : "Uses the tallest selected card; every width stays unchanged."}
                    </p>
                  </div>
                  <Switch
                    checked={tidyEqualizeCrossAxis && canEqualizeTidySize}
                    disabled={!canEqualizeTidySize}
                    onCheckedChange={setTidyEqualizeCrossAxis}
                    aria-label={`Use equal ${tidyDirection === "columns" ? "widths" : "heights"} while tidying`}
                  />
                </div>
                <Button
                  type="button"
                  size="sm"
                  className="h-8 w-full text-[10px]"
                  onClick={tidySelectedArrangement}
                >
                  Tidy into {effectiveTidyLaneCount} {tidyDirection.slice(0, -1)}{
                    effectiveTidyLaneCount === 1 ? "" : "s"
                  }
                </Button>
              </div>
              {canSetPairGap && (
                <div>
                  <p className="mb-1.5 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Gap between objects</p>
                  <div className="grid grid-cols-2 gap-2">
                    {(["x", "y"] as const).map((axis) => (
                      <label key={`${selectedNodes.map((node) => node.id).join(":")}:${axis}`} className="space-y-1 text-[10px] text-muted-foreground">
                        <span>{axis === "x" ? "Horizontal" : "Vertical"} gap (px)</span>
                        <ExactNumberField
                          label={`${axis === "x" ? "Horizontal" : "Vertical"} gap between objects`}
                          value={pairGap(axis)}
                          min={0}
                          onCommit={(gap) => {
                            if (gap !== undefined) updateSelectedGeometry(compactEqualSpacing(selectedNodes, axis, gap));
                          }}
                        />
                      </label>
                    ))}
                  </div>
                  <p className="mt-1.5 text-[9px] leading-snug text-muted-foreground">
                    Edge-to-edge spacing in board pixels. Enter or Tab applies; the pair stays centered. Negative values indicate overlap.
                  </p>
                </div>
              )}
              <div>
                <p className="mb-1.5 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Align bounds</p>
                <div className="grid grid-cols-6 gap-1">
                  <IconBtn onClick={() => alignSelectedNodes("left")} title="Align left"><AlignStartVertical className="h-3.5 w-3.5" /></IconBtn>
                  <IconBtn onClick={() => alignSelectedNodes("centerX")} title="Align horizontal centers"><AlignCenterVertical className="h-3.5 w-3.5" /></IconBtn>
                  <IconBtn onClick={() => alignSelectedNodes("right")} title="Align right"><AlignEndVertical className="h-3.5 w-3.5" /></IconBtn>
                  <IconBtn onClick={() => alignSelectedNodes("top")} title="Align top"><AlignStartHorizontal className="h-3.5 w-3.5" /></IconBtn>
                  <IconBtn onClick={() => alignSelectedNodes("centerY")} title="Align vertical centers"><AlignCenterHorizontal className="h-3.5 w-3.5" /></IconBtn>
                  <IconBtn onClick={() => alignSelectedNodes("bottom")} title="Align bottom"><AlignEndHorizontal className="h-3.5 w-3.5" /></IconBtn>
                </div>
              </div>
              <div>
                <p className="mb-1.5 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Match size</p>
                <div className="grid grid-cols-3 gap-1">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={!canMatchSelectionSize}
                    className="h-auto min-h-9 px-1 py-1.5 text-[9px] leading-tight"
                    onClick={() => matchSelectedSize("width")}
                  >
                    Same width
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={!canMatchSelectionSize}
                    className="h-auto min-h-9 px-1 py-1.5 text-[9px] leading-tight"
                    onClick={() => matchSelectedSize("height")}
                  >
                    Same height
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={!canMatchSelectionSize}
                    className="h-auto min-h-9 px-1 py-1.5 text-[9px] leading-tight"
                    onClick={() => matchSelectedSize("both")}
                  >
                    Same size
                  </Button>
                </div>
                {canMatchSelectionSize ? (
                  <p className="mt-1.5 text-[9px] leading-snug text-muted-foreground">
                    Same width keeps every height; same height keeps every width.
                  </p>
                ) : (
                  <p className="mt-1.5 text-[9px] leading-snug text-muted-foreground">
                    Size matching is available for regular cards and shapes. Matrix cells use their dedicated size controls.
                  </p>
                )}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <Button type="button" variant="outline" size="sm" className="h-auto min-h-9 gap-1 px-2 py-1.5 text-[9px] leading-tight" onClick={() => spaceSelectedNodes("x")}>
                  <AlignVerticalDistributeCenter className="h-3.5 w-3.5 shrink-0" />
                  Equal horizontal spacing
                </Button>
                <Button type="button" variant="outline" size="sm" className="h-auto min-h-9 gap-1 px-2 py-1.5 text-[9px] leading-tight" onClick={() => spaceSelectedNodes("y")}>
                  <AlignHorizontalDistributeCenter className="h-3.5 w-3.5 shrink-0" />
                  Equal vertical spacing
                </Button>
              </div>
              <p className="text-[9px] leading-snug text-muted-foreground">
                Works on any selected boxes; connectors and hierarchy are not required.
              </p>
            </Section>
          )}
          {isMatrixCellMultiSelection && (
            <Section label="Matrix cell minimum size" visible={!embedded || singleNodeTab === "specific"} defaultOpen>
              <p className="text-[9px] leading-snug text-muted-foreground">
                Enter one minimum size for all {selectedMatrixCells.length} selected cells. Leaf cells use it exactly; aligned or merged cells can grow beyond it.
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                <label className="space-y-1 text-[9px] font-medium text-muted-foreground">
                  <span>Min width (px)</span>
                  <ExactNumberField
                    label="Selected Matrix minimum width"
                    value={commonMatrixWidth}
                    mixed={commonMatrixWidth === undefined}
                    min={80}
                    max={1200}
                    onCommit={(value) => commitSelectedMatrixCellSize("width", value, selectedMatrixCells)}
                  />
                </label>
                <label className="space-y-1 text-[9px] font-medium text-muted-foreground">
                  <span>Min height (px)</span>
                  <ExactNumberField
                    label="Selected Matrix minimum height"
                    value={commonMatrixHeight}
                    mixed={commonMatrixHeight === undefined}
                    min={40}
                    max={6000}
                    onCommit={(value) => commitSelectedMatrixCellSize("height", value, selectedMatrixCells)}
                  />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 text-[9px]"
                  onClick={() => commitSelectedMatrixCellSize("width", undefined, selectedMatrixCells)}
                >
                  Auto widths
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 text-[9px]"
                  onClick={() => commitSelectedMatrixCellSize("height", undefined, selectedMatrixCells)}
                >
                  Auto heights
                </Button>
              </div>
            </Section>
          )}
          {selectedMatrixLevel && matrixLevelParents.length > 0 && (
            <Section label="Matrix arrangement" visible={!embedded || singleNodeTab === "specific"} defaultOpen>
              <p className="text-[9px] leading-snug text-muted-foreground">
                Arrange the complete sibling {matrixLevelParents.length === 1 ? "group" : "groups"} represented by these same-level cells.
              </p>
              <div className="grid grid-cols-3 gap-1">
                {([
                  ["row", "Row", ArrowRight],
                  ["column", "Column", ArrowDown],
                  ["auto", "Auto", null],
                ] as const).map(([flow, label, Icon]) => (
                  <button
                    key={flow}
                    type="button"
                    aria-pressed={commonMatrixLevelChildFlow === flow}
                    title={flow === "row"
                      ? "Place each represented sibling group side by side"
                      : flow === "column"
                        ? "Stack each represented sibling group vertically"
                        : "Use the automatic sibling arrangement"}
                    onClick={() => updateMatrixLevelParents({
                      matrixChildFlow: flow === "auto" ? undefined : flow,
                    })}
                    className={cn(
                      "flex items-center justify-center gap-1 rounded-md border px-1 py-1.5 text-[9px]",
                      commonMatrixLevelChildFlow === flow
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border hover:bg-muted"
                    )}
                  >
                    {Icon && <Icon className="h-3 w-3" />}
                    {label}
                  </button>
                ))}
              </div>
              <label className="block space-y-1 text-[9px] font-medium text-muted-foreground">
                <span>Sibling gap (px)</span>
                <div className="grid grid-cols-[1fr_auto] gap-1">
                  <ExactNumberField
                    label="Gap for selected Matrix sibling groups"
                    value={commonMatrixLevelSiblingGap}
                    mixed={matrixLevelSiblingGapIsMixed}
                    min={0}
                    max={240}
                    onCommit={(value) => updateMatrixLevelParents({ matrixSiblingGap: value })}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 px-2 text-[9px]"
                    onClick={() => updateMatrixLevelParents({ matrixSiblingGap: undefined })}
                  >
                    Auto
                  </Button>
                </div>
              </label>
            </Section>
          )}
          <Section label="Shape padding" flat visible={!embedded || singleNodeTab === "shape"}>
            {selectedShapeNodes.length > 0 && (
              <div className="rounded-md border border-border bg-muted/25 p-2">
                <div className="mb-1 flex items-center justify-between gap-2">
                  <p className="text-[10px] font-medium text-foreground">Shape padding</p>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-6 px-2 text-[9px]"
                    onClick={() => updateShapePadding(selectedShapeNodes, undefined)}
                  >
                    Reset selected
                  </Button>
                </div>
                <ThicknessControl
                  value={firstSelectedShapePadding}
                  min={0}
                  max={selectedShapePaddingMax}
                  step={1}
                  mixed={selectedShapePaddingIsMixed}
                  onChangeStart={pushHistory}
                  onChange={(value) => updateShapePaddingDuringDrag(selectedShapeNodes, value)}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="mt-2 h-7 w-full text-[9px]"
                  disabled={!allShapeNodes.length}
                  onClick={() => updateShapePadding(allShapeNodes, firstSelectedShapePadding)}
                >
                  Apply to all text boxes
                </Button>
                <p className="mt-1 text-[9px] leading-snug text-muted-foreground">
                  The slider applies to selected text boxes; the button copies that value to every visible text box.
                </p>
              </div>
            )}


          </Section>
          {!isRadialMultiSelection && selectedShapeTransformNodes.length > 0 && (
            <Section label="Shape type" visible={!embedded || singleNodeTab === "shape"} defaultOpen>
              <p className="text-[9px] leading-snug text-muted-foreground">
                Applies to {selectedShapeTransformNodes.length} selected shape object{
                  selectedShapeTransformNodes.length === 1 ? "" : "s"
                }. Unrelated callouts, frames, and chart objects stay unchanged.
              </p>
              <div className="grid grid-cols-3 gap-1">
                {SHAPE_TYPES.map(({ label, value }) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => applySelectedShapeType(value as ShapeType)}
                    className={cn(
                      "rounded-lg border px-1 py-1.5 text-center text-[10px] hover:bg-muted",
                      commonSelectedShapeType === value
                        ? "border-primary bg-primary/10 font-medium text-primary"
                        : "border-border"
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </Section>
          )}
          {(selectedTextNodes.length > 0 || editableSelectionEdges.length > 0) && <Section label="Text" visible={!embedded || singleNodeTab === "text"} flat={embedded} defaultOpen>
            <p className="text-[9px] leading-snug text-muted-foreground">
              Font, size, bold, italic, and color apply to all {selectedTextNodes.length} text object{
                selectedTextNodes.length === 1 ? "" : "s"
              }{editableSelectionEdges.length > 0
                ? ` and ${editableSelectionEdges.length} connection label${editableSelectionEdges.length === 1 ? "" : "s"}`
                : ""}. Alignment and text-space controls apply to compatible nodes only.
            </p>
            {selectedTextLayoutNodes.length > 0 && <Row label="Align">
              {([
                ["left",    <AlignLeft    key="l" className="h-3.5 w-3.5" />, "Left"],
                ["center",  <AlignCenter  key="c" className="h-3.5 w-3.5" />, "Center"],
                ["right",   <AlignRight   key="r" className="h-3.5 w-3.5" />, "Right"],
                ["justify", <AlignJustify key="j" className="h-3.5 w-3.5" />, "Justify"],
              ] as [string, React.ReactNode, string][]).map(([val, icon, title]) => (
                <IconBtn
                  key={val}
                  active={commonSelectedTextNodeValue("textAlign") === val}
                  onClick={() => setSelectedTextNodeField("textAlign", val)}
                  title={title}
                >
                  {icon}
                </IconBtn>
              ))}
            </Row>}
            {selectedTextLayoutNodes.length > 0 && <Row label="Vertical">
              {([
                ["top",    <AlignStartHorizontal  key="t" className="h-3.5 w-3.5" />, "Top"],
                ["middle", <AlignCenterHorizontal key="m" className="h-3.5 w-3.5" />, "Middle"],
                ["bottom", <AlignEndHorizontal   key="b" className="h-3.5 w-3.5" />, "Bottom"],
              ] as [string, React.ReactNode, string][]).map(([val, icon, title]) => (
                <IconBtn
                  key={val}
                  active={(commonSelectedTextNodeValue("textVerticalAlign") ?? "middle") === val}
                  onClick={() => setSelectedTextNodeField("textVerticalAlign", val)}
                  title={title}
                >
                  {icon}
                </IconBtn>
              ))}
            </Row>}
            <Row label="Style">
              <IconBtn
                active={commonSelectionTextValue("fontWeight") === "bold"}
                onClick={() => setSelectionTextField(
                  "fontWeight",
                  commonSelectionTextValue("fontWeight") === "bold" ? "normal" : "bold"
                )}
                title="Bold all selected text"
              >
                <Bold className="h-3.5 w-3.5" />
              </IconBtn>
              <IconBtn
                active={commonSelectionTextValue("fontStyle") === "italic"}
                onClick={() => setSelectionTextField(
                  "fontStyle",
                  commonSelectionTextValue("fontStyle") === "italic" ? "normal" : "italic"
                )}
                title="Italicize all selected text"
              >
                <Italic className="h-3.5 w-3.5" />
              </IconBtn>
            </Row>
            <div>
              <p className="mb-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Size</p>
              <ThicknessControl
                value={commonFontSize}
                onChange={(v) => setSelectionTextField("fontSize", v)}
                min={Math.max(MIN_BOARD_FONT_SIZE, MIN_CONNECTOR_LABEL_FONT_SIZE)}
                max={editableSelectionEdges.length ? MAX_CONNECTOR_LABEL_FONT_SIZE : MAX_BOARD_FONT_SIZE}
              />
            </div>
            {selectedTextLayoutNodes.length > 0 && !isMatrixCellMultiSelection && <div className="flex items-center justify-between gap-3 rounded-md border border-border bg-muted/25 p-2">
              <div>
                <p className="text-[10px] font-medium text-foreground">Auto-fit text</p>
                <p className="text-[9px] leading-relaxed text-muted-foreground">
                  Lets each selected node grow or shrink its text to fit.
                </p>
              </div>
              <Switch
                checked={commonSelectedTextNodeValue("maximizeText") === true}
                onCheckedChange={(value) => setSelectedTextNodeField("maximizeText", value)}
                aria-label="Auto-fit text for selected nodes"
              />
            </div>}
            {isRadialMultiSelection && (
              <div>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Label angle</p>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-6 px-2 text-[9px]"
                    onClick={() => setSelectedField("radialTextRotation", undefined)}
                  >
                    Auto
                  </Button>
                </div>
                <SliderControl
                  value={typeof commonValue("radialTextRotation") === "number"
                    ? commonValue("radialTextRotation") as number
                    : 0}
                  min={-180}
                  max={180}
                  step={1}
                  suffix="deg"
                  onChangeStart={pushHistory}
                  onChangeEnd={() => useCanvasStore.getState().setSaveStatus("unsaved")}
                  onChange={(value) => {
                    for (const node of selectedNodes) {
                      updateNodeData(node.id, { radialTextRotation: value });
                    }
                  }}
                />
                <p className="mt-1 text-[9px] leading-snug text-muted-foreground">
                  0° follows each section curve. A custom angle uses straight text.
                </p>
              </div>
            )}
            <div>
              <p className="mb-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Font family</p>
              <Select
                value={commonFontFamily || "__default_font__"}
                onValueChange={(value) => setSelectionTextField(
                  "fontFamily",
                  value === "__default_font__" ? undefined : value
                )}
              >
                <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Mixed / default" /></SelectTrigger>
                <SelectContent className="max-h-72">
                  <SelectItem value="__default_font__">Default</SelectItem>
                  {[...multiFontGroups.entries()].map(([category, fonts]) => (
                    <div key={category}>
                      <div className="bg-muted px-2 py-1 text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">{category}</div>
                      {fonts.map((font) => (
                        <SelectItem key={font.value} value={font.value}>
                          <span style={{ fontFamily: font.value }}>{font.label}</span>
                        </SelectItem>
                      ))}
                    </div>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <p className="mb-1.5 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Text color</p>
              <ColorSwatchPicker
                value={(commonSelectionTextValue("textColor") as string) ?? ""}
                extra={settings.customTextColors}
                onCustomColor={(color) => setSettings({
                  customTextColors: rememberCustomColor(settings.customTextColors, color),
                })}
                onChange={(v) => setSelectionTextField("textColor", v || undefined)}
                size="sm"
              />
            </div>
          </Section>}

          <Section label="Fill" visible={!embedded || singleNodeTab === "style"} defaultOpen>
            {isRadialMultiSelection && (
              <p className="text-[9px] leading-snug text-muted-foreground">
                Band-1 colors coordinate the gradient shades of their descendants.
              </p>
            )}
            <ColorSwatchPicker
              value={(commonFillColorValue as string) ?? ""}
              mixed={fillColorMixed}
              onChange={(v) => setSelectedField("fillColor", v || undefined)}
              onClear={() => setSelectedField("fillColor", undefined)}
            />
            {!isRadialMultiSelection && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 w-full gap-1.5 text-[10px]"
                disabled={!selectedNodes.some((node) =>
                  borderMatchedFillColor(resolveBorderColor((node.data ?? {}) as Record<string, unknown>))
                )}
                title="Set each fill to a lighter shade of its border"
                onClick={() => syncSelectedFillToBorder(selectedNodes)}
              >
                <RefreshCw className="h-3 w-3" />
                Match border
              </Button>
            )}
            {!isRadialMultiSelection && <div>
              <div className="mb-1 flex items-center justify-between">
                <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Opacity</p>
              </div>
              <SliderControl
                value={Math.round(commonFillOpacity * 100)}
                mixed={fillOpacityMixed}
                onChange={(value) => setSelectedField("fillOpacity", value / 100)}
                suffix="%"
              />
            </div>}
            {isRadialMultiSelection && (
              <Button type="button" variant="outline" size="sm" className="h-7 w-full text-[10px]" onClick={clearSelectedRadialColors}>
                Use automatic colors
              </Button>
            )}
          </Section>

          {surfaceEffectNodes.length > 0 && !isRadialMultiSelection && (
            <Section label="Effects" visible={!embedded || singleNodeTab === "style"} defaultOpen>
              <SurfaceEffectsControl data={surfaceEffectNodes.map(node => node.data)} onChange={makePatch => {
                pushHistory();
                for (const node of surfaceEffectNodes) {
                  const current = useCanvasStore.getState().nodes.find(item => item.id === node.id);
                  if (current) updateNodeData(node.id, makePatch(current.data));
                }
              }} />
            </Section>
          )}

          <Section label="Border" visible={!embedded || singleNodeTab === "style"} defaultOpen>
            <div>
              <p className="mb-1.5 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Color</p>
              <ColorSwatchPicker
                value={renderedBorderColor(selectedNodes[0].type, selectedNodes[0].data)}
                mixed={!selectedNodes.every((node) => colorSwatchMatches(
                  renderedBorderColor(node.type, node.data),
                  renderedBorderColor(selectedNodes[0].type, selectedNodes[0].data)
                ))}
                onChange={(v) => setSelectedField("borderColor", v || undefined)}
                onClear={() => setSelectedField("borderColor", "transparent")}
              />
            </div>
            <div>
              <p className="mb-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Thickness</p>
              <ThicknessControl value={commonBorderWidth} onChange={(v) => setSelectedField("borderWidth", v)} />
            </div>
            <div>
              <p className="mb-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Style</p>
              <BorderStylePicker value={commonBorderStyle} onChange={(v) => setSelectedField("borderStyle", v)} />
            </div>
            {radiusNodes.length > 0 && (
              <div>
                <p className="mb-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Corner radius</p>
                <SliderControl value={commonBorderRadius} onChange={setSelectedRadius} onChangeStart={pushHistory} suffix="%" />
              </div>
            )}
          </Section>
          {editableSelectionEdges.length > 0 ? (
            <ConnectionInspectorSections
              tab={embedded ? singleNodeTab : undefined}
              connectionEdges={editableSelectionEdges}
              commonValue={commonEdgeValue}
              commonLabelValue={commonEdgeLabelValue}
              onChange={setSelectedEdgeField}
              onLabelStyleChange={setSelectedEdgeLabelStyle}
              onWidthChange={(value) => setSelectedEdgeField("width", value, false)}
              onWidthChangeStart={pushHistory}
              onReverse={reverseEditableConnections}
              onDelete={deleteEditableConnections}
            />
          ) : (
            <Section label="Connections" visible={!embedded || singleNodeTab === "data"} defaultOpen>
              <p className="text-[10px] leading-snug text-muted-foreground">
                No visible connectors are selected or run between the selected boxes.
              </p>
            </Section>
          )}
        </div>
      </aside>
    );
  }

  // ── No selection ──────────────────────────────────────────────────────────
  if (!selectedNode) {
    if (selectedEdges.length) {
      return (
        <aside className="vidya-float-panel canvas-inspector-panel flex w-72 max-w-[calc(100vw-1rem)] flex-col">
          <div className="flex items-center justify-between border-b px-3 py-2.5">
            <div>
              <h3 className="text-sm font-semibold text-foreground">Connection</h3>
              <p className="text-[10px] text-muted-foreground">
                {selectedEdges.length === 1 ? selectedEdges[0].id.slice(0, 8) : `${selectedEdges.length} selected`}
              </p>
            </div>
            <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive hover:bg-destructive/10" onClick={() => deleteSelected()}>
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
          <div className="flex-1 divide-y overflow-y-auto">
            <ConnectionInspectorSections
              tab={embedded ? singleNodeTab : undefined}
              connectionEdges={selectedEdges}
              commonValue={commonEdgeValue}
              commonLabelValue={commonEdgeLabelValue}
              onChange={setSelectedEdgeField}
              onLabelStyleChange={setSelectedEdgeLabelStyle}
              onWidthChange={(value) => setSelectedEdgeField("width", value, false)}
              onWidthChangeStart={pushHistory}
              onReverse={reverseEditableConnections}
              onDelete={deleteEditableConnections}
            />
          </div>
        </aside>
      );
    }

    if (compact && !boardOnly) return <aside className="vidya-float-panel canvas-inspector-panel w-72 max-w-[calc(100vw-1rem)]"><TemplateLauncher /></aside>;

    return (
      <aside className="vidya-float-panel canvas-inspector-panel flex w-72 max-w-[calc(100vw-1rem)] flex-col">
        {!boardOnly && <TemplateLauncher />}
        <button
          type="button"
          aria-expanded={canvasSettingsOpen}
          onClick={() => setCanvasSettingsOpen((value) => !value)}
          className={cn(
            "flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-muted/50",
            canvasSettingsOpen && "border-b border-border"
          )}
        >
          <span>
            <span className="block text-sm font-semibold text-foreground">Canvas</span>
            <span className="block text-xs text-muted-foreground">{nodes.length} nodes · {edges.length} edges</span>
          </span>
          {canvasSettingsOpen
            ? <ChevronDown className="h-4 w-4 text-muted-foreground" />
            : <ChevronRight className="h-4 w-4 text-muted-foreground" />}
        </button>
        {canvasSettingsOpen && <div className="flex-1 overflow-y-auto">
          <Section label="Background">
            <Select value={settings.background} onValueChange={(v) => setBoardSettings({ background: v as "dots" | "grid" | "plain" })}>
              <SelectTrigger className="h-8 text-sm"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="dots">Dots</SelectItem>
                <SelectItem value="grid">Grid</SelectItem>
                <SelectItem value="plain">Plain</SelectItem>
              </SelectContent>
            </Select>
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Canvas color</p>
                <button
                  type="button"
                  className="text-[10px] text-muted-foreground hover:text-foreground"
                  onClick={() => setBoardSettings({
                    canvasBackgroundMode: "auto",
                    canvasBackgroundColor: undefined,
                  })}
                >
                  {usesAutomaticBoardColor(
                    settings.canvasBackgroundColor,
                    "canvas",
                    settings.canvasBackgroundMode
                  )
                    ? `Auto · ${boardTheme === "dark" ? "Dark" : "Light"}`
                    : "Use auto"}
                </button>
              </div>
              <ColorSwatchPicker
                value={resolvedCanvasBackgroundColor}
                onChange={(value) => setBoardSettings({
                  canvasBackgroundMode: "custom",
                  canvasBackgroundColor: value,
                })}
                onClear={() => setBoardSettings({
                  canvasBackgroundMode: "transparent",
                  canvasBackgroundColor: "transparent",
                })}
              />
            </div>
            <div>
              <p className="mb-1.5 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                Canvas texture
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                {BOARD_TEXTURE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    title={preset.description}
                    aria-pressed={(settings.canvasTexture ?? "none") === preset.id}
                    className={cn(
                      "flex items-center gap-1.5 rounded-md border p-1.5 text-left text-[10px] transition-colors hover:bg-muted",
                      (settings.canvasTexture ?? "none") === preset.id
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border text-muted-foreground"
                    )}
                    onClick={() => setBoardSettings({
                      canvasTexture: preset.id,
                      ...(preset.recommendedBackground ? {
                        background: "plain" as const,
                        canvasBackgroundMode: "custom" as const,
                        canvasBackgroundColor: preset.recommendedBackground,
                      } : {}),
                    })}
                  >
                    <span
                      aria-hidden
                      className="h-7 w-9 flex-none rounded border border-black/15"
                      style={{
                        backgroundColor: preset.recommendedBackground ?? resolvedCanvasBackgroundColor,
                        ...boardTextureStyle(preset.id),
                      }}
                    />
                    <span>{preset.label}</span>
                  </button>
                ))}
              </div>
            </div>
            {settings.background !== "plain" && (
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                    {settings.background === "dots" ? "Dot color" : "Grid color"}
                  </p>
                  <button
                    type="button"
                    className="text-[10px] text-muted-foreground hover:text-foreground"
                    onClick={() => setBoardSettings({
                      gridColorMode: "auto",
                      gridColor: undefined,
                    })}
                  >
                    {usesAutomaticBoardColor(
                      settings.gridColor,
                      "grid",
                      settings.gridColorMode
                    )
                      ? `Auto · ${boardTheme === "dark" ? "Dark" : "Light"}`
                      : "Use auto"}
                  </button>
                </div>
                <ColorSwatchPicker
                  value={resolvedBoardColor(
                    settings.gridColor,
                    "grid",
                    boardTheme,
                    settings.gridColorMode
                  )}
                  onChange={(value) => setBoardSettings({
                    gridColorMode: "custom",
                    gridColor: value,
                  })}
                  onClear={() => setBoardSettings({
                    gridColorMode: "transparent",
                    gridColor: "transparent",
                  })}
                  size="sm"
                />
              </div>
            )}
            {settings.background !== "plain" && (
              <div>
                <p className="mb-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Spacing</p>
                <SliderControl
                  value={settings.gridSpacing ?? settings.gridSize ?? DEFAULT_BOARD_SETTINGS.gridSpacing ?? 32}
                  onChange={(value) => setSettings({ gridSpacing: value })}
                  onChangeStart={pushHistory}
                  min={8}
                  max={160}
                  step={4}
                  suffix="px"
                />
                <div className="mt-1.5 grid grid-cols-2 gap-1">
                  {([['Fine', 16], ['Medium', 32], ['Large', 64], ['Extra large', 96]] as const).map(([label, value]) => (
                    <button
                      key={label}
                      type="button"
                      className={cn(
                        "rounded border px-1.5 py-1 text-[10px] transition-colors hover:bg-muted",
                        (settings.gridSpacing ?? settings.gridSize ?? 32) === value
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-border text-muted-foreground"
                      )}
                      onClick={() => setBoardSettings({ gridSpacing: value })}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </Section>
          <Separator />
          <Section label="Typography">
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Link color</p>
                <button type="button" className="text-[10px] text-muted-foreground hover:text-foreground"
                  onClick={() => setBoardSettings({ linkColor: undefined })}>
                  Use text color
                </button>
              </div>
              <ColorSwatchPicker value={settings.linkColor}
                onChange={(linkColor) => setBoardSettings({ linkColor })}
                onClear={() => setBoardSettings({ linkColor: undefined })} />
              <p className="mt-1 text-[10px] text-muted-foreground">
                {settings.linkColor ? "One color for all text links on this board." : "Links use their existing text colors."}
              </p>
            </div>
            <label className="block text-xs">Board default font<select aria-label="Board default font" className="mt-1 h-8 w-full rounded border bg-background px-2" value={settings.defaultFont} onChange={event => setBoardSettings({ defaultFont: event.target.value })}><option value="Inter">Inter (default)</option>{FONT_OPTIONS.map(font => <option key={font.value} value={font.value}>{font.label}</option>)}</select></label>
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                  Board font size
                </p>
                <button
                  type="button"
                  className="text-[10px] text-muted-foreground hover:text-foreground"
                  onClick={() => setBoardFontSizeWithHistory(DEFAULT_BOARD_SETTINGS.defaultFontSize)}
                >
                  Reset
                </button>
              </div>
              <SliderControl
                value={settings.defaultFontSize}
                onChange={setBoardFontSize}
                onChangeStart={pushHistory}
                min={MIN_BOARD_FONT_SIZE}
                max={MAX_BOARD_FONT_SIZE}
                step={1}
                suffix="px"
              />
              <div className="mt-1.5 grid grid-cols-4 gap-1">
                {([['Small', 12], ['Default', 14], ['Large', 18], ['XL', 24]] as const).map(([label, value]) => (
                  <button
                    key={label}
                    type="button"
                    className={cn(
                      "rounded border px-1.5 py-1 text-[10px] transition-colors hover:bg-muted",
                      settings.defaultFontSize === value
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border text-muted-foreground"
                    )}
                    onClick={() => setBoardFontSizeWithHistory(value)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <p className="text-[9px] leading-relaxed text-muted-foreground">
              Updates {nodes.filter(supportsBoardTypography).length} shapes, sticky notes, text blocks,
              mind-map nodes, and attached notes. Each object can still be adjusted individually.
            </p>
          </Section>
          <Separator />
          <Section label="Behavior">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-xs">Snap to grid</Label>
                <Switch checked={settings.snapToGrid} onCheckedChange={(v) => setBoardSettings({ snapToGrid: v })} />
              </div>
              <div className="flex items-center justify-between gap-3 rounded-md border p-2">
                <div>
                  <Label className="text-xs">Label box guides</Label>
                  <p className="mt-0.5 text-[9px] leading-snug text-muted-foreground">
                    Show label areas for every canvas object and connector.
                  </p>
                </div>
                <Switch
                  checked={settings.showLabelBoxGuides === true}
                  onCheckedChange={(v) => setBoardSettings({ showLabelBoxGuides: v })}
                />
              </div>
            </div>
          </Section>
          <Separator />
          <Section label="Flowchart">
            {renderWholeFlowchartSettings()}
          </Section>
          <Separator />
          <Section label="Connector routing">
            <p className="text-[10px] leading-relaxed text-muted-foreground">
              Recalculates attachment sides and refreshes obstacle-aware paths across the board.
            </p>
            <div className="flex items-center justify-between gap-3 rounded-md border p-2">
              <div>
                <Label className="text-xs">Reset manual adjustments</Label>
                <p className="mt-0.5 text-[9px] leading-snug text-muted-foreground">
                  Clears bend points and custom attachment sides.
                </p>
              </div>
              <Switch checked={resetManualRoutes} onCheckedChange={setResetManualRoutes} />
            </div>
            <Button
              variant={resetManualRoutes ? "destructive" : "outline"}
              size="sm"
              className="h-8 w-full justify-start text-xs"
              disabled={!edges.length}
              onClick={rerouteAllArrows}
            >
              {resetManualRoutes ? "Reset and reroute all connectors" : "Smart reroute all connectors"}
            </Button>
            {!resetManualRoutes && (
              <p className="text-[9px] leading-relaxed text-muted-foreground">
                Manual bends, custom ports, labels, line styles, and junctions are preserved.
              </p>
            )}
          </Section>
          <Separator />
          <Section label="Repair tools">
            <Button
              variant="outline"
              size="sm"
              className="h-8 w-full justify-start text-xs"
              disabled={!edges.length}
              onClick={repairHierarchyFromArrows}
            >
              Repair hierarchy from arrows
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 w-full justify-start text-xs"
              onClick={() => window.dispatchEvent(new CustomEvent("vidya:fitview"))}
            >
              Fit board to view
            </Button>
          </Section>
          <Separator />
          <Section label="Script">
            <Select value={settings.defaultScriptMode} onValueChange={(v) => setBoardSettings({ defaultScriptMode: v as typeof settings.defaultScriptMode })}>
              <SelectTrigger className="h-8 text-sm"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="plain">Plain</SelectItem>
                <SelectItem value="devanagari">Devanāgarī</SelectItem>
                <SelectItem value="iast">IAST</SelectItem>
                <SelectItem value="mixed">Mixed</SelectItem>
              </SelectContent>
            </Select>
          </Section>
        </div>}
      </aside>
    );
  }

  // ── Node selected ──────────────────────────────────────────────────────────
  if (selectedNode.type === "junction") {
    return (
      <aside className="vidya-float-panel canvas-inspector-panel flex w-72 max-w-[calc(100vw-1rem)] flex-col">
        <div className="flex items-center justify-between border-b px-3 py-2.5">
          <div>
            <h3 className="text-sm font-semibold text-foreground">Connector junction</h3>
            <p className="text-[10px] text-muted-foreground">A movable branch point between connectors</p>
          </div>
          <Button
            variant="ghost"
            size="icon"
            title="Clear junction and restore the main connector"
            className="h-7 w-7 text-destructive hover:bg-destructive/10"
            onClick={() => clearConnectorJunction(selectedNode.id)}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
        <div className="space-y-2 p-3 text-[11px] leading-relaxed text-muted-foreground">
          <p>Drag the center of the dot anywhere to reroute the connected lines.</p>
          <p>Select the Connector tool, then drag from any junction handle to a shape or another junction.</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 w-full text-[10px] text-destructive hover:text-destructive"
            onClick={() => clearConnectorJunction(selectedNode.id)}
          >
            <Trash2 className="mr-1.5 h-3.5 w-3.5" />
            Clear junction
          </Button>
          <p className="text-[10px]">This rejoins the original through-line and removes branches connected through this junction.</p>
        </div>
      </aside>
    );
  }

  if (selectedNode.type === "sunburst" && (embedded ? (["specific", "style", "layout"].includes(singleNodeTab) || (singleNodeTab === "text" && !selectedTextEditor)) : singleNodeTab !== "text" && singleNodeTab !== "shape")) {
    const chartData = (selectedNode.data ?? {}) as Record<string, unknown>;
    const chartDimensions = getNodeDimensions(selectedNode);
    const chartDiameter = Math.round(Math.max(chartDimensions.width, chartDimensions.height));
    const chartTitle = typeof chartData.title === "string" && chartData.title.trim()
      ? chartData.title
      : "Radial chart";
    const chartRootId = typeof chartData.rootId === "string" ? chartData.rootId : null;
    const resizeChart = (diameter: number) => {
      const nextDiameter = Math.max(RADIAL_CHART_MIN_SIZE, Math.min(4096, Math.round(diameter)));
      if (Math.abs(nextDiameter - chartDiameter) < 1) return;
      setNodeSize(selectedNode.id, { width: nextDiameter, height: nextDiameter });
    };

    return (
      <aside className="vidya-float-panel canvas-inspector-panel flex w-72 max-w-[calc(100vw-1rem)] flex-col">
        {!embedded && <InspectorTabs value={singleNodeTab} onChange={setSingleNodeTab} type={selectedNode.type} />}
        <div hidden={embedded} className="flex items-center justify-between border-b px-3 py-2.5">
          <div className="min-w-0">
            <h3 className="truncate text-sm font-semibold text-foreground">Radial chart</h3>
            <p className="truncate text-[10px] text-muted-foreground">{chartTitle}</p>
          </div>
          <div className="flex gap-1">
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              title={chartData.locked ? "Unlock chart" : "Lock chart"}
              onClick={() => setNodeLocked(selectedNode.id, chartData.locked !== true)}
            >
              {chartData.locked ? <Unlock className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7 text-destructive hover:bg-destructive/10"
              title="Delete chart"
              onClick={() => deleteSelected()}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>

        <div className="flex-1 divide-y overflow-y-auto">
          <div hidden={embedded && singleNodeTab !== "specific"} className="space-y-2 p-3">
            <p className="text-[10px] leading-relaxed text-muted-foreground">
              Drag the chart to move it. Drag any corner handle to resize it; the saved diameter stays the same after refresh.
            </p>
            <div className="grid grid-cols-2 gap-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 gap-1 px-2 text-[10px]"
                disabled={!chartRootId}
                onClick={() => chartRootId && selectNodesById([chartRootId])}
              >
                <Pencil className="h-3.5 w-3.5" /> Sectors
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 gap-1 px-2 text-[10px]"
                onClick={() => openBoardExport({
                  scope: "node",
                  nodeIds: [selectedNode.id],
                  format: "png",
                  title: chartTitle,
                })}
              >
                <FileImage className="h-3.5 w-3.5" /> PNG
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 gap-1 px-2 text-[10px]"
                onClick={() => openBoardExport({
                  scope: "node",
                  nodeIds: [selectedNode.id],
                  format: "svg",
                  title: chartTitle,
                })}
              >
                <FileType2 className="h-3.5 w-3.5" /> SVG
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 gap-1 px-2 text-[10px]"
                onClick={() => openBoardExport({
                  scope: "node",
                  nodeIds: [selectedNode.id],
                  format: "pdf",
                  title: chartTitle,
                })}
              >
                <FileText className="h-3.5 w-3.5" /> PDF
              </Button>
            </div>
          </div>

          <Section label="Size" visible={!embedded || singleNodeTab === "specific"} defaultOpen>
            <label htmlFor={`sunburst-diameter-${selectedNode.id}`} className="space-y-1">
              <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Diameter</span>
              <div className="flex items-center gap-1.5">
                <Input
                  key={`${selectedNode.id}-diameter-${chartDiameter}`}
                  id={`sunburst-diameter-${selectedNode.id}`}
                  name="sunburst-diameter"
                  type="number"
                  min={RADIAL_CHART_MIN_SIZE}
                  max={4096}
                  step={10}
                  defaultValue={chartDiameter}
                  className="h-8 text-xs"
                  onBlur={(event) => {
                    const diameter = Number(event.currentTarget.value);
                    if (Number.isFinite(diameter)) resizeChart(diameter);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") event.currentTarget.blur();
                  }}
                />
                <span className="text-[10px] text-muted-foreground">px</span>
              </div>
            </label>
            <div className="grid grid-cols-3 gap-1">
              <Button type="button" variant="outline" size="sm" className="h-7 text-[10px]" onClick={() => resizeChart(chartDiameter * 0.9)}>
                Smaller
              </Button>
              <Button type="button" variant="outline" size="sm" className="h-7 text-[10px]" onClick={() => resizeChart(chartDiameter * 1.1)}>
                Larger
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 text-[10px]"
                onClick={() => window.dispatchEvent(new CustomEvent("vidya:fitview", {
                  detail: { nodeIds: [selectedNode.id] },
                }))}
              >
                Fit view
              </Button>
            </div>
            <p className="text-[9px] leading-relaxed text-muted-foreground">
              Radial charts stay square. Use the exact value here or the corner handles on the canvas.
            </p>
            <div className="flex items-center justify-between gap-3 rounded-md border border-border px-2 py-1.5">
              <div>
                <p className="text-[10px] font-medium">Equal outermost segments</p>
                <p className="text-[9px] leading-snug text-muted-foreground">
                  Give every terminal segment the same angle, at any depth. Custom sector areas return when switched off.
                </p>
              </div>
              <Switch
                aria-label="Equal outermost segments"
                checked={chartData.radialEqualOutermostSegments === true}
                onCheckedChange={(checked) => {
                  pushHistory();
                  updateNodeData(selectedNode.id, { radialEqualOutermostSegments: checked });
                }}
              />
            </div>
            <div className="flex items-center justify-between gap-3 rounded-md border border-border px-2 py-1.5">
              <div>
                <p className="text-[10px] font-medium">Smart equal label sizes</p>
                <p className="text-[9px] leading-snug text-muted-foreground">
                  Use one readable size for all terminal labels. Font size is the maximum.
                </p>
              </div>
              <Switch
                aria-label="Smart equal outermost label sizes"
                checked={chartData.radialEqualOutermostLabelSizes === true}
                onCheckedChange={(checked) => {
                  pushHistory();
                  updateNodeData(selectedNode.id, { radialEqualOutermostLabelSizes: checked });
                }}
              />
            </div>
          </Section>

          <Section label="Transform" visible={!embedded || singleNodeTab === "layout"} defaultOpen>
            <div>
              <p className="mb-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Object rotation</p>
              <SliderControl
                value={resolveObjectRotation("sunburst", chartData)}
                min={-180}
                max={180}
                step={1}
                suffix="deg"
                onChangeStart={pushHistory}
                onChangeEnd={() => useCanvasStore.getState().setSaveStatus("unsaved")}
                onChange={(value) => updateNodeData(selectedNode.id, { objectRotation: value })}
              />
            </div>
          </Section>

          <Section label="Typography" visible={!embedded || singleNodeTab === "text"} preserveTextSelection flat={embedded} defaultOpen>
            <div>
              <p className="mb-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Font size</p>
              <SliderControl
                value={typeof chartData.fontSize === "number" ? chartData.fontSize : 18}
                min={8}
                max={72}
                step={1}
                suffix="px"
                onChange={(value) => updateNodeData(selectedNode.id, { fontSize: value })}
              />
            </div>
            <Select
              value={typeof chartData.fontFamily === "string" ? chartData.fontFamily : "__default_font__"}
              onValueChange={(value) => updateNodeData(selectedNode.id, {
                fontFamily: value === "__default_font__" ? undefined : value,
              })}
            >
              <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Default font" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__default_font__">Default font</SelectItem>
                {[...groupFontsByCategory(FONT_OPTIONS).entries()].map(([category, fonts]) => (
                  <div key={category}>
                    <div className="px-2 py-1 text-[10px] font-medium text-muted-foreground">{category}</div>
                    {fonts.map((font) => (
                      <SelectItem key={font.value} value={font.value}>
                        <span style={{ fontFamily: font.value }}>{font.label}</span>
                      </SelectItem>
                    ))}
                  </div>
                ))}
              </SelectContent>
            </Select>
            <div className="grid grid-cols-2 gap-1">
              <Button
                type="button"
                variant={chartData.fontWeight === "bold" ? "default" : "outline"}
                size="sm"
                className="h-7 text-[10px]"
                onClick={() => updateNodeData(selectedNode.id, { fontWeight: chartData.fontWeight === "bold" ? "normal" : "bold" })}
              >
                <Bold className="mr-1 h-3.5 w-3.5" /> Bold
              </Button>
              <Button
                type="button"
                variant={chartData.fontStyle === "italic" ? "default" : "outline"}
                size="sm"
                className="h-7 text-[10px]"
                onClick={() => updateNodeData(selectedNode.id, { fontStyle: chartData.fontStyle === "italic" ? "normal" : "italic" })}
              >
                <Italic className="mr-1 h-3.5 w-3.5" /> Italic
              </Button>
            </div>
            <div>
              <p className="mb-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Text color</p>
              <ColorSwatchPicker
                value={typeof chartData.textColor === "string" ? chartData.textColor : ""}
                onChange={(value) => updateNodeData(selectedNode.id, { textColor: value || undefined })}
                size="sm"
              />
            </div>
          </Section>

          <Section label="Appearance" visible={!embedded || singleNodeTab === "style"} defaultOpen>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <p className="mb-1 text-[9px] uppercase text-muted-foreground">Fill</p>
                <ColorSwatchPicker
                  value={typeof chartData.fillColor === "string" ? chartData.fillColor : ""}
                  onChange={(value) => updateNodeData(selectedNode.id, { fillColor: value || undefined })}
                  onClear={() => updateNodeData(selectedNode.id, { fillColor: "transparent" })}
                  size="sm"
                />
              </div>
              <div>
                <p className="mb-1 text-[9px] uppercase text-muted-foreground">Border</p>
                <ColorSwatchPicker
                  value={typeof chartData.borderColor === "string" ? chartData.borderColor : ""}
                  onChange={(value) => updateNodeData(selectedNode.id, { borderColor: value || undefined })}
                  onClear={() => updateNodeData(selectedNode.id, { borderColor: "transparent" })}
                  size="sm"
                />
              </div>
              <div>
                <p className="mb-1 text-[9px] uppercase text-muted-foreground">Width</p>
                <Input
                  type="number"
                  min={0}
                  max={16}
                  step={0.5}
                  value={typeof chartData.borderWidth === "number" ? chartData.borderWidth : 2}
                  className="h-8 text-xs"
                  onChange={(event) => updateNodeData(selectedNode.id, { borderWidth: Number(event.target.value) })}
                />
              </div>
            </div>
            <p className="text-[9px] leading-relaxed text-muted-foreground">
              These chart-level choices override every sector. Select Sectors to style or rearrange individual sections.
            </p>
          </Section>
        </div>
      </aside>
    );
  }

  if (selectedNode.type === "relationshipDiagram" && (embedded ? (["specific", "style", "layout"].includes(singleNodeTab) || (singleNodeTab === "text" && !selectedTextEditor)) : singleNodeTab !== "text" && singleNodeTab !== "shape")) {
    const diagramSpec = normalizeRelationshipDiagramSpec(d.relationshipDiagramSpec);
    const diagramTitle = diagramSpec.title || "Relationship Diagram";
    const diagramSubtitle = diagramSpec.subtitle;
    const diagramBackground = diagramSpec.background || "transparent";
    const transparentBackground = ["", "transparent", "none", "rgba(0,0,0,0)", "#00000000"]
      .includes(diagramBackground.trim().toLowerCase());
    const frameDimensions = getNodeDimensions(selectedNode);
    const frameWidth = Math.round(frameDimensions.width);
    const frameHeight = Math.round(frameDimensions.height);
    const updateDiagram = (patch: Partial<RelationshipDiagramSpec>) => {
      updateRelationshipDiagramSpec(selectedNode.id, patch);
    };
    const diagramGroups = buildRelationshipGroupsForSpec({
      spec: diagramSpec,
      nodes,
      relationships,
      hierarchy,
    });
    const selectedDiagramItem = relationshipDiagramItemSelection?.diagramNodeId === selectedNode.id
      ? diagramGroups.find((group) => group.itemId === relationshipDiagramItemSelection.itemId)
      : undefined;
    const selectedDiagramItemIndex = selectedDiagramItem
      ? diagramGroups.findIndex((group) => group.itemId === selectedDiagramItem.itemId)
      : -1;
    const legacyAutomaticFlowerLayerCount = Math.ceil(
      diagramGroups.length / diagramSpec.flowerPetalsPerLayer
    );
    const preferredFlowerLayerCount = Math.max(
      0,
      ...Object.values(diagramSpec.itemStyles ?? {}).map((style) => style.flowerLayer ?? 0)
    );
    const flowerLayerCount = Math.min(
      MAX_FLOWER_LAYERS,
      Math.max(
        diagramSpec.flowerLayerCount > 0
          ? diagramSpec.flowerLayerCount
          : legacyAutomaticFlowerLayerCount,
        preferredFlowerLayerCount
      )
    );
    const updateItemStyle = (itemId: string, patch: Partial<RelationshipDiagramItemStyle>) => {
      const current = diagramSpec.itemStyles?.[itemId] ?? {};
      const nextItem = { ...current, ...patch };
      const nextStyles = { ...(diagramSpec.itemStyles ?? {}) };
      if (Object.values(nextItem).every((value) => value === undefined)) delete nextStyles[itemId];
      else nextStyles[itemId] = nextItem;
      updateDiagram({ itemStyles: nextStyles });
    };
    const moveDiagramItem = (index: number, direction: -1 | 1) => {
      const nextIndex = index + direction;
      if (nextIndex < 0 || nextIndex >= diagramGroups.length) return;
      const order = diagramGroups.map((group) => group.itemId);
      [order[index], order[nextIndex]] = [order[nextIndex], order[index]];
      updateDiagram({ itemOrder: order, sortSources: "natural" });
    };
    return (
      <aside className="vidya-float-panel canvas-inspector-panel flex w-72 max-w-[calc(100vw-1rem)] flex-col">
        {!embedded && <InspectorTabs value={singleNodeTab} onChange={setSingleNodeTab} type={selectedNode.type} />}
        <div hidden={embedded} className="flex items-center justify-between border-b px-3 py-2.5">
          <div className="min-w-0">
            <h3 className="truncate text-sm font-semibold text-foreground">Relationship diagram</h3>
            <p className="truncate text-[10px] capitalize text-muted-foreground">
              {String(diagramSpec.layout ?? "arc-fan").replace(/-/g, " ")}
            </p>
          </div>
          <div className="flex gap-1">
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              title={d.locked ? "Unlock" : "Lock"}
              onClick={() => setNodeLocked(selectedNode.id, d.locked !== true)}
            >
              {d.locked ? <Unlock className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              title="Duplicate with style and content"
              onClick={() => duplicateSelected()}
            >
              <Copy className="h-3.5 w-3.5" />
            </Button>
            <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive hover:bg-destructive/10" title="Delete" onClick={() => deleteSelected()}>
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
        <div className="flex-1 divide-y overflow-y-auto">
          <div hidden={embedded && singleNodeTab !== "specific"} className="space-y-2 p-3">
            <p className="text-[10px] leading-relaxed text-muted-foreground">
              This live relationship view can be moved, resized, styled, and exported like any other canvas object.
            </p>
            <Button
              type="button"
              className="h-8 w-full justify-start gap-2 text-xs"
              onClick={() => openRelationshipDiagram({ mode: "edit", diagramNodeId: selectedNode.id })}
            >
              <Share2 className="h-3.5 w-3.5" />
              Change layout and options
            </Button>
            <div className="grid grid-cols-2 gap-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 gap-1 px-2 text-[10px]"
                onClick={() => window.dispatchEvent(new CustomEvent(
                  "vidya:fit-relationship-diagram",
                  { detail: { nodeId: selectedNode.id } }
                ))}
              >
                <Maximize2 className="h-3.5 w-3.5" /> Fit
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 gap-1 px-2 text-[10px]"
                onClick={() => openBoardExport({
                  scope: "node",
                  nodeIds: [selectedNode.id],
                  format: "png",
                  title: diagramTitle,
                })}
              >
                <FileImage className="h-3.5 w-3.5" /> PNG
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 gap-1 px-2 text-[10px]"
                onClick={() => openBoardExport({
                  scope: "node",
                  nodeIds: [selectedNode.id],
                  format: "svg",
                  title: diagramTitle,
                })}
              >
                <FileType2 className="h-3.5 w-3.5" /> SVG
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 gap-1 px-2 text-[10px]"
                onClick={() => openBoardExport({
                  scope: "node",
                  nodeIds: [selectedNode.id],
                  format: "pdf",
                  title: diagramTitle,
                })}
              >
                <FileText className="h-3.5 w-3.5" /> PDF
              </Button>
            </div>
          </div>

          {selectedDiagramItem && (
            <Section label="Selected relationship item" visible={!embedded || singleNodeTab === "specific"} defaultOpen>
              <div className="flex items-center gap-2 rounded-lg border border-primary/35 bg-primary/5 p-2">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-semibold text-foreground">
                    {selectedDiagramItem.itemLabel ?? selectedDiagramItem.sourceLabel}
                  </span>
                  <span className="block text-[9px] text-muted-foreground">
                    Item {selectedDiagramItemIndex + 1} of {diagramGroups.length}
                  </span>
                </span>
                <RelationshipDiagramItemMediaMenu
                  diagramNodeId={selectedNode.id}
                  itemId={selectedDiagramItem.itemId}
                  itemLabel={selectedDiagramItem.itemLabel ?? selectedDiagramItem.sourceLabel}
                />
              </div>
              {(() => {
                const style = relationshipDiagramItemStyle(selectedDiagramItem, diagramSpec);
                const sourceColor = hexInputColor(
                  relationshipDiagramItemColor(selectedDiagramItem, selectedDiagramItemIndex, diagramSpec),
                  "#6366f1"
                );
                return (
                  <>
                    <div className="grid grid-cols-3 gap-1.5">
                      <label className="space-y-1 text-[9px] uppercase tracking-wider text-muted-foreground">
                        Fill
                        <ClearableColorInput
                          aria-label="Selected relationship item fill color"
                          value={sourceColor}
                          inputClassName="h-7 w-full rounded border border-border bg-background"
                          onColorChange={(color) => updateItemStyle(selectedDiagramItem.itemId, { fillColor: color })}
                          onClear={() => updateItemStyle(selectedDiagramItem.itemId, { fillColor: "transparent" })}
                        />
                      </label>
                      <label className="space-y-1 text-[9px] uppercase tracking-wider text-muted-foreground">
                        Border
                        <ClearableColorInput
                          aria-label="Selected relationship item border color"
                          value={hexInputColor(style.borderColor ?? diagramSpec.borderColor, sourceColor)}
                          inputClassName="h-7 w-full rounded border border-border bg-background"
                          onColorChange={(color) => updateItemStyle(selectedDiagramItem.itemId, { borderColor: color })}
                          onClear={() => updateItemStyle(selectedDiagramItem.itemId, { borderColor: "transparent" })}
                        />
                      </label>
                      <label className="space-y-1 text-[9px] uppercase tracking-wider text-muted-foreground">
                        Text
                        <ClearableColorInput
                          aria-label="Selected relationship item text color"
                          value={hexInputColor(style.textColor ?? diagramSpec.textColor, "#0f172a")}
                          inputClassName="h-7 w-full rounded border border-border bg-background"
                          onColorChange={(color) => updateItemStyle(selectedDiagramItem.itemId, { textColor: color })}
                          onClear={() => updateItemStyle(selectedDiagramItem.itemId, { textColor: undefined })}
                        />
                      </label>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="space-y-1 text-[9px] uppercase tracking-wider text-muted-foreground">
                        Font size
                        <Input
                          type="number"
                          min={8}
                          max={72}
                          value={style.fontSize ?? diagramSpec.textSize}
                          className="h-7 text-xs"
                          onChange={(event) => updateItemStyle(selectedDiagramItem.itemId, { fontSize: Number(event.target.value) })}
                        />
                      </label>
                      <label className="space-y-1 text-[9px] uppercase tracking-wider text-muted-foreground">
                        Rotation
                        <Input
                          type="number"
                          min={-180}
                          max={180}
                          value={style.rotation ?? 0}
                          className="h-7 text-xs"
                          onChange={(event) => updateItemStyle(selectedDiagramItem.itemId, { rotation: Number(event.target.value) })}
                        />
                      </label>
                    </div>
                  </>
                );
              })()}
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 w-full text-[10px]"
                onClick={() => setRelationshipDiagramItemSelection(null)}
              >
                Select whole diagram
              </Button>
            </Section>
          )}

          <Section label="Size" visible={!embedded || singleNodeTab === "specific"} defaultOpen>
            <div className="grid grid-cols-2 gap-2">
              <label htmlFor={`relationship-width-${selectedNode.id}`} className="space-y-1">
                <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Width</span>
                <Input
                  key={`${selectedNode.id}-relationship-width-${frameWidth}`}
                  id={`relationship-width-${selectedNode.id}`}
                  name="relationship-width"
                  type="number"
                  min={420}
                  max={4096}
                  step={10}
                  defaultValue={frameWidth}
                  className="h-8 text-xs"
                  onBlur={(event) => {
                    const width = Number(event.currentTarget.value);
                    if (Number.isFinite(width) && Math.abs(width - frameWidth) >= 1) {
                      setNodeSize(selectedNode.id, { width, height: frameHeight });
                    }
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") event.currentTarget.blur();
                  }}
                />
              </label>
              <label htmlFor={`relationship-height-${selectedNode.id}`} className="space-y-1">
                <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Height</span>
                <Input
                  key={`${selectedNode.id}-relationship-height-${frameHeight}`}
                  id={`relationship-height-${selectedNode.id}`}
                  name="relationship-height"
                  type="number"
                  min={360}
                  max={4096}
                  step={10}
                  defaultValue={frameHeight}
                  className="h-8 text-xs"
                  onBlur={(event) => {
                    const height = Number(event.currentTarget.value);
                    if (Number.isFinite(height) && Math.abs(height - frameHeight) >= 1) {
                      setNodeSize(selectedNode.id, { width: frameWidth, height });
                    }
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") event.currentTarget.blur();
                  }}
                />
              </label>
            </div>
            <p className="text-[9px] leading-relaxed text-muted-foreground">
              Drag a corner or edge handle on the canvas, or enter the exact frame size here.
            </p>
          </Section>

          <Section label="Transform" visible={!embedded || singleNodeTab === "layout"} defaultOpen>
            <div>
              <p className="mb-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Object rotation</p>
              <SliderControl
                value={resolveObjectRotation("relationshipDiagram", d)}
                min={-180}
                max={180}
                step={1}
                suffix="deg"
                onChangeStart={pushHistory}
                onChangeEnd={() => useCanvasStore.getState().setSaveStatus("unsaved")}
                onChange={(value) => updateNodeData(selectedNode.id, { objectRotation: value })}
              />
            </div>
          </Section>

          {diagramSpec.layout === "flower" && (
            <Section label="Flower layout" visible={!embedded || singleNodeTab === "specific"} defaultOpen>
              <div>
                <p className="mb-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                  Layer count
                </p>
                <Select
                  value={String(Math.max(1, flowerLayerCount))}
                  onValueChange={(value) => updateDiagram({ flowerLayerCount: Number(value) })}
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Array.from({ length: MAX_FLOWER_LAYERS }, (_, index) => {
                      const layer = index + 1;
                      return (
                        <SelectItem key={layer} value={String(layer)}>
                          {layer} {layer === 1 ? "layer" : "layers"}
                        </SelectItem>
                      );
                    })}
                  </SelectContent>
                </Select>
              </div>
              <p className="text-[9px] leading-relaxed text-muted-foreground">
                Relationships are balanced into equal petal slots. Blank petals complete the outer layer when needed.
              </p>
            </Section>
          )}

          <Section label="Text" visible={!embedded || singleNodeTab === "text"} preserveTextSelection flat={embedded} defaultOpen>
            <div>
              <Label htmlFor="relationship-diagram-inspector-title" className="text-xs">Title</Label>
              <Input
                id="relationship-diagram-inspector-title"
                value={diagramTitle}
                onChange={(event) => updateDiagram({ title: event.target.value })}
                className="mt-1 h-8 text-xs"
              />
            </div>
            <div>
              <Label htmlFor="relationship-diagram-inspector-subtitle" className="text-xs">Subtitle</Label>
              <Input
                id="relationship-diagram-inspector-subtitle"
                value={diagramSubtitle}
                onChange={(event) => updateDiagram({ subtitle: event.target.value })}
                className="mt-1 h-8 text-xs"
              />
            </div>
            <div>
              <p className="mb-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Text size</p>
              <SliderControl
                value={diagramSpec.textSize}
                min={8}
                max={72}
                step={1}
                suffix="px"
                onChange={(value) => updateDiagram({ textSize: value })}
              />
              {diagramSpec.maximizeLabelText && (
                <p className="mt-1 text-[9px] leading-relaxed text-muted-foreground">
                  Used as the preferred size; Auto-fit may grow or shrink labels to fit their safe region.
                </p>
              )}
            </div>
            <div className="flex items-center justify-between gap-3">
              <div>
                <Label className="text-xs">Auto-fit text</Label>
                <p className="text-[9px] leading-relaxed text-muted-foreground">
                  Lets labels grow or shrink to fit every relationship layout.
                </p>
              </div>
              <Switch
                checked={diagramSpec.maximizeLabelText}
                onCheckedChange={(value) => updateDiagram({ maximizeLabelText: value })}
              />
            </div>
            <Select
              value={diagramSpec.fontFamily ?? "__default_font__"}
              onValueChange={(value) => updateDiagram({
                fontFamily: value === "__default_font__" ? undefined : value,
              })}
            >
              <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Default font" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__default_font__">Default font</SelectItem>
                {[...groupFontsByCategory(FONT_OPTIONS).entries()].map(([category, fonts]) => (
                  <div key={category}>
                    <div className="px-2 py-1 text-[10px] font-medium text-muted-foreground">{category}</div>
                    {fonts.map((font) => (
                      <SelectItem key={font.value} value={font.value}>
                        <span style={{ fontFamily: font.value }}>{font.label}</span>
                      </SelectItem>
                    ))}
                  </div>
                ))}
              </SelectContent>
            </Select>
            <div className="grid grid-cols-2 gap-1">
              <Button
                type="button"
                variant={diagramSpec.fontWeight === "bold" ? "default" : "outline"}
                size="sm"
                className="h-7 text-[10px]"
                onClick={() => updateDiagram({ fontWeight: diagramSpec.fontWeight === "bold" ? "normal" : "bold" })}
              >
                <Bold className="mr-1 h-3.5 w-3.5" /> Bold
              </Button>
              <Button
                type="button"
                variant={diagramSpec.fontStyle === "italic" ? "default" : "outline"}
                size="sm"
                className="h-7 text-[10px]"
                onClick={() => updateDiagram({ fontStyle: diagramSpec.fontStyle === "italic" ? "normal" : "italic" })}
              >
                <Italic className="mr-1 h-3.5 w-3.5" /> Italic
              </Button>
            </div>
            <div>
              <p className="mb-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Text color</p>
              <ColorSwatchPicker
                value={diagramSpec.textColor ?? ""}
                onChange={(value) => updateDiagram({ textColor: value || undefined })}
                size="sm"
              />
            </div>
            <div className="flex items-center justify-between gap-3">
              <Label className="text-xs">Show counts</Label>
              <Switch
                checked={diagramSpec.showCounts !== false}
                onCheckedChange={(value) => updateDiagram({ showCounts: value })}
              />
            </div>
            <div className="flex items-center justify-between gap-3">
              <Label className="text-xs">Show markers</Label>
              <Switch
                checked={diagramSpec.showIcons !== false}
                onCheckedChange={(value) => updateDiagram({ showIcons: value })}
              />
            </div>
          </Section>

          <Section label="Appearance" visible={!embedded || singleNodeTab === "style"} defaultOpen>
            <div>
              <p className="mb-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Palette</p>
              <Select
                value={typeof diagramSpec.palette === "string" ? diagramSpec.palette : "calm"}
                onValueChange={(value) => updateDiagram({ palette: value as RelationshipDiagramPalette })}
              >
                <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="source">Source colors</SelectItem>
                  <SelectItem value="calm">Calm (recommended)</SelectItem>
                  <SelectItem value="spectrum">Spectrum</SelectItem>
                  <SelectItem value="warm">Warm</SelectItem>
                  <SelectItem value="cool">Cool</SelectItem>
                  <SelectItem value="pastel">Pastel</SelectItem>
                  <SelectItem value="monochrome">Monochrome</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <p className="mb-1 text-[9px] uppercase tracking-wider text-muted-foreground">Border</p>
                <ColorSwatchPicker
                  value={diagramSpec.borderColor ?? ""}
                  onChange={(value) => updateDiagram({ borderColor: value || undefined })}
                  onClear={() => updateDiagram({ borderColor: "transparent" })}
                  size="sm"
                />
              </div>
              <div>
                <p className="mb-1 text-[9px] uppercase tracking-wider text-muted-foreground">Border width</p>
                <Input
                  type="number"
                  min={0}
                  max={16}
                  step={0.5}
                  value={diagramSpec.borderWidth ?? 2}
                  className="h-8 text-xs"
                  onChange={(event) => updateDiagram({ borderWidth: Number(event.target.value) })}
                />
              </div>
            </div>
            {["flower", "arc-fan", "radial-hub"].includes(diagramSpec.layout) && (
              <div className="space-y-2 rounded-lg border border-border p-2">
                <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                  Center
                </p>
                <div className="grid grid-cols-3 gap-1.5">
                  <label className="space-y-1 text-[9px] uppercase tracking-wider text-muted-foreground">
                    Fill
                    <ClearableColorInput
                      aria-label="Relationship diagram center fill color"
                      value={hexInputColor(diagramSpec.centerFillColor, "#0f172a")}
                      inputClassName="h-7 w-full rounded border border-border bg-background"
                      onColorChange={(color) => updateDiagram({ centerFillColor: color })}
                      onClear={() => updateDiagram({ centerFillColor: "transparent" })}
                    />
                  </label>
                  <label className="space-y-1 text-[9px] uppercase tracking-wider text-muted-foreground">
                    Border
                    <ClearableColorInput
                      aria-label="Relationship diagram center border color"
                      value={hexInputColor(diagramSpec.centerBorderColor, "#ffffff")}
                      inputClassName="h-7 w-full rounded border border-border bg-background"
                      onColorChange={(color) => updateDiagram({ centerBorderColor: color })}
                      onClear={() => updateDiagram({ centerBorderColor: "transparent" })}
                    />
                  </label>
                  <label className="space-y-1 text-[9px] uppercase tracking-wider text-muted-foreground">
                    Text
                    <ClearableColorInput
                      aria-label="Relationship diagram center text color"
                      value={hexInputColor(diagramSpec.centerTextColor, "#ffffff")}
                      inputClassName="h-7 w-full rounded border border-border bg-background"
                      onColorChange={(color) => updateDiagram({ centerTextColor: color })}
                      onClear={() => updateDiagram({ centerTextColor: undefined })}
                    />
                  </label>
                </div>
                <label className="space-y-1 text-[9px] uppercase tracking-wider text-muted-foreground">
                  Center border width
                  <Input
                    type="number"
                    min={0}
                    max={16}
                    step={0.5}
                    value={diagramSpec.centerBorderWidth ?? 4}
                    className="h-7 text-xs"
                    onChange={(event) => updateDiagram({ centerBorderWidth: Number(event.target.value) })}
                  />
                </label>
              </div>
            )}
            <div>
              <p className="mb-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Item opacity</p>
              <SliderControl
                value={Math.round((diagramSpec.fillOpacity ?? 1) * 100)}
                min={10}
                max={100}
                step={5}
                suffix="%"
                onChange={(value) => updateDiagram({ fillOpacity: value / 100 })}
              />
            </div>
            <div className="flex items-center justify-between gap-3">
              <div>
                <Label className="text-xs">Transparent background</Label>
                <p className="text-[9px] text-muted-foreground">Show the board behind the diagram.</p>
              </div>
              <Switch
                checked={transparentBackground}
                onCheckedChange={(checked) => updateDiagram({
                  background: checked ? "transparent" : "#ffffff",
                })}
              />
            </div>
            {!transparentBackground && (
              <div className="flex gap-2">
                <ClearableColorInput
                  aria-label="Relationship diagram background color"
                  value={/^#[0-9a-f]{6}$/i.test(diagramBackground) ? diagramBackground : "#ffffff"}
                  onColorChange={(color) => updateDiagram({ background: color })}
                  onClear={() => updateDiagram({ background: "transparent" })}
                  inputClassName="h-8 w-10 rounded border border-border bg-background p-1"
                />
                <Input
                  value={diagramBackground}
                  onChange={(event) => updateDiagram({ background: event.target.value })}
                  className="h-8 text-xs"
                  aria-label="Relationship diagram background"
                />
              </div>
            )}
          </Section>

          <Section label={`Arrange items (${diagramGroups.length})`} visible={!embedded || singleNodeTab === "specific"} defaultOpen>
            <p className="text-[9px] leading-relaxed text-muted-foreground">
              The order and overrides below follow each item across flower, cards, matrix, hub, and fan layouts.
            </p>
            <div className="space-y-2">
              {diagramGroups.map((group, index) => {
                const style = relationshipDiagramItemStyle(group, diagramSpec);
                const sourceColor = hexInputColor(
                  relationshipDiagramItemColor(group, index, diagramSpec),
                  "#6366f1"
                );
                return (
                  <div
                    key={group.itemId}
                    data-relationship-diagram-inspector-item={group.itemId}
                    className={cn(
                      "space-y-2 rounded-lg border p-2",
                      selectedDiagramItem?.itemId === group.itemId
                        ? "border-primary bg-primary/5 ring-1 ring-primary/25"
                        : "border-border"
                    )}
                  >
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        className="min-w-0 flex-1 truncate text-left text-[10px] font-medium hover:text-primary"
                        title={`Select ${group.itemLabel ?? group.sourceLabel}`}
                        onClick={() => setRelationshipDiagramItemSelection({
                          diagramNodeId: selectedNode.id,
                          itemId: group.itemId,
                        })}
                      >
                        {index + 1}. {group.itemLabel ?? group.sourceLabel}
                      </button>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="h-7 w-7"
                        title="Move earlier"
                        disabled={index === 0}
                        onClick={() => moveDiagramItem(index, -1)}
                      >
                        <ArrowLeft className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="h-7 w-7"
                        title="Move later"
                        disabled={index === diagramGroups.length - 1}
                        onClick={() => moveDiagramItem(index, 1)}
                      >
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      <label className="space-y-1 text-[9px] uppercase tracking-wider text-muted-foreground">
                        Fill
                        <ClearableColorInput
                          aria-label={`Relationship item ${group.itemLabel ?? group.sourceLabel} fill color`}
                          value={sourceColor}
                          inputClassName="h-7 w-full rounded border border-border bg-background"
                          onColorChange={(color) => updateItemStyle(group.itemId, { fillColor: color })}
                          onClear={() => updateItemStyle(group.itemId, { fillColor: "transparent" })}
                        />
                      </label>
                      <label className="space-y-1 text-[9px] uppercase tracking-wider text-muted-foreground">
                        Border
                        <ClearableColorInput
                          aria-label={`Relationship item ${group.itemLabel ?? group.sourceLabel} border color`}
                          value={hexInputColor(style.borderColor ?? diagramSpec.borderColor, sourceColor)}
                          inputClassName="h-7 w-full rounded border border-border bg-background"
                          onColorChange={(color) => updateItemStyle(group.itemId, { borderColor: color })}
                          onClear={() => updateItemStyle(group.itemId, { borderColor: "transparent" })}
                        />
                      </label>
                      <label className="space-y-1 text-[9px] uppercase tracking-wider text-muted-foreground">
                        Text
                        <ClearableColorInput
                          aria-label={`Relationship item ${group.itemLabel ?? group.sourceLabel} text color`}
                          value={hexInputColor(style.textColor ?? diagramSpec.textColor, "#0f172a")}
                          inputClassName="h-7 w-full rounded border border-border bg-background"
                          onColorChange={(color) => updateItemStyle(group.itemId, { textColor: color })}
                          onClear={() => updateItemStyle(group.itemId, { textColor: undefined })}
                        />
                      </label>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="space-y-1 text-[9px] uppercase tracking-wider text-muted-foreground">
                        Font size
                        <Input
                          type="number"
                          min={8}
                          max={72}
                          value={style.fontSize ?? diagramSpec.textSize}
                          className="h-7 text-xs"
                          onChange={(event) => updateItemStyle(group.itemId, { fontSize: Number(event.target.value) })}
                        />
                      </label>
                      <label className="space-y-1 text-[9px] uppercase tracking-wider text-muted-foreground">
                        Rotation
                        <Input
                          type="number"
                          min={-180}
                          max={180}
                          value={style.rotation ?? 0}
                          className="h-7 text-xs"
                          onChange={(event) => updateItemStyle(group.itemId, { rotation: Number(event.target.value) })}
                        />
                      </label>
                    </div>
                    {diagramSpec.layout === "flower" && (
                      <div className="space-y-1">
                        <p className="text-[9px] uppercase tracking-wider text-muted-foreground">
                          Preferred flower layer
                        </p>
                        <Select
                          value={style.flowerLayer ? String(style.flowerLayer) : "0"}
                          onValueChange={(value) => updateItemStyle(group.itemId, {
                            flowerLayer: value === "0" ? undefined : Number(value),
                          })}
                        >
                          <SelectTrigger className="h-7 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="0">Auto</SelectItem>
                            {Array.from({ length: MAX_FLOWER_LAYERS }, (_, layerIndex) => {
                              const layer = layerIndex + 1;
                              return (
                                <SelectItem key={layer} value={String(layer)}>
                                  Layer {layer}
                                </SelectItem>
                              );
                            })}
                          </SelectContent>
                        </Select>
                        <p className="text-[9px] leading-relaxed text-muted-foreground">
                          Auto follows the item order. A chosen layer can expand the flower when needed.
                        </p>
                      </div>
                    )}
                    <button
                      type="button"
                      className="text-[9px] text-muted-foreground hover:text-foreground hover:underline"
                      onClick={() => updateItemStyle(group.itemId, {
                        fillColor: undefined,
                        borderColor: undefined,
                        textColor: undefined,
                        fontSize: undefined,
                        rotation: undefined,
                        flowerLayer: undefined,
                      })}
                    >
                      Reset item styling
                    </button>
                  </div>
                );
              })}
            </div>
          </Section>
        </div>
      </aside>
    );
  }

  const nodeType      = selectedNode.type ?? "";
  const capabilities = objectCapabilities(nodeType);
  const isTextNode    = ["mindmap", "sticky", "text"].includes(nodeType);
  const isShapeNode   = nodeType === "shape";
  const isEditableFrame = nodeType === "frame" && typeof d.matrixFrameFor !== "string";
  const isAttachedExternalNote = nodeType === "text"
    && d.externalNote === true
    && typeof d.noteForNodeId === "string";
  const canChooseShapeType = isShapeNode || matrixRootNode !== null;
  const isContentNode = isTextNode || isShapeNode;
  const isSanskrit    = ["sanskrit", "shloka", "grammar"].includes(nodeType);
  const currentNodeSize = getNodeDimensions(selectedNode);
  const shapeTextPadding = resolveShapeTextPadding(d.textPadding, currentNodeSize);
  const shapeTextPaddingMax = Math.floor(maximumShapeTextPadding(currentNodeSize));
  const autoSizeMode = resolveAutoSizeMode(d);

  const borderWidth   = typeof d.borderWidth   === "number" ? d.borderWidth   : 2;
  const effectiveBorderWidth = resolveBorderWidth(d);
  const effectiveBorderStyle = resolveBorderStyle(d);
  const hasAutomaticBorder = !!d.layoutVisualStyle
    && typeof (d.layoutVisualStyle as Record<string, unknown>).borderColor === "string";
  const usesAutomaticBorder = hasAutomaticBorder && d.layoutAutoBorder !== false;
  const borderRadius  = cornerRadiusPercentForNode(selectedNode);
  // Corner-radius only makes sense for rectangular-ish shapes.
  const shapeType     = (d.shapeType as string) ?? "";
  const supportsIndividualDimensions = objectCapabilities(nodeType).dimensions
    && !isRadialLayoutSector;
  const individualWidth = matrixRootNode ? selectedMatrixWidth : currentNodeSize.width;
  const individualHeight = matrixRootNode ? selectedMatrixHeight : currentNodeSize.height;
  const commitIndividualDimension = (
    axis: "width" | "height",
    value: number | undefined
  ) => {
    if (matrixRootNode) {
      commitSelectedMatrixCellSize(axis, value);
      return;
    }
    if (value === undefined) return;
    if (selectedNode.type === "table" && axis === "height") updateNodeData(selectedNode.id, { tableMinHeight: value });
    const fixedAspect = hasFixedAspectRatio(selectedNode);
    setNodeSize(selectedNode.id, axis === "width"
      ? {
          width: value,
          height: fixedAspect ? value : currentNodeSize.height,
        }
      : {
          width: fixedAspect ? value : currentNodeSize.width,
          height: value,
        });
  };
  const textFrameStyle = normalizeTextFrameStyle(d.textFrameStyle);
  const textCalloutDirection = normalizeTextCalloutDirection(d.textCalloutDirection);
  const textCalloutAnchor = normalizeTextCalloutAnchor(d.textCalloutAnchor);
  const textCalloutOwnerAnchor = normalizeTextCalloutOwnerAnchor(d.textCalloutOwnerAnchor);
  const supportsTextFrame = nodeType === "text" && d.matrixCell !== true;
  const hasFramedTextObject = supportsTextFrame && textFrameStyle !== "plain";
  const supportsRadius = (isTextNode && !hasFramedTextObject)
    || (isShapeNode && ["rounded", "rectangle"].includes(shapeType));
  const borderLayers  = (d.borderLayers as BorderLayer[]) ?? [];
  const fillRegions   = (d.internalFillRegions as InternalFillRegion[]) ?? [];
  const concentricLayers = (d.concentricLayers as ConcentricShapeLayer[]) ?? [];
  const radialChart = d.radialChart as RadialChartData | undefined;
  const activeRadialChart = normalizeRadialChart(radialChart, (d.text as string | undefined) ?? "");
  const isDrawing     = drawingModeNodeId === selectedNode.id;
  const fontGroups    = groupFontsByCategory(FONT_OPTIONS);
  const activeTextAlign = selectedTextRange?.textAlign ?? d.textAlign;
  const activeFontSize = selectedTextRange?.fontSize
    ?? ((selectionNodeTextStyleValue(selectedNode, "fontSize") as number) || (isEditableFrame ? 12 : 14));
  const activeFontFamily = selectedTextRange?.fontFamily ?? ((selectionNodeTextStyleValue(selectedNode, "fontFamily") as string) || "");
  const activeTextColor = selectedTextRange?.textColor
    ?? (selectionNodeTextStyleValue(selectedNode, "textColor") as string | undefined)
    ?? "";
  const activeHighlightColor = selectedTextRange?.highlightColor ?? ((d.textHighlightColor as string) || "");
  const activeFrameLabelFill = isEditableFrame
    ? activeHighlightColor || (typeof d.color === "string" ? d.color : "#6366f1")
    : "";
  const setRadialChart = (chart: RadialChartData) => setField("radialChart", chart);
  const enableRadialChart = (chart: RadialChartData) => {
    setRadialChart({ ...chart, enabled: true });
    resizeNodeToFitBounds(selectedNode.id, {
      width: RADIAL_CHART_MIN_SIZE,
      height: RADIAL_CHART_MIN_SIZE,
    });
  };
  const updateRadialRing = (ringIndex: number, patch: Partial<RadialChartRing>) => {
    const rings = activeRadialChart.rings ?? [];
    const nextRings = rings.map((ring, idx) => {
      if (idx !== ringIndex) return ring;
      const nextCount = patch.segmentCount ?? ring.segmentCount;
      const nextRing = { ...ring, ...patch, segmentCount: nextCount };
      return { ...nextRing, segments: normalizeRadialSegments(nextRing, nextCount) };
    });
    setRadialChart({ ...activeRadialChart, rings: nextRings, enabled: true });
  };
  const updateRadialSegment = (ringIndex: number, segmentIndex: number, patch: Partial<RadialChartSegment>) => {
    const rings = activeRadialChart.rings ?? [];
    const nextRings = rings.map((ring, idx) => {
      if (idx !== ringIndex) return ring;
      const segments = normalizeRadialSegments(ring).map((segment, sIdx) =>
        sIdx === segmentIndex ? { ...segment, ...patch } : segment
      );
      return { ...ring, segments };
    });
    setRadialChart({ ...activeRadialChart, rings: nextRings, enabled: true });
  };
  const updateRadialChildCount = (ringIndex: number, segmentIndex: number, value: number) => {
    const rings = [...(activeRadialChart.rings ?? [])];
    const ring = rings[ringIndex];
    const nextRing = rings[ringIndex + 1];
    if (!ring || !nextRing) return;

    const segments = normalizeRadialSegments(ring).map((segment, index) => {
      if (index !== segmentIndex) return segment;
      const childCount = Math.max(0, Math.min(360, Math.round(value)));
      return childCount === 0
        ? { ...segment, childCount: 0, mergedChildCount: radialSegmentAllocationCount(segment) }
        : { ...segment, childCount, mergedChildCount: undefined };
    });
    const childTotal = segments.reduce((sum, segment) => sum + radialSegmentAllocationCount(segment), 0);
    rings[ringIndex] = { ...ring, segments };
    rings[ringIndex + 1] = {
      ...nextRing,
      segmentCount: childTotal,
      segments: normalizeRadialSegments(nextRing, childTotal),
    };
    for (let parentIndex = ringIndex + 1; parentIndex < rings.length - 1; parentIndex += 1) {
      const parent = rings[parentIndex];
      const child = rings[parentIndex + 1];
      const parentSegments = normalizeRadialSegments(parent);
      if (!parentSegments.some((segment) => segment.childCount != null)) break;
      const descendantTotal = parentSegments.reduce(
        (sum, segment) => sum + radialSegmentAllocationCount(segment),
        0
      );
      rings[parentIndex + 1] = {
        ...child,
        segmentCount: descendantTotal,
        segments: normalizeRadialSegments(child, descendantTotal),
      };
    }
    setRadialChart({ ...activeRadialChart, rings, enabled: true });
  };

  return (
    <aside className="vidya-float-panel canvas-inspector-panel flex w-72 max-w-[calc(100vw-1rem)] flex-col">
      {/* ── Header ── */}
      <div hidden={embedded} className="flex items-center justify-between border-b px-3 py-2.5">
        <div>
          <h3 className="text-sm font-semibold capitalize">{isRadialLayoutSector ? "Radial sector" : nodeType}</h3>
          <p className="text-[10px] text-muted-foreground">{selectedNode.id.slice(0, 8)}…</p>
        </div>
        <div className="flex gap-1">
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            title={d.locked ? "Unlock element" : "Lock element"}
            aria-label={d.locked ? "Unlock element" : "Lock element"}
            aria-pressed={d.locked === true}
            onClick={() => setField("locked", !d.locked)}>
            {d.locked ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
          </Button>
          <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive hover:bg-destructive/10" onClick={() => deleteSelected()}>
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {!embedded && <InspectorTabs value={singleNodeTab} onChange={setSingleNodeTab} type={selectedNode.type} hideSize={isRadialLayoutSector} />}

      <div hidden={embedded} className="grid grid-cols-3 gap-1 border-b bg-muted/25 p-2">
        <Button
          variant="outline"
          size="sm"
          className="h-7 min-w-0 gap-1 px-1 text-[10px]"
          onClick={() => createChildNode(selectedNode.id)}
        >
          <Plus className="h-3 w-3" /> Child
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="h-7 min-w-0 gap-1 px-1 text-[10px]"
          disabled={!parentNode}
          onClick={() => createSiblingNode(selectedNode.id)}
        >
          <Rows3 className="h-3 w-3" /> Sibling
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="h-7 min-w-0 gap-1 px-1 text-[10px]"
          title="Copy with style and content"
          onClick={() => {
            useCanvasStore.getState().copySelected();
            toast.success("Object copied. Select a destination and open Copy and paste objects.");
          }}
        >
          <Copy className="h-3 w-3" /> Copy
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="h-7 min-w-0 gap-1 px-1 text-[10px] text-destructive hover:text-destructive"
          title="Clear content"
          onClick={clearSelectedContent}
        >
          <Eraser className="h-3 w-3" /> Clear
        </Button>
        <Button
          variant="outline"
          size="sm"
          className={cn(
            "h-7 min-w-0 gap-1 px-1 text-[10px]",
            !isRadialLayoutSector && "col-span-2",
          )}
          onClick={() => {
            selectNodesById([selectedNode.id]);
            setSingleNodeTab("layout");
            setLayoutPanelOpen(true);
          }}
        >
          Layout settings
        </Button>
        {isRadialLayoutSector && radialChartNode && (
          <Button
            variant="default"
            size="sm"
            className="h-7 min-w-0 gap-1 px-1 text-[10px]"
            title="Select and resize the whole radial chart"
            onClick={() => selectNodesById([radialChartNode.id])}
          >
            <Maximize2 className="h-3 w-3" /> Chart
          </Button>
        )}
      </div>

      {embedded && singleNodeTab === "specific" && isRadialLayoutSector && radialChartNode && (
        <div className="border-b p-3"><Button size="sm" variant="outline" onClick={() => selectNodesById([radialChartNode.id])}>
          <Maximize2 className="mr-1 h-3.5 w-3.5" />Select whole radial chart
        </Button></div>
      )}

      {isRadialLayoutSector && selectedRelationshipSourceIds.length > 0 && (
        <div className="border-b bg-muted/25 p-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 w-full justify-start gap-2 text-xs"
            onClick={() => openRelationshipDiagram({
              mode: "create",
              sourceNodeIds: selectedRelationshipSourceIds,
              ...(radialRootId ? { chartRootNodeId: radialRootId } : {}),
            })}
          >
            <Share2 className="h-3.5 w-3.5" />
            Generate relationship diagram
          </Button>
        </div>
      )}

      <div className="flex-1 divide-y overflow-y-auto">

        {isEditableFrame && (
          <Section label="Label fill" visible={singleNodeTab === "style"} defaultOpen>
            <ColorSwatchPicker
              value={activeFrameLabelFill}
              extra={settings.customHighlightColors}
              onCustomColor={(color) => setSettings({
                customHighlightColors: rememberCustomColor(settings.customHighlightColors, color),
              })}
              onChange={(value) => setField("textHighlightColor", value || undefined)}
              onClear={() => setField("textHighlightColor", undefined)}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 w-full text-[10px]"
              disabled={!activeHighlightColor}
              onClick={() => setField("textHighlightColor", undefined)}
            >
              Use lane color
            </Button>
            <p className="text-[9px] leading-relaxed text-muted-foreground">
              Changes only the label pill. Use lane color restores the label to the frame&apos;s border color.
            </p>
          </Section>
        )}

        {isEditableFrame && (
          <Section label="Frame fill" visible={singleNodeTab === "style"} defaultOpen>
            <ColorSwatchPicker
              value={typeof d.background === "string" ? d.background : ""}
              extra={settings.customColors}
              onCustomColor={(color) => setSettings({
                customColors: rememberCustomColor(settings.customColors, color),
              })}
              onChange={(value) => setField("background", value || undefined)}
              onClear={() => setField("background", undefined)}
            />
            <p className="text-[9px] leading-relaxed text-muted-foreground">
              Changes the color inside the swim lane without changing its label or outline.
            </p>
          </Section>
        )}

        {isEditableFrame && (
          <Section label="Frame border" visible={singleNodeTab === "style"} defaultOpen>
            <div>
              <p className="mb-1.5 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                Color
              </p>
              <ColorSwatchPicker
                value={typeof d.color === "string" ? d.color : "#6366f1"}
                extra={settings.customColors}
                onCustomColor={(color) => setSettings({
                  customColors: rememberCustomColor(settings.customColors, color),
                })}
                onChange={(value) => setField("color", value || undefined)}
                onClear={() => setField("color", undefined)}
              />
            </div>
            <div>
              <p className="mb-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                Thickness
              </p>
              <ThicknessControl
                value={typeof d.borderWidth === "number" ? d.borderWidth : 2}
                onChange={(value) => setField("borderWidth", value)}
              />
            </div>
            <div>
              <p className="mb-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                Style
              </p>
              <BorderStylePicker
                value={d.borderStyle === "solid" || d.borderStyle === "dotted" ? d.borderStyle : "dashed"}
                onChange={(value) => setField("borderStyle", value)}
              />
            </div>
          </Section>
        )}

        {isEditableFrame && (
          <Section label="Swim lane" visible={singleNodeTab === "text"} defaultOpen>
            <div>
              <Label htmlFor="frame-title" className="text-xs">Label</Label>
              <Input
                id="frame-title"
                aria-label="Swim lane label"
                name="frame-title"
                value={(d.title as string) ?? ""}
                onChange={(event) => setField("title", event.target.value)}
                placeholder="Swim lane label"
                className="mt-1 h-8 text-sm"
              />
            </div>
            <p className="text-[9px] leading-relaxed text-muted-foreground">
              You can also click or tap the label on the canvas to rename it. Add another lane with the Frame / swim lane tool, then click the canvas.
            </p>
          </Section>
        )}

        {isRadialLayoutSector && (
          <Section label="Children" visible={singleNodeTab === hierarchyTab}>
            <div className="rounded-md border border-border bg-muted/25 p-2">
              <div className="mb-2 flex items-center justify-between gap-2">
                <div>
                  <p className="text-[10px] font-medium text-foreground">Add several children</p>
                  <p className="text-[9px] text-muted-foreground">This parent currently has {childIds.length}.</p>
                </div>
                <span className="rounded-md bg-primary/10 px-2 py-1 text-xs font-semibold tabular-nums text-primary">
                  {bulkChildCount}
                </span>
              </div>
              <SliderControl
                value={bulkChildCount}
                min={1}
                max={24}
                step={1}
                onChange={(value) => setBulkChildCount(Math.round(value))}
              />
              <div className="mt-2 grid grid-cols-[1fr_auto] gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  className="h-7 text-[10px]"
                  onClick={() => {
                    createChildNodes(selectedNode.id, bulkChildCount, true);
                    toast.success(`Added ${bulkChildCount} child sector${bulkChildCount === 1 ? "" : "s"}.`);
                  }}
                >
                  <Plus className="mr-1 h-3 w-3" /> Add {bulkChildCount}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 px-2 text-[10px]"
                  onClick={() => createChildNode(selectedNode.id)}
                >
                  Add one
                </Button>
              </div>
            </div>
          </Section>
        )}

        <Section label="Hierarchy" visible={singleNodeTab === hierarchyTab}>
          {participatesInHierarchyNumbering(selectedNode) && childIds.length > 0 && (
            <div className="space-y-2 rounded-md border border-border p-2">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <Label className="text-xs">
                    {parentNode ? "Auto-number branch" : "Auto-number layout"}
                  </Label>
                  <p className="mt-0.5 text-[9px] leading-snug text-muted-foreground">
                    {parentNode
                      ? "Start a new numbering scope at this inner branch."
                      : "Number this layout diagram without affecting other diagrams."}
                  </p>
                </div>
                <Switch
                  checked={d.hierarchicalNumbering === true}
                  onCheckedChange={(checked) => {
                    setField("hierarchicalNumbering", checked ? true : undefined);
                  }}
                />
              </div>
              {d.hierarchicalNumbering === true && (
                <div className="border-t border-border pt-2">
                  <Label className="mb-1 block text-[10px] text-muted-foreground">
                    Number format
                  </Label>
                  <Select
                    value={d.hierarchicalNumberingFormat === "sibling" ? "sibling" : "outline"}
                    onValueChange={(value) => {
                      setField(
                        "hierarchicalNumberingFormat",
                        value as "outline" | "sibling"
                      );
                    }}
                  >
                    <SelectTrigger className="h-8 text-[10px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="outline">Outline · 1, 1.1, 1.1.1</SelectItem>
                      <SelectItem value="sibling">Simple · 1, 2, 3 per parent</SelectItem>
                    </SelectContent>
                  </Select>
                  <p className="mt-1 text-[9px] leading-snug text-muted-foreground">
                    This branch starts at 1. A nested branch can start its own scope.
                  </p>
                </div>
              )}
            </div>
          )}
          {participatesInHierarchyNumbering(selectedNode) && (
            <div className="flex items-center justify-between gap-3 rounded-md border border-border p-2">
              <div>
                <Label className="text-xs">Show number</Label>
                <p className="mt-0.5 text-[9px] leading-snug text-muted-foreground">
                  Applies when this object belongs to a numbered branch. Hiding it does not renumber later objects.
                </p>
              </div>
              <Switch
                checked={d.hideHierarchyNumber !== true}
                onCheckedChange={(checked) => {
                  setField("hideHierarchyNumber", checked ? undefined : true);
                }}
              />
            </div>
          )}
          <div className="space-y-1.5 rounded-lg border border-border bg-muted/30 p-2 text-[10px]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">Parent</span>
              <span className="truncate text-right text-foreground">{inspectorNodeTitle(parentNode)}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">Children</span>
              <span className="text-foreground">{childIds.length}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">Descendants</span>
              <span className="text-foreground">{descendantIds.length}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">Layout</span>
              <span className="truncate text-right text-foreground">{inspectorLayoutLabel(matrixRootNode ? "matrix" : d.layoutMode)}</span>
            </div>
          </div>
          {parentNode && (
            <div className="grid grid-cols-2 gap-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 text-[10px]"
                disabled={!canMoveSiblingEarlier}
                title="Move before the previous sibling"
                onClick={() => moveSiblingNode(selectedNode.id, -1)}
              >
                <ArrowLeft className="mr-1 h-3 w-3" /> Before
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 text-[10px]"
                disabled={!canMoveSiblingLater}
                title="Move after the next sibling"
                onClick={() => moveSiblingNode(selectedNode.id, 1)}
              >
                After <ArrowRight className="ml-1 h-3 w-3" />
              </Button>
            </div>
          )}
          <div className="space-y-1">
            <div className="grid grid-cols-2 gap-1">
              <Button
                variant="outline"
                size="sm"
                className="h-7 text-[10px]"
                disabled={!parentNode}
                onClick={() => {
                  if (!parentNode) return;
                  selectNodesById([parentNode.id]);
                }}
              >
                Select parent
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="h-7 text-[10px]"
                disabled={!childIds.length}
                onClick={() => selectNodesById(childIds)}
              >
                Select children
              </Button>
            </div>
            <Button
              variant="outline"
              size="sm"
              className="h-7 w-full text-[10px]"
              disabled={!descendantIds.length}
              onClick={() => {
                selectNodesById([selectedNode.id, ...descendantIds]);
              }}
            >
              Select branch
            </Button>
            {selectedDescendantLevels.length > 0 && (
              <div className="space-y-1 rounded-md border border-border/70 bg-muted/25 p-1.5">
                <p className="px-0.5 text-[9px] font-medium uppercase tracking-wider text-muted-foreground">
                  Select one descendant level
                </p>
                <div className="grid grid-cols-2 gap-1">
                  {selectedDescendantLevels.map(({ level, nodeIds }) => (
                    <Button
                      key={level}
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 px-1 text-[9px]"
                      title={`Select all ${nodeIds.length} cells at descendant level ${level}`}
                      onClick={() => selectNodesById(nodeIds)}
                    >
                      Descendant {level} ({nodeIds.length})
                    </Button>
                  ))}
                </div>
              </div>
            )}
            <Button
              variant="outline"
              size="sm"
              className="h-7 w-full text-[10px]"
              onClick={() => window.dispatchEvent(new CustomEvent("vidya:fitview", {
                detail: { nodeIds: [selectedNode.id, ...descendantIds] },
              }))}
            >
              Fit view
            </Button>
            <Button
              variant="default"
              size="sm"
              className="h-7 w-full text-[10px]"
              onClick={() => {
                selectNodesById([selectedNode.id]);
                setLayoutPanelOpen(true);
              }}
            >
              Apply branch layout
            </Button>
          </div>
        </Section>

        <Section
          label="Flowchart"
          visible={singleNodeTab === hierarchyTab
            && nodeType !== "table"
            && !matrixRootNode
            && !isRadialLayoutSector
            && (!d.layoutMode || d.layoutMode === "freeForm" || d.layoutMode === "fromParentFreeForm")}
        >
          {renderWholeFlowchartSettings()}
        </Section>

        {canFoldSelectedBranch && !(embedded && foldsMatrixTerminalRows) && (
          <Section label={matrixRootNode ? "Fold selected branch" : "Fold branch"} visible={singleNodeTab === hierarchyTab}>
            <FoldBranchControls
              parentId={selectedNode.id}
              parentData={d}
              childIds={foldItemIds}
              hierarchy={hierarchy}
              nodes={nodes}
              terminalItems={foldsMatrixTerminalRows}
              listItems={structuredLayoutMode === "list"}
              compact
            />
          </Section>
        )}

        {showTemplates && isContentNode && !isRadialLayoutSector && singleNodeTab === "style" && <BoardStyleTemplatesPanel />}
        {isContentNode && !isRadialLayoutSector && (
          <Section label="Presets" visible={singleNodeTab === "style"}>
            <div className="grid grid-cols-2 gap-1.5">
              {([
                ["Clean card", { fillColor: "#ffffff", fillOpacity: 1, borderColor: "#d1d5db", borderWidth: 1, cornerRadiusPercent: 25, textColor: "#111827", fontSize: 15 }],
                ["Outline", { fillColor: "#ffffff", fillOpacity: 0, borderColor: "#4262ff", borderWidth: 2, cornerRadiusPercent: 15, textColor: "#1f2937" }],
                ["Diagram", { fillColor: "#eef2ff", fillOpacity: 1, borderColor: "#4262ff", borderWidth: 2, cornerRadiusPercent: 20, textColor: "#1e1b4b", fontSize: 14 }],
                ["Sanskrit table", { fillColor: "#fff7ed", fillOpacity: 1, borderColor: "#9a3412", borderWidth: 1, cornerRadiusPercent: 5, textColor: "#431407", fontFamily: "var(--font-noto-devanagari), 'Noto Sans Devanagari', sans-serif", fontSize: 16 }],
              ] as Array<[string, Record<string, unknown>]>).map(([label, patch]) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => {
                    pushHistory();
                    const protectedRichText = protectEnclosedStickerTextStyles(d);
                    updateNodeData(selectedNode.id, {
                      ...patch,
                      ...(protectedRichText === undefined ? {} : { richText: protectedRichText }),
                    });
                  }}
                  className="rounded-md border border-border px-2 py-2 text-left text-[10px] font-medium hover:border-primary/50 hover:bg-muted"
                >
                  {label}
                </button>
              ))}
            </div>
          </Section>
        )}

        {structuredLayoutRootNode && supportsAutomaticLayoutColors(structuredLayoutMode) && !isRadialLayoutSector && (
          <Section label="Automatic colors" visible={singleNodeTab === "style"}>
            {canColorSelectedBranch && <label className="block space-y-1 text-[10px]">
              <span>Apply automatic colors to</span>
              <select aria-label="Automatic color scope" className="h-8 w-full rounded-md border bg-background px-2" value={automaticColorScope} onChange={(event) => setAutomaticColorScope(event.target.value as "branch" | "chart")}>
                <option value="branch">Selected branch (including children)</option>
                <option value="chart">Whole chart</option>
              </select>
            </label>}
            <div className="rounded-md border border-border bg-muted/30 p-2">
              <div className="flex items-center gap-1.5 text-[10px] font-medium text-foreground">
                <Palette className="h-3.5 w-3.5" />
                {colorSelectedBranch ? "Selected branch and its children" : `Whole ${inspectorLayoutLabel(structuredLayoutMode)} chart`}
              </div>
              <p className="mt-1 text-[9px] leading-snug text-muted-foreground">
                {colorSelectedBranch ? "Choose a palette for this branch at any depth. Other branches keep their colors." : "Choose a coordinated palette for the entire hierarchy. Ordinary color and style edits stay local to the objects you select."}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Automatic chart color palette">
              {RADIAL_COLOR_SCHEMES.map((scheme) => (
                <button
                  key={scheme.id}
                  type="button"
                  role="radio"
                  aria-checked={activeStructuredColorScheme === scheme.id}
                  title={`Apply ${scheme.label} to the whole ${inspectorLayoutLabel(structuredLayoutMode)} chart`}
                  onClick={() => {
                    applyLayoutColorScheme(structuredColorTargetId, scheme.id);
                    toast.success(`Applied ${scheme.label} automatic colors to ${colorSelectedBranch ? "the selected branch" : "the whole chart"}.`, {
                      action: { label: "Undo", onClick: () => useCanvasStore.getState().undo() },
                    });
                  }}
                  className={cn(
                    "overflow-hidden rounded-md border bg-background text-left transition-colors hover:border-primary/60",
                    activeStructuredColorScheme === scheme.id
                      ? "border-primary ring-1 ring-primary/30"
                      : "border-border"
                  )}
                >
                  <span className="flex h-4 w-full">
                    {scheme.swatches.map((color) => (
                      <span key={color} className="h-full flex-1" style={{ backgroundColor: color }} />
                    ))}
                  </span>
                  <span className="block px-2 py-1.5 text-[9px] font-medium text-foreground">{scheme.label}</span>
                </button>
              ))}
            </div>
            <LayoutColorPatternControls
              itemKind={structuredLayoutMode === "matrix" ? "row" : "branch"}
              scheme={activeStructuredScheme}
              pattern={activeLayoutColorPattern}
              startColor={activeLayoutStartColor}
              endColor={activeLayoutEndColor}
              onPatternChange={(pattern) => {
                applyLayoutColorPattern(structuredColorTargetId, pattern);
                const label = LAYOUT_COLOR_PATTERN_OPTIONS.find(
                  (option) => option.value === pattern
                )?.label ?? "Flow";
                toast.success(`Applied ${label} automatic colors.`, {
                  action: { label: "Undo", onClick: () => useCanvasStore.getState().undo() },
                });
              }}
              onStartColorChange={(value) => {
                applyLayoutStartColor(structuredColorTargetId, value);
                toast.success(value
                  ? "Updated the first automatic color."
                  : "Restored the palette's default first color.", {
                  action: { label: "Undo", onClick: () => useCanvasStore.getState().undo() },
                });
              }}
              onEndColorChange={(value) => {
                applyLayoutEndColor(structuredColorTargetId, value);
                toast.success(value
                  ? "Updated the secondary automatic color."
                  : "Restored the palette's default secondary color.", {
                  action: { label: "Undo", onClick: () => useCanvasStore.getState().undo() },
                });
              }}
            />
            <LayoutTextControls
              scheme={activeStructuredScheme}
              treatment={activeLayoutTextTreatment}
              onTreatmentChange={(layoutTextTreatment) => {
                applyLayoutPalettePatch(structuredColorTargetId, {
                  layoutTextTreatment,
                });
                const label = LAYOUT_TEXT_TREATMENT_OPTIONS.find(
                  (option) => option.value === layoutTextTreatment
                )?.label ?? "Fill contrast";
                toast.success(`Applied ${label} automatic text colors.`, {
                  action: { label: "Undo", onClick: () => useCanvasStore.getState().undo() },
                });
              }}
            />
            <LayoutBorderControls
              scheme={activeStructuredScheme}
              treatment={activeLayoutBorderTreatment}
              lineStyle={activeLayoutBorderStyle}
              borderWidth={activeLayoutBorderWidth}
              onTreatmentChange={(treatment) => {
                applyLayoutPalettePatch(structuredColorTargetId, {
                  layoutBorderTreatment: treatment,
                });
                const label = LAYOUT_BORDER_TREATMENT_OPTIONS.find(
                  (option) => option.value === treatment
                )?.label ?? "Coordinated";
                toast.success(`Applied ${label} automatic borders.`, {
                  action: { label: "Undo", onClick: () => useCanvasStore.getState().undo() },
                });
              }}
              onLineStyleChange={(layoutBorderStyle) => {
                applyLayoutPalettePatch(structuredColorTargetId, {
                  layoutBorderStyle,
                });
                toast.success(`Applied ${layoutBorderStyle} automatic border lines.`, {
                  action: { label: "Undo", onClick: () => useCanvasStore.getState().undo() },
                });
              }}
              onBorderWidthChange={(layoutBorderWidth) => {
                applyLayoutPalettePatch(structuredColorTargetId, {
                  layoutBorderWidth,
                });
              }}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 w-full text-[10px]"
              onClick={() => {
                applyLayoutColorScheme(structuredColorTargetId, activeStructuredColorScheme, true);
                toast.success(`Restored automatic colors ${colorSelectedBranch ? "in the selected branch" : "throughout the chart"}.`, {
                  action: { label: "Undo", onClick: () => useCanvasStore.getState().undo() },
                });
              }}
            >
              <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
              Reset {colorSelectedBranch ? "this branch" : `every ${structuredLayoutMode === "matrix" ? "cell" : "item"}`} to automatic
            </Button>
          </Section>
        )}

        {/* ── Text ── */}
        {capabilities.text && (
          <Section
            label="Text"
            flat
            defaultOpen={initialTab === "text"}
            visible={singleNodeTab === "text"}
            preserveTextSelection
          >
            {!isRadialLayoutSector && !isEditableFrame && <TextVerticalAlignment nodeId={selectedNode.id} />}
            {selectedTextEditor ? <><p className="px-2 text-[10px] text-muted-foreground">{selectedTextRange ? "Selected text" : nodeType === "table" ? "Active cell text" : "Text at cursor"}</p><InlineTextControls nodeId={selectedNode.id} /></> : <>
            <div className="flex items-center justify-between rounded-md border border-border bg-muted/30 px-2 py-1.5">
              <span className="text-[10px] font-medium text-foreground">
                {selectedTextRange
                  ? "Selected text"
                  : isRadialLayoutSector
                    ? "Whole sector"
                    : isEditableFrame ? "Swim lane label" : "Whole object"}
              </span>
              <span className="text-[9px] text-muted-foreground">
                {selectedTextRange ? "Inline" : "All text"}
              </span>
            </div>
            {capabilities.paragraphs && !isRadialLayoutSector && !radialChart?.enabled && (
              <div className="grid grid-cols-2 gap-2">
                {PARAGRAPH_KEYS.map(key => {
                  const spec = PARAGRAPH_FIELDS[key];
                  return <label key={key} className="space-y-1 text-[10px] text-muted-foreground">
                    <span>{spec.label}</span>
                    <Input type="number" aria-label={spec.label} min={spec.min} max={spec.max} step={spec.step}
                      className="h-7 text-xs"
                      key={String((selectedTextRange ? paragraphValue(key, selectedTextRange[key]) : storedParagraphValue(d, key)))}
                      defaultValue={(selectedTextRange ? paragraphValue(key, selectedTextRange[key]) : storedParagraphValue(d, key))}
                      onKeyDown={event => { if (event.key === "Enter") event.currentTarget.blur(); }}
                      onBlur={event => {
                        const next = paragraphValue(key, event.currentTarget.value);
                        event.currentTarget.value = String(next);
                        if (next !== (selectedTextRange ? paragraphValue(key, selectedTextRange[key]) : storedParagraphValue(d, key))) setField(key, next);
                      }} />
                  </label>;
                })}
                <p className="col-span-2 text-[9px] text-muted-foreground">Tab inserts a tab; Shift+Tab removes it or reduces indent. In lists, Tab nests items.</p>
              </div>
            )}
            <Row label="Lists">
              {([ ["bullet", "Bulleted list", <List key="bullet" className="h-4 w-4" />], ["ordered", "Numbered list", <ListOrdered key="ordered" className="h-4 w-4" />] ] as const).map(([kind, title, icon]) => (
                <button key={kind} type="button" title={title} aria-label={title} disabled={nodeType === "table"}
                  className="flex items-center gap-1 rounded border px-2 py-1 text-xs hover:bg-muted disabled:opacity-50"
                  onClick={() => window.dispatchEvent(new CustomEvent("vidya:apply-whole-text-list", { detail: { nodeId: selectedNode.id, kind } }))}>
                  {icon}{kind === "bullet" ? "Bullets" : "Numbering"}
                </button>
              ))}
            </Row>
            {nodeType === "table" && <p className="text-[10px] text-muted-foreground">Click inside a cell to format its list.</p>}
            {/* Alignment */}
            <Row label="Align">
              {([
                ["left",    <AlignLeft    key="l" className="h-3.5 w-3.5" />, "Left"],
                ["center",  <AlignCenter  key="c" className="h-3.5 w-3.5" />, "Center"],
                ["right",   <AlignRight   key="r" className="h-3.5 w-3.5" />, "Right"],
                ["justify", <AlignJustify key="j" className="h-3.5 w-3.5" />, "Justify"],
              ] as [string, React.ReactNode, string][]).map(([val, icon, title]) => (
                <IconBtn key={val} active={activeTextAlign === val} onClick={() => setField("textAlign", val)} title={title}>{icon}</IconBtn>
              ))}
            </Row>


            {/* Bold / Italic */}
            <Row label="Style">
              <IconBtn active={d.fontWeight === "bold"}
                onClick={() => setField("fontWeight", (d.fontWeight === "bold") ? "normal" : "bold")} title="Bold">
                <Bold className="h-3.5 w-3.5" />
              </IconBtn>
              <IconBtn active={d.fontStyle === "italic"}
                onClick={() => setField("fontStyle", (d.fontStyle === "italic") ? "normal" : "italic")} title="Italic">
                <Italic className="h-3.5 w-3.5" />
              </IconBtn>
            </Row>

            {/* Font size */}
            <div>
              <p className="mb-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Size</p>
              <ThicknessControl
                value={activeFontSize}
                onChange={(v) => setField("fontSize", v)}
                max={96}
              />
            </div>

            {!selectedTextRange && !matrixRootNode && !isEditableFrame && nodeType !== "table" && (
              <div className="flex items-center justify-between gap-3 rounded-md border border-border bg-muted/25 p-2">
                <div>
                  <p className="text-[10px] font-medium text-foreground">Auto-fit text</p>
                  <p className="text-[9px] leading-relaxed text-muted-foreground">
                    Off keeps the size above exact. On lets this node grow or shrink its text to fit.
                  </p>
                </div>
                <Switch
                  checked={d.maximizeText === true}
                  onCheckedChange={(value) => setField("maximizeText", value)}
                  aria-label="Auto-fit text"
                />
              </div>
            )}

            {isRadialLayoutSector && (
              <div>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Label angle</p>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-6 px-2 text-[9px]"
                    onClick={() => setField("radialTextRotation", undefined)}
                  >
                    Auto
                  </Button>
                </div>
                <SliderControl
                  value={typeof d.radialTextRotation === "number" ? d.radialTextRotation : 0}
                  min={-180}
                  max={180}
                  step={1}
                  suffix="deg"
                  onChangeStart={pushHistory}
                  onChangeEnd={() => useCanvasStore.getState().setSaveStatus("unsaved")}
                  onChange={(value) => updateNodeData(selectedNode.id, { radialTextRotation: value })}
                />
                <p className="mt-1 text-[9px] leading-snug text-muted-foreground">
                  0° follows the section curve. Dragging the handle uses straight text.
                </p>
              </div>
            )}

            {/* Font family */}
            <div>
              <p className="mb-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Font family</p>
              <Select
                value={activeFontFamily || "__default_font__"}
                onValueChange={(value) => setField("fontFamily", value === "__default_font__" ? undefined : value)}
              >
                <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Default" /></SelectTrigger>
                <SelectContent className="max-h-72">
                  <SelectItem value="__default_font__">Default</SelectItem>
                  {[...fontGroups.entries()].map(([cat, fonts]) => (
                    <div key={cat}>
                      <div className="px-2 py-1 text-[9px] font-semibold uppercase tracking-wider text-muted-foreground bg-muted">{cat}</div>
                      {fonts.map((f) => (
                        <SelectItem key={f.value} value={f.value}>
                          <span style={{ fontFamily: f.value }}>{f.label}</span>
                        </SelectItem>
                      ))}
                    </div>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Text color */}
            <div>
              <p className="mb-1.5 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Text color</p>
              <ColorSwatchPicker
                value={activeTextColor}
                mixed={false}
                extra={settings.customTextColors}
                selectionSafe={!!selectedTextRange}
                onCustomColor={(color) => setSettings({
                  customTextColors: rememberCustomColor(settings.customTextColors, color),
                })}
                onChange={(v) => setField("textColor", v || undefined)}
                size="sm"
              />
            </div>

            <div>
              <p className="mb-1.5 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                {isEditableFrame ? "Label background" : "Highlight"}
              </p>
              <ColorSwatchPicker
                value={isEditableFrame ? activeFrameLabelFill : activeHighlightColor}
                extra={settings.customHighlightColors}
                selectionSafe={!!selectedTextRange}
                onCustomColor={(color) => setSettings({
                  customHighlightColors: rememberCustomColor(settings.customHighlightColors, color),
                })}
                onChange={(v) => setField("textHighlightColor", v || undefined)}
                size="sm"
              />
              {activeHighlightColor && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="mt-1 h-6 px-2 text-[9px] text-muted-foreground"
                  onClick={() => setField("textHighlightColor", undefined)}
                >
                  Remove highlight
                </Button>
              )}
            </div>
            </>}
          </Section>
        )}

        {matrixRootNode && selectedNode && (
          <Section label="Matrix table" visible={singleNodeTab === hierarchyTab} defaultOpen>
            <MatrixLevelLayoutControls rootId={matrixRootNode.id} />
            <div className="mb-2 flex items-center justify-between gap-3 rounded-md border border-border/70 bg-muted/35 p-2">
              <div>
                <p className="text-[10px] font-medium text-foreground">Overall border</p>
                <p className="mt-0.5 text-[9px] leading-snug text-muted-foreground">
                  Draw one border around the outside of the entire Matrix.
                </p>
              </div>
              <Switch
                checked={matrixRootData.matrixOuterBorderVisible !== false}
                onCheckedChange={(checked) => {
                  pushHistory();
                  updateNodeData(matrixRootNode.id, {
                    matrixOuterBorderVisible: checked ? undefined : false,
                  });
                  requestMatrixReflow(matrixRootNode.id);
                }}
                aria-label="Show overall Matrix border"
              />
            </div>
            <div className="mb-2 flex items-center justify-between gap-3 rounded-md border border-border/70 bg-muted/35 p-2">
              <div>
                <p className="text-[10px] font-medium text-foreground">Cell divisions</p>
                <p className="mt-0.5 text-[9px] leading-snug text-muted-foreground">
                  Draw Matrix-owned boundaries around every cell without changing shape borders.
                </p>
              </div>
              <Switch
                checked={matrixRootData.matrixGridVisible !== false}
                onCheckedChange={(checked) => {
                  pushHistory();
                  updateNodeData(matrixRootNode.id, {
                    matrixGridVisible: checked ? undefined : false,
                  });
                  requestMatrixReflow(matrixRootNode.id);
                }}
                aria-label="Show Matrix cell divisions"
              />
            </div>
            <div className="mb-2 flex items-center justify-between gap-3 rounded-md border border-border/70 bg-muted/35 p-2">
              <div>
                <p className="text-[10px] font-medium text-foreground">Pack compact terminal groups</p>
                <p className="mt-0.5 text-[9px] leading-snug text-muted-foreground">
                  Wrap short terminal siblings into balanced rows on this Matrix only.
                </p>
              </div>
              <Switch
                checked={matrixRootData.matrixPackCompactGroups === true}
                onCheckedChange={(checked) => {
                  pushHistory();
                  updateNodeData(matrixRootNode.id, {
                    matrixPackCompactGroups: checked ? true : undefined,
                  });
                  requestAnimationFrame(() => window.dispatchEvent(new CustomEvent("vidya:apply-measured-layout", {
                    detail: { mode: "matrix", rootId: matrixRootNode.id, nodeIds: matrixBranchIds },
                  })));
                }}
                aria-label="Pack compact terminal groups in this Matrix"
              />
            </div>
            <div className="mb-2 rounded-md border border-border/70 bg-muted/35 p-2">
              <p className="text-[10px] font-medium text-foreground">Incomplete rows</p>
              <p className="mt-0.5 text-[9px] leading-snug text-muted-foreground">
                Stretch existing children across the row, or preserve missing trailing positions as empty cells.
              </p>
              <div className="mt-1.5 grid grid-cols-2 gap-1">
                {([
                  ["stretch", "Stretch cells"],
                  ["empty", "Empty slots"],
                ] as const).map(([mode, label]) => {
                  const active = (matrixRootData.matrixIncompleteRowMode ?? "stretch") === mode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        pushHistory();
                        updateNodeData(matrixRootNode.id, {
                          matrixIncompleteRowMode: mode === "stretch" ? undefined : "empty",
                        });
                        requestAnimationFrame(() => window.dispatchEvent(new CustomEvent("vidya:apply-measured-layout", {
                          detail: { mode: "matrix", rootId: matrixRootNode.id, nodeIds: matrixBranchIds },
                        })));
                      }}
                      className={cn(
                        "rounded-md border px-1 py-1.5 text-[9px]",
                        active
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-border bg-background hover:bg-muted"
                      )}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
              {matrixRootData.matrixIncompleteRowMode === "empty" && (
                <div className="mt-2 flex items-center justify-between gap-3 border-t border-border/70 pt-2">
                  <div>
                    <p className="text-[10px] font-medium text-foreground">Fill empty slots</p>
                    <p className="mt-0.5 text-[9px] leading-snug text-muted-foreground">
                      Match the row color. Turn off to leave empty slots transparent.
                    </p>
                  </div>
                  <Switch
                    checked={matrixRootData.matrixEmptySlotFill !== false}
                    onCheckedChange={(checked) => {
                      pushHistory();
                      updateNodeData(matrixRootNode.id, { matrixEmptySlotFill: checked });
                    }}
                    aria-label="Fill empty slots"
                  />
                </div>
              )}
            </div>
            <div className="mb-2 rounded-md border border-border/70 bg-muted/35 p-2">
              <p className="text-[10px] font-medium text-foreground">Text size</p>
              <p className="mt-0.5 text-[9px] leading-snug text-muted-foreground">
                One authored size for every Matrix cell.
              </p>
              <div className="mt-2">
                <SliderControl
                  value={firstMatrixFontSize}
                  mixed={matrixFontSizeMixed}
                  min={MIN_BOARD_FONT_SIZE}
                  max={MAX_BOARD_FONT_SIZE}
                  step={1}
                  suffix="px"
                  onChangeStart={pushHistory}
                  onChange={setMatrixFontSize}
                />
              </div>
            </div>
            <div className="mb-2 flex items-center justify-between gap-3 rounded-md border border-border/70 bg-muted/35 p-2">
              <div>
                <p className="text-[10px] font-medium text-foreground">Auto-fit text</p>
                <p className="mt-0.5 text-[9px] leading-snug text-muted-foreground">
                  Off keeps the size above exact. On lets each cell grow or shrink its text independently.
                </p>
              </div>
              <Switch
                checked={matrixRootData.matrixFillCellLabels === true}
                onCheckedChange={(checked) => {
                  pushHistory();
                  updateNodeData(matrixRootNode.id, {
                    matrixFillCellLabels: checked ? true : undefined,
                  });
                  requestAnimationFrame(() => window.dispatchEvent(new CustomEvent("vidya:apply-measured-layout", {
                    detail: { mode: "matrix", rootId: matrixRootNode.id, nodeIds: matrixBranchIds },
                  })));
                }}
                aria-label="Auto-fit text in this Matrix"
              />
            </div>
            <div>
              <p className="mb-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                Branch direction
              </p>
              <p className="mb-1.5 text-[9px] leading-snug text-muted-foreground">
                {selectedNode.id === matrixRootNode.id
                  ? "Sets whether the child group sits right of or below the Matrix root."
                  : "Sets whether this cell's child group sits to its right or below it."}
              </p>
              <div className="grid grid-cols-3 gap-1">
                <button
                  type="button"
                  onClick={() => {
                    pushHistory();
                    updateNodeData(selectedNode.id, { matrixOrientation: "horizontal" });
                    requestAnimationFrame(() => window.dispatchEvent(new CustomEvent("vidya:apply-measured-layout", {
                      detail: { mode: "matrix", rootId: matrixRootNode.id, nodeIds: matrixBranchIds },
                    })));
                  }}
                  className={cn(
                    "flex items-center justify-center gap-1 rounded-md border px-1 py-1.5 text-[9px]",
                    effectiveMatrixOrientation === "horizontal" && explicitMatrixOrientation === "horizontal"
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border hover:bg-muted"
                  )}
                >
                  <ArrowRight className="h-3 w-3" /> Right
                </button>
                <button
                  type="button"
                  onClick={() => {
                    pushHistory();
                    updateNodeData(selectedNode.id, { matrixOrientation: "vertical" });
                    requestAnimationFrame(() => window.dispatchEvent(new CustomEvent("vidya:apply-measured-layout", {
                      detail: { mode: "matrix", rootId: matrixRootNode.id, nodeIds: matrixBranchIds },
                    })));
                  }}
                  className={cn(
                    "flex items-center justify-center gap-1 rounded-md border px-1 py-1.5 text-[9px]",
                    effectiveMatrixOrientation === "vertical" && explicitMatrixOrientation === "vertical"
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border hover:bg-muted"
                  )}
                >
                  <ArrowDown className="h-3 w-3" /> Below
                </button>
                <button
                  type="button"
                  onClick={() => {
                    pushHistory();
                    updateNodeData(selectedNode.id, { matrixOrientation: undefined });
                    requestAnimationFrame(() => window.dispatchEvent(new CustomEvent("vidya:apply-measured-layout", {
                      detail: { mode: "matrix", rootId: matrixRootNode.id, nodeIds: matrixBranchIds },
                    })));
                  }}
                  className={cn(
                    "rounded-md border px-1 py-1.5 text-[9px]",
                    explicitMatrixOrientation === null
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border hover:bg-muted"
                  )}
                >
                  Default
                </button>
              </div>
            </div>

            {childIds.length > 1 && (
              <div>
                <p className="mb-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                  Direct children
                </p>
                <p className="mb-1.5 text-[9px] leading-snug text-muted-foreground">
                  Arrange siblings as a sideways row or vertical column without moving their parent.
                </p>
                <div className="grid grid-cols-3 gap-1">
                  <button
                    type="button"
                    title="Place direct children side by side"
                    onClick={() => {
                      pushHistory();
                      updateNodeData(selectedNode.id, { matrixChildFlow: "row" });
                      requestAnimationFrame(() => window.dispatchEvent(new CustomEvent("vidya:apply-measured-layout", {
                        detail: { mode: "matrix", rootId: matrixRootNode.id, nodeIds: matrixBranchIds },
                      })));
                    }}
                    className={cn(
                      "flex items-center justify-center gap-1 rounded-md border px-1 py-1.5 text-[9px]",
                      effectiveMatrixChildFlow === "row" && explicitMatrixChildFlow === "row"
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border hover:bg-muted"
                    )}
                  >
                    <ArrowRight className="h-3 w-3" /> Row
                  </button>
                  <button
                    type="button"
                    title="Stack direct children vertically"
                    onClick={() => {
                      pushHistory();
                      updateNodeData(selectedNode.id, { matrixChildFlow: "column" });
                      requestAnimationFrame(() => window.dispatchEvent(new CustomEvent("vidya:apply-measured-layout", {
                        detail: { mode: "matrix", rootId: matrixRootNode.id, nodeIds: matrixBranchIds },
                      })));
                    }}
                    className={cn(
                      "flex items-center justify-center gap-1 rounded-md border px-1 py-1.5 text-[9px]",
                      effectiveMatrixChildFlow === "column" && explicitMatrixChildFlow === "column"
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border hover:bg-muted"
                    )}
                  >
                    <ArrowDown className="h-3 w-3" /> Column
                  </button>
                  <button
                    type="button"
                    title="Use the level default or automatic arrangement"
                    onClick={() => {
                      pushHistory();
                      updateNodeData(selectedNode.id, { matrixChildFlow: undefined });
                      requestAnimationFrame(() => window.dispatchEvent(new CustomEvent("vidya:apply-measured-layout", {
                        detail: { mode: "matrix", rootId: matrixRootNode.id, nodeIds: matrixBranchIds },
                      })));
                    }}
                    className={cn(
                      "rounded-md border px-1 py-1.5 text-[9px]",
                      explicitMatrixChildFlow === null
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border hover:bg-muted"
                    )}
                  >
                    Auto
                  </button>
                </div>
                <label className="mt-1.5 block space-y-1 text-[9px] font-medium text-muted-foreground">
                  <span>Sibling gap (px)</span>
                  <div className="grid grid-cols-[1fr_auto] gap-1">
                    <ExactNumberField
                      label="Gap between direct Matrix children"
                      value={typeof d.matrixSiblingGap === "number" ? d.matrixSiblingGap : undefined}
                      min={0}
                      max={240}
                      onCommit={(value) => {
                        pushHistory();
                        updateNodeData(selectedNode.id, { matrixSiblingGap: value });
                        requestMatrixReflow(matrixRootNode.id);
                      }}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 px-2 text-[9px]"
                      onClick={() => {
                        pushHistory();
                        updateNodeData(selectedNode.id, { matrixSiblingGap: undefined });
                        requestMatrixReflow(matrixRootNode.id);
                      }}
                    >
                      Auto
                    </Button>
                  </div>
                </label>
              </div>
            )}

            <div>
              <p className="mb-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                {selectedNode.id === matrixRootNode.id ? "Header cell size" : "Selected cell dimensions"}
              </p>
              <p className="mb-1.5 text-[9px] leading-snug text-muted-foreground">
                {selectedNode.id === matrixRootNode.id
                  ? "Sets this Matrix header's exact height and preferred width. The header can still stretch across the body; Overall Matrix size below controls the whole table."
                  : matrixTableSizeLocked
                    ? "Minimum size is the smallest this cell may render. The exact rendered size below includes space redistributed by the locked Matrix."
                    : "Minimum size is exact for a simple leaf cell. Aligned or merged cells can grow; the exact rendered size below is the box you see."}
              </p>
              {selectedNode.id !== matrixRootNode.id && (
                <p className="mb-1 text-[9px] font-medium text-muted-foreground">
                  Minimum size (editable)
                </p>
              )}
              <div className="mb-1.5 grid grid-cols-2 gap-1.5">
                <label className="space-y-1 text-[9px] font-medium text-muted-foreground">
                  <span>{selectedNode.id === matrixRootNode.id ? "Width (px)" : "Min width (px)"}</span>
                  <ExactNumberField
                    label={selectedNode.id === matrixRootNode.id
                      ? "Selected Matrix header width"
                      : "Selected Matrix minimum width"}
                    value={selectedMatrixWidth}
                    min={80}
                    max={1200}
                    onCommit={(value) => commitSelectedMatrixCellSize("width", value)}
                  />
                </label>
                <label className="space-y-1 text-[9px] font-medium text-muted-foreground">
                  <span>{selectedNode.id === matrixRootNode.id ? "Height (px)" : "Min height (px)"}</span>
                  <ExactNumberField
                    label={selectedNode.id === matrixRootNode.id
                      ? "Selected Matrix header height"
                      : "Selected Matrix minimum height"}
                    value={selectedMatrixHeight}
                    min={40}
                    max={6000}
                    onCommit={(value) => commitSelectedMatrixCellSize("height", value)}
                  />
                </label>
              </div>
              {selectedMatrixDimensions && (
                <div className="mb-1.5 rounded-md border border-border bg-muted/30 px-2 py-1.5">
                  <p className="text-[9px] font-medium text-muted-foreground">
                    Current rendered size
                  </p>
                  <p className="text-[11px] font-semibold text-foreground">
                    {Math.round(selectedMatrixDimensions.width * 10) / 10}
                    {" × "}
                    {Math.round(selectedMatrixDimensions.height * 10) / 10}px
                  </p>
                  <p className="text-[8px] leading-snug text-muted-foreground">
                    Exact box size currently visible on the canvas.
                  </p>
                </div>
              )}
              <div className="grid grid-cols-2 gap-1">
                <button
                  type="button"
                  onClick={() => commitSelectedMatrixCellSize("height", undefined)}
                  className="flex items-center justify-center gap-1 rounded-md border border-border px-1 py-1.5 text-[9px] hover:bg-muted disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Rows3 className="h-3 w-3" /> Auto cell height
                </button>
                <button
                  type="button"
                  onClick={() => commitSelectedMatrixCellSize("width", undefined)}
                  className="flex items-center justify-center gap-1 rounded-md border border-border px-1 py-1.5 text-[9px] hover:bg-muted disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <ArrowLeftRight className="h-3 w-3" /> Auto cell width
                </button>
              </div>
              {(matrixHeightOverrideCount > 1 || matrixWidthOverrideCount > 1) && (
                <div className="mt-1.5 grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    disabled={matrixHeightOverrideCount === 0}
                    onClick={() => resetSelectedMatrixBranchSize("height")}
                    className="rounded-md border border-border px-1 py-1.5 text-[9px] hover:bg-muted disabled:opacity-45"
                  >
                    Auto branch heights ({matrixHeightOverrideCount})
                  </button>
                  <button
                    type="button"
                    disabled={matrixWidthOverrideCount === 0}
                    onClick={() => resetSelectedMatrixBranchSize("width")}
                    className="rounded-md border border-border px-1 py-1.5 text-[9px] hover:bg-muted disabled:opacity-45"
                  >
                    Auto branch widths ({matrixWidthOverrideCount})
                  </button>
                </div>
              )}
            </div>

            {selectedNode.id === matrixRootNode.id && (
              <>
                <div>
                  <p className="mb-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Overall Matrix size</p>
                  <div className="mb-2 grid grid-cols-2 gap-1">
                    <Button size="sm" variant="outline" onClick={() => {
                      matrixDimensionsClipboard = copyMatrixDimensions(matrixRootNode.id, hierarchy, nodes);
                      setCopiedMatrixDimensions(matrixDimensionsClipboard);
                      toast.success("Matrix dimensions copied. Select another Matrix and apply dimensions.");
                    }}>Copy dimensions</Button>
                    <Button size="sm" variant="outline" disabled={!copiedMatrixDimensions} onClick={() => {
                      if (!copiedMatrixDimensions) return;
                      const next = applyMatrixDimensions(copiedMatrixDimensions, matrixRootNode.id, hierarchy, nodes);
                      if (!next) {
                        toast.error("Choose a Matrix with the same number and arrangement of cells.");
                        return;
                      }
                      pushHistory();
                      useCanvasStore.getState().setNodes(next);
                      useCanvasStore.getState().scheduleMatrixReflow(matrixRootNode.id);
                      toast.success("Applied Matrix dimensions. Text and colors are unchanged.");
                    }}>Apply dimensions</Button>
                  </div>
                  <p className="mb-2 text-[9px] text-muted-foreground">Copies visible header/cell sizes and arrangement to a matching Matrix, keeping its text and formatting. Locks the copied outer size.</p>
                  <p className="mb-1.5 text-[9px] leading-snug text-muted-foreground">
                    {matrixTableSizeLocked
                      ? "Locked at this outer size. Resizing a child or grandchild redistributes space inside the Matrix without changing its boundary."
                      : "Set an exact outer size, or lock the current size before resizing cells. Without the lock, an exact cell size returns only the conflicting overall dimension to Auto."}
                  </p>
                  <div className="grid grid-cols-2 gap-1.5">
                    <label className="space-y-1 text-[9px] font-medium text-muted-foreground">
                      <span>Width (px)</span>
                      <ExactNumberField
                        label="Overall Matrix width"
                        value={matrixTableWidth}
                        min={160}
                        onCommit={(value) => {
                          pushHistory();
                          updateNodeData(matrixRootNode.id, { matrixTableWidthOverride: value });
                        }}
                      />
                    </label>
                    <label className="space-y-1 text-[9px] font-medium text-muted-foreground">
                      <span>Height (px)</span>
                      <ExactNumberField
                        label="Overall Matrix height"
                        value={matrixTableHeight}
                        min={100}
                        onCommit={(value) => {
                          pushHistory();
                          updateNodeData(matrixRootNode.id, { matrixTableHeightOverride: value });
                        }}
                      />
                    </label>
                  </div>
                  <div className="mt-1.5 grid grid-cols-2 gap-1">
                    <Button
                      type="button"
                      variant={matrixTableSizeLocked ? "secondary" : "outline"}
                      size="sm"
                      className="h-7 gap-1 px-1 text-[9px]"
                      aria-pressed={matrixTableSizeLocked}
                      title={matrixTableSizeLocked
                        ? "Allow later cell resizing to change the overall Matrix size"
                        : "Keep the current overall width and height while redistributing space between cells"}
                      onClick={() => {
                        pushHistory();
                        updateNodeData(matrixRootNode.id, matrixTableSizeLocked
                          ? { matrixTableSizeLocked: undefined }
                          : {
                              matrixTableSizeLocked: true,
                              matrixTableWidthOverride: matrixTableWidth,
                              matrixTableHeightOverride: matrixTableHeight,
                            });
                      }}
                    >
                      {matrixTableSizeLocked
                        ? <Unlock className="h-3 w-3" />
                        : <Lock className="h-3 w-3" />}
                      {matrixTableSizeLocked ? "Unlock size" : "Lock current size"}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 px-1 text-[9px]"
                      onClick={() => {
                        pushHistory();
                        updateNodeData(matrixRootNode.id, {
                          matrixTableSizeLocked: undefined,
                          matrixTableWidthOverride: undefined,
                          matrixTableHeightOverride: undefined,
                        });
                      }}
                    >
                      Auto overall size
                    </Button>
                  </div>
                  <div className="mt-1.5 grid grid-cols-2 gap-1">
                    {(["width", "height"] as const).map(axis => (
                      <Button key={axis} size="sm" variant="outline" onClick={() => {
                        pushHistory();
                        useCanvasStore.getState().setNodes(resetMatrixDimensions(matrixRootNode.id, hierarchy, nodes, axis));
                        useCanvasStore.getState().scheduleMatrixReflow(matrixRootNode.id);
                      }}>Auto Matrix {axis === "width" ? "widths" : "heights"}</Button>
                    ))}
                  </div>
                  <p className="mt-1 text-[9px] text-muted-foreground">Auto Matrix clears all saved cell sizes and the overall size on that axis. Automatic sizing follows text, font size, density, and wrapping, so different content can need different space.</p>
                </div>
                <div>
                  <p className="mb-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Density</p>
                <div className="grid grid-cols-3 gap-1">
                  {(["compact", "comfortable", "presentation"] as const).map((density) => (
                    <button
                      key={density}
                      type="button"
                      onClick={() => {
                        updateNodeData(matrixRootNode.id, { matrixDensity: density, matrixDensityUserSet: true });
                        requestAnimationFrame(() => window.dispatchEvent(new CustomEvent("vidya:apply-measured-layout", {
                          detail: { mode: "matrix", rootId: matrixRootNode.id, nodeIds: matrixBranchIds },
                        })));
                      }}
                      className={cn(
                        "rounded-md border px-1 py-1.5 text-[9px] capitalize",
                        ((((matrixRootNode.data ?? {}) as Record<string, unknown>).matrixDensity as string) ?? "comfortable") === density
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-border hover:bg-muted"
                      )}
                    >
                      {density}
                    </button>
                  ))}
                </div>
                </div>
              </>
            )}
            <div className="grid grid-cols-3 gap-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 gap-1 px-1 text-[9px]"
                onClick={() => requestMatrixReflow(matrixRootNode.id)}
              >
                <RefreshCw className="h-3 w-3" />
                Reflow
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 gap-1 px-1 text-[9px]"
                onClick={() => window.dispatchEvent(new CustomEvent("vidya:fitview", {
                  detail: {
                    nodeIds: matrixBranchIds,
                    mode: "matrix",
                    rootId: matrixRootNode.id,
                    forceFit: true,
                  },
                }))}
              >
                <Maximize2 className="h-3 w-3" />
                Fit
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 gap-1 px-1 text-[9px]"
                onClick={() => {
                  applyLayout("freeForm", matrixRootNode.id);
                  toast.success("Converted Matrix to Free Form.", {
                    action: { label: "Undo", onClick: () => useCanvasStore.getState().undo() },
                  });
                }}
              >
                <Ungroup className="h-3 w-3" />
                Free
              </Button>
            </div>
          </Section>
        )}

        {listRootNode && (
          <Section label="List" visible={singleNodeTab === hierarchyTab}>
            <div className="grid grid-cols-2 gap-1">
              {(["compact", "comfortable"] as const).map((density) => (
                <button
                  key={density}
                  type="button"
                  onClick={() => {
                    updateNodeData(listRootNode.id, { listDensity: density });
                    requestAnimationFrame(() => window.dispatchEvent(new CustomEvent("vidya:apply-measured-layout", {
                      detail: {
                        mode: "list",
                        rootId: listRootNode.id,
                        nodeIds: listBranchIds,
                      },
                    })));
                  }}
                  className={cn(
                    "rounded-md border px-1 py-1.5 text-[9px] capitalize",
                    (((listRootNode.data ?? {}) as Record<string, unknown>).listDensity ?? "compact") === density
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border hover:bg-muted"
                  )}
                >
                  {density}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 gap-1 px-1 text-[9px]"
                onClick={() => window.dispatchEvent(new CustomEvent("vidya:apply-measured-layout", {
                  detail: { mode: "list", rootId: listRootNode.id, nodeIds: listBranchIds },
                }))}
              >
                <RefreshCw className="h-3 w-3" />
                Reflow
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 gap-1 px-1 text-[9px]"
                onClick={() => window.dispatchEvent(new CustomEvent("vidya:fitview", {
                  detail: {
                    nodeIds: listBranchIds,
                    mode: "list",
                    rootId: listRootNode.id,
                    forceFit: true,
                  },
                }))}
              >
                <Maximize2 className="h-3 w-3" />
                Fit
              </Button>
            </div>
          </Section>
        )}

        {isRadialLayoutSector && (
          <Section label="Color scheme" visible={singleNodeTab === "style"}>
            <div className="grid grid-cols-2 gap-1.5">
              {RADIAL_COLOR_SCHEMES.map((scheme) => (
                <button
                  key={scheme.id}
                  type="button"
                  title={`Apply ${scheme.label} to the full radial layout`}
                  onClick={() => applyRadialColorScheme(scheme.id)}
                  className={cn(
                    "overflow-hidden rounded-md border bg-background text-left transition-colors hover:border-primary/60",
                    activeRadialColorScheme.id === scheme.id ? "border-primary ring-1 ring-primary/30" : "border-border"
                  )}
                >
                  <span className="flex h-4 w-full">
                    {scheme.swatches.map((color) => (
                      <span key={color} className="h-full flex-1" style={{ backgroundColor: color }} />
                    ))}
                  </span>
                  <span className="block px-2 py-1.5 text-[9px] font-medium text-foreground">{scheme.label}</span>
                </button>
              ))}
            </div>
            <LayoutColorPatternControls
              itemKind="branch"
              scheme={activeRadialColorScheme}
              pattern={activeRadialColorPattern}
              startColor={activeRadialStartColor}
              endColor={activeRadialEndColor}
              onPatternChange={(pattern) => {
                applyRadialPalettePatch({ layoutColorPattern: pattern });
                const label = LAYOUT_COLOR_PATTERN_OPTIONS.find(
                  (option) => option.value === pattern
                )?.label ?? "Curated Palette";
                toast.success(`Applied ${label} radial colors.`, {
                  action: { label: "Undo", onClick: () => useCanvasStore.getState().undo() },
                });
              }}
              onStartColorChange={(value) => {
                applyRadialPalettePatch({ layoutStartColor: value });
                toast.success(value
                  ? "Updated the first radial branch color."
                  : "Restored the radial palette's first color.", {
                  action: { label: "Undo", onClick: () => useCanvasStore.getState().undo() },
                });
              }}
              onEndColorChange={(value) => {
                applyRadialPalettePatch({ layoutEndColor: value });
                toast.success(value
                  ? "Updated the secondary radial branch color."
                  : "Restored the radial palette's secondary color.", {
                  action: { label: "Undo", onClick: () => useCanvasStore.getState().undo() },
                });
              }}
            />
            <LayoutTextControls
              scheme={activeRadialColorScheme}
              treatment={activeRadialTextTreatment}
              onTreatmentChange={(layoutTextTreatment) => {
                applyRadialTextTreatment(layoutTextTreatment);
                const label = LAYOUT_TEXT_TREATMENT_OPTIONS.find(
                  (option) => option.value === layoutTextTreatment
                )?.label ?? "Fill contrast";
                toast.success(`Applied ${label} radial text.`, {
                  action: { label: "Undo", onClick: () => useCanvasStore.getState().undo() },
                });
              }}
            />
            <LayoutBorderControls
              scheme={activeRadialColorScheme}
              treatment={activeRadialBorderTreatment}
              lineStyle={activeRadialBorderStyle}
              onTreatmentChange={(layoutBorderTreatment) => {
                applyRadialPalettePatch({ layoutBorderTreatment });
                const label = LAYOUT_BORDER_TREATMENT_OPTIONS.find(
                  (option) => option.value === layoutBorderTreatment
                )?.label ?? "Coordinated";
                toast.success(`Applied ${label} radial borders.`, {
                  action: { label: "Undo", onClick: () => useCanvasStore.getState().undo() },
                });
              }}
              onLineStyleChange={(layoutBorderStyle) => {
                applyRadialPalettePatch({ layoutBorderStyle });
                toast.success(`Applied ${layoutBorderStyle} radial border lines.`, {
                  action: { label: "Undo", onClick: () => useCanvasStore.getState().undo() },
                });
              }}
            />
          </Section>
        )}

        {isRadialLayoutSector && (
          <Section label="Radial sector" visible={singleNodeTab === "style"}>
            <p className="text-[9px] leading-snug text-muted-foreground">
              Shift/Ctrl/Command-click sections in the chart to format them together.
            </p>
            <div>
              <p className="mb-1.5 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                {selectedRadialDepth === 1 ? "Branch color" : selectedRadialDepth > 1 ? "Sector color override" : "Center color"}
              </p>
              <ColorSwatchPicker
                value={(d.radialFillColor as string) ?? ""}
                onChange={(value) => setField("radialFillColor", value || undefined)}
                onClear={() => setField("radialFillColor", undefined)}
              />
              {selectedRadialDepth === 1 && (
                <p className="mt-1 text-[9px] leading-snug text-muted-foreground">
                  Descendants automatically receive coordinated gradient shades.
                </p>
              )}
            </div>
            <div>
              <p className="mb-1.5 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Border color</p>
              <ColorSwatchPicker
                value={(d.radialBorderColor as string) ?? "#ffffff"}
                onChange={(value) => setField("radialBorderColor", value || undefined)}
                onClear={() => setField("radialBorderColor", "transparent")}
                size="sm"
              />
            </div>
            <div>
              <p className="mb-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Border thickness</p>
              <ThicknessControl
                value={typeof d.radialBorderWidth === "number" ? d.radialBorderWidth : 1}
                onChange={(value) => setField("radialBorderWidth", value)}
                max={16}
              />
            </div>
            <div>
              <p className="mb-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Border style</p>
              <BorderStylePicker
                value={(d.radialBorderStyle as string) ?? "solid"}
                onChange={(value) => setField("radialBorderStyle", value)}
              />
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 w-full text-[10px]"
              onClick={() => {
                pushHistory();
                updateNodeData(selectedNode.id, {
                  radialFillColor: undefined,
                  radialTextColor: undefined,
                  radialBorderColor: undefined,
                  radialBorderWidth: undefined,
                  radialBorderStyle: undefined,
                });
              }}
            >
              Use automatic appearance
            </Button>
          </Section>
        )}

        {isRadialLayoutSector && (
          <Section
            label="Radial"
            visible={singleNodeTab === hierarchyTab}
          >
            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Chart diameter</p>
                <span className="text-[9px] text-muted-foreground">Whole chart</span>
              </div>
              <div className="flex items-center gap-1.5">
                <Input
                  key={`${radialChartNode?.id ?? "radial"}-diameter-${Math.round(radialChartSize)}`}
                  name="radial-chart-diameter"
                  type="number"
                  min={RADIAL_CHART_MIN_SIZE}
                  max={4096}
                  step={10}
                  defaultValue={Math.round(radialChartSize)}
                  className="h-8 text-xs"
                  onBlur={(event) => resizeHierarchyRadialChart(Number(event.currentTarget.value))}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") event.currentTarget.blur();
                  }}
                />
                <span className="text-[10px] text-muted-foreground">px</span>
              </div>
              <div className="mt-1.5 grid grid-cols-2 gap-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 text-[10px]"
                  onClick={() => resizeHierarchyRadialChart(radialChartSize * 0.9)}
                >
                  Smaller
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 text-[10px]"
                  onClick={() => resizeHierarchyRadialChart(radialChartSize * 1.1)}
                >
                  Larger
                </Button>
              </div>
              <p className="mt-1 text-[9px] leading-snug text-muted-foreground">
                Canvas corner handles remain available while this sector is selected.
              </p>
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Center size</p>
                <span className="text-[9px] text-muted-foreground">Fixed chart share</span>
              </div>
              <SliderControl
                value={typeof radialRootData.radialCenterRatio === "number" ? radialRootData.radialCenterRatio : 28}
                min={14}
                max={58}
                step={1}
                suffix="%"
                onChangeStart={pushHistory}
                onChangeEnd={() => useCanvasStore.getState().setSaveStatus("unsaved")}
                onChange={(value) => {
                  if (radialRootId) updateNodeData(radialRootId, { radialCenterRatio: value });
                }}
              />
            </div>

            <div className="rounded-md border border-border bg-muted/30 px-2 py-1.5">
              <p className="text-[10px] font-medium">Compact one-page sizing</p>
              <p className="text-[9px] leading-snug text-muted-foreground">
                Depth controls redistribute the chart radius without changing the diameter above.
              </p>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-md border border-border px-2 py-1.5">
              <div>
                <p className="text-[10px] font-medium">Equal outermost segments</p>
                <p className="text-[9px] leading-snug text-muted-foreground">
                  Give every terminal segment the same angle, at any depth. Custom sector areas return when switched off.
                </p>
              </div>
              <Switch
                aria-label="Equal outermost segments"
                checked={radialChartData.radialEqualOutermostSegments === true}
                onCheckedChange={(checked) => {
                  if (!radialChartNode) return;
                  pushHistory();
                  updateNodeData(radialChartNode.id, { radialEqualOutermostSegments: checked });
                }}
              />
            </div>

            <div className="flex items-center justify-between gap-3 rounded-md border border-border px-2 py-1.5">
              <div>
                <p className="text-[10px] font-medium">Smart equal label sizes</p>
                <p className="text-[9px] leading-snug text-muted-foreground">
                  Use one readable size for all terminal labels. Chart font size is the maximum.
                </p>
              </div>
              <Switch
                aria-label="Smart equal outermost label sizes"
                checked={radialChartData.radialEqualOutermostLabelSizes === true}
                onCheckedChange={(checked) => {
                  if (!radialChartNode) return;
                  pushHistory();
                  updateNodeData(radialChartNode.id, { radialEqualOutermostLabelSizes: checked });
                }}
              />
            </div>

            <div className="flex items-center justify-between rounded-md border border-border px-2 py-1.5">
              <div>
                <p className="text-[10px] font-medium">Label area guides</p>
                <p className="text-[9px] text-muted-foreground">
                  Show outlines aligned to every canvas label area
                </p>
              </div>
              <Switch
                checked={settings.showLabelBoxGuides === true}
                onCheckedChange={(checked) => setBoardSettings({ showLabelBoxGuides: checked })}
              />
            </div>

            {!selectedIsRadialRoot && (
              <div className="space-y-2.5">
                {selectedRadialDepth > 0 && radialDepthCount > 1 && (
                  <div>
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Depth {selectedRadialDepth} band</p>
                      <span className="text-[9px] text-muted-foreground">Redistributes fixed chart</span>
                    </div>
                    <SliderControl
                      value={selectedRingShare}
                      min={selectedRingMinShare}
                      max={selectedRingMaxShare}
                      step={1}
                      suffix="%"
                      onChangeStart={pushHistory}
                      onChangeEnd={() => useCanvasStore.getState().setSaveStatus("unsaved")}
                      onChange={(value) => {
                        if (!radialRootId) return;
                        const widths = [...radialRingWeights];
                        const index = selectedRadialDepth - 1;
                        const otherTotal = widths.reduce((sum, weight, weightIndex) =>
                          weightIndex === index ? sum : sum + weight, 0);
                        const targetShare = clampControlValue(
                          value / 100,
                          selectedRingMinShare / 100,
                          selectedRingMaxShare / 100
                        );
                        const flexibleShare = radialFlexibleRadius > 0
                          ? clampControlValue(
                              (targetShare * radialAvailableRadius - radialMinimumBand) / radialFlexibleRadius,
                              0.001,
                              0.999
                            )
                          : 1 / Math.max(1, radialDepthCount);
                        widths[index] = Math.max(
                          0.000001,
                          (flexibleShare * Math.max(0.000001, otherTotal)) / Math.max(0.001, 1 - flexibleShare)
                        );
                        const scale = Math.max(...widths, 0.000001);
                        updateNodeData(radialRootId, {
                          radialRingWidths: widths.map((weight) => Math.max(0.000001, weight / scale)),
                        });
                      }}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="mt-1.5 h-7 w-full text-[10px]"
                      onClick={() => {
                        if (!radialRootId) return;
                        pushHistory();
                        updateNodeData(radialRootId, { radialRingWidths: undefined });
                      }}
                    >
                      Balance all depth bands
                    </Button>
                  </div>
                )}
                <div className="mb-1 flex items-center justify-between gap-2">
                  <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Sector area</p>
                  <span className="text-[9px] text-muted-foreground">Relative to siblings</span>
                </div>
                <SliderControl
                  value={typeof d.radialWeight === "number" ? d.radialWeight : 1}
                  min={0.2}
                  max={8}
                  step={0.1}
                  suffix="×"
                  onChangeStart={pushHistory}
                  onChangeEnd={() => useCanvasStore.getState().setSaveStatus("unsaved")}
                  onChange={(value) => updateNodeData(selectedNode.id, { radialWeight: value })}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="mt-1.5 h-7 w-full text-[10px]"
                  onClick={() => setField("radialWeight", undefined)}
                >
                  Use automatic sector size
                </Button>
              </div>
            )}
            {radialRootId && radialChartNode && (
              <div className="grid grid-cols-3 gap-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 px-1 text-[9px]"
                  onClick={() => window.dispatchEvent(new CustomEvent("vidya:apply-measured-layout", {
                    detail: {
                      mode: "matrix",
                      rootId: radialRootId,
                      nodeIds: getSubtree(radialRootId, hierarchy),
                    },
                  }))}
                >
                  Matrix
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 px-1 text-[9px]"
                  onClick={() => window.dispatchEvent(new CustomEvent("vidya:apply-measured-layout", {
                    detail: {
                      mode: "list",
                      rootId: radialRootId,
                      nodeIds: getSubtree(radialRootId, hierarchy),
                    },
                  }))}
                >
                  List
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 gap-1 px-1 text-[9px]"
                  onClick={() => window.dispatchEvent(new CustomEvent("vidya:fitview", {
                    detail: {
                      nodeIds: [radialChartNode.id],
                      mode: "radial",
                      rootId: radialRootId,
                      forceFit: true,
                    },
                  }))}
                >
                  <Maximize2 className="h-3 w-3" />
                  Fit
                </Button>
              </div>
            )}
          </Section>
        )}

        {/* ── Fill ── */}
        {capabilities.surface && !isEditableFrame && !isRadialLayoutSector && (
          <Section label="Fill" visible={singleNodeTab === "style"}>
            <ColorSwatchPicker
              value={resolveFillSourceColor(d) ?? ""}
              onChange={(v) => setField("fillColor", v || undefined)}
              onClear={() => setField("fillColor", undefined)}
            />
            <div className={cn(
              "grid gap-1.5",
              matrixRootNode && parentNode ? "grid-cols-2" : "grid-cols-1"
            )}>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 gap-1.5 text-[10px]"
                disabled={!borderMatchedFillColor(resolveBorderColor(d))}
                title="Set the fill to a lighter shade of the border"
                onClick={() => syncSelectedFillToBorder([selectedNode])}
              >
                <RefreshCw className="h-3 w-3" />
                Match border
              </Button>
              {matrixRootNode && parentNode && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 gap-1.5 text-[10px]"
                  disabled={d.layoutAutoFill !== false}
                  title="Remove this fill override and restore the automatic branch color and depth shade"
                  onClick={() => setField("layoutAutoFill", undefined)}
                >
                  <RotateCcw className="h-3 w-3" />
                  Use auto shade
                </Button>
              )}
            </div>
            {matrixRootNode && selectedMatrixDescendantNodes.length > 0 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 w-full gap-1.5 text-[10px]"
                disabled={matrixDescendantFillOverrideCount === 0}
                title="Clear manual fills below this parent and restore automatic branch colors and depth shades"
                onClick={() => {
                  const resetCount = resetMatrixDescendantFillOverrides(selectedNode.id);
                  if (resetCount > 0) {
                    toast.success(`Restored automatic Matrix colors for ${resetCount} descendant${resetCount === 1 ? "" : "s"}.`);
                  }
                }}
              >
                <RotateCcw className="h-3 w-3" />
                Reset auto colors
                {matrixDescendantFillOverrideCount > 0 ? ` (${matrixDescendantFillOverrideCount})` : ""}
              </Button>
            )}
            <div>
              <div className="mb-1 flex items-center justify-between">
                <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Opacity</p>
              </div>
              <SliderControl
                value={Math.round(resolveEffectiveFillOpacity(d) * 100)}
                onChange={(value) => setField("fillOpacity", value / 100)}
                suffix="%"
              />
            </div>
          </Section>
        )}

        {supportsSurfaceEffects(selectedNode) && !isRadialLayoutSector && (
          <Section label="Effects" visible={singleNodeTab === "style"}>
            <SurfaceEffectsControl data={[d]} onChange={makePatch => {
              pushHistory();
              const current = useCanvasStore.getState().nodes.find(node => node.id === selectedNode.id);
              if (current) updateNodeData(selectedNode.id, makePatch(current.data));
            }} />
          </Section>
        )}

        {supportsIndividualDimensions && (
          <Section label="Dimensions" visible={singleNodeTab === dimensionsTab} defaultOpen>
            <p className="text-[9px] leading-relaxed text-muted-foreground">
              {matrixRootNode
                ? "Set this Matrix item's minimum dimensions. Simple cells use them exactly; aligned or merged cells may grow."
                : "Enter the exact box dimensions. This switches the item to a fixed size and reflows its structured layout when needed."}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                  {matrixRootNode ? "Min width" : "Width"}
                </span>
                <ExactNumberField
                  label={matrixRootNode ? "Selected Matrix item minimum width" : "Selected item width"}
                  value={individualWidth}
                  min={matrixRootNode ? 80 : 60}
                  max={matrixRootNode ? 1200 : 4096}
                  onCommit={(value) => commitIndividualDimension("width", value)}
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                  {matrixRootNode ? "Min height" : "Height"}
                </span>
                <ExactNumberField
                  label={matrixRootNode ? "Selected Matrix item minimum height" : "Selected item height"}
                  value={individualHeight}
                  min={40}
                  max={6000}
                  onCommit={(value) => commitIndividualDimension("height", value)}
                />
              </label>
            </div>
            {hasFixedAspectRatio(selectedNode) && (
              <p className="text-[9px] leading-relaxed text-muted-foreground">
                This shape keeps equal width and height.
              </p>
            )}
            {matrixRootNode && (
              <div className="grid grid-cols-2 gap-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 text-[9px]"
                  onClick={() => commitIndividualDimension("width", undefined)}
                >
                  Auto width
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 text-[9px]"
                  onClick={() => commitIndividualDimension("height", undefined)}
                >
                  Auto height
                </Button>
              </div>
            )}
          </Section>
        )}

        {isContentNode && !isRadialLayoutSector && !matrixRootNode && (
          <Section label="Content fit" visible={singleNodeTab === (embedded ? "text" : "shape")} defaultOpen>
            <div>
              <p className="mb-1.5 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Fit</p>
              <div className="grid grid-cols-3 gap-1" role="radiogroup" aria-label="Text sizing mode">
                {([
                  ["smart", "Smart"],
                  ["height-only", "Keep width"],
                  ["fixed", "Fixed"],
                ] as Array<[AutoSizeMode, string]>).map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    role="radio"
                    aria-checked={autoSizeMode === mode}
                    onClick={() => {
                      if (mode === "smart") fitNodeToStoredContent(selectedNode.id);
                      else setNodeAutoSizeMode(selectedNode.id, mode);
                    }}
                    className={cn(
                      "min-h-8 rounded-md border px-1.5 py-1 text-[10px] font-medium transition-colors",
                      autoSizeMode === mode
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border text-muted-foreground hover:bg-muted hover:text-foreground"
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <p className="mt-1.5 text-[9px] leading-relaxed text-muted-foreground">
                Smart grows with content. Keep width grows vertically. Fixed fits text inside your chosen box.
              </p>
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 w-full gap-1.5 text-xs"
              onClick={() => {
                fitNodeToStoredContent(selectedNode.id);
                toast.success("Fitted to content.", {
                  action: { label: "Undo", onClick: () => useCanvasStore.getState().undo() },
                });
              }}
            >
              <Maximize2 className="h-3.5 w-3.5" /> Fit to content
            </Button>
          </Section>
        )}

        {supportsTextFrame && !isRadialLayoutSector && (
          <Section label="Text frame" visible={singleNodeTab === (supportsShapePadding(selectedNode) ? "shape" : embedded ? (specificLabel ? "specific" : "layout") : "shape")} defaultOpen>
            <div>
              <p className="mb-1.5 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                Frame
              </p>
              <div className="grid grid-cols-3 gap-1" role="radiogroup" aria-label="Text frame style">
                {TEXT_FRAME_OPTIONS.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    role="radio"
                    aria-checked={textFrameStyle === option.id}
                    onClick={() => {
                      if (!selectedNode) return;
                      pushHistory();
                      const rect = getNodeRect(selectedNode);
                      const anchor = option.id === "speech" && !isAttachedExternalNote
                        ? textCalloutAnchor ?? defaultTextCalloutAnchor(
                            { x: rect.x, y: rect.y },
                            getNodeDimensions(selectedNode),
                            textCalloutDirection
                          )
                        : undefined;
                      updateNodeData(selectedNode.id, {
                        textFrameStyle: option.id,
                        textCalloutAnchor: anchor,
                      });
                    }}
                    className={cn(
                      "flex min-h-12 flex-col items-center justify-center gap-1 rounded-md border px-1 py-1.5 text-[10px] font-medium transition-colors",
                      textFrameStyle === option.id
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border text-muted-foreground hover:bg-muted hover:text-foreground"
                    )}
                  >
                    <TextFramePreview style={option.id} />
                    {option.label}
                  </button>
                ))}
              </div>
            </div>

            {textFrameStyle !== "plain" && (
              <div>
                <p className="mb-1.5 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                  {isAttachedExternalNote ? "Parent anchor" : "Pointer direction"}
                </p>
                {!isAttachedExternalNote && (
                  <div className="grid grid-cols-4 gap-1" role="radiogroup" aria-label="Callout pointer direction">
                    {TEXT_CALLOUT_DIRECTIONS.map((option) => {
                      const DirectionIcon = option.id === "top"
                        ? ArrowUp
                        : option.id === "right"
                          ? ArrowRight
                          : option.id === "left" ? ArrowLeft : ArrowDown;
                      return (
                        <button
                          key={option.id}
                          type="button"
                          role="radio"
                          aria-label={`${option.label} pointer`}
                          aria-checked={textCalloutDirection === option.id}
                          title={`${option.label} pointer`}
                          onClick={() => setField("textCalloutDirection", option.id)}
                          className={cn(
                            "flex h-9 items-center justify-center rounded-md border transition-colors",
                            textCalloutDirection === option.id
                              ? "border-primary bg-primary/10 text-primary"
                              : "border-border text-muted-foreground hover:bg-muted hover:text-foreground"
                          )}
                        >
                          <DirectionIcon className="h-4 w-4" />
                        </button>
                      );
                    })}
                  </div>
                )}
                <p className="mt-1.5 text-[9px] leading-relaxed text-muted-foreground">
                  {isAttachedExternalNote
                    ? "Drag the pointer handle anywhere within the parent shape. It keeps that relative position when the parent moves or resizes."
                    : textFrameStyle === "speech"
                    ? "The tip follows its attached shape. Move the bubble alone to stretch only its tail."
                    : "Point the thought dots toward the related content."}
                </p>
                {textFrameStyle === "speech"
                  && (isAttachedExternalNote
                    ? !!textCalloutOwnerAnchor || !!textCalloutAnchor
                    : !!textCalloutAnchor)
                  && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="mt-2 h-7 w-full gap-1.5 text-[10px]"
                    onClick={() => {
                      if (!isAttachedExternalNote) {
                        setField("textCalloutAnchor", undefined);
                        return;
                      }
                      pushHistory();
                      updateNodeData(selectedNode.id, {
                        textCalloutOwnerAnchor: undefined,
                        textCalloutAnchor: undefined,
                      });
                    }}
                  >
                    <RotateCcw className="h-3 w-3" /> Reset {
                      isAttachedExternalNote ? "parent anchor" : "pointer tip"
                    }
                  </Button>
                )}
              </div>
            )}
          </Section>
        )}

            {supportsShapePadding(selectedNode) && !radialChart?.enabled && (
              <Section label="Shape padding" flat visible={singleNodeTab === "shape"} defaultOpen>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                    Shape padding
                  </p>
                  <div className="flex items-center gap-1">
                    {allShapeNodes.length > 1 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-6 px-2 text-[9px]"
                        onClick={() => updateShapePadding(allShapeNodes, shapeTextPadding)}
                      >
                        All text boxes
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-6 px-2 text-[9px]"
                      onClick={() => setField("textPadding", undefined)}
                    >
                      Reset
                    </Button>
                  </div>
                </div>
                <ThicknessControl
                  value={shapeTextPadding}
                  min={0}
                  max={shapeTextPaddingMax}
                  step={1}
                  onChangeStart={pushHistory}
                  onChange={(value) => updateNodeData(selectedNode.id, { textPadding: value })}
                />
                <p className="mt-1 text-[9px] leading-snug text-muted-foreground">
                  Space inside the shape, between its border and text, on all four sides.
                </p>
              </Section>
            )}



        {/* Matrix cells of any node type can be converted to an authored shape. */}
        {canChooseShapeType && !isRadialLayoutSector && (
          <Section label="Shape type" visible={singleNodeTab === (supportsShapePadding(selectedNode) ? "shape" : embedded ? (specificLabel ? "specific" : "layout") : "shape")} defaultOpen>
            <div className="grid grid-cols-3 gap-1">
              {SHAPE_TYPES.map(({ label, value }) => (
                <button key={value}
                  onClick={() => {
                    convertNode(selectedNode.id, "shape", {
                      shapeType: value,
                      borderRadius: undefined,
                      ...(value === "rectangle" ? { cornerRadiusPercent: 0 } : {}),
                      ...(value === "rounded" ? { cornerRadiusPercent: Math.max(40, Number(d.cornerRadiusPercent) || 0) } : {}),
                      ...(value === "flower" && { petalCount: (d.petalCount as number | undefined) ?? 8 }),
                    });
                  }}
                  className={cn("rounded-lg border px-1 py-1.5 text-[10px] text-center hover:bg-muted",
                    d.shapeType === value ? "border-primary bg-primary/10 text-primary font-medium" : "border-border")}>
                  {label}
                </button>
              ))}
            </div>
            {shapeType === "flower" && (
              <div>
                <p className="mb-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Petals</p>
                <SliderControl
                  value={typeof d.petalCount === "number" ? d.petalCount : 8}
                  min={4}
                  max={16}
                  step={1}
                  onChange={(value) => setField("petalCount", value)}
                />
              </div>
            )}
          </Section>
        )}

        {supportsObjectRotation(nodeType, d) && !isRadialLayoutSector && (
          <Section
            label="Transform"
            visible={singleNodeTab === (embedded ? "layout" : isShapeNode ? "shape" : "layout")}
          >
            <div>
              <p className="mb-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Object rotation</p>
              <SliderControl
                value={resolveObjectRotation(nodeType, d)}
                min={-180}
                max={180}
                step={1}
                suffix="deg"
                onChangeStart={pushHistory}
                onChangeEnd={() => useCanvasStore.getState().setSaveStatus("unsaved")}
                onChange={(value) => updateNodeData(selectedNode.id, { objectRotation: value })}
              />
            </div>
          </Section>
        )}

        {isShapeNode && !isRadialLayoutSector && (
          <Section label="Concentric" visible={singleNodeTab === (supportsShapePadding(selectedNode) ? "shape" : embedded ? (specificLabel ? "specific" : "layout") : "shape")} defaultOpen>
            <div className="flex items-center justify-between rounded-lg border border-border px-2 py-1.5">
              <span className="text-[10px] text-muted-foreground">{concentricLayers.length} inner shapes</span>
              <Button
                variant="outline"
                size="sm"
                className="h-7 px-2 text-xs"
                onClick={() => {
                  const nextLayer: ConcentricShapeLayer = {
                    id: generateId(),
                    shapeType: ((shapeType || "rounded") as ShapeType),
                    fillColor: "transparent",
                    fillOpacity: 0.16,
                    borderColor: (d.borderColor as string) ?? (d.color as string) ?? "#4262ff",
                    borderWidth: borderWidth || 2,
                    borderStyle: (d.borderStyle as ConcentricShapeLayer["borderStyle"]) ?? "solid",
                    text: "",
                    textColor: (d.textColor as string) ?? "#111827",
                    fontSize: (d.fontSize as number) ?? 14,
                  };
                  setField("concentricLayers", [...concentricLayers, nextLayer]);
                }}
              >
                <Plus className="mr-1 h-3 w-3" /> Add
              </Button>
            </div>
            {concentricLayers.length > 0 && (
              <div className="space-y-2">
                {concentricLayers.map((layer, index) => (
                  <div key={layer.id} className="rounded-lg border border-border p-2 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] text-muted-foreground">
                        Ring {index + 1} · inset {Math.round(concentricInset(index, concentricLayers.length) * 10) / 10}%
                      </span>
                      <button
                        className="text-[10px] text-destructive hover:underline"
                        onClick={() => setField("concentricLayers", concentricLayers.filter((_, idx) => idx !== index))}
                      >
                        Remove
                      </button>
                    </div>
                    <Input
                      aria-label={`Concentric ring ${index + 1} text`}
                      name={`concentric-ring-${index + 1}-text`}
                      value={layer.text ?? ""}
                      placeholder="Ring text..."
                      className="h-8 text-xs"
                      onChange={(event) => setField("concentricLayers", concentricLayers.map((item, idx) =>
                        idx === index ? { ...item, text: event.target.value } : item
                      ))}
                    />
                    <div className="grid grid-cols-3 gap-1.5">
                      <label className="space-y-1 text-[9px] uppercase tracking-wider text-muted-foreground">
                        Fill
                        <ClearableColorInput
                          aria-label={`Concentric ring ${index + 1} fill color`}
                          name={`concentric-ring-${index + 1}-fill`}
                          value={hexInputColor(layer.fillColor, "#ffffff")}
                          onColorChange={(color) => setField("concentricLayers", concentricLayers.map((item, idx) =>
                            idx === index ? { ...item, fillColor: color } : item
                          ))}
                          onClear={() => setField("concentricLayers", concentricLayers.map((item, idx) =>
                            idx === index ? { ...item, fillColor: "transparent" } : item
                          ))}
                          inputClassName="h-7 w-full rounded border border-border bg-background"
                        />
                      </label>
                      <label className="space-y-1 text-[9px] uppercase tracking-wider text-muted-foreground">
                        Border
                        <ClearableColorInput
                          aria-label={`Concentric ring ${index + 1} border color`}
                          name={`concentric-ring-${index + 1}-border`}
                          value={hexInputColor(layer.borderColor, "#4262ff")}
                          onColorChange={(color) => setField("concentricLayers", concentricLayers.map((item, idx) =>
                            idx === index ? { ...item, borderColor: color } : item
                          ))}
                          onClear={() => setField("concentricLayers", concentricLayers.map((item, idx) =>
                            idx === index ? { ...item, borderColor: "transparent" } : item
                          ))}
                          inputClassName="h-7 w-full rounded border border-border bg-background"
                        />
                      </label>
                      <label className="space-y-1 text-[9px] uppercase tracking-wider text-muted-foreground">
                        Text
                        <ClearableColorInput
                          aria-label={`Concentric ring ${index + 1} text color`}
                          name={`concentric-ring-${index + 1}-text-color`}
                          value={hexInputColor(layer.textColor, "#111827")}
                          onColorChange={(color) => setField("concentricLayers", concentricLayers.map((item, idx) =>
                            idx === index ? { ...item, textColor: color } : item
                          ))}
                          onClear={() => setField("concentricLayers", concentricLayers.map((item, idx) =>
                            idx === index ? { ...item, textColor: undefined } : item
                          ))}
                          inputClassName="h-7 w-full rounded border border-border bg-background"
                        />
                      </label>
                    </div>
                    <div>
                      <p className="mb-1 text-[9px] text-muted-foreground">Text size</p>
                      <SliderControl
                        value={layer.fontSize ?? 14}
                        min={8}
                        max={48}
                        step={1}
                        suffix="px"
                        onChange={(value) => setField("concentricLayers", concentricLayers.map((item, idx) =>
                          idx === index ? { ...item, fontSize: value } : item
                        ))}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Section>
        )}

        {isShapeNode && !isRadialLayoutSector && (
          <Section label="Split chart" visible={singleNodeTab === (supportsShapePadding(selectedNode) ? "shape" : embedded ? (specificLabel ? "specific" : "layout") : "shape")} defaultOpen>
            <div className="flex items-center justify-between rounded-lg border border-border px-2 py-1.5">
              <Label className="text-xs">Radial split</Label>
              <Switch
                checked={!!radialChart?.enabled}
                onCheckedChange={(checked) => {
                  if (checked) enableRadialChart(activeRadialChart);
                  else setRadialChart({ ...(radialChart ?? activeRadialChart), enabled: false });
                }}
              />
            </div>

            {radialChart?.enabled && (
              <div className="space-y-2">
                <div className="rounded-lg border border-border p-2 space-y-2">
                  <Input
                    aria-label="Radial chart center text"
                    name="radial-chart-center-text"
                    value={activeRadialChart.centerText ?? ""}
                    placeholder="Center text..."
                    className="h-8 text-xs"
                    onChange={(event) => setRadialChart({ ...activeRadialChart, centerText: event.target.value, enabled: true })}
                  />
                  <div className="grid grid-cols-2 gap-1.5">
                    <label className="space-y-1 text-[9px] uppercase tracking-wider text-muted-foreground">
                      Center fill
                      <ClearableColorInput
                        aria-label="Radial chart center fill color"
                        name="radial-chart-center-fill"
                        value={hexInputColor(activeRadialChart.centerColor, "#ffffff")}
                        onColorChange={(color) => setRadialChart({ ...activeRadialChart, centerColor: color, enabled: true })}
                        onClear={() => setRadialChart({ ...activeRadialChart, centerColor: "transparent", enabled: true })}
                        inputClassName="h-7 w-full rounded border border-border bg-background"
                      />
                    </label>
                    <label className="space-y-1 text-[9px] uppercase tracking-wider text-muted-foreground">
                      Text
                      <ClearableColorInput
                        aria-label="Radial chart center text color"
                        name="radial-chart-center-text-color"
                        value={hexInputColor(activeRadialChart.centerTextColor, "#111827")}
                        onColorChange={(color) => setRadialChart({ ...activeRadialChart, centerTextColor: color, enabled: true })}
                        onClear={() => setRadialChart({ ...activeRadialChart, centerTextColor: undefined, enabled: true })}
                        inputClassName="h-7 w-full rounded border border-border bg-background"
                      />
                    </label>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <label className="space-y-1 text-[9px] uppercase tracking-wider text-muted-foreground">
                      Split border
                      <ClearableColorInput
                        aria-label="Radial chart split border color"
                        name="radial-chart-split-border-color"
                        value={hexInputColor(activeRadialChart.segmentBorderColor, "#ffffff")}
                        onColorChange={(color) => setRadialChart({ ...activeRadialChart, segmentBorderColor: color, enabled: true })}
                        onClear={() => setRadialChart({ ...activeRadialChart, segmentBorderColor: "transparent", enabled: true })}
                        inputClassName="h-7 w-full rounded border border-border bg-background"
                      />
                    </label>
                    <div>
                      <p className="mb-1 text-[9px] uppercase tracking-wider text-muted-foreground">Border size</p>
                      <SliderControl
                        value={activeRadialChart.segmentBorderWidth ?? 0.8}
                        min={0}
                        max={20}
                        step={0.2}
                        onChange={(value) => setRadialChart({ ...activeRadialChart, segmentBorderWidth: value, enabled: true })}
                      />
                    </div>
                  </div>
                  <div>
                    <p className="mb-1 text-[9px] text-muted-foreground">Center size</p>
                    <SliderControl
                      value={activeRadialChart.centerRadius ?? 14}
                      min={0}
                      max={42}
                      step={1}
                      onChange={(value) => setRadialChart({ ...activeRadialChart, centerRadius: value, enabled: true })}
                    />
                  </div>
                  <div>
                    <p className="mb-1 text-[9px] text-muted-foreground">Center text size</p>
                    <SliderControl
                      value={activeRadialChart.centerFontSize ?? Math.round(Math.max(5, Math.min(36, (activeRadialChart.centerRadius ?? 14) * 0.38)) * 4)}
                      min={2}
                      max={64}
                      step={1}
                      suffix="px"
                      onChange={(value) => setRadialChart({ ...activeRadialChart, centerFontSize: value, enabled: true })}
                    />
                  </div>
                  <div>
                    <p className="mb-1 text-[9px] text-muted-foreground">Sector rotation</p>
                    <SliderControl
                      value={activeRadialChart.rotation ?? 0}
                      min={-180}
                      max={180}
                      step={1}
                      suffix="deg"
                      onChange={(value) => setRadialChart({ ...activeRadialChart, rotation: value, enabled: true })}
                    />
                  </div>
                  <div className="flex items-center justify-between rounded-md border border-border px-2 py-1.5">
                    <div>
                      <p className="text-[10px] font-medium">Debug label boxes</p>
                      <p className="text-[9px] text-muted-foreground">
                        Show computed label bounds across the whole canvas
                      </p>
                    </div>
                    <Switch
                      checked={settings.showLabelBoxGuides === true}
                      onCheckedChange={(checked) => setBoardSettings({ showLabelBoxGuides: checked })}
                    />
                  </div>
                </div>

                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 w-full text-xs"
                  onClick={() => {
                    const rings = activeRadialChart.rings ?? [];
                    const previous = rings.at(-1);
                    const ring: RadialChartRing = {
                      id: generateId(),
                      segmentCount: previous?.segmentCount ?? 8,
                    };
                    setRadialChart({
                      ...activeRadialChart,
                      enabled: true,
                      rings: [...rings, { ...ring, segments: normalizeRadialSegments(ring) }],
                    });
                  }}
                >
                  <Plus className="mr-1 h-3 w-3" /> Add ring
                </Button>

                <div className="space-y-2">
                  {(activeRadialChart.rings ?? []).map((ring, ringIndex) => {
                    const segments = normalizeRadialSegments(ring);
                    const parentAssignments = radialParentAssignments(activeRadialChart.rings ?? [], ringIndex);
                    return (
                      <details key={ring.id} className="group rounded-lg border border-border">
                        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-2 py-2 marker:content-none">
                          <span className="flex min-w-0 items-center gap-1.5 text-[10px] font-medium">
                            <ChevronRight className="h-3 w-3 shrink-0 transition-transform group-open:rotate-90" />
                            Chart ring {ringIndex + 1}
                            <span className="font-normal text-muted-foreground">{ring.segmentCount} sections · {ring.thickness ?? 1}×</span>
                          </span>
                          <button
                            className="text-[10px] text-destructive hover:underline"
                            onClick={(event) => {
                              event.preventDefault();
                              event.stopPropagation();
                              setRadialChart({
                                ...activeRadialChart,
                                enabled: true,
                                rings: (activeRadialChart.rings ?? []).filter((_, idx) => idx !== ringIndex),
                              });
                            }}
                          >
                            Remove
                          </button>
                        </summary>
                        <div className="space-y-2 border-t border-border/70 p-2">
                        <div>
                          <p className="mb-1 text-[9px] text-muted-foreground">Segments</p>
                          <ChildCountInput
                            ariaLabel={`Ring ${ringIndex + 1} segment count`}
                            name={`radial-ring-${ringIndex + 1}-segment-count`}
                            value={ring.segmentCount}
                            minValue={1}
                            onCommit={(value) => updateRadialRing(ringIndex, { segmentCount: value })}
                          />
                        </div>
                        <div>
                          <p className="mb-1 text-[9px] text-muted-foreground">Ring width</p>
                          <SliderControl
                            value={ring.thickness ?? 1}
                            min={0.1}
                            max={10}
                            step={0.1}
                            suffix="×"
                            onChange={(value) => updateRadialRing(ringIndex, { thickness: value })}
                          />
                        </div>
                        <div data-ring-segments className="max-h-64 space-y-1.5 overflow-y-auto pr-1">
                          {segments.map((segment, segmentIndex) => {
                            const assignment = parentAssignments[segmentIndex];
                            const startsParentGroup = !!assignment && (
                              segmentIndex === 0 || parentAssignments[segmentIndex - 1]?.parentIndex !== assignment.parentIndex
                            );
                            const parentGroupKey = assignment ? `${ring.id}:${assignment.parentIndex}` : "";
                            const parentGroupOpen = !assignment || openRadialParentGroups.has(parentGroupKey);
                            return (
                            <div
                              key={segment.id}
                              className="space-y-1"
                              data-parent-group={assignment?.parentIndex}
                              data-child-index={assignment?.childIndex}
                              hidden={!!assignment && assignment.childIndex > 0 && !parentGroupOpen}
                            >
                              {startsParentGroup && (
                                <button
                                  type="button"
                                  className="sticky top-0 z-10 flex w-full items-center gap-1.5 rounded bg-muted px-1.5 py-1 text-left text-[9px] font-medium shadow-sm"
                                  onClick={() => {
                                    setOpenRadialParentGroups((current) => {
                                      const next = new Set(current);
                                      if (next.has(parentGroupKey)) next.delete(parentGroupKey);
                                      else next.add(parentGroupKey);
                                      return next;
                                    });
                                  }}
                                >
                                  <ChevronRight className={cn("h-3 w-3 shrink-0 transition-transform", parentGroupOpen && "rotate-90")} />
                                  <span
                                    className="h-2.5 w-2.5 shrink-0 rounded-sm border border-border"
                                    style={{ backgroundColor: assignment.parent.fillColor ?? "transparent" }}
                                  />
                                  <span className="min-w-0 flex-1 truncate">
                                    Ring {ringIndex} section {assignment.parentIndex + 1}: {assignment.parent.text?.trim() || "Untitled"}
                                  </span>
                                  <span className="shrink-0 text-muted-foreground">
                                    {assignment.childCount} {assignment.childCount === 1 ? "child" : "children"}
                                  </span>
                                </button>
                              )}
                            <div
                              data-child-editor
                              hidden={!!assignment && !parentGroupOpen}
                              className="space-y-1.5 rounded-md border border-border/70 p-1.5"
                            >
                              {assignment && (
                                <p className="text-[9px] text-muted-foreground">
                                  Child {assignment.childIndex + 1} of {assignment.childCount}
                                </p>
                              )}
                              <div className="grid grid-cols-[1fr_28px_28px] items-center gap-1.5">
                                <Input
                                  aria-label={`Ring ${ringIndex + 1} segment ${segmentIndex + 1} text`}
                                  name={`radial-ring-${ringIndex + 1}-segment-${segmentIndex + 1}-text`}
                                  value={segment.text ?? ""}
                                  placeholder="Enter label (blank is hidden)"
                                  className="h-7 text-xs"
                                  onChange={(event) => updateRadialSegment(ringIndex, segmentIndex, { text: event.target.value })}
                                />
                                <ClearableColorInput
                                  aria-label={`Ring ${ringIndex + 1} segment ${segmentIndex + 1} fill color`}
                                  name={`radial-ring-${ringIndex + 1}-segment-${segmentIndex + 1}-fill`}
                                  value={hexInputColor(segment.fillColor, RADIAL_SEGMENT_COLORS[segmentIndex % RADIAL_SEGMENT_COLORS.length])}
                                  onColorChange={(color) => updateRadialSegment(ringIndex, segmentIndex, { fillColor: color })}
                                  onClear={() => updateRadialSegment(ringIndex, segmentIndex, { fillColor: "transparent" })}
                                  inputClassName="h-7 w-7 rounded border border-border bg-background"
                                  compact
                                />
                                <ClearableColorInput
                                  aria-label={`Ring ${ringIndex + 1} segment ${segmentIndex + 1} text color`}
                                  name={`radial-ring-${ringIndex + 1}-segment-${segmentIndex + 1}-text-color`}
                                  value={hexInputColor(segment.textColor, "#111827")}
                                  onColorChange={(color) => updateRadialSegment(ringIndex, segmentIndex, { textColor: color })}
                                  onClear={() => updateRadialSegment(ringIndex, segmentIndex, { textColor: undefined })}
                                  inputClassName="h-7 w-7 rounded border border-border bg-background"
                                  compact
                                />
                              </div>
                              {ringIndex < (activeRadialChart.rings ?? []).length - 1 && (
                                <div>
                                  <p className="mb-1 text-[9px] text-muted-foreground">
                                    Sections in ring {ringIndex + 2}
                                  </p>
                                  <div className="flex items-center gap-1.5">
                                    <div className="min-w-0 flex-1">
                                      <ChildCountInput
                                        ariaLabel={`Ring ${ringIndex + 1} segment ${segmentIndex + 1} child section count`}
                                        name={`radial-ring-${ringIndex + 1}-segment-${segmentIndex + 1}-children`}
                                        value={segment.childCount ?? 1}
                                        onCommit={(value) => updateRadialChildCount(ringIndex, segmentIndex, value)}
                                      />
                                    </div>
                                    <Button
                                      type="button"
                                      variant={segment.childCount === 0 ? "default" : "outline"}
                                      size="sm"
                                      className="h-7 px-2 text-[10px]"
                                      onClick={() => updateRadialChildCount(ringIndex, segmentIndex, 0)}
                                    >
                                      {segment.childCount === 0 ? "Merged" : "Merge"}
                                    </Button>
                                  </div>
                                  <p className="mt-1 text-[9px] text-muted-foreground">
                                    Set to 0 to merge through ring {ringIndex + 2}
                                  </p>
                                </div>
                              )}
                              <div>
                                <p className="mb-1 text-[9px] text-muted-foreground">Text size</p>
                                <SliderControl
                                  value={segment.fontSize ?? 16}
                                  min={1}
                                  max={64}
                                  step={1}
                                  suffix="px"
                                  onChange={(value) => updateRadialSegment(ringIndex, segmentIndex, { fontSize: value })}
                                />
                              </div>
                              <div>
                                <p className="mb-1 text-[9px] text-muted-foreground">Text angle</p>
                                <SliderControl
                                  value={segment.textRotation ?? 0}
                                  min={-180}
                                  max={180}
                                  step={5}
                                  suffix="deg"
                                  onChange={(value) => updateRadialSegment(ringIndex, segmentIndex, { textRotation: value })}
                                />
                              </div>
                            </div>
                            </div>
                          );})}
                        </div>
                        </div>
                      </details>
                    );
                  })}
                </div>
              </div>
            )}
          </Section>
        )}

        {/* ── Border ── */}
        {capabilities.surface && !isEditableFrame && !isRadialLayoutSector && (
          <Section label="Border" visible={singleNodeTab === "style"}>
            {matrixRootNode && (
              <p className="rounded-md border border-border bg-muted/20 p-2 text-[9px] leading-snug text-muted-foreground">
                Matrix uses one continuous chart grid. Changing this item&apos;s
                thickness creates a separate local outline; use Chart borders
                for coordinated color and line pattern.
              </p>
            )}
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                  Color
                </p>
                {hasAutomaticBorder && (
                  <span className="text-[9px] text-muted-foreground">
                    {usesAutomaticBorder ? "Automatic" : "Manual"}
                  </span>
                )}
              </div>
              <ColorSwatchPicker
                value={renderedBorderColor(selectedNode.type, d) ?? ""}
                onChange={(v) => setField("borderColor", v || undefined)}
                onClear={() => setField("borderColor", "transparent")}
              />
            </div>

            <div>
              <p className="mb-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Thickness</p>
              <ThicknessControl value={effectiveBorderWidth} onChange={(v) => setField("borderWidth", v)} />
            </div>

            <div>
              <p className="mb-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Style</p>
              <BorderStylePicker value={effectiveBorderStyle} onChange={(v) => setField("borderStyle", v)} />
            </div>

            {hasAutomaticBorder && !usesAutomaticBorder && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 w-full text-[10px]"
                onClick={() => {
                  pushHistory();
                  updateNodeData(selectedNode.id, { layoutAutoBorder: undefined });
                }}
              >
                <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                Restore automatic border
              </Button>
            )}

            {supportsRadius && (
              <div>
                <p className="mb-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Corner radius</p>
                <SliderControl
                  value={borderRadius}
                  onChange={(value) => updateNodeData(selectedNode.id, { cornerRadiusPercent: value, borderRadius: undefined })}
                  onChangeStart={pushHistory}
                  suffix="%"
                />
                <div className="flex justify-between text-[9px] text-muted-foreground mt-0.5">
                  <span>Sharp</span><span>Pill</span>
                </div>
              </div>
            )}
          </Section>
        )}

        {/* ── Extra border layers ── */}
        {isContentNode && !isRadialLayoutSector && !hasFramedTextObject && (
          <Section label="Extra borders" visible={singleNodeTab === "style"}>
            {borderLayers.map((layer, i) => (
              <div key={layer.id} className="rounded-lg border border-border p-2 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] text-muted-foreground">Layer {i + 1}</span>
                  <button onClick={() => setField("borderLayers", borderLayers.filter((_, idx) => idx !== i))}
                    className="text-[10px] text-destructive hover:underline">Remove</button>
                </div>
                <ColorSwatchPicker
                  value={layer.color}
                  onChange={(c) => setField("borderLayers", borderLayers.map((l, idx) => idx === i ? { ...l, color: c } : l))}
                  onClear={() => setField("borderLayers", borderLayers.map((l, idx) => idx === i ? { ...l, color: "transparent" } : l))}
                  size="sm"
                />
                <div>
                  <p className="mb-1 text-[10px] text-muted-foreground">Thickness</p>
                  <ThicknessControl value={layer.width}
                    onChange={(v) => setField("borderLayers", borderLayers.map((l, idx) => idx === i ? { ...l, width: v } : l))} />
                </div>
                <div>
                  <p className="mb-1 text-[10px] text-muted-foreground">Style</p>
                  <BorderStylePicker value={layer.style}
                    onChange={(s) => setField("borderLayers", borderLayers.map((l, idx) => idx === i ? { ...l, style: s } : l))} />
                </div>
              </div>
            ))}
            <Button variant="outline" size="sm" className="w-full h-7 text-xs"
              onClick={() => setField("borderLayers", [...borderLayers, { id: generateId(), color: "#6366f1", width: 2, style: "solid" } as BorderLayer])}>
              <Plus className="h-3 w-3 mr-1" /> Add border layer
            </Button>
          </Section>
        )}

        {/* ── Internal fill regions ── */}
        {isContentNode && !isRadialLayoutSector && !hasFramedTextObject && (
          <Section label="Fill regions" visible={singleNodeTab === (embedded ? "style" : "shape")}>
            {/* Region color */}
            <div>
              <p className="mb-1.5 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Region color</p>
              <ColorSwatchPicker
                value={drawingRegionColor}
                onChange={setDrawingRegionColor}
                onClear={() => setDrawingRegionColor("transparent")}
                size="sm"
              />
            </div>

            {/* Region opacity */}
            <div>
              <div className="mb-1 flex items-center justify-between">
                <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Region opacity</p>
              </div>
              <SliderControl
                value={Math.round(drawingRegionOpacity * 100)}
                onChange={(value) => setDrawingRegionOpacity(value / 100)}
                suffix="%"
              />
            </div>

            {/* Draw / Stop freeform button */}
            <Button
              variant={isDrawing ? "destructive" : "default"}
              size="sm"
              className="w-full h-8 text-xs gap-1.5"
              onClick={() => setDrawingModeNodeId(isDrawing ? null : selectedNode.id)}
            >
              {isDrawing
                ? <><StopCircle className="h-3.5 w-3.5" />Stop drawing</>
                : <><Pencil className="h-3.5 w-3.5" />Free-draw region</>}
            </Button>
            {isDrawing && (
              <p className="text-[10px] text-muted-foreground text-center">
                Click &amp; drag inside the node to draw a region
              </p>
            )}

            {/* Add predefined shape regions */}
            <div>
              <p className="mb-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Add shape fill</p>
              <div className="grid grid-cols-3 gap-1">
                {([
                  ["rect", "Rect"], ["circle", "Circle"], ["ellipse", "Ellipse"],
                  ["diamond", "Diamond"], ["triangle", "Triangle"],
                ] as [string, string][]).map(([kind, label]) => (
                  <button key={kind}
                    onClick={() => {
                      pushHistory();
                      updateNodeData(selectedNode.id, {
                        internalFillRegions: [...fillRegions, {
                          id: generateId(),
                          kind,
                          rect: { x: 30, y: 30, w: 40, h: 40 },
                          fillColor: drawingRegionColor,
                          opacity: drawingRegionOpacity,
                          createdAt: new Date().toISOString(),
                        } as InternalFillRegion],
                      });
                    }}
                    className="rounded-lg border border-border px-1 py-1.5 text-[10px] hover:bg-muted text-center">
                    {label}
                  </button>
                ))}
              </div>
              <p className="mt-1 text-[9px] text-muted-foreground text-center">Select the node, then drag to move / resize</p>
            </div>

            {/* Existing regions */}
            {fillRegions.length > 0 && (
              <div className="space-y-2 pt-1">
                {fillRegions.map((r, i) => (
                  <div key={r.id} className="rounded-lg border border-border p-2 space-y-1.5">
                    <div className="flex items-center gap-2">
                      <div className="h-5 w-5 flex-none rounded-full border border-border" style={{ backgroundColor: r.fillColor }} />
                      <span className="flex-1 text-[10px] text-muted-foreground capitalize">{r.kind ?? "free"} {i + 1}</span>
                      <button onClick={() => setField("internalFillRegions", fillRegions.filter((_, idx) => idx !== i))}
                        className="text-[10px] text-destructive hover:underline">Del</button>
                    </div>
                    <ColorSwatchPicker value={r.fillColor}
                      onChange={(c) => setField("internalFillRegions", fillRegions.map((x, idx) => idx === i ? { ...x, fillColor: c } : x))}
                      onClear={() => setField("internalFillRegions", fillRegions.map((x, idx) => idx === i ? { ...x, fillColor: "transparent" } : x))}
                      size="sm" />
                    <div>
                      <p className="mb-1 text-[9px] text-muted-foreground">Opacity</p>
                      <SliderControl
                        value={Math.round((r.opacity ?? 0.18) * 100)}
                        onChange={(value) => setField("internalFillRegions", fillRegions.map((x, idx) => idx === i ? { ...x, opacity: value / 100 } : x))}
                        suffix="%"
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Section>
        )}

        {/* ── Convert to ── */}
        {isContentNode && !isRadialLayoutSector && (
          <Section label="Convert to" visible={singleNodeTab === "data"}>
            <div className="grid grid-cols-2 gap-1">
              {CONVERT_TYPES.filter((t) => t.value !== nodeType).map(({ label, value }) => (
                <button key={value}
                  onClick={() => {
                    const extra: Record<string, unknown> = {};
                    if (value === "shape")   extra.shapeType = "rounded";
                    if (value === "mindmap") extra.color ??= "#818cf8";
                    if (value === "sticky")  extra.color ??= "yellow";
                    convertNode(selectedNode.id, value, extra);
                  }}
                  className="rounded-lg border border-border px-2 py-1.5 text-[10px] hover:bg-muted text-center">
                  {label}
                </button>
              ))}
            </div>
          </Section>
        )}

        {/* ── Sanskrit ── */}
        {isSanskrit && (
          <Section label="Sanskrit" visible={singleNodeTab === "data"}>
            {"devanagari" in d && <div><Label className="text-xs">Devanāgarī</Label>
              <Textarea aria-label="Devanagari text" name="devanagari" value={(d.devanagari as string) ?? ""} onChange={(e) => setField("devanagari", e.target.value)} className="mt-1 font-devanagari text-base" rows={2} /></div>}
            {"iast" in d && <div><Label className="text-xs">IAST</Label>
              <Textarea aria-label="IAST text" name="iast" value={(d.iast as string) ?? ""} onChange={(e) => setField("iast", e.target.value)} className="mt-1 italic text-sm" rows={2} /></div>}
            {"translation" in d && <div><Label className="text-xs">Translation</Label>
              <Textarea aria-label="Translation text" name="translation" value={(d.translation as string) ?? ""} onChange={(e) => setField("translation", e.target.value)} className="mt-1 text-sm" rows={2} /></div>}
            {"title" in d && <div><Label className="text-xs">Title</Label>
              <Input aria-label="Node title" name="node-title" value={(d.title as string) ?? ""} onChange={(e) => setField("title", e.target.value)} className="mt-1 h-8 text-sm" /></div>}
            {"displayMode" in d && <div><Label className="text-xs">Display mode</Label>
              <Select value={(d.displayMode as string) ?? "both-stacked"} onValueChange={(v) => setField("displayMode", v)}>
                <SelectTrigger className="mt-1 h-8 text-sm"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="devanagari">Devanāgarī only</SelectItem>
                  <SelectItem value="iast">IAST only</SelectItem>
                  <SelectItem value="both-stacked">Both stacked</SelectItem>
                  <SelectItem value="both-side">Side-by-side</SelectItem>
                </SelectContent>
              </Select></div>}
          </Section>
        )}

        {/* ── Script ── */}
        {"scriptMode" in d && (
          <Section label="Script" visible={singleNodeTab === "data"}>
            <Select value={(d.scriptMode as string) ?? "plain"} onValueChange={(v) => setField("scriptMode", v)}>
              <SelectTrigger className="h-8 text-sm"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="plain">Plain</SelectItem>
                <SelectItem value="devanagari">Devanāgarī</SelectItem>
                <SelectItem value="iast">IAST</SelectItem>
                <SelectItem value="mixed">Mixed</SelectItem>
              </SelectContent>
            </Select>
          </Section>
        )}

        {/* ── Tags ── */}
        <Section label="Tags" visible={singleNodeTab === "data"}>
          <Input value={((d.tags as string[]) ?? []).join(", ")}
            aria-label="Tags"
            name="tags"
            onChange={(e) => setField("tags", e.target.value.split(",").map((t) => t.trim()).filter(Boolean))}
            placeholder="comma separated…" className="h-8 text-xs" />
          <div className="flex flex-wrap gap-1 pt-1">
            {SANSKRIT_TAG_SUGGESTIONS.slice(0, 8).map((tag) => (
              <button key={tag} className="rounded-full bg-muted px-2 py-0.5 text-[10px] hover:bg-accent font-devanagari"
                onClick={() => {
                  const tags = (d.tags as string[]) ?? [];
                  if (!tags.includes(tag)) setField("tags", [...tags, tag]);
                }}>{tag}</button>
            ))}
          </div>
        </Section>

        {/* ── Notes ── */}
        <Section label="Notes" visible={singleNodeTab === "data"}>
          <Textarea value={(d.notes as string) ?? ""} onChange={(e) => setField("notes", e.target.value)}
            aria-label="Private notes" name="notes" rows={3} className="text-sm" placeholder="Private notes…" />
        </Section>
      </div>
    </aside>
  );
}
