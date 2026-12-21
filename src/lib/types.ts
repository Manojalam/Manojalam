import type { Node, Edge, Viewport } from "@xyflow/react";
import type { SymbolAppearance } from "./text-tools";

export type ScriptMode = "plain" | "devanagari" | "iast" | "mixed";
export type BoardStorageMode = "local" | "supabase";
export type SanskritDisplayMode = "devanagari" | "iast" | "both-stacked" | "both-side";
export type GrammarCategory =
  | "sandhi"
  | "samasa"
  | "vibhakti"
  | "tinganta"
  | "krdanta"
  | "taddhita"
  | "avyaya"
  | "chandas"
  | "alankara"
  | "other";
export type MemorizationStatus = "new" | "learning" | "memorized";
/** Canonical authored-shape catalog shared by controls, geometry, and tests. */
export const SHAPE_TYPES = [
  "rectangle",
  "rounded",
  "circle",
  "ellipse",
  "diamond",
  "capsule",
  "callout",
  "triangle",
  "hexagon",
  "star",
  "arrow",
  "parallelogram",
  "trapezoid",
  "document",
  "database",
  "predefinedProcess",
  "delay",
  "cloud",
  "offPageConnector",
  "flower",
  "leaf",
] as const;
export type ShapeType = typeof SHAPE_TYPES[number];
export type CanvasTool =
  | "select"
  | "pan"
  | "mindmap"
  | "sticky"
  | "text"
  | "shape"
  | "table"
  | "connector"
  | "frame"
  | "pen"
  | "image"
  | "sanskrit"
  | "shloka"
  | "grammar";
export type SaveStatus = "saved" | "saving" | "unsaved" | "error";
export type EdgeCurveStyle = "smooth" | "straight" | "step";
export type ConnectorPathStyle = "solid" | "dashed" | "dotted" | "double";
export type MatrixDensity = "compact" | "comfortable" | "presentation";
export type MatrixOrientation = "horizontal" | "vertical";
export type MatrixChildFlow = "row" | "column";
export interface MatrixLevelLayout {
  orientation?: MatrixOrientation;
  childFlow?: MatrixChildFlow;
}
export type MatrixLevelLayouts = Record<string, MatrixLevelLayout>;
export type MatrixLevelDimensions = Record<string, { width?: number; height?: number }>;
export type MatrixIncompleteRowMode = "stretch" | "empty";
export type MatrixFoldRootMode = "continuous" | "divided";
export type ListFoldRootMode = "expanded" | "divided";

export interface MatrixFoldRepeatedCell {
  sourceNodeId: string;
  role: "header" | "category" | "cell";
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface MatrixFoldSectionPresentation {
  x: number;
  y: number;
  width: number;
  height: number;
  repeatedCells: MatrixFoldRepeatedCell[];
}
export interface MatrixGeneratedEmptySlot {
  /** Real row peer whose fill continues into this empty position. */
  sourceNodeId?: string;
  /** Position relative to the Matrix root's top-left presentation bounds. */
  x: number;
  y: number;
  width: number;
  height: number;
}
export type AutoSizeMode = "smart" | "height-only" | "fixed";
export type BoardColorMode = "auto" | "custom" | "transparent";
export type BoardTexture = "none" | "paper" | "linen" | "grain" | "chalkboard";

export type RadialColorScheme =
  | "spectrum"
  | "sanskrit"
  | "lotus"
  | "ocean"
  | "forest"
  | "scholar";

export type LayoutColorPattern =
  | "single"
  | "flow"
  | "gentle"
  | "duotone"
  | "alternating"
  | "curated"
  | "sectioned";

export type LayoutBorderTreatment =
  | "coordinated"
  | "hierarchy"
  | "soft"
  | "neutral"
  | "none";

export type LayoutBorderLineStyle = "solid" | "dashed" | "dotted";

export type LayoutTextTreatment =
  | "uniform-level"
  | "contrast"
  | "hierarchy"
  | "uniform-dark"
  | "uniform-light";

/** @deprecated Use LayoutColorPattern. Retained for persisted Matrix boards. */
export type MatrixRowColorPattern = LayoutColorPattern;

export interface LayoutVisualStyle {
  rootId: string;
  mode: LayoutMode;
  scheme: RadialColorScheme;
  depth: number;
  branchIndex: number;
  fillColor: string;
  /** Palette fill before a local Matrix level color; keeps shared backdrops stable. */
  paletteFillColor?: string;
  /** Optional generated CSS gradient layered over the automatic fill. */
  fillGradient?: string;
  /** Optional generated surface treatment paired with an automatic fill. */
  surfaceEffects?: { preset: SurfaceEffectPreset; depth: number; strength: number; angle: number }[];
  surfaceEffect?: SurfaceEffectPreset;
  surfaceEffectDepth?: number;
  surfaceEffectStrength?: number;
  surfaceEffectAngle?: number;
  borderColor: string;
  textColor: string;
  accentColor: string;
  borderWidth: number;
  borderStyle: LayoutBorderLineStyle;
  fontSize: number;
}

export interface ActiveTextSelection {
  /** Identifies the live editor, including cells sharing one table node. */
  editorId?: string;
  underline?: boolean;
  strike?: boolean;
  superscript?: boolean;
  subscript?: boolean;
  textColorMixed?: boolean;
  lineSpacing?: number;
  paragraphIndent?: number;
  firstLineIndent?: number;
  tabSize?: number;
  nodeId: string;
  hasSelection: boolean;
  bold: boolean;
  italic: boolean;
  fontSize?: number;
  fontFamily?: string;
  textColor?: string;
  highlightColor?: string;
  textAlign?: "left" | "center" | "right" | "justify";
}

/** Inline formatting captured by the one-shot format painter. */
export interface InlineTextFormatSnapshot {
  bold: boolean;
  italic: boolean;
  strike: boolean;
  underline: boolean;
  superscript: boolean;
  subscript: boolean;
  fontSize?: string;
  fontFamily?: string;
  textColor?: string;
  highlightColor?: string;
  textAlign: "left" | "center" | "right" | "justify";
}

export type InlineTextFormatKey =
  | "underline"
  | "strike"
  | "superscript"
  | "subscript"
  | "fontWeight"
  | "fontStyle"
  | "fontSize"
  | "fontFamily"
  | "textColor"
  | "textHighlightColor"
  | "textAlign"
  | "lineSpacing"
  | "paragraphIndent"
  | "firstLineIndent"
  | "tabSize";

export interface InlineTextFormatDetail {
  nodeId: string;
  key: InlineTextFormatKey;
  value: unknown;
}

export type LayoutMode =
  | "freeForm"
  | "fromParentFreeForm"
  | "mindMap"
  | "horizontal"
  | "vertical"
  | "list"
  | "topDown"
  | "linear"
  | "radial"
  | "matrix";

export type TextVerticalAlign = "top" | "middle" | "bottom";

export interface ConnectorLabelPreset {
  label: string;
  /** Default text color copied to a connector when this shortcut is applied. */
  color?: string;
  /** Also copy the preset color to the connector path when applied. */
  syncConnectorColor?: boolean;
}

export interface TemplateTextRole { id: string; name: string; color: string }
export interface BoardStyleTemplate {
  id: string;
  name: string;
  style: Record<string, unknown>;
  roles: TemplateTextRole[];
  sample: { type: string; text: string; richText: string; width: number; height: number };
}

export interface SampleLabel {
  id: string;
  name: string;
  kind: "text" | "sutra" | "number";
  color: string;
  fontSize: number;
  fontFamily: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  lineHeight: number;
  background: string;
  borderColor: string;
  padding: number;
}

export interface SampleCardTemplate {
  table?: import("./canvas/table").CanvasTable;
  id: string;
  name: string;
  richText: string;
  labels: SampleLabel[];
  style: Record<string, unknown>;
  width: number;
  height: number;
}

export interface SampleCardEntry {
  id: string;
  values: Record<string, { text: string; href?: string; richText?: string; paragraphStyle?: string }>;
}

export interface CardTemplateField {
  id: string;
  label: string;
  color: string;
  kind: "text" | "multiline" | "link" | "sutra" | "constant" | "multipart";
  parts?: CardTemplateField[];
  /** A field or an entire multipart set can repeat independently within a row. */
  repeatable?: boolean;
  maxOccurrences?: number;
  copyOnFieldRepeat?: boolean;
  rowRepeatMode?: "copy" | "structure" | "fresh";
  prefix?: string;
  separator?: string;
  suffix?: string;
  /** Add a space before the next visible sibling unless explicitly joined. */
  spaceAfter?: boolean;
  showWhenEmpty?: boolean;
  /** Defaults to true for existing templates. Constants follow their display rules. */
  copyOnRepeat?: boolean;
  constantText?: string;
  /** Render fixed text even when the row has no filled inputs. */
  constantAlways?: boolean;
  /** Omit to show when any input in this row is filled. */
  constantWhenFieldId?: string;
  fontFamily?: string;
  fontSize?: number;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  superscript?: boolean;
  subscript?: boolean;
  highlightColor?: string;
}

export interface CardTemplateRow {
  /** This row stays visible as the heading for its child rows. */
  collapsible?: boolean;
  collapsedByDefault?: boolean;
  collapseParentId?: string;
  id: string;
  indent: number;
  textAlign?: "left" | "center" | "right" | "justify";
  lineSpacing?: number;
  fields: CardTemplateField[];
}

/** Links point to stable leaf field IDs, including text parts of a multi-part field. */
export interface CardTemplateFieldLink {
  from: string;
  to: string;
  mode: "live" | "once";
}

export interface BoardCardTemplate {
  id: string;
  name: string;
  starter?: "homework";
  rows: CardTemplateRow[];
  fieldLinks?: CardTemplateFieldLink[];
  style: { fillColor: string; borderColor: string; textColor: string; fontFamily?: string; fontSize: number; lineSpacing: number; width: number };
}

export type CardFieldValues = Record<string, {
  text: string; href?: string; richText?: string; paragraphStyle?: string;
  /** Extra occurrence IDs in display order, separate from punctuation. */
  occurrenceIds?: string[];
  /** Position of the original multipart group. Its linked fields keep their historic keys. */
  primaryGroupIndex?: number;
  sutraSlots?: number;
  sutraSeparator?: string;
  /** During an idle save, a one-time copy still follows its source until the field loses focus. */
  pendingCopyFrom?: string;
}>;

export interface CardRowRepeat {
  newLine?: boolean;
  id: string;
  rowId: string;
  /** Placement beside a different template row. rowId still defines the fields. */
  anchorRowId?: string;
  position?: "before" | "after";
  values: CardFieldValues;
}

export interface CardSection {
  /** Local display order of original row IDs and repeat IDs, independent of the shared design. */
  rowOrder?: string[];
  /** Template rows removed from this instance, without changing the shared design. */
  deletedRowIds?: string[];
  /** Local text/layout edits, reconciled when structured values change. */
  editedText?: { html: string; baseline: string };
  id: string;
  values: CardFieldValues;
  extraRows: string[];
  rowRepeats?: CardRowRepeat[];
}

export interface BoardSettings {
  sampleTemplates?: SampleCardTemplate[];
  cardTemplates?: BoardCardTemplate[];
  styleTemplates?: BoardStyleTemplate[];
  background: "dots" | "grid" | "plain";
  theme: "light" | "dark" | "system";
  snapToGrid: boolean;
  /** @deprecated Legacy board-wide option; migrated to branch-local node scopes on load. */
  hierarchicalNumbering?: boolean;
  /** @deprecated Legacy board-wide format; migrated to branch-local node scopes on load. */
  hierarchicalNumberingFormat?: "outline" | "sibling";
  /** Show editor-only outlines for label layout areas across the canvas. */
  showLabelBoxGuides?: boolean;
  defaultScriptMode: ScriptMode;
  defaultNodeColor: string;
  defaultFont: string;
  /** Board-wide default applied to shapes, notes, text blocks, and mind-map nodes. */
  defaultFontSize: number;
  /** Whether the canvas follows the app theme, uses a fixed color, or is transparent. */
  canvasBackgroundMode?: BoardColorMode;
  canvasBackgroundColor?: string;
  /** Optional CSS-only texture layered over the canvas color. */
  canvasTexture?: BoardTexture;
  /** Whether dots/grid follow the app theme, use a fixed color, or are transparent. */
  gridColorMode?: BoardColorMode;
  gridColor?: string;
  /** Shared rich-text link color; unset retains authored/inherited text colors. */
  linkColor?: string;
  gridSpacing?: number;
  /** Reusable connector-label shortcuts and their default styles, saved with this board. */
  connectorLabelPresets?: Array<string | ConnectorLabelPreset>;
  /** Recently chosen inline text colors, saved with this board. */
  customTextColors?: string[];
  /** Recently chosen inline highlight colors, saved with this board. */
  customHighlightColors?: string[];
  /** Shared recent colors shown in every board color palette. */
  customColors?: string[];
  /** Last chosen symbol treatment, reused until the user changes it. */
  symbolAppearance?: SymbolAppearance;
  /** @deprecated Legacy alias retained while old boards migrate. */
  gridSize?: number;
}

export interface NodeRelationship {
  id: string;
  sourceNodeId: string;
  targetNodeId: string;
  relationType: string;
}

export interface RelationshipFanState {
  sourceNodeId: string;
  relationType: string;
  visible: boolean;
  targetBranchNodeId?: string;
}

export interface RelationshipSelectionSession {
  sourceNodeId: string;
  relationType: string;
  chartRootNodeId: string;
  targetBranchNodeId?: string;
  draftTargetIds: string[];
}

export type RelationshipDiagramLayout =
  | "flower"
  | "matrix"
  | "card-grid"
  | "radial-hub"
  | "arc-fan";

export type RelationshipDiagramScopeMode =
  | "selected-node"
  | "selected-nodes"
  | "selected-branch";

export type RelationshipDiagramPalette =
  | "source"
  | "calm"
  | "spectrum"
  | "warm"
  | "cool"
  | "pastel"
  | "monochrome";

export type RelationshipDiagramDensity = "compact" | "comfortable" | "spacious";

export type RelationshipDiagramSort = "natural" | "label-asc" | "label-desc";
export type RelationshipDiagramSourceSort = RelationshipDiagramSort | "count-asc" | "count-desc";
export type RelationshipDiagramTargetSort = RelationshipDiagramSort;

export type RelationshipDiagramDecorativeLevel = "minimal" | "balanced" | "ornate";

export interface RelationshipDiagramItemStyle {
  fillColor?: string;
  borderColor?: string;
  textColor?: string;
  fontSize?: number;
  rotation?: number;
  /** Optional one-based manual petal layer used by the flower layout. */
  flowerLayer?: number;
  /** Images and audio attached to this independently selectable diagram item. */
  mediaAttachments?: MediaAttachment[];
}

export interface RelationshipDiagramScope {
  mode: RelationshipDiagramScopeMode;
  sourceNodeIds: string[];
  /** Hierarchy roots expanded when mode is `selected-branch`. */
  branchRootNodeIds?: string[];
  /** @deprecated Legacy single-root branch scope. */
  branchRootNodeId?: string;
  /** Optional originating chart, retained so the generation dialog can reopen in context. */
  chartRootNodeId?: string;
}

export interface RelationshipDiagramSpec {
  version: 1;
  layout: RelationshipDiagramLayout;
  scope: RelationshipDiagramScope;
  /** Empty or omitted by legacy data means all saved relationship types. */
  relationTypes: string[];
  title: string;
  subtitle: string;
  showCounts: boolean;
  showIcons: boolean;
  palette: RelationshipDiagramPalette;
  textSize: number;
  /** Grow relationship labels to the largest size that fits each layout region. */
  maximizeLabelText: boolean;
  density: RelationshipDiagramDensity;
  /** Legacy automatic-layer capacity retained for diagrams saved before layer-only controls. */
  flowerPetalsPerLayer: number;
  /** Global flower layer count. Legacy zero values are migrated when the flower is edited. */
  flowerLayerCount: number;
  decorativeLevel: RelationshipDiagramDecorativeLevel;
  /** CSS color for the diagram canvas; `transparent` preserves the board beneath it. */
  background: string;
  sortSources: RelationshipDiagramSourceSort;
  sortTargets: RelationshipDiagramTargetSort;
  /** Stable user-authored item order shared by every relationship layout. */
  itemOrder?: string[];
  /** Per-item presentation overrides shared by petals, cards, rows, and sectors. */
  itemStyles?: Record<string, RelationshipDiagramItemStyle>;
  fontFamily?: string;
  fontWeight?: "normal" | "bold";
  fontStyle?: "normal" | "italic";
  textColor?: string;
  borderColor?: string;
  borderWidth?: number;
  fillOpacity?: number;
  /** Optional styling for the central hub used by flower and radial layouts. */
  centerFillColor?: string;
  centerBorderColor?: string;
  centerTextColor?: string;
  centerBorderWidth?: number;
}

export interface BoardContent {
  version: number;
  nodes: VidyaNode[];
  edges: VidyaEdge[];
  relationships: NodeRelationship[];
  relationshipFans: RelationshipFanState[];
  /** Named board-wide object sets, ordered from back to front. */
  layers?: CanvasLayer[];
  viewport?: Viewport;
  settings: BoardSettings;
}

export interface CanvasLayer {
  id: string;
  name: string;
  /** Lower values render behind higher values. */
  order: number;
  visible: boolean;
  locked: boolean;
}

export interface VidyaBoard {
  id: string;
  userId?: string | null;
  accessRole: BoardAccessRole;
  title: string;
  description?: string | null;
  content: BoardContent;
  thumbnailUrl?: string | null;
  createdAt: string;
  updatedAt: string;
  storageMode: BoardStorageMode;
}

export type BoardAccessRole = "owner" | "editor" | "viewer";

export interface BorderLayer {
  id: string;
  color: string;
  width: number;
  /** Gap (px) between this layer and the previous one */
  offset?: number;
  style: "solid" | "dashed" | "dotted";
}

export type InternalFillKind = "free" | "rect" | "circle" | "ellipse" | "diamond" | "triangle";

export interface InternalFillRegion {
  id: string;
  /** Shape kind — defaults to "free" for legacy freeform regions */
  kind?: InternalFillKind;
  /** Freeform path points as 0–100 percentage values of the node's width/height */
  points?: Array<{ x: number; y: number }>;
  /** Bounding box (0–100 percentage) for predefined resizable shapes */
  rect?: { x: number; y: number; w: number; h: number };
  fillColor: string;
  opacity: number;
  createdAt?: string;
}

export interface ConcentricShapeLayer {
  id: string;
  shapeType?: ShapeType;
  /** Percentage inset from the outer node box. */
  inset?: number;
  fillColor?: string;
  fillOpacity?: number;
  borderColor?: string;
  borderWidth?: number;
  borderStyle?: "solid" | "dashed" | "dotted";
  text?: string;
  textColor?: string;
  fontSize?: number;
  fontFamily?: string;
  fontWeight?: "normal" | "bold";
  fontStyle?: "normal" | "italic";
}

export interface RadialChartSegment {
  id: string;
  text?: string;
  fillColor?: string;
  textColor?: string;
  fontSize?: number;
  fontFamily?: string;
  fontWeight?: "normal" | "bold";
  fontStyle?: "normal" | "italic";
  textRotation?: number;
  /** Number of sections in the next ring. Zero merges this section through that ring. */
  childCount?: number;
  /** Allocation preserved while childCount is zero for a visual-only merge. */
  mergedChildCount?: number;
}

export interface RadialChartRing {
  id: string;
  segmentCount: number;
  rotation?: number;
  /** Relative radial width compared with the other rings. */
  thickness?: number;
  segments?: RadialChartSegment[];
}

export interface RadialChartData {
  enabled?: boolean;
  rotation?: number;
  segmentBorderColor?: string;
  segmentBorderWidth?: number;
  centerText?: string;
  centerColor?: string;
  centerTextColor?: string;
  centerFontSize?: number;
  centerFontFamily?: string;
  centerFontWeight?: "normal" | "bold";
  centerFontStyle?: "normal" | "italic";
  centerRadius?: number;
  debugLabelBoxes?: boolean;
  rings?: RadialChartRing[];
}

export type SurfaceEffectPreset =
  | "flat"
  | "soft"
  | "raised"
  | "bevel"
  | "glass"
  | "metallic"
  | "glow";

export type TextFrameStyle = "plain" | "speech" | "thought";
export type TextCalloutDirection = "top" | "right" | "bottom" | "left";
export interface TextCalloutAnchor {
  /** Absolute x-coordinate in React Flow canvas space. */
  x: number;
  /** Absolute y-coordinate in React Flow canvas space. */
  y: number;
}

export interface TextCalloutOwnerAnchor {
  /** Horizontal position within the owning shape, normalized from 0 to 1. */
  x: number;
  /** Vertical position within the owning shape, normalized from 0 to 1. */
  y: number;
}

export type MediaAttachmentKind = "image" | "audio";

/**
 * Portable media embedded in board content. Keeping the payload with the node
 * preserves attachments through undo, export/import, duplication, and
 * cross-board copy without relying on expiring or board-scoped URLs.
 */
export interface MediaAttachment {
  id: string;
  kind: MediaAttachmentKind;
  name: string;
  mimeType: string;
  size: number;
  dataUrl: string;
  createdAt: string;
  width?: number;
  height?: number;
  /** Fractions of the owning element; follows its movement and size. */
  placement?: { x: number; y: number; width: number; height: number };
}

export interface BaseNodeData extends Record<string, unknown> {
  /** Independent row-and-column content; separate from hierarchy-based Matrix. */
  table?: import("./canvas/table").CanvasTable;
  sampleDesignId?: string;
  sampleTemplateId?: string;
  sampleTemplateSnapshot?: SampleCardTemplate;
  sampleEntries?: SampleCardEntry[];
  cardTemplateId?: string;
  cardTemplateSnapshot?: BoardCardTemplate;
  cardFieldValues?: CardFieldValues;
  cardExtraRows?: string[];
  cardSections?: CardSection[];
  /** Instance-owned rich text with portable field labels; template rows are only a starting layout. */
  freeCardLayout?: boolean;
  /** Board-local live style template; text and geometry remain instance-owned. */
  styleTemplateId?: string;
  /** Materialized link style from a template, retained when detached. */
  linkColor?: string;
  label?: string;
  /** Images and audio files attached to this canvas object or Matrix cell. */
  mediaAttachments?: MediaAttachment[];
  /** Start a hierarchy-numbering scope at this node. */
  hierarchicalNumbering?: boolean;
  /** Number presentation for the scope rooted at this node. */
  hierarchicalNumberingFormat?: "outline" | "sibling";
  /** Hide this node's hierarchy badge while preserving its structural ordinal. */
  hideHierarchyNumber?: boolean;
  color?: string;
  fillColor?: string;
  /** 0–1 opacity applied to fillColor (defaults to a soft ~0.18) */
  fillOpacity?: number;
  borderColor?: string;
  borderWidth?: number;
  /** Normalized 0-100 corner softness. */
  cornerRadiusPercent?: number;
  /** @deprecated Legacy pixel radius retained for old board compatibility. */
  borderRadius?: number;
  borderStyle?: "solid" | "dashed" | "dotted";
  /** Reusable dimensional treatment for the node surface. */
  surfaceEffects?: { preset: SurfaceEffectPreset; depth: number; strength: number; angle: number }[];
  surfaceEffect?: SurfaceEffectPreset;
  /** Apparent extrusion or shadow distance in canvas pixels. */
  surfaceEffectDepth?: number;
  /** 0–100 opacity/intensity of the dimensional treatment. */
  surfaceEffectStrength?: number;
  /** Direction of the cast shadow in degrees; 0 points right and 90 points down. */
  surfaceEffectAngle?: number;
  /** Whole-object visual rotation. Kept separate from chart and item-level rotations. */
  objectRotation?: number;
  /** @deprecated Legacy whole-object rotation retained for old boards. */
  rotation?: number;
  borderLayers?: BorderLayer[];
  fontSize?: number;
  fontFamily?: string;
  fontStyle?: "normal" | "italic";
  fontWeight?: "normal" | "bold";
  /** Grow rendered text to the largest size that fits the node's safe interior. */
  maximizeText?: boolean;
  textColor?: string;
  textHighlightColor?: string;
  textAlign?: "left" | "center" | "right" | "justify";
  /** Whole-object vertical placement for editable labels. */
  textVerticalAlign?: TextVerticalAlign;
  /** Per-side inset between a shape outline and its editable text contour. */
  textPadding?: number;
  /** User-authored rotation applied to editable text only, leaving the node surface unchanged. */
  textRotation?: number;
  internalFillRegions?: InternalFillRegion[];
  tags?: string[];
  notes?: string;
  locked?: boolean;
  // ── Hierarchy / layout metadata ──
  /** Structural parent (source of the parent→child edge). null/undefined = root. */
  parentId?: string | null;
  /** Explicit sibling order (child node ids) for stable layouts. */
  childOrder?: string[];
  /** Number of visual Fold sections. Matrix roots paginate terminal rows; other layouts group direct children. */
  layoutFoldCount?: number;
  /** Item IDs after which custom Fold sections end (terminal rows for Matrix roots). */
  layoutFoldBreakAfter?: string[];
  /** Whether a folded Matrix uses one spanning root or repeats the root above every section. */
  matrixFoldRootMode?: MatrixFoldRootMode;
  /** Whether a folded List stretches one root across sections or repeats it above every section. */
  listFoldRootMode?: ListFoldRootMode;
  /** @deprecated Legacy maximum children per Fold group. */
  layoutWrapAfter?: number;
  /** Layout mode last applied to this node's branch (set on the branch root). */
  layoutMode?: LayoutMode;
  /** Fixed side for a first-level branch in a two-sided Mind Map. */
  mindMapSide?: "left" | "right";
  /** Palette selected for non-radial hierarchy layouts. */
  layoutColorScheme?: RadialColorScheme;
  /** Independent automatic colors for this Matrix branch, without a new layout. */
  layoutPaletteScope?: boolean;
  /** Optional user-selected hue anchor for the first automatic layout branch. */
  layoutStartColor?: string;
  /** Controls hue distribution across top-level branches in every layout. */
  layoutColorPattern?: LayoutColorPattern;
  /** Optional second hue used by two-color, alternating, and sectioned patterns. */
  layoutEndColor?: string;
  /** Chart-wide automatic border contrast treatment. Does not change border width. */
  layoutBorderTreatment?: LayoutBorderTreatment;
  /** Chart-wide automatic border line pattern. Does not change geometry. */
  layoutBorderStyle?: LayoutBorderLineStyle;
  /** Chart-wide automatic border thickness. Matrix applies this to its shared grid. */
  layoutBorderWidth?: number;
  /** Chart-wide automatic text color strategy. Fill colors remain independent. */
  layoutTextTreatment?: LayoutTextTreatment;
  /** One-time migration marker for persisted automatic chart text colors. */
  layoutTextColorVersion?: number;
  /** @deprecated Legacy Matrix field read when layoutColorPattern is absent. */
  matrixRowColorPattern?: MatrixRowColorPattern;
  /** @deprecated Legacy Matrix field read when layoutEndColor is absent. */
  matrixRowEndColor?: string;
  /** Generated presentation layer. Original node styling remains untouched underneath it. */
  layoutVisualStyle?: LayoutVisualStyle;
  /** Per-surface opt-outs set when a user explicitly changes a generated style. */
  layoutAutoFill?: boolean;
  /** Matrix manual fill scope. Missing values retain legacy branch coloring. */
  layoutFillScope?: "cell" | "branch";
  /** Previous branch color retained when editing only the parent's own fill. */
  layoutDescendantFillColor?: string;
  layoutAutoBorder?: boolean;
  layoutAutoText?: boolean;
  layoutAutoTypography?: boolean;
  /** Keeps a manually dragged List node off generated rows until List is reapplied. */
  listManualOverride?: boolean;
  /** Spacing profile for the compact branch-column List layout. */
  listDensity?: "compact" | "comfortable";
  matrixDensity?: MatrixDensity;
  matrixDensityUserSet?: boolean;
  /** Group borders include each parent and its descendants, including in exports. */
  matrixHierarchyBorders?: boolean;
  /** Per-parent override for its group border; legacy field name retained for saved boards. */
  matrixChildrenGroupBorder?: boolean;
  matrixChildrenBorderWidth?: number;
  /**
   * Keeps mixed Matrix composition stable after the Fold, branch-direction,
   * or sizing edit that first required it is later returned to Auto.
   */
  matrixCompositionMode?: "oriented";
  /** Direction in which this Matrix cell's descendants grow. Inherits from its parent. */
  matrixOrientation?: MatrixOrientation;
  /** Arrangement of this Matrix cell's direct children. Defaults perpendicular to branch direction. */
  matrixChildFlow?: MatrixChildFlow;
  /** Root-owned defaults keyed by relative parent depth, plus all. */
  matrixLevelLayouts?: MatrixLevelLayouts;
  /** Root-owned cell dimensions keyed by the cell's own relative depth (root = 0). */
  matrixLevelDimensions?: MatrixLevelDimensions;
  /** Root-owned exact fill colors keyed by cell depth: parent/root = 0, children = 1. */
  matrixLevelFillColors?: Record<string, string>;
  matrixSizingMode?: "children";
  matrixLeafWidth?: number;
  matrixLeafHeight?: number;
  matrixLeafGap?: number;
  /** Packs compact terminal Devanagari groups into rows for this Matrix only. */
  matrixPackCompactGroups?: boolean;
  /** Visual treatment for rows with fewer terminal cells than their peers. */
  matrixIncompleteRowMode?: MatrixIncompleteRowMode;
  /** Fill empty slots with their row colors; false leaves them transparent. */
  matrixEmptySlotFill?: boolean;
  /** Generated empty-cell geometry retained while Matrix presentation is active. */
  matrixEmptySlots?: MatrixGeneratedEmptySlot[];
  /** Generated top-level Fold sections and presentation-only repeated ancestor cells. */
  matrixFoldSections?: MatrixFoldSectionPresentation[];
  /** Expands every Matrix cell label to fill its safe authored-shape interior. */
  matrixFillCellLabels?: boolean;
  /** Exact gap, in canvas pixels, between this Matrix cell's direct children. */
  matrixSiblingGap?: number;
  /** Natural Matrix track width before terminal merging or overall table scaling. */
  matrixWidthOverride?: number;
  /** Natural Matrix row height before peer equalization or overall table scaling. */
  matrixHeightOverride?: number;
  /** Exact overall width for the composed Matrix, stored on the Matrix root. */
  matrixTableWidthOverride?: number;
  /** Exact overall height for the composed Matrix, stored on the Matrix root. */
  matrixTableHeightOverride?: number;
  /** Keeps overall Matrix dimensions fixed while individual cells are resized. */
  matrixTableSizeLocked?: boolean;
  /** Normal editable size retained while a structured layout owns the rendered cell size. */
  userSize?: { width: number; height: number };
  /** Controls how authored text and manually chosen node dimensions interact. */
  autoSizeMode?: AutoSizeMode;
  /** Render-only dimensions for the active structured layout. */
  layoutSizeOverride?: { mode: LayoutMode; width: number; height: number };
  /** Last DOM content measurement used for Matrix text wrapping and row reflow. */
  matrixIntrinsicSize?: { width: number; height: number; naturalWidth?: number; naturalHeight?: number; lineCount?: number; lineHeight?: number; presentationKey?: string; measurementWidth?: number; cellWidth?: number };
  /** Last rendered rich-text measurement used by editing and shape conversion. */
  intrinsicContentSize?: { width: number; height: number; naturalWidth?: number; naturalHeight?: number; lineCount?: number; lineHeight?: number; presentationKey?: string; measurementWidth?: number };
  matrixCell?: boolean;
  matrixCellRole?: "header" | "category" | "cell";
  matrixRootId?: string;
  matrixColumn?: number;
  matrixRowStart?: number;
  matrixRowSpan?: number;
  /** Draws one border around the outside of the generated Matrix table. */
  matrixOuterBorderVisible?: boolean;
  matrixGridVisible?: boolean;
  /** Paint the full space between Matrix cells with the shared border color. */
  matrixBorderFillGaps?: boolean;
  /** Optional uniform color for Matrix divisions and the overall border. */
  matrixBorderColor?: string;
  groupId?: string;
  /** Optional membership in one named canvas layer. */
  layerId?: string;
  /** Radial-layout-only presentation overrides. */
  radialFillColor?: string;
  radialTextColor?: string;
  /** Relative rotation applied after the hierarchy radial label's automatic orientation. */
  radialTextRotation?: number;
  radialBorderColor?: string;
  radialBorderWidth?: number;
  radialBorderStyle?: "solid" | "dashed" | "dotted";
  /** Relative sibling allocation in hierarchy-driven radial layout. */
  radialWeight?: number;
  /** Radius of the hierarchy root as a percentage of the chart radius. */
  radialCenterRatio?: number;
  /** Relative radial thickness for each hierarchy depth, stored on the root. */
  radialRingWidths?: number[];
  /** Draw the computed long-axis label rectangles for visual verification. */
  radialDebugLabelBoxes?: boolean;
  /** Root-level palette inherited by every radial sector without a color override. */
  radialColorScheme?: RadialColorScheme;
}

export interface MindMapNodeData extends BaseNodeData {
  text: string;
  richText?: string;
  scriptMode: ScriptMode;
  collapsed?: boolean;
  parentId?: string;
}

export interface StickyNoteNodeData extends BaseNodeData {
  text: string;
  richText?: string;
}

export interface TextBlockNodeData extends BaseNodeData {
  text?: string;
  richText?: string;
  scriptMode: ScriptMode;
  /** Optional frame for standalone explanatory text. */
  textFrameStyle?: TextFrameStyle;
  /** Side toward which a speech tail or thought dots point. */
  textCalloutDirection?: TextCalloutDirection;
  /** Fixed canvas point for standalone speech tails; attached notes derive it from their owner. */
  textCalloutAnchor?: TextCalloutAnchor;
  /** Movable parent-relative point for an attached speech tail. */
  textCalloutOwnerAnchor?: TextCalloutOwnerAnchor;
}

export interface ShapeNodeData extends BaseNodeData {
  shapeType: ShapeType;
  text?: string;
  petalCount?: number;
  concentricLayers?: ConcentricShapeLayer[];
  radialChart?: RadialChartData;
}

export interface SanskritCardNodeData extends BaseNodeData {
  title: string;
  source?: string;
  devanagari: string;
  iast: string;
  translation?: string;
  grammarNotes?: string;
  displayMode: SanskritDisplayMode;
}

export type ShlokaStudySection =
  | "verse"
  | "padaccheda"
  | "anvaya"
  | "padartha"
  | "translation"
  | "grammar"
  | "chandas"
  | "notes"
  | "memorization";

export interface ShlokaCardNodeData extends BaseNodeData {
  title: string;
  sourceText?: string;
  devanagari: string;
  iast: string;
  padaccheda?: string;
  anvaya?: string;
  padartha?: string;
  translation?: string;
  grammar?: string;
  chandas?: string;
  memorizationNotes?: string;
  memorizationStatus: MemorizationStatus;
  collapsedSections?: string[];
  studySection?: ShlokaStudySection;
}

export interface GrammarCardNodeData extends BaseNodeData {
  topic: string;
  category: GrammarCategory;
  rule: string;
  examples: string[];
  exceptions?: string;
}

export interface FrameNodeData extends BaseNodeData {
  title: string;
  background?: string;
  presentationOrder?: number;
  matrixFrameFor?: string;
  /** Zero-based generated Matrix Fold section represented by this frame. */
  matrixFoldSectionIndex?: number;
  /** Authored nodes physically rendered inside this generated Fold section. */
  matrixFoldSectionNodeIds?: string[];
  /** Position of the section-selection control relative to this frame. */
  matrixFoldSectionSelectorOffset?: { x: number; y: number };
  /** Straight separator segments rendered inside one generated Matrix grid. */
  matrixHierarchyLines?: FrameNodeData["matrixGridLines"];
  /** SVG even-odd path that paints gutters while leaving cell interiors clear. */
  matrixGapFillPath?: string;
  matrixGridLines?: Array<{
    strokeWidth?: number;
    branchId?: string;
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    /** Automatic border color for this grid segment. */
    color?: string;
  }>;
  /** Non-interactive background fills for missing Matrix row positions. */
  matrixEmptyCells?: Array<{
    key: string;
    x: number;
    y: number;
    width: number;
    height: number;
    background?: string;
    backgroundImage?: string;
  }>;
  /** Presentation-only labels for ancestors repeated across Matrix Fold sections. */
  matrixRepeatedCells?: Array<{
    key: string;
    sourceNodeId: string;
    role: "header" | "category" | "cell";
    x: number;
    y: number;
    width: number;
    height: number;
    html?: string;
    text: string;
    background?: string;
    backgroundImage?: string;
    backgroundBlendMode?: string;
    backdropFilter?: string;
    boxShadow?: string;
    /** Serialized native-shadow metadata consumed by the DOM export renderer. */
    exportSurfaceEffectShadowLayers?: string;
    /** Surface-local inset shadow retained after export normalization. */
    exportSurfaceEffectShadow?: string;
    borderColor?: string;
    borderStyle?: "solid" | "dashed" | "dotted";
    borderWidth?: number;
    color?: string;
    fontSize?: string;
    fontFamily?: string;
    fontStyle?: string;
    fontWeight?: string | number;
    textAlign?: "left" | "center" | "right" | "justify";
  }>;
}

export interface AudioNodeData extends BaseNodeData {
  title: string;
  audioDataUrl?: string;
  audioMimeType?: string;
  audioDurationMs?: number;
  audioRecordedAt?: string;
  audioSizeBytes?: number;
}

export interface SunburstNodeData extends BaseNodeData {
  rootId: string;
  sunburstFor: string;
  chartSize?: number;
  title?: string;
  /** Gives every terminal sector the same angle, regardless of hierarchy depth. */
  radialEqualOutermostSegments?: boolean;
  /** Uses one intelligently fitted font size for all terminal sector labels. */
  radialEqualOutermostLabelSizes?: boolean;
}

export interface RelationshipDiagramNodeData extends BaseNodeData {
  relationshipDiagramSpec: RelationshipDiagramSpec;
}

export interface ConnectorJunctionNodeData extends BaseNodeData {
  connectorJunction: true;
  color?: string;
}

export interface VidyaEdgeData extends Record<string, unknown> {
  /** Optional membership in one named canvas layer. */
  layerId?: string;
  label?: string;
  color?: string;
  /** Generated hierarchy color. Explicit `color` continues to take precedence. */
  layoutColor?: string;
  layoutColorRootId?: string;
  layoutOriginalMarkerColor?: string | null;
  width?: number;
  /** Visual treatment for the connector path. `dashed` remains as a legacy fallback. */
  pathStyle?: ConnectorPathStyle;
  dashed?: boolean;
  hiddenInMatrix?: boolean;
  /** Matrix root that temporarily owns the hidden hierarchy edge. */
  hiddenInMatrixFor?: string;
  hiddenInSunburst?: boolean;
  hiddenInSunburstFor?: string;
  layoutMode?: LayoutMode;
  arrowStart?: boolean;
  arrowEnd?: boolean;
  curveStyle?: EdgeCurveStyle;
  /** Render this as an individual flowchart connector instead of a shared layout bus. */
  manualRoute?: boolean;
  /** Keep the exact user-selected source and target handles when nodes move. */
  preserveHandles?: boolean;
  /** User-selected point on the source shape's visible perimeter, in node percentages. */
  sourceAnchor?: {
    x: number;
    y: number;
    side: "top" | "right" | "bottom" | "left";
  };
  /** User-selected point on the target shape's visible perimeter, in node percentages. */
  targetAnchor?: {
    x: number;
    y: number;
    side: "top" | "right" | "bottom" | "left";
  };
  /** User-positioned anchors that turn the automatic route into an editable path. */
  waypoints?: Array<{ x: number; y: number }>;
  /** Distinguishes explicit bend controls from internal anchors created by segment dragging. */
  waypointOrigin?: "bend" | "segment-drag";
  /** Normalized distance along the rendered connector where its label is anchored. */
  labelPosition?: number;
  /** Segment that carries a logical junction connector's label. */
  labelPathEdgeId?: string;
  /** @deprecated Legacy free offset projected onto the connector when loaded. */
  labelOffset?: { x: number; y: number };
  /** Independent text color for the connector label. */
  labelColor?: string;
  /** Keep label and logical connector colors matched. */
  labelColorSynced?: boolean;
  labelFontFamily?: string;
  labelFontSize?: number;
  labelFontWeight?: "normal" | "bold";
  labelFontStyle?: "normal" | "italic";
  /** User-positioned offset for the selected connector's editing toolbar. */
  toolbarOffset?: { x: number; y: number };
  /** Internal route anchors retained only until a newly inserted junction moves. */
  junctionPreservedWaypoints?: boolean;
  /** User-authored bends to restore when temporary junction route anchors are released. */
  junctionUserWaypoints?: Array<{ x: number; y: number }>;
  edgeType?: "normal" | "arrow" | "labeled" | "branch" | "dashed" | "sanskrit";
}

export type VidyaNode = Node<
  | MindMapNodeData
  | StickyNoteNodeData
  | TextBlockNodeData
  | ShapeNodeData
  | SanskritCardNodeData
  | ShlokaCardNodeData
  | GrammarCardNodeData
  | FrameNodeData
  | AudioNodeData
  | SunburstNodeData
  | RelationshipDiagramNodeData
  | ConnectorJunctionNodeData
>;
export type VidyaEdge = Edge<VidyaEdgeData>;

export interface AppSettings {
  sutraDelimiter: string;
  sutraIncludeMeaning: boolean;
  sutraMeaningPosition: "below" | "beside";
  sutraMeaningScale: number;
  sutraCustomMeanings: Record<string, string>;
  sutraAdvance: "stay" | "across" | "down";
  theme: "light" | "dark" | "system";
  defaultScriptMode: ScriptMode;
  defaultDevanagariFont: string;
  defaultIastFont: string;
  autosaveEnabled: boolean;
  defaultGrid: boolean;
  /** Custom colors shared by every board and every general color control. */
  customColors: string[];
}

export interface TemplateDefinition {
  id: string;
  name: string;
  description: string;
  category: "layouts" | "general" | "sanskrit" | "study" | "planning";
  content: BoardContent;
}

export const DEFAULT_BOARD_SETTINGS: BoardSettings = {
  background: "dots",
  theme: "system",
  snapToGrid: false,
  hierarchicalNumbering: false,
  hierarchicalNumberingFormat: "outline",
  showLabelBoxGuides: false,
  defaultScriptMode: "plain",
  defaultNodeColor: "#6366f1",
  defaultFont: "Inter",
  defaultFontSize: 14,
  canvasBackgroundMode: "auto",
  canvasTexture: "none",
  gridColorMode: "auto",
  gridSpacing: 32,
  gridSize: 32,
  connectorLabelPresets: [
    { label: "Yes", color: "#22c55e", syncConnectorColor: true },
    { label: "No", color: "#ef4444", syncConnectorColor: true },
  ],
  customTextColors: [],
  customHighlightColors: [],
  customColors: [],
  symbolAppearance: {
    enclosure: "none",
    fillColor: "#3b82f6",
    borderColor: "#60a5fa",
    scale: 1,
    font: "inherit",
  },
};

export const DEFAULT_APP_SETTINGS: AppSettings = {
  sutraDelimiter: ", ",
  sutraIncludeMeaning: false,
  sutraMeaningPosition: "below",
  sutraMeaningScale: 80,
  sutraCustomMeanings: {},
  sutraAdvance: "stay",
  theme: "system",
  defaultScriptMode: "plain",
  defaultDevanagariFont: "Noto Sans Devanagari",
  defaultIastFont: "Georgia",
  autosaveEnabled: true,
  defaultGrid: true,
  customColors: [],
};

export const SANSKRIT_TAG_SUGGESTIONS = [
  "सन्धिः",
  "समासः",
  "विभक्तिः",
  "धातुः",
  "तिङन्तम्",
  "कृदन्तम्",
  "तद्धितम्",
  "छन्दः",
  "अलङ्कारः",
  "अन्वयः",
  "पदार्थः",
  "भाष्यम्",
  "काव्यम्",
  "गीता",
  "रामायणम्",
  "भागवतम्",
  "स्मरणम्",
];

export const SANSKRIT_EDGE_LABELS = [
  "कारणम्",
  "उदाहरणम्",
  "विपरीतम्",
  "सम्बन्धः",
  "अन्वयः",
  "विभक्तिः",
  "सन्धिः",
  "समासः",
];
