"use client";
import { migrateSutraLinks } from "@/lib/sanskrit/migrate-sutra-links";
import { boardSearchText, boardSearchMatches } from "@/lib/canvas/board-search";
import { useUIStore } from "./ui-store";
import { attachmentImageNode } from "@/lib/canvas/attachment-image-node";
import { readBoardViewport, writeBoardViewport } from "@/lib/storage/board-viewport";
import { closeDeletedImageNoteGaps, reflowImageNoteRows, imageNotePairs } from "@/lib/canvas/image-note-pairs";

import { applyContentTemplate, supportsContentTemplate } from "@/lib/canvas/apply-content-template";
import { removeAppliedTemplateData, removeSelectedTemplates, type CellTarget } from "@/lib/canvas/remove-applied-template";
import { normalizeTable, tableTemplateDesign, tablePlainText } from "@/lib/canvas/table";
import { expandTablesForMatrix } from "@/lib/canvas/table-to-matrix";
import { plainTextToRichText } from "@/lib/canvas/rich-text-paste";
import { applyStyleTemplate, captureTemplateStyle, detachTemplateData, normalizeBoardStyleTemplates, supportsStyleTemplate, templateRolesFromHtml, bindTemplateRoles, refreshTemplateRoles } from "@/lib/canvas/board-style-templates";
import type { BoardStyleTemplate, BoardCardTemplate, CardFieldValues, CardSection } from "@/lib/types";
import { cardSectionsFromText, cardSections, cardTemplateNodeData, detachCardTemplateData, normalizeCardTemplates, renderCardSections } from "@/lib/canvas/card-templates";
import { flexibleCardContent } from "@/lib/canvas/flexible-card";
import { normalizeSampleTemplates, refreshSampleFields, sampleCardData, sampleTemplateCopyData } from "@/lib/canvas/sample-templates";
import type { SampleCardTemplate, SampleCardEntry } from "@/lib/types";


import { create } from "zustand";
import { pendingTemplateEdits, textEditingSessions } from "@/lib/canvas/text-editing-session";
import { MarkerType } from "@xyflow/react";
import type { Node, Edge, Viewport } from "@xyflow/react";
import type {
  BoardSettings,
  NodeRelationship,
  RelationshipDiagramSpec,
  RelationshipFanState,
  SaveStatus,
  BoardContent,
  VidyaBoard,
  AutoSizeMode,
  CanvasLayer,
} from "@/lib/types";
import { DEFAULT_BOARD_SETTINGS } from "@/lib/types";
import { BOARD_CONTENT_VERSION, HISTORY_LIMIT } from "@/lib/config";
import { generateId } from "@/lib/utils";
import {
  computeLayout,
  routeForMode,
  assignDefaultHandles,
  resolveInsertedNodeCollisions,
  getNodeRect,
  getNodeDimensions,
  nodePositionFromTopLeft,
  persistMindMapRootSides,
  rectsOverlap,
  resizeAroundAnchor,
  resetNodeDimensions,
  sizeOf,
  type LayoutPlacement,
} from "@/lib/layout";
import { buildHierarchy, findLayoutRoot, getSubtree } from "@/lib/layout/hierarchy";
import {
  applyLayoutPalette,
  applyScopedLayoutPalette,
  resetDescendantLayoutFillOverrides,
  supportsAutomaticLayoutColors,
} from "@/lib/layout/layout-palette";
import {
  computeLayoutNodeSizes,
  supportsGeneratedLayoutSizing,
} from "@/lib/layout/layout-presentation";
import {
  computeListLayout,
  computeListFoldRootSizes,
  computeListRootTopPlacement,
  type ListPlacements,
} from "@/lib/layout/list-layout";
import { applyStructuredReflowPlacement } from "@/lib/layout/structured-reflow";
import { packSiblingsAfterNestedMatrix } from "@/lib/layout/nested-matrix-spacing";
import { buildMatrixFrameNodes, refreshMatrixFramePresentation } from "@/lib/layout/matrix-frames";
import {
  applyLayoutConversionShapeDefault,
  clearLayoutEdgeRouting,
  clearMatrixLayoutOverrides,
  clearLayoutNodeGeometry,
  matrixFrameBelongsToLayoutScope,
  removeStaleGeneratedMatrixFrames,
} from "@/lib/layout/layout-conversion";
import {
  computeMatrixLayout,
  getMatrixBaseSize,
  isMatrixHierarchyEdge,
  matrixDimensionPatchGeometryChange,
  matrixAncestorSpanOverrideResets,
  matrixTableOverrideResetAxes,
  matrixNodeSizeDiffersFromPlacement,
  matrixRenderedSizeChanged,
  resolveMatrixCellResize,
  type MatrixCellGeometry,
  type MatrixLayoutResult,
} from "@/lib/layout/matrix-layout";
import { canonicalRelationshipType } from "@/lib/relationships";
import { normalizeRelationshipDiagramSpec } from "@/lib/relationship-diagram";
import type {
  LayoutBorderLineStyle,
  LayoutBorderTreatment,
  LayoutColorPattern,
  LayoutMode,
  LayoutTextTreatment,
  RadialColorScheme,
} from "@/lib/types";
import {
  effectiveCornerRadius,
  fitShapeToContent,
  legacyRadiusToPercent,
  MAX_AUTOFIT_NODE_HEIGHT,
  MAX_AUTOFIT_NODE_WIDTH,
  MAX_FREEFORM_AUTOFIT_NODE_HEIGHT,
  MAX_FREEFORM_AUTOFIT_NODE_WIDTH,
  type ContentMeasurement,
} from "@/lib/canvas/shape-fitting";
import {
  computeAutoSize,
  resolveAutoSizeMode,
  type ContentResizeReason,
} from "@/lib/canvas/node-sizing";
import { placeNewChild } from "@/lib/canvas/child-placement";
import {
  clipboardSelection,
  objectPasteParent,
  clearSelectedNodeContents,
  prepareDuplicatedNodeData,
  selectionWithHierarchyDescendants,
  trimSelectedNodeContents,
  type ManojalamClipboardPayload,
} from "@/lib/canvas/clipboard";
import { mergeCustomColors, normalizeCustomColors, normalizeHexColor, colorSwatchHex } from "@/lib/canvas/custom-colors";
import { reclaimAutomaticTextColor } from "@/lib/canvas/sticker-text-protection";
import { migrateLegacyHierarchyNumberingScopes } from "@/lib/canvas/hierarchy-numbering";
import {
  LAYOUT_TEXT_COLOR_VERSION,
  requiresAutomaticTextColorMigration,
} from "@/lib/radial-layout";
import {
  resolveHydratedSunburstGeometry,
  viewportsEqual,
} from "@/lib/canvas/hydration";
import { normalizePersistedEdges, normalizePersistedNodes } from "@/lib/canvas/node-persistence";
import {
  applyCanvasLayerOrder,
  assignCanvasItemsToLayer,
  canvasItemLayerId,
  canvasLayerMemberIds,
  moveCanvasLayer,
  nextCanvasLayerName,
  normalizeCanvasLayerMembership,
  normalizeCanvasLayers,
  type CanvasLayerMove,
} from "@/lib/canvas/layers";
import { migrateLegacyShlokaStudyTemplate } from "@/lib/canvas/shloka-study-migration";
import { resolveChartNodeResize } from "@/lib/canvas/chart-sizing";
import {
  manualizeFlowchartBranch,
  normalizeImplicitFlowchartRoutes,
  placeFlowchartInsertions,
  refreshAutomaticFlowchartHandles,
  rerouteFlowchartInsertionEdges,
  usesManualFlowchartPlacement,
} from "@/lib/canvas/flowchart-behavior";
import { normalizeConnectorLabelPresets } from "@/lib/canvas/connector-label-presets";
import { nodePlainText } from "@/lib/canvas/node-text";
import {
  remapHierarchyForBoardInsertion,
  restoreImportedCardHierarchyEdges,
  type ImportedHierarchyInsertion,
} from "@/lib/import/board";
import {
  normalizeBoardColorOverride,
  resolveBoardColorMode,
} from "@/lib/canvas/board-colors";
import { normalizeBoardTexture } from "@/lib/canvas/board-textures";
import { clearConnectorJunctionGraph } from "@/lib/canvas/connector-junction";
import {
  clearChangedConnectorEndpointAnchors,
  connectorEndpointAnchor,
  edgeHasConnectorAnchor,
  rebindConnectorAnchorHandles,
} from "@/lib/canvas/connector-anchors";
import {
  createExternalNoteNode,
  preserveAttachedExternalNoteOffsets,
} from "@/lib/canvas/node-note";
import {
  deleteNodesPreservingHierarchy,
  hierarchyDeletionNodeIds,
  reparentHierarchy,
  rerouteStructuredHierarchyEdges,
  unselectedHierarchyDescendants,
} from "@/lib/canvas/hierarchy-mutations";
import {
  matrixMeasurementNeedsReflow,
  patchNeedsListReflow,
  patchNeedsMatrixPresentationRefresh,
  patchNeedsMatrixReflow,
  patchUsesOrientedMatrixComposition,
} from "@/lib/canvas/layout-reflow";
import {
  applyBoardFontSize,
  normalizeBoardFontSize,
  supportsBoardTypography,
} from "@/lib/canvas/board-typography";
import { normalizeSymbolAppearance } from "@/lib/text-tools";
import {
  normalizeTextFrameStyle,
  textFrameShapeType,
  translateTextCalloutAnchor,
} from "@/lib/canvas/text-callout";
import {
  edgesWithoutStandaloneFrameEndpoints,
  FRAME_COLLISION_GAP,
  isStandaloneFrameNode,
  nodesWithoutStandaloneFrameHierarchy,
  resolveFrameDropCollisions,
} from "@/lib/canvas/frame-collision";
import { makeRoomForNodeGrowth } from "@/lib/canvas/growth-spacing";

interface HistoryEntry {
  nodes: Node[];
  edges: Edge[];
  relationships: NodeRelationship[];
  relationshipFans: RelationshipFanState[];
  layers: CanvasLayer[];
  settings: BoardSettings;
}

function spaceAfterGrowth(
  state: Pick<CanvasState, "nodes" | "edges" | "layers">,
  nodes: Node[],
  layoutRootIds?: ReadonlySet<string>,
  manualResizeNodeIds?: ReadonlySet<string>
): Node[] {
  return makeRoomForNodeGrowth(state.nodes, nodes, {
    edges: state.edges,
    lockedLayerIds: new Set(state.layers.filter(layer => layer.locked).map(layer => layer.id)),
    hiddenLayerIds: new Set(state.layers.filter(layer => !layer.visible).map(layer => layer.id)),
    layoutRootIds,
    manualResizeNodeIds,
  });
}

export type HierarchyDeleteMode = "promote-children" | "delete-branch";

export interface PendingHierarchyDelete {
  selectedNodeIds: string[];
  selectedEdgeIds: string[];
  descendantNodeIds: string[];
}

type ContentSize = ContentMeasurement;
type RelationshipDiagramFrameSize = { width: number; height: number };

interface CanvasState {
  board: VidyaBoard | null;
  nodes: Node[];
  edges: Edge[];
  relationships: NodeRelationship[];
  relationshipFans: RelationshipFanState[];
  layers: CanvasLayer[];
  viewport: Viewport;
  settings: BoardSettings;
  selectedNodeIds: string[];
  selectedEdgeIds: string[];
  saveStatus: SaveStatus;
  saveError: string | null;
  saveConflict: boolean;
  saveBaseUpdatedAt: string | null;
  backupStatus: "pending" | "saved" | "error";
  isBoardLoading: boolean;
  hasHydratedBoard: boolean;
  hasUserChangedBoard: boolean;
  pendingMigration: boolean;
  history: HistoryEntry[];
  historyIndex: number;
  clipboard: Pick<ManojalamClipboardPayload, "nodes" | "edges" | "selectedNodeIds"> | null;
  searchQuery: string;
  searchResults: string[];
  pendingHierarchyDelete: PendingHierarchyDelete | null;

  beginBoardHydration: () => void;
  setBoard: (board: VidyaBoard) => void;
  setNodes: (nodes: Node[] | ((prev: Node[]) => Node[])) => void;
  setEdges: (edges: Edge[] | ((prev: Edge[]) => Edge[])) => void;
  setViewport: (viewport: Viewport) => void;
  setSettings: (settings: Partial<BoardSettings>) => void;
  createStyleTemplate: (sourceId: string, name: string) => string | null;
  saveCardTemplate: (template: BoardCardTemplate) => void;
  arrangeCard: (nodeId: string) => void;
  applyContentTemplateToNode: (kind: "card" | "sample", templateId: string, nodeId: string, columnId?: string, rowId?: string) => boolean;
  applyContentTemplateToCells: (kind: "card" | "sample", templateId: string, targets: { nodeId: string; columnId?: string; rowId?: string }[]) => number;
  createSampleTemplate: (sourceId: string, name: string) => string | null;
  updateSampleTemplate: (id: string, patch: Partial<SampleCardTemplate>, history?: boolean) => void;
  openTemplateSample: (id: string) => void;
  createSampleCard: (id: string) => string | null;
  updateSampleEntries: (nodeId: string, entries: SampleCardEntry[], history?: boolean) => void;
  deleteSampleTemplate: (id: string) => void;
  createCardFromTemplate: (id: string) => string | null;
  updateCardValues: (nodeId: string, values: CardFieldValues, extraRows?: string[]) => void;
  updateCardSections: (nodeId: string, sections: CardSection[], history?: boolean) => void;
  moveCardSectionsToNewBox: (nodeId: string, sectionId: string) => string | null;
  detachCardTemplate: (nodeId: string) => void;
  removeSelectedTemplates: (cells?: CellTarget[]) => number;
  removeAppliedTemplate: (nodeId: string, cell?: { rowId: string; columnId: string }) => boolean;
  deleteCardTemplate: (id: string) => void;
  updateStyleTemplate: (id: string, patch: Partial<Pick<BoardStyleTemplate, "name" | "style" | "roles">>) => void;
  applyStyleTemplate: (id: string, nodeIds: string[]) => void;
  detachStyleTemplate: (nodeIds: string[]) => void;
  deleteStyleTemplate: (id: string) => void;
  createFromStyleTemplate: (id: string) => string | null;
  setBoardFontSize: (fontSize: number) => void;
  setSaveStatus: (status: SaveStatus) => void;
  setSelectedNodeIds: (ids: string[]) => void;
  setSelectedEdgeIds: (ids: string[]) => void;
  createLayer: (fromSelection?: boolean) => string | null;
  renameLayer: (layerId: string, name: string) => void;
  setLayerVisibility: (layerId: string, visible: boolean) => void;
  setLayerLocked: (layerId: string, locked: boolean) => void;
  moveLayer: (layerId: string, direction: CanvasLayerMove) => void;
  assignSelectionToLayer: (layerId: string) => number;
  removeSelectionFromLayer: (layerId: string) => number;
  deleteLayer: (layerId: string) => void;
  selectLayer: (layerId: string | null) => void;
  setSearchQuery: (query: string) => void;
  replaceRelationships: (
    sourceNodeId: string,
    relationType: string,
    targetNodeIds: string[],
    targetBranchNodeId?: string,
    editableTargetNodeIds?: readonly string[]
  ) => void;
  clearRelationships: (sourceNodeId: string, relationType: string) => void;
  setRelationshipFanVisible: (sourceNodeId: string, relationType: string, visible: boolean) => void;
  pushHistory: () => void;
  undo: () => void;
  redo: () => void;
  copySelected: () => void;
  paste: (payload?: Pick<ManojalamClipboardPayload, "nodes" | "edges" | "selectedNodeIds">, options?: { includeDescendants?: boolean; parentId?: string | null }) => boolean;
  insertImportedHierarchy: (
    nodes: BoardContent["nodes"],
    edges: BoardContent["edges"],
    rootId: string
  ) => ImportedHierarchyInsertion | null;
  duplicateNode: (nodeId: string) => void;
  duplicateSelected: () => void;
  clearSelectedContent: () => void;
  trimSelectedContent: () => number;
  createRelationshipDiagram: (
    spec: RelationshipDiagramSpec,
    anchorSunburstId?: string,
    frameSize?: RelationshipDiagramFrameSize
  ) => string | null;
  updateRelationshipDiagramSpec: (
    nodeId: string,
    patch: Partial<RelationshipDiagramSpec>,
    frameSize?: RelationshipDiagramFrameSize
  ) => void;
  deleteSelected: (mode?: HierarchyDeleteMode) => void;
  cancelHierarchyDelete: () => void;
  reparentNode: (nodeId: string, newParentId: string) => boolean;
  deleteEdges: (ids: string[]) => void;
  clearConnectorJunction: (junctionId: string) => void;
  createChildNode: (parentId: string) => void;
  createChildNodes: (parentId: string, count: number, keepParentSelected?: boolean) => void;
  createSiblingNode: (nodeId: string) => string | null;
  createNodeNote: (nodeId: string, nearPoint?: { x: number; y: number }, attachmentId?: string, newColumn?: boolean) => string | null;
  moveSiblingNode: (nodeId: string, direction: -1 | 1) => void;
  updateNodeData: (nodeId: string, data: Record<string, unknown>) => void;
  resetMatrixLayout: (rootId: string) => boolean;
  resetMatrixDescendantFillOverrides: (nodeId: string) => number;
  setNodeLocked: (nodeId: string, locked: boolean) => void;
  fitNodeToContent: (nodeId: string, contentSize: ContentSize, reason?: ContentResizeReason) => void;
  fitNodeToStoredContent: (nodeId: string) => void;
  setNodeAutoSizeMode: (nodeId: string, mode: AutoSizeMode) => void;
  beginManualNodeResize: (nodeId: string) => void;
  finishManualNodeResize: (nodeId: string, size: { width: number; height: number }) => void;
  setNodeSize: (nodeId: string, size: { width: number; height: number }) => void;
  resizeNodeToFitBounds: (nodeId: string, bounds: { width: number; height: number }) => void;
  convertNode: (nodeId: string, newType: string, extraData?: Record<string, unknown>) => void;
  convertNodes: (nodeIds: string[], newType: string, extraData?: Record<string, unknown>) => void;
  scheduleListReflow: (nodeId: string) => void;
  scheduleMatrixReflow: (nodeId: string) => void;
  scheduleStructuredReflow: (nodeId: string, forceAutomatic?: boolean) => void;
  markListManualOverride: (nodeIds: string[], value: boolean) => void;
  markTreeManualOverride: (nodeIds: string[], value: boolean) => void;
  updateBoardTitle: (title: string) => void;
  performSearch: (query: string) => void;
  applyLayout: (
    mode: LayoutMode,
    rootIdOverride?: string,
    options?: { recordHistory?: boolean }
  ) => void;
  applyLayoutColorScheme: (rootId: string, scheme: RadialColorScheme, resetOverrides?: boolean) => void;
  applyLayoutStartColor: (rootId: string, color?: string) => void;
  applyLayoutColorPattern: (rootId: string, pattern: LayoutColorPattern) => void;
  applyLayoutEndColor: (rootId: string, color?: string) => void;
  applyLayoutPalettePatch: (
    rootId: string,
    patch: {
      layoutStartColor?: string;
      layoutColorPattern?: LayoutColorPattern;
      layoutEndColor?: string;
      layoutBorderTreatment?: LayoutBorderTreatment;
      layoutBorderStyle?: LayoutBorderLineStyle;
      layoutBorderWidth?: number;
      layoutTextTreatment?: LayoutTextTreatment;
    }
  ) => void;
}

const pendingListReflowNodeIds = new Set<string>();
let listReflowTimer: ReturnType<typeof setTimeout> | null = null;
const pendingMatrixReflowNodeIds = new Set<string>();
let matrixReflowTimer: ReturnType<typeof setTimeout> | null = null;
const pendingStructuredReflowNodeIds = new Set<string>();
const pendingForcedStructuredReflowNodeIds = new Set<string>();
let structuredReflowTimer: ReturnType<typeof setTimeout> | null = null;
// React Flow writes live position/measurements before resize completion while
// authored CSS sizes may still be old. Retain one ephemeral gesture baseline.
let manualResizeBaseline: { nodeId: string; nodes: Node[] } | null = null;

function requestNodeInternalsRefresh(nodeIds: string[]): void {
  if (typeof window === "undefined" || !nodeIds.length) return;
  requestAnimationFrame(() => {
    window.dispatchEvent(new CustomEvent("vidya:update-node-internals", { detail: { nodeIds } }));
  });
}

function requestNodeTextEdit(nodeId: string, selectAll = false): void {
  if (typeof window === "undefined") return;
  requestAnimationFrame(() => {
    window.dispatchEvent(new CustomEvent("vidya:edit-node", { detail: { nodeId, selectAll } }));
  });
}

function focusImageNote(note: Node, sourceId: string, viewport: { x: number; y: number; zoom: number }): void {
  const canvas = typeof document === "undefined" ? null : document.querySelector(".react-flow")?.getBoundingClientRect();
  const panel = typeof document === "undefined" ? null : document.querySelector("[data-properties-header]")?.getBoundingClientRect();
  const rect = getNodeRect(note);
  const visibleRight = canvas && panel && panel.left > canvas.left ? Math.min(canvas.right, panel.left) : canvas?.right;
  if (canvas && (canvas.left + viewport.x + rect.right * viewport.zoom > (visibleRight ?? canvas.right)
    || canvas.left + viewport.x + rect.left * viewport.zoom < canvas.left
    || canvas.top + viewport.y + rect.bottom * viewport.zoom > canvas.bottom
    || canvas.top + viewport.y + rect.top * viewport.zoom < canvas.top)) {
    requestAnimationFrame(() => {
      window.dispatchEvent(new CustomEvent("vidya:fitview", { detail: { nodeIds: [sourceId, note.id] } }));
      window.setTimeout(() => requestNodeTextEdit(note.id), 450);
    });
  } else requestNodeTextEdit(note.id);
}

function cancelPendingLayoutReflows(): void {
  manualResizeBaseline = null;
  if (listReflowTimer) clearTimeout(listReflowTimer);
  listReflowTimer = null;
  pendingListReflowNodeIds.clear();
  if (matrixReflowTimer) clearTimeout(matrixReflowTimer);
  matrixReflowTimer = null;
  pendingMatrixReflowNodeIds.clear();
  if (structuredReflowTimer) clearTimeout(structuredReflowTimer);
  structuredReflowTimer = null;
  pendingStructuredReflowNodeIds.clear();
  pendingForcedStructuredReflowNodeIds.clear();
}

function cloneState(
  nodes: Node[],
  edges: Edge[],
  relationships: NodeRelationship[],
  relationshipFans: RelationshipFanState[],
  layers: CanvasLayer[],
  settings: BoardSettings
): HistoryEntry {
  return {
    nodes: structuredClone(nodes),
    edges: structuredClone(edges),
    relationships: structuredClone(relationships),
    relationshipFans: structuredClone(relationshipFans),
    layers: structuredClone(layers),
    settings: structuredClone(settings),
  };
}

function sameHistoryEntry(a: HistoryEntry, b: HistoryEntry): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function relationshipGroupKey(sourceNodeId: string, relationType: string): string {
  return `${sourceNodeId}\u0000${canonicalRelationshipType(relationType)}`;
}

function normalizeRelationshipState(
  nodes: Node[],
  rawRelationships: unknown,
  rawRelationshipFans: unknown
): { relationships: NodeRelationship[]; relationshipFans: RelationshipFanState[] } {
  const validNodeIds = new Set(
    nodes
      .filter((node) =>
        node.type !== "sunburst" &&
        node.type !== "frame" &&
        node.type !== "relationshipDiagram" &&
        node.type !== "junction"
      )
      .map((node) => node.id)
  );
  const relationships: NodeRelationship[] = [];
  const relationshipKeys = new Set<string>();
  const relationshipIds = new Set<string>();

  if (Array.isArray(rawRelationships)) {
    for (const value of rawRelationships) {
      if (!value || typeof value !== "object") continue;
      const candidate = value as Partial<NodeRelationship>;
      const sourceNodeId = typeof candidate.sourceNodeId === "string" ? candidate.sourceNodeId : "";
      const targetNodeId = typeof candidate.targetNodeId === "string" ? candidate.targetNodeId : "";
      const relationType = typeof candidate.relationType === "string"
        ? canonicalRelationshipType(candidate.relationType)
        : "";
      if (
        !sourceNodeId ||
        !targetNodeId ||
        !relationType ||
        sourceNodeId === targetNodeId ||
        !validNodeIds.has(sourceNodeId) ||
        !validNodeIds.has(targetNodeId)
      ) continue;

      const relationshipKey = `${relationshipGroupKey(sourceNodeId, relationType)}\u0000${targetNodeId}`;
      if (relationshipKeys.has(relationshipKey)) continue;
      relationshipKeys.add(relationshipKey);

      let id = typeof candidate.id === "string" && candidate.id.trim() ? candidate.id : generateId();
      if (relationshipIds.has(id)) id = generateId();
      relationshipIds.add(id);
      relationships.push({ id, sourceNodeId, targetNodeId, relationType });
    }
  }

  const populatedGroups = new Set(
    relationships.map((relationship) => relationshipGroupKey(relationship.sourceNodeId, relationship.relationType))
  );
  const relationshipFansByGroup = new Map<string, RelationshipFanState>();
  if (Array.isArray(rawRelationshipFans)) {
    for (const value of rawRelationshipFans) {
      if (!value || typeof value !== "object") continue;
      const candidate = value as Partial<RelationshipFanState>;
      const sourceNodeId = typeof candidate.sourceNodeId === "string" ? candidate.sourceNodeId : "";
      const relationType = typeof candidate.relationType === "string"
        ? canonicalRelationshipType(candidate.relationType)
        : "";
      const groupKey = relationshipGroupKey(sourceNodeId, relationType);
      if (!validNodeIds.has(sourceNodeId) || !relationType || !populatedGroups.has(groupKey)) continue;
      if (relationshipFansByGroup.has(groupKey)) continue;
      const targetBranchNodeId = typeof candidate.targetBranchNodeId === "string" && validNodeIds.has(candidate.targetBranchNodeId)
        ? candidate.targetBranchNodeId
        : undefined;
      relationshipFansByGroup.set(groupKey, {
        sourceNodeId,
        relationType,
        visible: candidate.visible !== false,
        ...(targetBranchNodeId ? { targetBranchNodeId } : {}),
      });
    }
  }

  for (const relationship of relationships) {
    const groupKey = relationshipGroupKey(relationship.sourceNodeId, relationship.relationType);
    if (!relationshipFansByGroup.has(groupKey)) {
      relationshipFansByGroup.set(groupKey, {
        sourceNodeId: relationship.sourceNodeId,
        relationType: relationship.relationType,
        visible: true,
      });
    }
  }

  return { relationships, relationshipFans: Array.from(relationshipFansByGroup.values()) };
}

function applyPlacements(nodes: Node[], placements: Record<string, LayoutPlacement>): Node[] {
  const placedNodes = nodes.map((n) => {
    const placement = placements[n.id];
    if (!placement) return n;
    const nextStyle = placement.width || placement.height
      ? { ...(n.style ?? {}), width: placement.width, height: placement.height }
      : n.style;
    return {
      ...n,
      position: { x: placement.x, y: placement.y },
      style: nextStyle,
    };
  });
  return preserveAttachedExternalNoteOffsets(nodes, placedNodes);
}

function storedNodeSize(value: unknown): { width: number; height: number } | null {
  if (!value || typeof value !== "object") return null;
  const size = value as Record<string, unknown>;
  const width = typeof size.width === "number" && Number.isFinite(size.width) && size.width > 0
    ? size.width
    : null;
  const height = typeof size.height === "number" && Number.isFinite(size.height) && size.height > 0
    ? size.height
    : null;
  return width && height ? { width, height } : null;
}

function matrixCellById(result: MatrixLayoutResult): Map<string, MatrixCellGeometry> {
  return new Map([[result.rootId, result.header], ...result.cells.map((cell) => [cell.nodeId, cell] as const)]);
}

function clearMatrixPresentationData(data: Record<string, unknown>): Record<string, unknown> {
  const {
    layoutSizeOverride,
    matrixCell,
    matrixCellRole,
    matrixRootId,
    matrixColumn,
    matrixColumnWidth,
    matrixRowStart,
    matrixRowSpan,
    matrixFillCellLabels,
    matrixEmptySlots,
    matrixFoldSections,
    ...rest
  } = data;
  void matrixCell;
  void matrixCellRole;
  void matrixRootId;
  void matrixColumn;
  void matrixColumnWidth;
  void matrixRowStart;
  void matrixRowSpan;
  void matrixFillCellLabels;
  void matrixEmptySlots;
  void matrixFoldSections;
  if ((layoutSizeOverride as { mode?: unknown } | undefined)?.mode !== "matrix") {
    return { ...rest, ...(layoutSizeOverride !== undefined ? { layoutSizeOverride } : {}) };
  }
  return rest;
}

/** Restores normal dimensions before another layout reads node geometry. */
function restoreMatrixPresentation(node: Node): Node {
  const data = (node.data ?? {}) as Record<string, unknown>;
  const override = data.layoutSizeOverride as { mode?: unknown } | undefined;
  if (override?.mode !== "matrix" && data.matrixCell !== true) return node;
  const size = storedNodeSize(data.userSize) ?? getMatrixBaseSize(node);
  return resetNodeDimensions({
    ...node,
    data: clearMatrixPresentationData(data),
  }, size.width, size.height);
}

/** Restore a node's editable dimensions before calculating another layout. */
function restoreGeneratedLayoutPresentation(node: Node): Node {
  const data = (node.data ?? {}) as Record<string, unknown>;
  const override = data.layoutSizeOverride as { mode?: LayoutMode } | undefined;
  if (!override?.mode || !supportsGeneratedLayoutSizing(override.mode)) return node;
  const size = storedNodeSize(data.userSize);
  if (!size) return node;
  const rect = getNodeRect(node);
  const { layoutSizeOverride: _layoutSizeOverride, ...nextData } = data;
  void _layoutSizeOverride;
  return resetNodeDimensions({
    ...node,
    position: nodePositionFromTopLeft(node, { x: rect.left, y: rect.top }, size),
    data: nextData,
  }, size.width, size.height);
}

function applyGeneratedLayoutPresentation(
  nodes: Node[],
  hierarchy: ReturnType<typeof buildHierarchy>,
  rootId: string,
  mode: LayoutMode
): Node[] {
  const sizes = computeLayoutNodeSizes(nodes, hierarchy, rootId, mode);
  if (!sizes.size) return nodes;
  return nodes.map((node) => {
    const size = sizes.get(node.id);
    if (!size) return node;
    const data = (node.data ?? {}) as Record<string, unknown>;
    const currentOverride = data.layoutSizeOverride as Partial<{
      mode: LayoutMode;
      width: number;
      height: number;
    }> | undefined;
    if (
      currentOverride?.mode === mode
      && Math.abs((currentOverride.width ?? 0) - size.width) < 0.5
      && Math.abs((currentOverride.height ?? 0) - size.height) < 0.5
      && Math.abs(numericDimension(node.style?.width, 0) - size.width) < 0.5
      && Math.abs(numericDimension(node.style?.height, 0) - size.height) < 0.5
    ) return node;
    const normalSize = storedNodeSize(data.userSize) ?? getNodeDimensions(node);
    const rect = getNodeRect(node);
    return resetNodeDimensions({
      ...node,
      position: nodePositionFromTopLeft(node, { x: rect.left, y: rect.top }, size),
      data: {
        ...data,
        userSize: normalSize,
        layoutSizeOverride: { mode, width: size.width, height: size.height },
      },
    }, size.width, size.height);
  });
}

function applyListFoldRootPresentation(
  nodes: Node[],
  hierarchy: ReturnType<typeof buildHierarchy>,
  rootId: string,
  placements: ListPlacements
): Node[] {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const sizes = computeListFoldRootSizes(rootId, hierarchy, byId, placements);
  if (!sizes.size) return nodes;
  return nodes.map((node) => {
    const size = sizes.get(node.id);
    const placement = placements[node.id];
    if (!size || !placement) return node;
    const positioned = { ...node, position: { ...placement } };
    const rect = getNodeRect(positioned);
    const data = (node.data ?? {}) as Record<string, unknown>;
    const normalSize = storedNodeSize(data.userSize) ?? {
      width: rect.width,
      height: rect.height,
    };
    const override = data.layoutSizeOverride as Partial<{
      mode: LayoutMode;
      width: number;
      height: number;
    }> | undefined;
    if (
      override?.mode === "list"
      && Math.abs((override.width ?? 0) - size.width) < 0.5
      && Math.abs((override.height ?? 0) - size.height) < 0.5
      && Math.abs(numericDimension(node.style?.width, 0) - size.width) < 0.5
      && Math.abs(numericDimension(node.style?.height, 0) - size.height) < 0.5
      && Math.abs(node.position.x - placement.x) < 0.5
      && Math.abs(node.position.y - placement.y) < 0.5
    ) return node;
    return resetNodeDimensions({
      ...positioned,
      position: nodePositionFromTopLeft(
        positioned,
        { x: rect.left, y: rect.top },
        size
      ),
      data: {
        ...data,
        userSize: normalSize,
        layoutSizeOverride: { mode: "list", width: size.width, height: size.height },
      },
    }, size.width, size.height);
  });
}

function applyMatrixResultToNodes(
  nodes: Node[],
  result: MatrixLayoutResult,
  hierarchy: ReturnType<typeof buildHierarchy>,
  scopeIds: Set<string>
): Node[] {
  const placements = result.placements;
  const cells = matrixCellById(result);
  const matrixIds = new Set(Object.keys(placements));
  const root = nodes.find((node) => node.id === result.rootId);
  const rootData = (root?.data ?? {}) as Record<string, unknown>;
  const gridVisible = rootData.matrixGridVisible !== false;
  const fillCellLabels = rootData.matrixFillCellLabels === true;

  return nodes.map((node) => {
    const h = hierarchy.get(node.id);
    const originalData = (node.data ?? {}) as Record<string, unknown>;
    if (!scopeIds.has(node.id)) {
      if (originalData.matrixRootId !== result.rootId) return node;
      const restored = restoreMatrixPresentation(node);
      return {
        ...restored,
        data: {
          ...clearMatrixPresentationData((restored.data ?? {}) as Record<string, unknown>),
          parentId: h?.parentId ?? null,
          childOrder: h?.childIds ?? [],
        },
      };
    }
    if (!matrixIds.has(node.id)) {
      const restored = restoreMatrixPresentation(node);
      return {
        ...restored,
        data: {
          ...clearMatrixPresentationData((restored.data ?? {}) as Record<string, unknown>),
          parentId: h?.parentId ?? null,
          childOrder: h?.childIds ?? [],
        },
      };
    }

    const placement = placements[node.id];
    const cell = cells.get(node.id)!;
    const normalSize = storedNodeSize(originalData.userSize) ?? getMatrixBaseSize(node);
    const currentOverride = originalData.layoutSizeOverride as Partial<{
      mode: string;
      width: number;
      height: number;
    }> | undefined;
    const sizeChanged = currentOverride?.mode !== "matrix"
      || Math.abs((currentOverride.width ?? 0) - placement.width) > 0.5
      || Math.abs((currentOverride.height ?? 0) - placement.height) > 0.5
      || matrixNodeSizeDiffersFromPlacement(node, placement);
    let data: Record<string, unknown> = {
      ...originalData,
      parentId: h?.parentId ?? null,
      childOrder: h?.childIds ?? [],
      userSize: normalSize,
      layoutSizeOverride: {
        mode: "matrix",
        width: placement.width,
        height: placement.height,
      },
      matrixCell: true,
      matrixCellRole: node.id === result.rootId ? "header" : h?.parentId === result.rootId ? "category" : "cell",
      matrixRootId: result.rootId,
      matrixColumn: cell.column,
      // Manual resizing is based on the visible cell, not the logical depth
      // column. Oriented/aligned Matrix rows can have a different track width.
      matrixColumnWidth: cell.width,
      matrixRowStart: cell.rowStart,
      matrixRowSpan: cell.rowSpan,
      matrixGridVisible: gridVisible,
      matrixFillCellLabels: fillCellLabels ? true : undefined,
    };
    if (node.id === result.rootId) {
      data.layoutMode = "matrix";
      data.matrixDensity = result.density;
      data.matrixEmptySlots = result.emptyCells.length
        ? result.emptyCells.map((cell) => ({
          sourceNodeId: cell.sourceNodeId,
          x: cell.x - result.bounds.left,
          y: cell.y - result.bounds.top,
          width: cell.width,
          height: cell.height,
        }))
        : undefined;
      data.matrixFoldSections = result.foldSections?.map((section) => ({
        x: section.x - result.bounds.left,
        y: section.y - result.bounds.top,
        width: section.width,
        height: section.height,
        repeatedCells: section.repeatedCells.map((cell) => ({
          sourceNodeId: cell.sourceNodeId,
          role: cell.role,
          x: cell.x - result.bounds.left,
          y: cell.y - result.bounds.top,
          width: cell.width,
          height: cell.height,
        })),
      }));
    } else if (data.layoutMode !== undefined) {
      const { layoutMode: _layoutMode, ...rest } = data;
      void _layoutMode;
      data = rest;
    }

    return {
      ...node,
      ...(sizeChanged ? { width: undefined, height: undefined, measured: undefined } : {}),
      position: { x: placement.x, y: placement.y },
      style: { ...(node.style ?? {}), width: placement.width, height: placement.height },
      data,
    };
  });
}

function matrixGeometryChanged(before: Node[], after: Node[], rootId: string): boolean {
  const beforeById = new Map(before.map((node) => [node.id, node]));
  const relevant = (node: Node) => {
    const data = (node.data ?? {}) as Record<string, unknown>;
    return node.id === rootId || data.matrixRootId === rootId || data.matrixFrameFor === rootId;
  };
  for (const node of after.filter(relevant)) {
    const previous = beforeById.get(node.id);
    if (!previous) return true;
    const previousData = (previous.data ?? {}) as Record<string, unknown>;
    const data = (node.data ?? {}) as Record<string, unknown>;
    const previousSize = previousData.layoutSizeOverride as Partial<{ width: number; height: number }> | undefined;
    const size = data.layoutSizeOverride as Partial<{ width: number; height: number }> | undefined;
    if (
      Math.abs(previous.position.x - node.position.x) > 0.5
      || Math.abs(previous.position.y - node.position.y) > 0.5
      || matrixRenderedSizeChanged(previous, node)
      || Math.abs((previousSize?.width ?? numericDimension(previous.style?.width, 0)) - (size?.width ?? numericDimension(node.style?.width, 0))) > 0.5
      || Math.abs((previousSize?.height ?? numericDimension(previous.style?.height, 0)) - (size?.height ?? numericDimension(node.style?.height, 0))) > 0.5
      || previousData.matrixCellRole !== data.matrixCellRole
      || previousData.matrixColumn !== data.matrixColumn
      || previousData.matrixRowStart !== data.matrixRowStart
      || previousData.matrixRowSpan !== data.matrixRowSpan
      || previousData.matrixOuterBorderVisible !== data.matrixOuterBorderVisible
      || previousData.matrixGridVisible !== data.matrixGridVisible
      || JSON.stringify(previousData.matrixEmptyCells) !== JSON.stringify(data.matrixEmptyCells)
    ) return true;
  }
  return before.filter(relevant).length !== after.filter(relevant).length;
}

function normalizeAutomaticHierarchyEdgeLayoutModes(nodes: Node[], edges: Edge[]): Edge[] {
  const hierarchy = buildHierarchy(nodes, edges);
  return edges.map((edge) => {
    const data = (edge.data ?? {}) as Record<string, unknown>;
    if (
      data.manualRoute === true
      || hierarchy.get(edge.target)?.parentId !== edge.source
    ) return edge;
    const sourceMode = findLayoutRoot(edge.source, nodes, hierarchy).mode;
    if (!sourceMode || data.layoutMode === sourceMode) return edge;
    return {
      ...edge,
      data: {
        ...data,
        layoutMode: sourceMode,
        ...(sourceMode === "list" ? { curveStyle: "step" } : {}),
      },
    };
  });
}

function layoutSchemeValue(nodes: Node[], rootId: string): unknown {
  const data = (nodes.find((node) => node.id === rootId)?.data ?? {}) as Record<string, unknown>;
  return data.layoutColorScheme ?? data.radialColorScheme;
}

function applyPersistedLayoutPalettes(
  nodes: Node[],
  edges: Edge[]
): { nodes: Node[]; edges: Edge[]; migrationRequired: boolean } {
  const hierarchyNodes = nodes.filter((node) =>
    !isAutoMatrixFrame(node)
    && !isAutoSunburstNode(node)
    && node.type !== "relationshipDiagram"
  );
  const hierarchy = buildHierarchy(hierarchyNodes, edges);
  let nextNodes = nodes;
  let nextEdges = edges;
  let migrationRequired = false;
  for (const node of hierarchyNodes) {
    const data = (node.data ?? {}) as Record<string, unknown>;
    const mode = data.layoutMode as LayoutMode | undefined;
    const textVersionMissing = data.layoutTextColorVersion !== LAYOUT_TEXT_COLOR_VERSION;
    const resetTextOverrides = requiresAutomaticTextColorMigration(
      data.layoutTextTreatment,
      data.layoutTextColorVersion
    );
    if (mode === "radial") {
      if (!textVersionMissing) continue;
      const scopeIds = new Set(getSubtree(node.id, hierarchy));
      nextNodes = nextNodes.map((candidate) => {
        const candidateData = (candidate.data ?? {}) as Record<string, unknown>;
        const isRoot = candidate.id === node.id;
        const isGeneratedChart = candidate.type === "sunburst"
          && candidateData.rootId === node.id;
        if (!isRoot && !isGeneratedChart && !scopeIds.has(candidate.id)) return candidate;
        const preparedData = resetTextOverrides
          ? reclaimAutomaticTextColor(candidateData)
          : candidateData;
        return {
          ...candidate,
          data: {
            ...preparedData,
            ...(isRoot ? { layoutTextColorVersion: LAYOUT_TEXT_COLOR_VERSION } : {}),
          },
        };
      });
      migrationRequired = true;
      continue;
    }
    if (!supportsAutomaticLayoutColors(mode)) continue;
    const styled = applyLayoutPalette(
      nextNodes,
      nextEdges,
      hierarchy,
      node.id,
      mode,
      data.layoutColorScheme ?? data.radialColorScheme,
      { resetTextOverrides }
    );
    nextNodes = mode === "matrix" ? refreshMatrixFramePresentation(styled.nodes, node.id) : styled.nodes;
    nextEdges = styled.edges;
    if (textVersionMissing) migrationRequired = true;
  }
  return { nodes: nextNodes, edges: nextEdges, migrationRequired };
}

const BOARD_MATRIX_FRAME_KEY = "__board__";
const BOARD_SUNBURST_KEY = "__board__";

function matrixFrameKey(rootId?: string): string {
  return rootId ?? BOARD_MATRIX_FRAME_KEY;
}

function sunburstFrameKey(rootId?: string): string {
  return rootId ?? BOARD_SUNBURST_KEY;
}

function autoMatrixFrameKey(node: Node): string | null {
  const data = node.data as { matrixFrameFor?: unknown } | undefined;
  return node.type === "frame" && typeof data?.matrixFrameFor === "string" ? data.matrixFrameFor : null;
}

function isAutoMatrixFrame(node: Node): boolean {
  return autoMatrixFrameKey(node) !== null;
}

function autoSunburstKey(node: Node): string | null {
  const data = node.data as { sunburstFor?: unknown } | undefined;
  return node.type === "sunburst" && typeof data?.sunburstFor === "string" ? data.sunburstFor : null;
}

function isAutoSunburstNode(node: Node): boolean {
  return autoSunburstKey(node) !== null;
}

function restoreSunburstPresentation(node: Node): Node {
  const data = (node.data ?? {}) as Record<string, unknown>;
  if (!data.sunburstHiddenFor) return node;
  const { sunburstHiddenFor: _sunburstHiddenFor, ...nextData } = data;
  void _sunburstHiddenFor;
  return { ...node, hidden: false, data: nextData };
}

function clearSunburstNodes(nodes: Node[]): Node[] {
  return nodes
    .filter((node) => !isAutoSunburstNode(node))
    .map(restoreSunburstPresentation);
}

function sunburstTreeStats(rootId: string, hierarchy: ReturnType<typeof buildHierarchy>): { maxDepth: number; leaves: number } {
  const walk = (id: string, depth: number): { maxDepth: number; leaves: number } => {
    const childIds = hierarchy.get(id)?.childIds ?? [];
    if (!childIds.length) return { maxDepth: depth, leaves: 1 };
    return childIds.reduce(
      (stats, childId) => {
        const childStats = walk(childId, depth + 1);
        return {
          maxDepth: Math.max(stats.maxDepth, childStats.maxDepth),
          leaves: stats.leaves + childStats.leaves,
        };
      },
      { maxDepth: depth, leaves: 0 }
    );
  };
  return walk(rootId, 0);
}

function sunburstChartSize(
  rootId: string,
  hierarchy: ReturnType<typeof buildHierarchy>
): number {
  const { maxDepth, leaves } = sunburstTreeStats(rootId, hierarchy);
  const ringDepth = Math.max(1, maxDepth);
  const byDepth = 820 + Math.max(0, ringDepth - 2) * 90;
  const byDensity = 820 + Math.min(460, Math.sqrt(Math.max(1, leaves)) * 26);
  return Math.ceil(clampValue(Math.max(byDepth, byDensity), 900, 1280));
}

const MIN_MANUAL_SUNBURST_SIZE = 420;
const MAX_MANUAL_SUNBURST_SIZE = 4096;

function storedSunburstSize(data: Record<string, unknown>, fallback: number): number {
  if (data.chartSizeManual !== true) return fallback;
  const value = typeof data.chartSize === "number" ? data.chartSize : Number(data.chartSize);
  return Number.isFinite(value)
    ? Math.round(clampValue(value, MIN_MANUAL_SUNBURST_SIZE, MAX_MANUAL_SUNBURST_SIZE))
    : fallback;
}

function withMatrixFrame(nodes: Node[], scopeIds: Set<string>, key: string, enabled: boolean): Node[] {
  const withoutCurrentFrame = nodes.filter((n) => {
    const frameKey = autoMatrixFrameKey(n);
    if (!frameKey) return true;
    if (key === BOARD_MATRIX_FRAME_KEY) return false;
    // A parent conversion owns every generated frame inside its hierarchy.
    // Keeping nested matrix frames here leaves empty rectangular enclosures
    // after the nodes have been regenerated as a tree, list, or other chart.
    return !matrixFrameBelongsToLayoutScope(frameKey, key, scopeIds);
  });

  if (!enabled) return withoutCurrentFrame;

  const scopedNodes = withoutCurrentFrame.filter((node) => {
    if (!scopeIds.has(node.id) || node.hidden) return false;
    if (key === BOARD_MATRIX_FRAME_KEY) return true;
    const data = (node.data ?? {}) as Record<string, unknown>;
    return node.id === key || data.matrixRootId === key;
  });
  if (!scopedNodes.length) return withoutCurrentFrame;
  return [...withoutCurrentFrame, ...buildMatrixFrameNodes(scopedNodes, key)];
}

function withSunburstNode(
  nodes: Node[],
  hierarchy: ReturnType<typeof buildHierarchy>,
  scopeIds: Set<string>,
  key: string,
  rootId: string | undefined,
  enabled: boolean
): Node[] {
  const existingChart = nodes.find((node) => autoSunburstKey(node) === key);
  const restored = clearSunburstNodes(nodes);
  if (!enabled || !rootId) return restored;

  const rootNode = restored.find((node) => node.id === rootId);
  if (!rootNode) return restored;

  const rootRect = getNodeRect(rootNode);
  const rootCenter = {
    x: rootRect.x + rootRect.width / 2,
    y: rootRect.y + rootRect.height / 2,
  };
  const rootData = (rootNode.data ?? {}) as Record<string, unknown>;
  const automaticChartSize = sunburstChartSize(rootId, hierarchy);
  const existingData = (existingChart?.data ?? {}) as Record<string, unknown>;
  const locked = existingData.locked === true;
  const chartSize = storedSunburstSize(existingData, automaticChartSize);
  const existingRect = existingChart ? getNodeRect(existingChart) : null;
  const hiddenNodes = restored.map((node) => {
    if (!scopeIds.has(node.id)) return node;
    return {
      ...node,
      hidden: true,
      data: { ...(node.data ?? {}), sunburstHiddenFor: key },
    };
  });
  const title = typeof rootData.text === "string" ? rootData.text : typeof rootData.title === "string" ? rootData.title : "";
  const chartNode: Node = {
    id: `sunburst-${key}`,
    type: "sunburst",
    position: existingRect
      ? {
          x: existingRect.centerX - chartSize / 2,
          y: existingRect.centerY - chartSize / 2,
        }
      : {
          x: rootCenter.x - chartSize / 2,
          y: rootCenter.y - chartSize / 2,
        },
    data: {
      ...existingData,
      rootId,
      sunburstFor: key,
      chartSize,
      title,
      locked,
      tags: [],
    },
    style: { ...(existingChart?.style ?? {}), width: chartSize, height: chartSize },
    zIndex: existingChart?.zIndex ?? 20,
    selected: existingChart?.selected ?? false,
    selectable: true,
    draggable: !locked,
  };

  return [...hiddenNodes, chartNode];
}

function matrixRootIdsInHierarchyOrder(
  nodes: Node[],
  hierarchy: ReturnType<typeof buildHierarchy>
): string[] {
  const matrixRootIds = new Set(nodes
    .filter((node) => ((node.data ?? {}) as Record<string, unknown>).layoutMode === "matrix")
    .map((node) => node.id));
  const ordered: string[] = [];
  const visited = new Set<string>();
  const visit = (nodeId: string) => {
    if (visited.has(nodeId)) return;
    visited.add(nodeId);
    if (matrixRootIds.has(nodeId)) ordered.push(nodeId);
    for (const childId of hierarchy.get(nodeId)?.childIds ?? []) visit(childId);
  };

  for (const node of nodes) {
    if (!hierarchy.get(node.id)?.parentId) visit(node.id);
  }
  for (const node of nodes) visit(node.id);
  return ordered;
}

function discardForeignLayoutPresentationForMatrix(node: Node): Node {
  const data = (node.data ?? {}) as Record<string, unknown>;
  const override = data.layoutSizeOverride as { mode?: LayoutMode } | undefined;
  if (!override?.mode || override.mode === "matrix") return node;

  const authoredSize = storedNodeSize(data.userSize);
  const fallback = defaultVisualSize(node);
  const { layoutSizeOverride: _layoutSizeOverride, listManualOverride: _listManualOverride,
    listDensity: _listDensity, treeManualOverride: _treeManualOverride, ...nextData } = data;
  void _layoutSizeOverride;
  void _listManualOverride;
  void _listDensity;
  void _treeManualOverride;
  return resetNodeDimensions(
    { ...node, data: nextData },
    authoredSize?.width ?? fallback.w,
    authoredSize?.height ?? fallback.h
  );
}

/**
 * Generated Matrix geometry is derived state. Rebuild it from hierarchy while
 * hydrating so the first canvas frame never reuses positions, sizes, frames, or
 * spacing left by the source layout that was converted previously.
 */
function rebuildPersistedMatrixLayouts(
  nodes: Node[],
  edges: Edge[]
): { nodes: Node[]; edges: Edge[] } {
  const hierarchyNodes = nodes.filter((node) =>
    !isAutoMatrixFrame(node)
    && !isAutoSunburstNode(node)
    && node.type !== "relationshipDiagram"
  );
  const initialHierarchy = buildHierarchy(hierarchyNodes, edges);
  const rootIds = matrixRootIdsInHierarchyOrder(hierarchyNodes, initialHierarchy);
  if (!rootIds.length) return { nodes, edges };

  let nextNodes = nodes;
  let nextEdges = edges;
  for (const rootId of rootIds) {
    let currentLayoutNodes = nextNodes.filter((node) =>
      !isAutoMatrixFrame(node)
      && !isAutoSunburstNode(node)
      && node.type !== "relationshipDiagram"
    );
    let currentHierarchy = buildHierarchy(currentLayoutNodes, nextEdges);
    const root = currentLayoutNodes.find((node) => node.id === rootId);
    if (!root || ((root.data ?? {}) as Record<string, unknown>).layoutMode !== "matrix") continue;

    const scopeIds = new Set(getSubtree(rootId, currentHierarchy));
    nextNodes = nextNodes.map((node) => scopeIds.has(node.id)
      ? discardForeignLayoutPresentationForMatrix(node)
      : node);
    currentLayoutNodes = nextNodes.filter((node) =>
      !isAutoMatrixFrame(node)
      && !isAutoSunburstNode(node)
      && node.type !== "relationshipDiagram"
    );
    currentHierarchy = buildHierarchy(currentLayoutNodes, nextEdges);
    const byId = new Map(currentLayoutNodes.map((node) => [node.id, node]));
    const result = computeMatrixLayout(rootId, currentHierarchy, byId);
    nextNodes = applyMatrixResultToNodes(nextNodes, result, currentHierarchy, scopeIds);
    nextNodes = withMatrixFrame(nextNodes, scopeIds, matrixFrameKey(rootId), true);
    nextNodes = packSiblingsAfterNestedMatrix(nextNodes, currentHierarchy, rootId);

    nextEdges = nextEdges.map((edge) => {
      const data = (edge.data ?? {}) as Record<string, unknown>;
      const previouslyOwned = data.hiddenInMatrixFor === rootId;
      const hiddenInMatrix = isMatrixHierarchyEdge(edge, currentHierarchy, scopeIds);
      if (!previouslyOwned && !hiddenInMatrix) return edge;

      const baseHidden = !!edge.hidden
        && data.hiddenInMatrix !== true
        && data.hiddenInSunburst !== true;
      return {
        ...edge,
        hidden: baseHidden || hiddenInMatrix || data.hiddenInSunburst === true,
        data: {
          ...data,
          hiddenInMatrix,
          hiddenInMatrixFor: hiddenInMatrix ? rootId : undefined,
          ...(hiddenInMatrix ? { layoutMode: "matrix" as LayoutMode } : {}),
        },
      };
    });
  }

  return { nodes: nextNodes, edges: nextEdges };
}

/**
 * Older boards can persist an automatically positioned List root beside the
 * outline. Correct only that derived header position during hydration; manually
 * moved roots and all descendants stay exactly where the user saved them.
 */
function rebuildPersistedListRootPositions(nodes: Node[], edges: Edge[]): Node[] {
  const layoutNodes = nodes.filter((node) =>
    !isAutoMatrixFrame(node)
    && !isAutoSunburstNode(node)
    && node.type !== "relationshipDiagram"
  );
  const hierarchy = buildHierarchy(layoutNodes, edges);
  const byId = new Map(layoutNodes.map((node) => [node.id, node]));
  const placements: ListPlacements = Object.fromEntries(
    layoutNodes.map((node) => [node.id, { ...node.position }])
  );
  const rootIds = layoutNodes
    .filter((node) => {
      const data = (node.data ?? {}) as Record<string, unknown>;
      return data.layoutMode === "list" && data.listManualOverride !== true;
    })
    .sort((a, b) => (hierarchy.get(b.id)?.depth ?? 0) - (hierarchy.get(a.id)?.depth ?? 0))
    .map((node) => node.id);

  for (const rootId of rootIds) {
    const placement = computeListRootTopPlacement(rootId, hierarchy, byId, placements);
    if (placement) placements[rootId] = placement;
  }
  if (!rootIds.length) return nodes;

  const rootIdSet = new Set(rootIds);
  let rebuiltNodes = nodes.map((node) => {
    if (!rootIdSet.has(node.id)) return node;
    const placement = placements[node.id];
    if (
      !placement
      || (
        Math.abs(node.position.x - placement.x) < 0.75
        && Math.abs(node.position.y - placement.y) < 0.75
      )
    ) return node;
    return { ...node, position: placement };
  });
  for (const rootId of rootIds) {
    rebuiltNodes = applyListFoldRootPresentation(
      rebuiltNodes,
      hierarchy,
      rootId,
      placements
    );
  }
  return rebuiltNodes;
}

/**
 * Migrate legacy "mindmap" nodes into rounded shapes so every node is a
 * unified, connectable shape. Preserves all data; adds a shapeType default.
 */
function migrateNodes(nodes: Node[]): Node[] {
  return nodes.map((n) => {
    const data = { ...((n.data ?? {}) as Record<string, unknown>) };
    if (data.cornerRadiusPercent === undefined && typeof data.borderRadius === "number") {
      data.cornerRadiusPercent = legacyRadiusToPercent(data.borderRadius, getNodeDimensions(n), 40);
      delete data.borderRadius;
    }
    delete data.radialChartDiameter;
    delete data.radialRingWidth;
    if (n.type === "relationshipDiagram") {
      const locked = data.locked === true;
      return {
        ...n,
        selectable: true,
        draggable: !locked,
        data: {
          ...data,
          locked,
          relationshipDiagramSpec: normalizeRelationshipDiagramSpec(
            data.relationshipDiagramSpec ?? data.spec
          ),
        },
      };
    }
    if (n.type === "sunburst") {
      const locked = data.locked === true;
      return {
        ...n,
        selectable: true,
        draggable: !locked,
        data: { ...data, locked },
      };
    }
    const defaultCardWidth = n.type === "sanskrit"
      ? 320
      : n.type === "shloka"
        ? 360
        : n.type === "grammar"
          ? 300
          : null;
    if (defaultCardWidth) {
      return {
        ...n,
        data,
        style: { ...(n.style ?? {}), width: n.style?.width ?? defaultCardWidth },
      };
    }
    if (n.type !== "mindmap") return { ...n, data };
    return {
      ...n,
      type: "shape",
      data: { ...data, shapeType: (data.shapeType as string) ?? "rounded" },
    };
  });
}

/** Styling fields a child inherits from its parent (not content or per-node regions). */
function inheritStyle(parentData: Record<string, unknown>): Record<string, unknown> {
  const keys = [
    "shapeType", "color", "fillColor", "fillOpacity",
    "borderColor", "borderWidth", "borderStyle", "cornerRadiusPercent", "borderRadius",
    "fontFamily", "fontSize", "maximizeText", "textColor", "scriptMode", "petalCount",
    "textFrameStyle", "textCalloutDirection",
  ];
  const out: Record<string, unknown> = {};
  for (const k of keys) if (parentData[k] !== undefined) out[k] = parentData[k];
  return out;
}

/** Node types that can act as connectable mind-map shapes. Others default to shape. */
const CONNECTABLE_TYPES = new Set(["shape", "sticky", "text", "mindmap"]);

function childTypeFor(parentType: string | undefined): string {
  if (parentType && CONNECTABLE_TYPES.has(parentType)) {
    return parentType === "mindmap" ? "shape" : parentType;
  }
  return "shape";
}

function getNodeText(data: Record<string, unknown>): string {
  return nodePlainText(data, " ");
}

const AUTOFIT_NODE_TYPES = new Set(["shape", "sticky", "text", "mindmap"]);
const MIN_AUTO_NODE_WIDTH = 160;
const MIN_AUTO_NODE_HEIGHT = 56;
const MAX_AUTO_TEXT_WIDTH = 480;
const MAX_AUTO_CARD_WIDTH = 480;

/** Follow persisted hierarchy metadata without rebuilding every edge route on each keystroke. */
function storedLayoutModeForNode(nodeId: string, nodes: Node[]): LayoutMode | undefined {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const visited = new Set<string>();
  let current = byId.get(nodeId);
  while (current && !visited.has(current.id)) {
    visited.add(current.id);
    const data = (current.data ?? {}) as Record<string, unknown>;
    const override = data.layoutSizeOverride as { mode?: LayoutMode } | undefined;
    if (override?.mode) return override.mode;
    if (typeof data.layoutMode === "string") return data.layoutMode as LayoutMode;
    const parentId = typeof data.parentId === "string" ? data.parentId : null;
    current = parentId ? byId.get(parentId) : undefined;
  }
  return undefined;
}

function clampValue(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function numericDimension(value: unknown, fallback: number): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const parsed = Number.parseFloat(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function defaultVisualSize(node: Node): { w: number; h: number } {
  if (node.type === "sticky") return { w: 180, h: 90 };
  if (node.type === "text") return { w: 240, h: 56 };
  if (node.type === "mindmap") return { w: 180, h: 72 };
  if (node.type === "shape") {
    const shapeType = ((node.data ?? {}) as Record<string, unknown>).shapeType as string | undefined;
    if (shapeType === "circle" || shapeType === "diamond" || shapeType === "star" || shapeType === "flower") {
      return { w: 120, h: 120 };
    }
    if (shapeType === "ellipse") return { w: 180, h: 110 };
    if (shapeType === "leaf") return { w: 160, h: 96 };
    if (["document", "database", "predefinedProcess", "delay", "cloud"].includes(shapeType ?? "")) {
      return { w: 170, h: 96 };
    }
    return { w: 140, h: 80 };
  }
  return { w: 180, h: 80 };
}

function styleSizeOf(node: Node): { w: number; h: number } {
  const size = getNodeDimensions(node);
  return { w: size.width, h: size.height };
}

function stripHtmlToLines(value: string): string[] {
  const lines = value
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6])>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .split(/\n/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line, index, all) => line || (index > 0 && index < all.length - 1));
  return lines.some(Boolean) ? lines : [];
}

function nodeTextLines(data: Record<string, unknown>): string[] {
  const richText = typeof data.richText === "string" ? stripHtmlToLines(data.richText) : [];
  if (richText.length) return richText;
  const text = getNodeText(data);
  return text
    .split(/\n/)
    .map((line) => line.trim())
    .filter((line, index, all) => line || (index > 0 && index < all.length - 1));
}

function maxInlineFontSize(data: Record<string, unknown>): number | null {
  if (typeof data.richText !== "string") return null;
  const matches = [...data.richText.matchAll(/font-size:\s*(\d+(?:\.\d+)?)px/gi)];
  const sizes = matches.map((match) => Number(match[1])).filter(Number.isFinite);
  return sizes.length ? Math.max(...sizes) : null;
}

function measuredOrEstimatedContent(data: Record<string, unknown>): ContentSize {
  const stored = (data.intrinsicContentSize ?? data.matrixIntrinsicSize) as Partial<ContentSize> | undefined;
  if (
    stored
    && typeof stored.width === "number"
    && Number.isFinite(stored.width)
    && stored.width > 0
    && typeof stored.height === "number"
    && Number.isFinite(stored.height)
    && stored.height > 0
  ) {
    return {
      width: stored.width,
      height: stored.height,
      ...(stored.naturalWidth != null ? { naturalWidth: stored.naturalWidth } : {}),
      ...(stored.naturalHeight != null ? { naturalHeight: stored.naturalHeight } : {}),
      ...(stored.lineCount != null ? { lineCount: stored.lineCount } : {}),
      ...(stored.lineHeight != null ? { lineHeight: stored.lineHeight } : {}),
    };
  }

  const lines = nodeTextLines(data);
  const fontSize = clampValue(
    Math.max(typeof data.fontSize === "number" ? data.fontSize : 14, maxInlineFontSize(data) ?? 0),
    10,
    96
  );
  const lineHeight = fontSize * 1.38;
  const text = lines.join(" ");
  const words = text.split(/\s+/).filter(Boolean);
  const longestWord = words.reduce((max, word) => Math.max(max, word.length), 0);
  const charWidth = Math.max(6, fontSize * 0.58);
  const width = Math.min(
    MAX_AUTO_TEXT_WIDTH,
    Math.max(80, Math.ceil(Math.max(longestWord + 2, Math.sqrt(Math.max(text.length, 1)) * 4) * charWidth))
  );
  const lineCount = wrappedLineCount(lines.length ? lines : [""], Math.max(8, Math.floor(width / charWidth)));
  return { width, height: Math.max(lineHeight, lineCount * lineHeight), lineCount, lineHeight };
}

function normalizedContentMeasurement(content: ContentSize): ContentSize {
  return {
    width: Math.max(1, Math.ceil(content.width)),
    height: Math.max(1, Math.ceil(content.height)),
    ...(content.naturalWidth != null
      ? { naturalWidth: Math.max(1, Math.ceil(content.naturalWidth)) }
      : {}),
    ...(content.naturalHeight != null
      ? { naturalHeight: Math.max(1, Math.ceil(content.naturalHeight)) }
      : {}),
    ...(content.lineCount != null ? { lineCount: content.lineCount } : {}),
    ...(content.lineHeight != null ? { lineHeight: content.lineHeight } : {}),
    ...(content.presentationKey != null ? { presentationKey: content.presentationKey } : {}),
    ...(content.measurementWidth != null
      ? { measurementWidth: Math.max(1, content.measurementWidth) }
      : {}),
  };
}

function matrixContentMeasurement(node: Node, content: ContentSize): ContentSize & { cellWidth?: number } {
  const data = (node.data ?? {}) as Record<string, unknown>;
  const override = data.layoutSizeOverride as Partial<{
    mode: LayoutMode;
    width: number;
  }> | undefined;
  return {
    ...content,
    ...(override?.mode === "matrix" && typeof override.width === "number" && override.width > 0
      ? { cellWidth: override.width }
      : {}),
  };
}

function matrixMeasurementCellWidthChanged(
  previous: unknown,
  next: ContentSize & { cellWidth?: number }
): boolean {
  const previousCellWidth = previous && typeof previous === "object"
    ? (previous as { cellWidth?: unknown }).cellWidth
    : undefined;
  return Math.abs(
    (typeof previousCellWidth === "number" ? previousCellWidth : 0)
      - (next.cellWidth ?? 0)
  ) > 1;
}

function createStructuralEdge(nodes: Node[], edges: Edge[], sourceId: string, targetId: string): Edge {
  const source = nodes.find((node) => node.id === sourceId);
  const target = nodes.find((node) => node.id === targetId);
  const hierarchy = buildHierarchy(nodes, edges);
  const layoutRoot = findLayoutRoot(sourceId, nodes, hierarchy);
  const configuredMode = layoutRoot.mode
    ?? ((source?.data as { layoutMode?: LayoutMode } | undefined)?.layoutMode)
    ?? "horizontal";
  const manualFlowchart = !!source && usesManualFlowchartPlacement(source, configuredMode);
  const mode: LayoutMode = manualFlowchart ? "freeForm" : configuredMode;
  const route = source && target ? routeForMode(mode, source, target) : null;
  const hiddenInMatrix = mode === "matrix";
  const hiddenInSunburst = mode === "radial";
  return {
    id: generateId(),
    source: sourceId,
    target: targetId,
    type: "branch",
    hidden: hiddenInMatrix || hiddenInSunburst,
    sourceHandle: route?.sourceHandle,
    targetHandle: route?.targetHandle,
    markerEnd: { type: MarkerType.ArrowClosed, color: "#6366f1" },
    data: {
      edgeType: "branch",
      curveStyle: manualFlowchart ? "step" : route?.curveStyle ?? "smooth",
      arrowEnd: true,
      hiddenInMatrix,
      hiddenInMatrixFor: hiddenInMatrix ? layoutRoot.id : undefined,
      hiddenInSunburst,
      hiddenInSunburstFor: hiddenInSunburst ? sunburstFrameKey(layoutRoot.id) : undefined,
      layoutMode: mode,
      manualRoute: manualFlowchart,
      preserveHandles: false,
    },
  };
}

function refreshStructuralEdge(
  edge: Edge,
  nodes: Node[],
  edges: Edge[],
  previousEdge?: Edge
): Edge {
  const prepared = previousEdge
    ? clearChangedConnectorEndpointAnchors(previousEdge, edge)
    : edge;
  const created = createStructuralEdge(nodes, edges, prepared.source, prepared.target);
  const sourceAnchored = !!connectorEndpointAnchor(prepared, "source");
  const targetAnchored = !!connectorEndpointAnchor(prepared, "target");
  const anchored = sourceAnchored || targetAnchored;
  return rebindConnectorAnchorHandles({
    ...prepared,
    hidden: created.hidden,
    sourceHandle: sourceAnchored ? prepared.sourceHandle : created.sourceHandle,
    targetHandle: targetAnchored ? prepared.targetHandle : created.targetHandle,
    markerEnd: prepared.markerEnd ?? created.markerEnd,
    data: {
      ...(prepared.data ?? {}),
      ...(created.data ?? {}),
      ...(anchored ? { manualRoute: true, preserveHandles: true } : {}),
    },
  });
}

function contentMeasurementChanged(
  previous: Partial<ContentSize> | undefined,
  next: ContentSize
): boolean {
  return Math.abs((previous?.width ?? 0) - next.width) > 1
    || Math.abs((previous?.height ?? 0) - next.height) > 1
    || Math.abs((previous?.naturalWidth ?? 0) - (next.naturalWidth ?? 0)) > 1
    || Math.abs((previous?.naturalHeight ?? 0) - (next.naturalHeight ?? 0)) > 1
    || Math.abs((previous?.lineCount ?? 0) - (next.lineCount ?? 0)) > 0.5
    || Math.abs((previous?.lineHeight ?? 0) - (next.lineHeight ?? 0)) > 0.5
    || previous?.presentationKey !== next.presentationKey
    || Math.abs((previous?.measurementWidth ?? 0) - (next.measurementWidth ?? 0)) > 1;
}

function wrappedLineCount(lines: string[], maxChars: number): number {
  let count = 0;
  const safeMaxChars = Math.max(1, maxChars);
  for (const line of lines) {
    const words = line.split(/\s+/).filter(Boolean);
    if (!words.length) {
      count += 1;
      continue;
    }
    let current = 0;
    for (const word of words) {
      const wordLength = word.length;
      if (wordLength >= safeMaxChars) {
        if (current > 0) {
          count += 1;
          current = 0;
        }
        count += Math.ceil(wordLength / safeMaxChars);
        continue;
      }
      const nextLength = current === 0 ? wordLength : current + 1 + wordLength;
      if (nextLength > safeMaxChars) {
        count += 1;
        current = wordLength;
      } else {
        current = nextLength;
      }
    }
    if (current > 0) count += 1;
  }
  return Math.max(1, count);
}

function contentFitSize(
  node: Node,
  measuredContent?: ContentSize,
  reason: ContentResizeReason = "input",
  modeOverride?: AutoSizeMode
): { width: number; height: number } | null {
  if (!node.type || !AUTOFIT_NODE_TYPES.has(node.type)) return null;
  const data = node.data as Record<string, unknown>;
  const lines = nodeTextLines(data);
  const { w: currentWidth, h: currentHeight } = styleSizeOf(node);
  const shapeType = node.type === "text"
    ? textFrameShapeType(normalizeTextFrameStyle(data.textFrameStyle))
    : (data.shapeType as string | undefined) ?? "";

  if (!lines.length && !measuredContent) {
    if (node.type !== "shape") return null;
    const minimum = defaultVisualSize(node);
    let targetWidth = Math.max(currentWidth, minimum.w);
    let targetHeight = Math.max(currentHeight, minimum.h);
    if (shapeType === "circle" || shapeType === "diamond" || shapeType === "star" || shapeType === "flower") {
      const size = Math.max(targetWidth, targetHeight);
      targetWidth = size;
      targetHeight = size;
    }
    if (targetWidth <= currentWidth && targetHeight <= currentHeight) return null;
    return { width: Math.ceil(targetWidth), height: Math.ceil(targetHeight) };
  }

  const content = measuredContent && measuredContent.width > 0 && measuredContent.height > 0
    ? measuredContent
    : measuredOrEstimatedContent(data);
  const fitted = computeAutoSize({
    mode: modeOverride ?? resolveAutoSizeMode(data),
    currentSize: { width: currentWidth, height: currentHeight },
    content,
    nodeType: node.type,
    shapeType: node.type === "shape" || node.type === "text" ? shapeType : "rectangle",
    borderWidth: typeof data.borderWidth === "number" ? data.borderWidth : 2,
    cornerRadius: typeof data.borderRadius === "number"
      ? data.borderRadius
      : effectiveCornerRadius(data.cornerRadiusPercent, { width: currentWidth, height: currentHeight }, node.type === "shape" ? shapeType === "rectangle" ? 0 : 40 : 20),
    textPadding: typeof data.textPadding === "number"
      ? data.textPadding
      : undefined,
    reason,
    minWidth: node.type === "sticky" ? 180 : MIN_AUTO_NODE_WIDTH,
    minHeight: node.type === "sticky" ? 90 : node.type === "shape" ? 70 : MIN_AUTO_NODE_HEIGHT,
    maxContentWidth: node.type === "text" ? MAX_AUTO_TEXT_WIDTH : MAX_AUTO_CARD_WIDTH,
    maxWidth: MAX_AUTOFIT_NODE_WIDTH,
    maxHeight: MAX_AUTOFIT_NODE_HEIGHT,
  });
  return fitted.changed ? { width: fitted.width, height: fitted.height } : null;
}

function normalizeSunburstChartSizes(
  nodes: Node[],
  hierarchy: ReturnType<typeof buildHierarchy>
): Node[] {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  return nodes.map((node) => {
    const data = (node.data ?? {}) as Record<string, unknown>;
    if (node.type !== "sunburst" || typeof data.rootId !== "string" || !byId.has(data.rootId)) return node;
    const current = styleSizeOf(node);
    const visualBounds = data.relationshipVisualBounds && typeof data.relationshipVisualBounds === "object"
      ? data.relationshipVisualBounds as Partial<{ minX: number; minY: number }>
      : null;
    const geometry = resolveHydratedSunburstGeometry({
      position: node.position,
      currentSize: { width: current.w, height: current.h },
      chartSize: data.chartSize,
      automaticSize: sunburstChartSize(data.rootId, hierarchy),
      legacyVisualBounds: visualBounds,
    });
    const locked = data.locked === true;
    const normalizedData: Record<string, unknown> = {
      ...data,
      chartSize: geometry.size,
      locked,
    };
    delete normalizedData.relationshipVisualBounds;
    return {
      ...resetNodeDimensions({
      ...node,
      position: geometry.position,
      data: normalizedData,
      }, geometry.size, geometry.size),
      selectable: true,
      draggable: !locked,
    };
  });
}

function fitNodeAfterContentChange(
  node: Node,
  measuredContent?: ContentSize,
  reason: ContentResizeReason = "input",
  modeOverride?: AutoSizeMode
): Node {
  const fit = contentFitSize(node, measuredContent, reason, modeOverride);
  if (!fit) return node;
  const rect = getNodeRect(node);
  const nextSize = { width: fit.width, height: fit.height };
  const topLeft = resizeAroundAnchor(rect, nextSize, "top-left");
  return resetNodeDimensions({
    ...node,
    position: nodePositionFromTopLeft(node, topLeft, nextSize),
  }, fit.width, fit.height);
}

function nodeRectAt(node: Node, offset: { x: number; y: number } = { x: 0, y: 0 }) {
  const { w, h } = sizeOf(node);
  return {
    id: node.id,
    x: node.position.x + offset.x,
    y: node.position.y + offset.y,
    width: w,
    height: h,
  };
}

function groupBounds(nodes: Node[]) {
  const rects = nodes.map((node) => nodeRectAt(node));
  const minX = Math.min(...rects.map((rect) => rect.x));
  const minY = Math.min(...rects.map((rect) => rect.y));
  const maxX = Math.max(...rects.map((rect) => rect.x + rect.width));
  const maxY = Math.max(...rects.map((rect) => rect.y + rect.height));
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

const RELATIONSHIP_DIAGRAM_PLACEMENT_GAP = 80;

function relationshipDiagramDefaultSize(
  spec: RelationshipDiagramSpec,
  preferred?: RelationshipDiagramFrameSize
) {
  if (
    preferred
    && Number.isFinite(preferred.width)
    && Number.isFinite(preferred.height)
    && preferred.width > 0
    && preferred.height > 0
  ) {
    return {
      width: Math.max(420, Math.round(preferred.width)),
      height: Math.max(360, Math.round(preferred.height)),
    };
  }
  if (spec.layout === "arc-fan" || spec.layout === "flower" || spec.layout === "radial-hub") {
    return { width: 980, height: 920 };
  }
  if (spec.layout === "matrix") return { width: 1120, height: 720 };
  return { width: 960, height: 720 };
}

/**
 * A sunburst node can temporarily retain the expanded bounds of the legacy
 * relationship fan. New diagrams must be placed beside the compact hierarchy
 * chart, not beside (or inside) that stale halo.
 */
function baseVisualRect(node: Node) {
  if (node.type !== "sunburst") return getNodeRect(node);

  const data = (node.data ?? {}) as Record<string, unknown>;
  const visualBounds = data.relationshipVisualBounds && typeof data.relationshipVisualBounds === "object"
    ? data.relationshipVisualBounds as Partial<{ minX: number; minY: number }>
    : null;
  const minX = typeof visualBounds?.minX === "number" && Number.isFinite(visualBounds.minX)
    ? visualBounds.minX
    : 0;
  const minY = typeof visualBounds?.minY === "number" && Number.isFinite(visualBounds.minY)
    ? visualBounds.minY
    : 0;
  const current = sizeOf(node);
  const chartSize = numericDimension(data.chartSize, Math.min(current.w, current.h));
  return {
    id: node.id,
    x: node.position.x - minX,
    y: node.position.y - minY,
    width: chartSize,
    height: chartSize,
  };
}

function relationshipDiagramAnchor(
  nodes: Node[],
  spec: RelationshipDiagramSpec,
  anchorSunburstId?: string
) {
  const explicit = anchorSunburstId
    ? nodes.find((node) => node.id === anchorSunburstId && node.type === "sunburst" && !node.hidden)
    : null;
  if (explicit) return baseVisualRect(explicit);

  const chartRootId = spec.scope.chartRootNodeId;
  const chart = chartRootId
    ? nodes.find((node) => {
        if (node.type !== "sunburst" || node.hidden) return false;
        const data = (node.data ?? {}) as Record<string, unknown>;
        return data.rootId === chartRootId;
      })
    : null;
  if (chart) return baseVisualRect(chart);

  const sourceIds = new Set(spec.scope.sourceNodeIds);
  const sources = nodes.filter((node) => sourceIds.has(node.id));
  if (sources.length) return { id: "relationship-diagram-sources", ...groupBounds(sources) };

  return { id: "relationship-diagram-origin", x: 0, y: 0, width: 0, height: 0 };
}

/** Keep the original hierarchy fixed and search outward for a free diagram slot. */
function relationshipDiagramPosition(
  nodes: Node[],
  spec: RelationshipDiagramSpec,
  width: number,
  height: number,
  anchorSunburstId?: string
) {
  const anchor = relationshipDiagramAnchor(nodes, spec, anchorSunburstId);
  const origin = {
    x: anchor.x + anchor.width + RELATIONSHIP_DIAGRAM_PLACEMENT_GAP,
    y: anchor.y + (anchor.height - height) / 2,
  };
  const obstacles = nodes
    .filter((node) => !node.hidden)
    .map(baseVisualRect);
  const rowStep = height + RELATIONSHIP_DIAGRAM_PLACEMENT_GAP;
  const columnStep = width + RELATIONSHIP_DIAGRAM_PLACEMENT_GAP;
  const rowOffsets = [0, 1, -1, 2, -2, 3, -3, 4, -4];

  for (let column = 0; column < 8; column += 1) {
    for (const row of rowOffsets) {
      const candidate = {
        id: "relationship-diagram-candidate",
        x: origin.x + column * columnStep,
        y: origin.y + row * rowStep,
        width,
        height,
      };
      if (obstacles.every((obstacle) => !rectsOverlap(candidate, obstacle, 28))) {
        return { x: candidate.x, y: candidate.y };
      }
    }
  }

  return { x: origin.x + 8 * columnStep, y: origin.y };
}

function duplicateNodeStyle(node: Node) {
  const { w, h } = sizeOf(node);
  return { ...(node.style ?? {}), width: w, height: h };
}

function translateDuplicatedTextCalloutData(
  data: Record<string, unknown>,
  offset: { x: number; y: number }
): Record<string, unknown> {
  const translatedAnchor = translateTextCalloutAnchor(data.textCalloutAnchor, offset);
  return translatedAnchor
    ? { ...data, textCalloutAnchor: translatedAnchor }
    : data;
}

function translatedConnectorPoints(
  value: unknown,
  offset: { x: number; y: number }
): unknown {
  if (!Array.isArray(value)) return value;
  return value.map((point) => {
    if (
      !point
      || typeof point !== "object"
      || typeof (point as { x?: unknown }).x !== "number"
      || typeof (point as { y?: unknown }).y !== "number"
    ) return point;
    const { x, y } = point as { x: number; y: number };
    return { ...point, x: x + offset.x, y: y + offset.y };
  });
}

function prepareDuplicatedEdgeData(
  edge: Edge,
  nodeIdMap: ReadonlyMap<string, string>,
  edgeIdMap: ReadonlyMap<string, string>,
  connectorGroupIdMap: ReadonlyMap<string, string>,
  offset: { x: number; y: number }
): Record<string, unknown> {
  const data = structuredClone((edge.data ?? {}) as Record<string, unknown>);
  data.waypoints = translatedConnectorPoints(data.waypoints, offset);
  data.junctionUserWaypoints = translatedConnectorPoints(
    data.junctionUserWaypoints,
    offset
  );

  for (const field of [
    "connectorJunctionId",
    "hiddenInMatrixFor",
    "hiddenInSunburstFor",
    "layoutColorRootId",
  ]) {
    const referencedId = data[field];
    if (typeof referencedId !== "string") continue;
    const duplicatedId = nodeIdMap.get(referencedId);
    if (duplicatedId) data[field] = duplicatedId;
    else delete data[field];
  }

  const labelPathEdgeId = data.labelPathEdgeId;
  if (typeof labelPathEdgeId === "string") {
    const duplicatedId = edgeIdMap.get(labelPathEdgeId);
    if (duplicatedId) data.labelPathEdgeId = duplicatedId;
    else delete data.labelPathEdgeId;
  }

  const connectorGroupId = data.connectorGroupId;
  if (typeof connectorGroupId === "string") {
    data.connectorGroupId = connectorGroupIdMap.get(connectorGroupId) ?? connectorGroupId;
  }

  return data;
}

function findFreeDuplicateOffset(selectedNodes: Node[], allNodes: Node[]) {
  if (!selectedNodes.length) return { x: 40, y: 40 };
  if (selectedNodes.every(isStandaloneFrameNode)) {
    const bounds = groupBounds(selectedNodes);
    return { x: bounds.width + FRAME_COLLISION_GAP, y: 0 };
  }
  const selectedIds = new Set(selectedNodes.map((node) => node.id));
  const obstacles = allNodes
    .filter((node) => !selectedIds.has(node.id) && !isAutoMatrixFrame(node))
    .map(getNodeRect);
  const bounds = groupBounds(selectedNodes);
  const padding = 28;
  const stepX = Math.max(bounds.width + padding * 2, 120);
  const stepY = Math.max(bounds.height + padding * 2, 100);

  const isFree = (offset: { x: number; y: number }) => {
    const duplicatedRects = selectedNodes.map((node) => nodeRectAt(node, offset));
    return duplicatedRects.every((rect, index) => {
      const clearOfExisting = obstacles.every((obstacle) => !rectsOverlap(rect, obstacle, padding));
      if (!clearOfExisting) return false;
      return duplicatedRects.every((other, otherIndex) =>
        index === otherIndex || !rectsOverlap(rect, other, padding)
      );
    });
  };

  const candidates: Array<{ x: number; y: number }> = [
    { x: stepX, y: 0 },
    { x: 0, y: stepY },
    { x: stepX, y: stepY },
    { x: stepX, y: -stepY },
    { x: -stepX, y: 0 },
    { x: 0, y: -stepY },
    { x: -stepX, y: stepY },
    { x: -stepX, y: -stepY },
  ];

  for (let ring = 1; ring <= 8; ring++) {
    for (let gy = -ring; gy <= ring; gy++) {
      for (let gx = -ring; gx <= ring; gx++) {
        if (Math.max(Math.abs(gx), Math.abs(gy)) !== ring) continue;
        if (gx === 0 && gy === 0) continue;
        candidates.push({ x: gx * stepX, y: gy * stepY });
      }
    }
  }

  const seen = new Set<string>();
  for (const candidate of candidates) {
    const key = `${candidate.x}:${candidate.y}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (isFree(candidate)) return candidate;
  }

  return { x: stepX, y: stepY };
}

function buildDuplicateSelection(
  selectedNodes: Node[],
  selectedEdges: Edge[],
  allNodes: Node[]
) {
  const offset = findFreeDuplicateOffset(selectedNodes, allNodes);
  const idMap = new Map(selectedNodes.map((node) => [node.id, generateId()]));
  const internalEdges = selectedEdges.filter(
    (edge) => idMap.has(edge.source) && idMap.has(edge.target)
  );
  const edgeIdMap = new Map(internalEdges.map((edge) => [edge.id, generateId()]));
  const connectorGroupIds = new Set(internalEdges.flatMap((edge) => {
    const connectorGroupId = (edge.data as { connectorGroupId?: unknown } | undefined)
      ?.connectorGroupId;
    return typeof connectorGroupId === "string" ? [connectorGroupId] : [];
  }));
  const connectorGroupIdMap = new Map(
    [...connectorGroupIds].map((connectorGroupId) => [connectorGroupId, generateId()])
  );

  const nodes = selectedNodes.map((node) => {
    const newId = idMap.get(node.id)!;
    const data = translateDuplicatedTextCalloutData(prepareDuplicatedNodeData(
      node.data as Record<string, unknown>,
      node.id,
      idMap
    ), offset);
    return {
      ...structuredClone(node),
      id: newId,
      position: { x: node.position.x + offset.x, y: node.position.y + offset.y },
      data,
      style: duplicateNodeStyle(node),
      selected: true,
    };
  });

  const edges = internalEdges.map((edge) => rebindConnectorAnchorHandles({
      ...structuredClone(edge),
      id: edgeIdMap.get(edge.id)!,
      source: idMap.get(edge.source)!,
      target: idMap.get(edge.target)!,
      data: prepareDuplicatedEdgeData(
        edge,
        idMap,
        edgeIdMap,
        connectorGroupIdMap,
        offset
      ),
      selected: false,
    }));

  return { nodes, edges };
}

function placeDuplicatedFrames(existingNodes: Node[], duplicatedNodes: Node[]) {
  const combined = [...existingNodes, ...duplicatedNodes];
  const duplicatedIds = new Set(duplicatedNodes.map((node) => node.id));
  const placements = resolveFrameDropCollisions(
    combined,
    duplicatedIds,
    { x: 1, y: 0 }
  );
  if (!Object.keys(placements).length) {
    return { existingNodes, duplicatedNodes };
  }
  const place = (node: Node): Node => placements[node.id]
    ? { ...node, position: placements[node.id] }
    : node;
  return {
    existingNodes: existingNodes.map(place),
    duplicatedNodes: duplicatedNodes.map(place),
  };
}

export const useCanvasStore = create<CanvasState>((set, get) => ({
  board: null,
  nodes: [],
  edges: [],
  relationships: [],
  relationshipFans: [],
  layers: [],
  viewport: { x: 0, y: 0, zoom: 1 },
  settings: { ...DEFAULT_BOARD_SETTINGS },
  selectedNodeIds: [],
  selectedEdgeIds: [],
  saveStatus: "saved",
  saveError: null,
  saveConflict: false,
  saveBaseUpdatedAt: null,
  backupStatus: "pending",
  isBoardLoading: true,
  hasHydratedBoard: false,
  hasUserChangedBoard: false,
  pendingMigration: false,
  history: [],
  historyIndex: -1,
  clipboard: null,
  searchQuery: "",
  searchResults: [],
  pendingHierarchyDelete: null,

  beginBoardHydration: () => {
    cancelPendingLayoutReflows();
    set({
      isBoardLoading: true,
      hasHydratedBoard: false,
      hasUserChangedBoard: false,
      pendingMigration: false,
      saveStatus: "saved",
      saveError: null,
      saveConflict: false,
      saveBaseUpdatedAt: null,
      backupStatus: "pending",
      selectedNodeIds: [],
      selectedEdgeIds: [],
      layers: [],
      pendingHierarchyDelete: null,
    });
  },

  setBoard: (board) => {
    cancelPendingLayoutReflows();
    const sutraMigration = migrateSutraLinks(board.content);
    if (sutraMigration.changed) board = { ...board, content: sutraMigration.content };
    const rawSettings = board.content.settings ?? DEFAULT_BOARD_SETTINGS;
    const layers = normalizeCanvasLayers(board.content.layers);
    const persistedNodes = normalizePersistedNodes(board.content.nodes);
    const normalizedPersistedEdges = normalizePersistedEdges(board.content.edges);
    const shlokaStudyMigration = migrateLegacyShlokaStudyTemplate(
      persistedNodes,
      normalizedPersistedEdges
    );
    const migrated = nodesWithoutStandaloneFrameHierarchy(
      migrateNodes(shlokaStudyMigration.nodes)
    );
    const persistedEdges = edgesWithoutStandaloneFrameEndpoints(
      migrated,
      normalizedPersistedEdges
    );
    // Infer + persist parentId from directed edges (for old boards).
    const hierarchy = buildHierarchy(migrated, persistedEdges);
    const parentedNodes = migrated.map((n) => {
      const h = hierarchy.get(n.id);
      return {
        ...n,
        data: {
          ...n.data,
          parentId: h?.parentId ?? null,
          childOrder: h?.childIds ?? [],
        },
      };
    });
    const hierarchyMigrationRequired = parentedNodes.some((node, index) => {
      const before = (migrated[index].data ?? {}) as Record<string, unknown>;
      const after = node.data as Record<string, unknown>;
      return before.parentId !== after.parentId
        || JSON.stringify(before.childOrder ?? []) !== JSON.stringify(after.childOrder ?? []);
    });
    const activeLayoutNodes = removeStaleGeneratedMatrixFrames(parentedNodes);
    // Ensure every edge has explicit handles so multi-handle nodes render cleanly.
    const handledEdges = assignDefaultHandles(activeLayoutNodes, persistedEdges);
    const normalizedFlowchartEdges = normalizeImplicitFlowchartRoutes(activeLayoutNodes, handledEdges);
    const flowchartEdges = refreshAutomaticFlowchartHandles(activeLayoutNodes, normalizedFlowchartEdges);
    const rebuiltMatrixBoard = rebuildPersistedMatrixLayouts(activeLayoutNodes, flowchartEdges);
    const normalizedHierarchyEdges = normalizeAutomaticHierarchyEdgeLayoutModes(
      rebuiltMatrixBoard.nodes,
      rebuiltMatrixBoard.edges
    );
    const listRootPositionedNodes = rebuildPersistedListRootPositions(
      rebuiltMatrixBoard.nodes,
      normalizedHierarchyEdges
    );
    const normalizedNodes = normalizeSunburstChartSizes(
      listRootPositionedNodes,
      buildHierarchy(listRootPositionedNodes, normalizedHierarchyEdges)
    );
    const styledBoard = applyPersistedLayoutPalettes(normalizedNodes, normalizedHierarchyEdges);
    const numberedNodes = migrateLegacyHierarchyNumberingScopes(
      styledBoard.nodes,
      styledBoard.edges,
      rawSettings.hierarchicalNumbering === true,
      rawSettings.hierarchicalNumberingFormat === "sibling" ? "sibling" : "outline"
    );
    const layerMembership = normalizeCanvasLayerMembership(
      numberedNodes,
      styledBoard.edges,
      layers
    );
    let nodes = layerMembership.nodes;
    const edges = layerMembership.edges;
    const { relationships, relationshipFans } = normalizeRelationshipState(
      nodes,
      board.content.relationships,
      board.content.relationshipFans
    );
    const relationshipMigrationRequired =
      JSON.stringify(board.content.relationships ?? []) !== JSON.stringify(relationships) ||
      JSON.stringify(board.content.relationshipFans ?? []) !== JSON.stringify(relationshipFans);
    const structuralMigrationRequired =
      JSON.stringify(board.content.nodes ?? []) !== JSON.stringify(nodes)
      || JSON.stringify(board.content.edges ?? []) !== JSON.stringify(edges);
    const canvasBackgroundMode = resolveBoardColorMode(
      rawSettings.canvasBackgroundColor,
      rawSettings.canvasBackgroundMode,
      "canvas"
    );
    const gridColorMode = resolveBoardColorMode(
      rawSettings.gridColor,
      rawSettings.gridColorMode,
      "grid"
    );
    const settings: BoardSettings = {
      ...DEFAULT_BOARD_SETTINGS,
      ...rawSettings,
      gridSpacing: numericDimension(
        rawSettings.gridSpacing ?? rawSettings.gridSize,
        DEFAULT_BOARD_SETTINGS.gridSpacing ?? 32
      ),
      defaultFontSize: normalizeBoardFontSize(
        typeof rawSettings.defaultFontSize === "number"
          ? rawSettings.defaultFontSize
          : DEFAULT_BOARD_SETTINGS.defaultFontSize
      ),
      connectorLabelPresets: normalizeConnectorLabelPresets(rawSettings.connectorLabelPresets),
      linkColor: normalizeHexColor(rawSettings.linkColor) ?? undefined,
      styleTemplates: normalizeBoardStyleTemplates(rawSettings.styleTemplates),
      cardTemplates: normalizeCardTemplates(rawSettings.cardTemplates),
      sampleTemplates: normalizeSampleTemplates(rawSettings.sampleTemplates),
      customTextColors: normalizeCustomColors(rawSettings.customTextColors),
      customHighlightColors: normalizeCustomColors(rawSettings.customHighlightColors),
      customColors: mergeCustomColors(
        rawSettings.customColors,
        rawSettings.customTextColors,
        rawSettings.customHighlightColors,
      ),
      symbolAppearance: normalizeSymbolAppearance(rawSettings.symbolAppearance),
      canvasBackgroundMode,
      canvasBackgroundColor: normalizeBoardColorOverride(
        rawSettings.canvasBackgroundColor,
        "canvas",
        canvasBackgroundMode
      ),
      canvasTexture: normalizeBoardTexture(rawSettings.canvasTexture),
      gridColorMode,
      gridColor: normalizeBoardColorOverride(rawSettings.gridColor, "grid", gridColorMode),
      hierarchicalNumbering: false,
      hierarchicalNumberingFormat: "outline",
    };
    let cardContentMigrationRequired = false;
    nodes = nodes.map(node => {
      if (!node.data.cardTemplateId) return node;
      const template = settings.cardTemplates?.find(item => item.id === node.data.cardTemplateId)
        ?? normalizeCardTemplates([node.data.cardTemplateSnapshot])[0];
      if (!template) return node;
      // Structured cards derive their layout from saved fields, not stale rendered
      // paragraphs. Only explicitly free-layout cards own their paragraph layout.
      const content = node.data.freeCardLayout ? flexibleCardContent(node.data, settings)
        : renderCardSections({ ...template, style: { ...template.style, lineSpacing: typeof node.data.lineSpacing === "number" ? node.data.lineSpacing : template.style.lineSpacing } }, cardSections(node.data));
      if (content.richText === node.data.richText && content.text === node.data.text) return node;
      cardContentMigrationRequired = true;
      return { ...node, data: { ...node.data, ...content } };
    });
    const settingsMigrationRequired = JSON.stringify(rawSettings) !== JSON.stringify(settings);
    const layerMigrationRequired = JSON.stringify(board.content.layers ?? []) !== JSON.stringify(layers);
    const normalizedBoard: VidyaBoard = {
      ...board,
      content: {
        ...board.content,
        version: BOARD_CONTENT_VERSION,
        nodes: nodes as VidyaBoard["content"]["nodes"],
        edges,
        relationships,
        relationshipFans,
        layers,
        settings,
      },
    };
    const migrationRequired = sutraMigration.changed || cardContentMigrationRequired || relationshipMigrationRequired
      || structuralMigrationRequired
      || hierarchyMigrationRequired
      || styledBoard.migrationRequired
      || settingsMigrationRequired
      || layerMigrationRequired;
    set({
      board: normalizedBoard,
      nodes,
      edges,
      relationships,
      relationshipFans,
      layers,
      selectedNodeIds: [],
      selectedEdgeIds: [],
      pendingHierarchyDelete: null,
      // Realtime updates retain this tab's view, even with storage disabled.
      viewport: get().hasHydratedBoard && get().board?.id === board.id
        ? get().viewport
        : readBoardViewport(board.id, board.content.viewport ?? { x: 0, y: 0, zoom: 1 }),
      settings,
      saveStatus: "saved",
      saveError: null,
      saveConflict: false,
      saveBaseUpdatedAt: board.updatedAt,
      backupStatus: "pending",
      isBoardLoading: false,
      hasHydratedBoard: true,
      hasUserChangedBoard: false,
      pendingMigration: migrationRequired,
      history: [],
      historyIndex: -1,
    });
  },

  setNodes: (nodesOrFn) =>
    set((state) => {
      const requestedNodes = typeof nodesOrFn === "function" ? nodesOrFn(state.nodes) : nodesOrFn;
      const nodes = spaceAfterGrowth(state, reflowImageNoteRows(state.nodes, preserveAttachedExternalNoteOffsets(state.nodes, requestedNodes), new Set(state.layers.filter(layer => layer.locked).map(layer => layer.id))));
      const relationshipState = normalizeRelationshipState(
        nodes,
        state.relationships,
        state.relationshipFans
      );
      return {
        nodes,
        ...relationshipState,
        saveStatus: "unsaved",
      };
    }),

  setEdges: (edgesOrFn) =>
    set((state) => ({
      edges: typeof edgesOrFn === "function" ? edgesOrFn(state.edges) : edgesOrFn,
      saveStatus: "unsaved",
    })),

  setViewport: (viewport) => {
    const state = get();
    if (viewportsEqual(state.viewport, viewport)) return;
    if (state.board && state.hasHydratedBoard) writeBoardViewport(state.board.id, viewport);
    // Pan/zoom is navigation, not a board edit. In particular, it must not
    // create saves or change an in-flight/failed save's status in another tab.
    set({ viewport });
  },

  arrangeCard: (nodeId) => {
    const state = get();
    const node = state.nodes.find(item => item.id === nodeId);
    if (!node || node.data.locked || (!node.data.cardTemplateId && !node.data.sampleTemplateId)) return;
    if (!node.data.freeCardLayout) state.pushHistory();
    const content = flexibleCardContent(node.data, state.settings);
    set({ nodes: state.nodes.map(item => item.id === nodeId ? { ...item, selected: true, data: { ...item.data, ...content, freeCardLayout: true } } : { ...item, selected: false }), selectedNodeIds: [nodeId], selectedEdgeIds: [], saveStatus: "unsaved" });
    requestNodeTextEdit(nodeId);
  },
  applyContentTemplateToNode: (kind, templateId, nodeId, columnId, rowId) => {
    const state = get();
    const node = state.nodes.find(item => item.id === nodeId);
    const template = kind === "card" ? state.settings.cardTemplates?.find(item => item.id === templateId) : state.settings.sampleTemplates?.find(item => item.id === templateId);
    if (!node || !template || !supportsContentTemplate(node) || node.data.locked || state.board?.accessRole === "viewer" || state.layers.some(layer => layer.id === node.data.layerId && layer.locked)) return false;
    if (kind === "sample" && (template as SampleCardTemplate).table && node.type !== "table") return false;
    const updated = applyContentTemplate(node, template, kind, columnId, rowId);
    if (updated !== node) state.pushHistory();
    set({ nodes: state.nodes.map(item => item.id === nodeId ? { ...updated, selected: true } : { ...item, selected: false }), selectedNodeIds: [nodeId], selectedEdgeIds: [], saveStatus: "unsaved" });
    return true;
  },
  applyContentTemplateToCells: (kind, templateId, targets) => {
    const state = get();
    if (state.board?.accessRole === "viewer") return 0;
    const template = kind === "card" ? state.settings.cardTemplates?.find(item => item.id === templateId) : state.settings.sampleTemplates?.find(item => item.id === templateId);
    if (!template) return 0;
    let count = 0;
    const nodes = state.nodes.map(node => {
      if (!supportsContentTemplate(node) || node.data.locked || state.layers.some(layer => layer.id === node.data.layerId && layer.locked)) return node;
      let updated = node;
      for (const target of targets.filter(target => target.nodeId === node.id)) {
        const next = applyContentTemplate(updated, template, kind, target.columnId, target.rowId);
        if (next !== updated) { count++; updated = next; }
      }
      return updated;
    });
    if (count) { state.pushHistory(); set({ nodes, saveStatus: "unsaved" }); }
    return count;
  },
  createSampleTemplate: (sourceId, name) => {
    const state = get();
    const source = state.nodes.find(node => node.id === sourceId);
    if (!source || source.data.locked || state.layers.some(layer => layer.id === source.data.layerId && layer.locked) || !(source.type === "table" || supportsStyleTemplate(source)) || state.board?.accessRole === "viewer" || !name.trim()) return null;
    const id = generateId();
    const rect = getNodeRect(source);
    const template: SampleCardTemplate = { id, name: name.trim(), richText: source.type === "table" ? "" : typeof source.data.richText === "string" ? source.data.richText : plainTextToRichText(String(source.data.text ?? "")), labels: [], style: captureTemplateStyle(source.data), width: rect.width, height: rect.height, ...(source.type === "table" ? { table: tableTemplateDesign(source.data.table) } : {}) };
    state.pushHistory();
    set({ settings: { ...state.settings, sampleTemplates: [...(state.settings.sampleTemplates ?? []), template] },
      nodes: state.nodes.map(node => node.id === sourceId ? { ...node, data: { ...node.data, sampleDesignId: id, autoSizeMode: "fixed", userSize: { width: rect.width, height: rect.height } } } : node), saveStatus: "unsaved" });
    return id;
  },
  updateSampleTemplate: (id, patch, history = true) => {
    const state = get();
    const old = state.settings.sampleTemplates?.find(item => item.id === id);
    if (!old) return;
    const template = normalizeSampleTemplates([{ ...old, ...patch, id }])[0];
    if (!template) return;
    if (history) state.pushHistory();
    const settings = { ...state.settings, sampleTemplates: state.settings.sampleTemplates!.map(item => item.id === id ? template : item) };
    set({ settings, nodes: state.nodes.map(node => {
      if (node.data.sampleDesignId === id && template.table) return { ...node, data: { ...node.data, ...(patch.style ? template.style : {}) } };
      if (node.data.sampleDesignId === id) return { ...node, data: { ...node.data, ...(patch.style ? template.style : {}), richText: template.richText } };
      if (node.data.sampleTemplateId === id) return { ...node, data: {
        ...node.data, ...sampleCardData(template, (node.data.sampleEntries ?? []) as SampleCardEntry[]),
        ...(node.data.freeCardLayout ? flexibleCardContent(node.data, settings) : {}),
      } };
      if (typeof node.data.richText === "string" && node.data.richText.includes("data-field-label")) {
        return { ...node, data: { ...node.data, ...flexibleCardContent(node.data, settings) } };
      }
      return node;
    }), saveStatus: "unsaved" });
  },
  openTemplateSample: (id) => {
    const state = get();
    const template = state.settings.sampleTemplates?.find(item => item.id === id);
    if (!template) return;
    const existing = state.nodes.find(node => node.data.sampleDesignId === id);
    const nodeId = existing?.id ?? generateId();
    const node = existing ?? { id: nodeId, type: template.table ? "table" : "shape", position: { x: (160 - state.viewport.x) / state.viewport.zoom, y: (100 - state.viewport.y) / state.viewport.zoom }, style: { width: template.width, height: template.height }, data: { ...template.style, sampleDesignId: id, ...(template.table ? { table: template.table, text: tablePlainText(template.table) } : { richText: template.richText }), autoSizeMode: "height-only" } };
    if (!existing) state.pushHistory();
    set({ nodes: [...state.nodes.filter(item => item.id !== nodeId).map(item => ({ ...item, selected: false })), { ...node, selected: true }], selectedNodeIds: [nodeId], selectedEdgeIds: [], ...(!existing ? { saveStatus: "unsaved" as const } : {}) });
  },
  createSampleCard: (id) => {
    const state = get();
    const template = state.settings.sampleTemplates?.find(item => item.id === id);
    if (!template || state.board?.accessRole === "viewer") return null;
    const nodeId = generateId();
    const node: Node = { id: nodeId, type: template.table ? "table" : "shape", selected: true,
      position: { x: (180 - state.viewport.x) / state.viewport.zoom, y: (160 - state.viewport.y) / state.viewport.zoom },
      style: { width: template.width, height: template.height },
      data: template.table ? { ...template.style, table: tableTemplateDesign(template.table), text: tablePlainText(tableTemplateDesign(template.table)) } : template.labels.length
        ? { shapeType: "rounded", ...sampleCardData(template, [{ id: generateId(), values: {} }]) }
        : sampleTemplateCopyData(template),
    };
    state.pushHistory();
    set({ nodes: [...state.nodes.map(item => ({ ...item, selected: false })), node], selectedNodeIds: [nodeId], selectedEdgeIds: [], saveStatus: "unsaved" });
    return nodeId;
  },
  updateSampleEntries: (nodeId, entries, history = false) => {
    const state = get();
    const node = state.nodes.find(item => item.id === nodeId);
    if (!node || node.data.locked || node.data.freeCardLayout) return;
    const template = state.settings.sampleTemplates?.find(item => item.id === node.data.sampleTemplateId) ?? normalizeSampleTemplates([node.data.sampleTemplateSnapshot])[0];
    if (!template) return;
    if (history) state.pushHistory();
    set({ nodes: state.nodes.map(item => item.id === nodeId ? { ...item, data: { ...item.data, ...sampleCardData(template, entries) } } : item), saveStatus: "unsaved" });
  },
  deleteSampleTemplate: (id) => {
    const state = get();
    state.pushHistory();
    set({ settings: { ...state.settings, sampleTemplates: (state.settings.sampleTemplates ?? []).filter(item => item.id !== id) }, nodes: state.nodes.map(node => {
      if (node.data.sampleDesignId !== id && node.data.sampleTemplateId !== id) return node;
      const data = { ...node.data };
      if (data.sampleDesignId === id) data.richText = refreshSampleFields(String(data.richText ?? ""), []);
      delete data.sampleDesignId; delete data.sampleTemplateId; delete data.sampleTemplateSnapshot; delete data.sampleEntries;
      return { ...node, data };
    }), saveStatus: "unsaved" });
  },

  saveCardTemplate: (input) => {
    const template = normalizeCardTemplates([input])[0];
    if (!template) return;
    const state = get();
    const templates = state.settings.cardTemplates ?? [];
    state.pushHistory();
    const settings = { ...state.settings, cardTemplates: [...templates.filter(item => item.id !== template.id), template] };
    set({ settings, nodes: state.nodes.map(node => {
      if (node.type === "table") {
        const table = normalizeTable(node.data.table);
        if (table.rows.some(row => Object.values(row.templates ?? {}).some(content => content.template.id === template.id))) {
          table.rows = table.rows.map(row => ({ ...row, templates: Object.fromEntries(Object.entries(row.templates ?? {}).map(([key, content]) => [key, content.template.id === template.id ? { ...content, template: structuredClone(template) } : content])) }));
          return { ...node, data: { ...node.data, table, text: tablePlainText(table) } };
        }
      }
      if (node.data.cardTemplateId === template.id) return {
        ...node,
        data: { ...node.data, ...cardTemplateNodeData(template, undefined, undefined, cardSections(node.data)),
          ...(node.data.freeCardLayout ? flexibleCardContent(node.data, settings) : {}),
        },
      };
      if (typeof node.data.richText === "string" && node.data.richText.includes("data-field-label")) {
        return { ...node, data: { ...node.data, ...flexibleCardContent(node.data, settings) } };
      }
      return node;
    }), saveStatus: "unsaved" });
  },
  createCardFromTemplate: (id) => {
    const state = get();
    const template = state.settings.cardTemplates?.find(item => item.id === id);
    if (!template) return null;
    const nodeId = generateId();
    const previous = [...state.nodes].reverse().find(node => node.data.cardTemplateId === id);
    const position = previous
      ? { x: previous.position.x, y: previous.position.y + getNodeRect(previous).height + 40 }
      : { x: (240 - state.viewport.x) / state.viewport.zoom, y: (140 - state.viewport.y) / state.viewport.zoom };
    const node: Node = { id: nodeId, type: "text", position, selected: true,
      style: { width: 480, height: Math.max(220, template.rows.length * template.style.fontSize * 2 + 48) },
      data: { autoSizeMode: "height-only", ...cardTemplateNodeData(template) },
    };
    state.pushHistory();
    set({ nodes: [...state.nodes.map(item => ({ ...item, selected: false })), node], selectedNodeIds: [nodeId], selectedEdgeIds: [], saveStatus: "unsaved" });
    return nodeId;
  },
  updateCardValues: (nodeId, values, extraRows) => {
    const node = get().nodes.find(item => item.id === nodeId);
    if (!node) return;
    const sections = cardSections(node.data);
    sections[0] = { ...sections[0], values, extraRows: extraRows ?? sections[0].extraRows };
    get().updateCardSections(nodeId, sections);
  },
  updateCardSections: (nodeId, sections, history = true) => {
    if (!sections.length) return;
    const state = get();
    const node = state.nodes.find(item => item.id === nodeId);
    if (!node || node.data.locked || node.data.freeCardLayout) return;
    const template = state.settings.cardTemplates?.find(item => item.id === node.data.cardTemplateId)
      ?? normalizeCardTemplates([node.data.cardTemplateSnapshot])[0];
    if (!template) return;
    if (history) state.pushHistory();
    set({ nodes: state.nodes.map(item => item.id === nodeId
      ? { ...item, data: { ...item.data, ...cardTemplateNodeData(template, undefined, undefined, sections) } }
      : item), saveStatus: "unsaved" });
  },
  moveCardSectionsToNewBox: (nodeId, sectionId) => {
    const state = get();
    const source = state.nodes.find(node => node.id === nodeId);
    if (!source || source.data.locked || source.data.freeCardLayout || state.board?.accessRole === "viewer") return null;
    const template = state.settings.cardTemplates?.find(item => item.id === source.data.cardTemplateId)
      ?? normalizeCardTemplates([source.data.cardTemplateSnapshot])[0];
    if (!template) return null;
    const sections = cardSections(source.data);
    const index = sections.findIndex(section => section.id === sectionId);
    if (index < 0) return null;
    const remaining = sections.slice(0, index);
    if (!remaining.length) remaining.push({ id: generateId(), values: {}, extraRows: [] });
    const effectiveTemplate = { ...template, style: { ...template.style, lineSpacing: typeof source.data.lineSpacing === "number" ? source.data.lineSpacing : template.style.lineSpacing } };
    const content = (items: CardSection[]) => ({
      ...renderCardSections(effectiveTemplate, items), cardSections: structuredClone(items),
      cardFieldValues: structuredClone(items[0].values), cardExtraRows: [...items[0].extraRows],
    });
    const id = generateId();
    const rect = getNodeRect(source);
    const node: Node = {
      id, type: "shape", selected: true,
      position: { x: source.position.x, y: source.position.y + rect.height + 40 },
      style: { width: rect.width, height: rect.height },
      data: { ...cardTemplateNodeData(effectiveTemplate), ...captureTemplateStyle(source.data),
        autoSizeMode: "height-only", ...content(sections.slice(index)) },
    };
    const nextNodes = [...state.nodes.map(item => ({ ...item, selected: false,
      ...(item.id === nodeId ? { data: { ...item.data, ...content(remaining) } } : {}) })), node];
    const placement = resolveInsertedNodeCollisions(nextNodes, id);
    state.pushHistory();
    set({
      nodes: nextNodes.map(item => placement[item.id] ? { ...item, position: placement[item.id] } : item),
      edges: state.edges.map(edge => ({ ...edge, selected: false })),
      selectedNodeIds: [id], selectedEdgeIds: [], saveStatus: "unsaved",
    });
    return id;
  },
  removeSelectedTemplates: (cells) => {
    if (get().board?.accessRole === "viewer") return 0;
    pendingTemplateEdits.flush();
    const state = get();
    const result = removeSelectedTemplates(state.nodes, state.selectedNodeIds, state.layers, cells);
    if (!result.count) return 0;
    state.pushHistory();
    set({ nodes: result.nodes, saveStatus: "unsaved" });
    const changed = new Set(result.nodes.filter((node, index) => node !== state.nodes[index]).map(node => node.id));
    const ui = useUIStore.getState();
    const target = ui.fillingTableColumn;
    if (target && changed.has(target.nodeId) && (!cells || cells.some(cell =>
      cell.nodeId === target.nodeId && cell.rowId === target.rowId && cell.columnId === target.columnId
    ))) useUIStore.setState({ fillingTableColumn: null });
    if (ui.pinnedCardNodeId && changed.has(ui.pinnedCardNodeId)) useUIStore.setState({ pinnedCardNodeId: null });
    if (ui.fillingCardNodeId && changed.has(ui.fillingCardNodeId)) useUIStore.setState({ fillingCardNodeId: null });
    return result.count;
  },
  removeAppliedTemplate: (nodeId, cell) => {
    const state = get();
    const node = state.nodes.find(item => item.id === nodeId);
    if (!node || node.data.locked || state.board?.accessRole === "viewer" || state.layers.some(layer => layer.id === node.data.layerId && layer.locked)) return false;
    if (cell && node.type !== "table") return false;
    const data = removeAppliedTemplateData(node.data, cell);
    if (data === node.data) return false;
    state.pushHistory();
    set({ nodes: state.nodes.map(item => item.id === nodeId ? { ...item, data } : item), saveStatus: "unsaved" });
    return true;
  },
  detachCardTemplate: (nodeId) => {
    const state = get();
    state.pushHistory();
    set({ nodes: state.nodes.map(node => node.id === nodeId && !node.data.locked
      ? { ...node, data: detachCardTemplateData(node.data) } : node), saveStatus: "unsaved" });
  },
  deleteCardTemplate: (id) => {
    const state = get();
    state.pushHistory();
    set({ settings: { ...state.settings, cardTemplates: (state.settings.cardTemplates ?? []).filter(item => item.id !== id) },
      nodes: state.nodes.map(node => node.data.cardTemplateId === id ? { ...node, data: detachCardTemplateData(node.data) } : node), saveStatus: "unsaved" });
  },

  createStyleTemplate: (sourceId, name) => {
    const state = get();const source = state.nodes.find(node => node.id === sourceId);
    if (!source || !supportsStyleTemplate(source) || source.data.locked || !name.trim()) return null;
    const id = generateId();const style = captureTemplateStyle(source.data);
    const root = typeof document !== "undefined" ? document.querySelector<HTMLElement>(`[data-id="${CSS.escape(sourceId)}"] .ProseMirror`) : null;
    const base = normalizeHexColor(style.textColor) ?? (root ? colorSwatchHex(getComputedStyle(root).color) : null) ?? "#111827";
    style.textColor = base;
    const html = typeof source.data.richText === "string" && source.data.richText.trim() ? source.data.richText : plainTextToRichText(String(source.data.text ?? ""));
    const roles = templateRolesFromHtml(html, base);
    const link = root?.querySelector<HTMLElement>("a");
    const visibleLinkColor = link ? colorSwatchHex(getComputedStyle(link.querySelector("span") ?? link).color) : null;
    if (visibleLinkColor) roles.find(role => role.id === "reference")!.color = visibleLinkColor;
    const rect = getNodeRect(source);
    const template: BoardStyleTemplate = { id, name: name.trim(), style, roles, sample: { type: source.type ?? "shape", text: String(source.data.text ?? ""), richText: bindTemplateRoles(html, roles, base), width: rect.width, height: rect.height } };
    state.pushHistory();
    set({ settings: { ...state.settings, styleTemplates: [...(state.settings.styleTemplates ?? []), template] }, nodes: state.nodes.map(node => node.id === sourceId ? applyStyleTemplate(node, template) : node), saveStatus: "unsaved" });
    return id;
  },
  updateStyleTemplate: (id, patch) => {
    const state = get();const previous = state.settings.styleTemplates?.find(template => template.id === id);if (!previous) return;
    const template = { ...previous, ...patch, style: { ...previous.style, ...patch.style } };
    template.sample = { ...previous.sample, richText: refreshTemplateRoles(previous.sample.richText, template.roles) };
    state.pushHistory();
    set({ settings: { ...state.settings, styleTemplates: state.settings.styleTemplates!.map(item => item.id === id ? template : item) }, nodes: state.nodes.map(node => node.data.styleTemplateId === id ? applyStyleTemplate(node, template, false, Object.keys(patch.style ?? {})) : node), saveStatus: "unsaved" });
  },
  applyStyleTemplate: (id, nodeIds) => {
    const state = get();const template = state.settings.styleTemplates?.find(item => item.id === id);if (!template) return;
    const ids = new Set(nodeIds);state.pushHistory();
    set({ nodes: state.nodes.map(node => ids.has(node.id) && !node.data.locked ? applyStyleTemplate(node, template) : node), saveStatus: "unsaved" });
  },
  detachStyleTemplate: (nodeIds) => {
    const state = get();const ids = new Set(nodeIds);state.pushHistory();
    set({ nodes: state.nodes.map(node => ids.has(node.id) && !node.data.locked ? { ...node, data: detachTemplateData(node.data) } : node), saveStatus: "unsaved" });
  },
  deleteStyleTemplate: (id) => {
    const state = get();state.pushHistory();
    set({ settings: { ...state.settings, styleTemplates: (state.settings.styleTemplates ?? []).filter(item => item.id !== id) }, nodes: state.nodes.map(node => node.data.styleTemplateId === id ? { ...node, data: detachTemplateData(node.data) } : node), saveStatus: "unsaved" });
  },
  createFromStyleTemplate: (id) => {
    const state = get();const template = state.settings.styleTemplates?.find(item => item.id === id);if (!template) return null;
    const nodeId = generateId();const { sample } = template;
    const index = state.nodes.filter(node => node.data.styleTemplateId === id).length;
    const position = { x: (240 - state.viewport.x) / state.viewport.zoom + index * 24, y: (140 - state.viewport.y) / state.viewport.zoom + index * 24 };
    const node = applyStyleTemplate({ id: nodeId, type: sample.type, position, selected: true, style: { width: sample.width, height: sample.height }, data: { text: sample.text, richText: sample.richText, autoSizeMode: "fixed" } }, template, false);
    state.pushHistory();set({ nodes: [...state.nodes.map(item => ({ ...item, selected: false })), node], selectedNodeIds: [nodeId], selectedEdgeIds: [], saveStatus: "unsaved" });return nodeId;
  },

  setSettings: (partial) =>
    set((state) => ({
      settings: { ...state.settings, ...partial },
      saveStatus: "unsaved",
    })),

  setBoardFontSize: (value) => {
    const fontSize = normalizeBoardFontSize(value);
    const targetIds = get().nodes.filter(supportsBoardTypography).map((node) => node.id);
    set((state) => ({
      nodes: applyBoardFontSize(state.nodes, fontSize),
      settings: { ...state.settings, defaultFontSize: fontSize },
      saveStatus: "unsaved",
    }));
    requestNodeInternalsRefresh(targetIds);
    targetIds.forEach((nodeId) => {
      get().scheduleListReflow(nodeId);
      get().scheduleMatrixReflow(nodeId);
    });
  },

  setSaveStatus: (status) => set((state) => ({
    saveStatus: status,
    ...(status === "unsaved" && state.hasHydratedBoard ? { hasUserChangedBoard: true } : {}),
    ...(status === "saved" && state.hasUserChangedBoard ? { pendingMigration: false } : {}),
  })),

  setSelectedNodeIds: (ids) => set({ selectedNodeIds: ids }),
  setSelectedEdgeIds: (ids) => set({ selectedEdgeIds: ids }),

  createLayer: (fromSelection = false) => {
    const state = get();
    if (fromSelection && !state.selectedNodeIds.length && !state.selectedEdgeIds.length) {
      return null;
    }
    const id = generateId();
    const layers = normalizeCanvasLayers([
      ...state.layers,
      {
        id,
        name: nextCanvasLayerName(state.layers),
        order: state.layers.length,
        visible: true,
        locked: false,
      },
    ]);
    state.pushHistory();
    const assignment = fromSelection
      ? assignCanvasItemsToLayer(
          state.nodes,
          state.edges,
          new Set(state.selectedNodeIds),
          new Set(state.selectedEdgeIds),
          id
        )
      : { nodes: state.nodes, edges: state.edges };
    set({
      layers,
      nodes: assignment.nodes,
      edges: assignment.edges,
      saveStatus: "unsaved",
    });
    return id;
  },

  renameLayer: (layerId, rawName) => {
    const name = rawName.trim().slice(0, 80);
    const state = get();
    const existing = state.layers.find((layer) => layer.id === layerId);
    if (!existing || !name || existing.name === name) return;
    state.pushHistory();
    set({
      layers: state.layers.map((layer) => layer.id === layerId ? { ...layer, name } : layer),
      saveStatus: "unsaved",
    });
  },

  setLayerVisibility: (layerId, visible) => {
    const state = get();
    const existing = state.layers.find((layer) => layer.id === layerId);
    if (!existing || existing.visible === visible) return;
    state.pushHistory();
    const members = canvasLayerMemberIds(state.nodes, state.edges, layerId);
    const hiddenNodeIds = new Set(visible ? [] : members.nodeIds);
    const hiddenEdgeIds = new Set(visible ? [] : members.edgeIds);
    set({
      layers: state.layers.map((layer) => layer.id === layerId ? { ...layer, visible } : layer),
      nodes: state.nodes.map((node) => hiddenNodeIds.has(node.id)
        ? { ...node, selected: false }
        : node),
      edges: state.edges.map((edge) => hiddenEdgeIds.has(edge.id)
        ? { ...edge, selected: false }
        : edge),
      selectedNodeIds: state.selectedNodeIds.filter((id) => !hiddenNodeIds.has(id)),
      selectedEdgeIds: state.selectedEdgeIds.filter((id) => !hiddenEdgeIds.has(id)),
      saveStatus: "unsaved",
    });
  },

  setLayerLocked: (layerId, locked) => {
    const state = get();
    const existing = state.layers.find((layer) => layer.id === layerId);
    if (!existing || existing.locked === locked) return;
    state.pushHistory();
    const members = canvasLayerMemberIds(state.nodes, state.edges, layerId);
    const lockedNodeIds = new Set(locked ? members.nodeIds : []);
    const lockedEdgeIds = new Set(locked ? members.edgeIds : []);
    set({
      layers: state.layers.map((layer) => layer.id === layerId ? { ...layer, locked } : layer),
      nodes: state.nodes.map((node) => lockedNodeIds.has(node.id)
        ? { ...node, selected: false }
        : node),
      edges: state.edges.map((edge) => lockedEdgeIds.has(edge.id)
        ? { ...edge, selected: false }
        : edge),
      selectedNodeIds: state.selectedNodeIds.filter((id) => !lockedNodeIds.has(id)),
      selectedEdgeIds: state.selectedEdgeIds.filter((id) => !lockedEdgeIds.has(id)),
      saveStatus: "unsaved",
    });
  },

  moveLayer: (layerId, direction) => {
    const state = get();
    const layers = moveCanvasLayer(state.layers, layerId, direction);
    if (layers.every((layer, index) => layer.id === state.layers[index]?.id)) return;
    state.pushHistory();
    set({
      layers,
      nodes: applyCanvasLayerOrder(state.nodes, layers),
      edges: applyCanvasLayerOrder(state.edges, layers),
      saveStatus: "unsaved",
    });
  },

  assignSelectionToLayer: (layerId) => {
    const state = get();
    if (!state.layers.some((layer) => layer.id === layerId)) return 0;
    const assignment = assignCanvasItemsToLayer(
      state.nodes,
      state.edges,
      new Set(state.selectedNodeIds),
      new Set(state.selectedEdgeIds),
      layerId
    );
    if (!assignment.changedCount) return 0;
    state.pushHistory();
    set({
      nodes: assignment.nodes,
      edges: assignment.edges,
      saveStatus: "unsaved",
    });
    return assignment.changedCount;
  },

  removeSelectionFromLayer: (layerId) => {
    const state = get();
    const nodeIds = new Set(state.selectedNodeIds.filter((id) => {
      const node = state.nodes.find((candidate) => candidate.id === id);
      return node && ((node.data ?? {}) as Record<string, unknown>).layerId === layerId;
    }));
    const edgeIds = new Set(state.selectedEdgeIds.filter((id) => {
      const edge = state.edges.find((candidate) => candidate.id === id);
      return edge && ((edge.data ?? {}) as Record<string, unknown>).layerId === layerId;
    }));
    const assignment = assignCanvasItemsToLayer(
      state.nodes,
      state.edges,
      nodeIds,
      edgeIds
    );
    if (!assignment.changedCount) return 0;
    state.pushHistory();
    set({
      nodes: assignment.nodes,
      edges: assignment.edges,
      saveStatus: "unsaved",
    });
    return assignment.changedCount;
  },

  deleteLayer: (layerId) => {
    const state = get();
    if (!state.layers.some((layer) => layer.id === layerId)) return;
    state.pushHistory();
    const members = canvasLayerMemberIds(state.nodes, state.edges, layerId);
    const assignment = assignCanvasItemsToLayer(
      state.nodes,
      state.edges,
      new Set(members.nodeIds),
      new Set(members.edgeIds)
    );
    set({
      layers: normalizeCanvasLayers(state.layers.filter((layer) => layer.id !== layerId)),
      nodes: assignment.nodes,
      edges: assignment.edges,
      saveStatus: "unsaved",
    });
  },

  selectLayer: (layerId) => {
    const state = get();
    const layer = layerId
      ? state.layers.find((candidate) => candidate.id === layerId)
      : null;
    if (layerId && (!layer || !layer.visible || layer.locked)) return;
    const members = layerId
      ? canvasLayerMemberIds(state.nodes, state.edges, layerId)
      : {
          nodeIds: state.nodes.filter((node) => canvasItemLayerId(node) === null).map((node) => node.id),
          edgeIds: state.edges.filter((edge) => canvasItemLayerId(edge) === null).map((edge) => edge.id),
        };
    const nodeIds = new Set(members.nodeIds);
    const edgeIds = new Set(members.edgeIds);
    set({
      nodes: state.nodes.map((node) => ({ ...node, selected: nodeIds.has(node.id) })),
      edges: state.edges.map((edge) => ({ ...edge, selected: edgeIds.has(edge.id) })),
      selectedNodeIds: members.nodeIds,
      selectedEdgeIds: members.edgeIds,
    });
  },

  setSearchQuery: (query) => set({ searchQuery: query }),

  replaceRelationships: (
    sourceNodeId,
    rawRelationType,
    targetNodeIds,
    targetBranchNodeId,
    editableTargetNodeIds
  ) => {
    const relationType = canonicalRelationshipType(rawRelationType);
    if (!sourceNodeId || !relationType) return;
    const state = get();
    const validNodeIds = new Set(
      state.nodes
        .filter((node) =>
          node.type !== "sunburst" &&
          node.type !== "frame" &&
          node.type !== "relationshipDiagram" &&
          node.type !== "junction"
        )
        .map((node) => node.id)
    );
    if (!validNodeIds.has(sourceNodeId)) return;

    const editableTargetIdSet = editableTargetNodeIds
      ? new Set(editableTargetNodeIds.filter((nodeId) => validNodeIds.has(nodeId)))
      : null;
    const uniqueTargetIds = Array.from(new Set(targetNodeIds)).filter((targetNodeId) =>
      targetNodeId !== sourceNodeId
      && validNodeIds.has(targetNodeId)
      && (!editableTargetIdSet || editableTargetIdSet.has(targetNodeId))
    );
    const groupKey = relationshipGroupKey(sourceNodeId, relationType);
    const existingGroup = state.relationships.filter(
      (relationship) => relationshipGroupKey(relationship.sourceNodeId, relationship.relationType) === groupKey
    );
    const existingByTarget = new Map(
      existingGroup.map((relationship) => [relationship.targetNodeId, relationship])
    );
    // A hierarchy node can be shown by more than one radial chart. Editing one
    // chart must not silently delete the source's relationships to another.
    const relationshipsOutsideEditableChart = editableTargetIdSet
      ? existingGroup.filter((relationship) => !editableTargetIdSet.has(relationship.targetNodeId))
      : [];
    const replacement = uniqueTargetIds.map<NodeRelationship>((targetNodeId) => ({
      id: existingByTarget.get(targetNodeId)?.id ?? generateId(),
      sourceNodeId,
      targetNodeId,
      relationType,
    }));
    const completeReplacement = [...relationshipsOutsideEditableChart, ...replacement];
    const nextRelationships = [
      ...state.relationships.filter(
        (relationship) => relationshipGroupKey(relationship.sourceNodeId, relationship.relationType) !== groupKey
      ),
      ...completeReplacement,
    ];

    const existingFan = state.relationshipFans.find(
      (fan) => relationshipGroupKey(fan.sourceNodeId, fan.relationType) === groupKey
    );
    const otherFans = state.relationshipFans.filter(
      (fan) => relationshipGroupKey(fan.sourceNodeId, fan.relationType) !== groupKey
    );
    const validTargetBranchNodeId = targetBranchNodeId && validNodeIds.has(targetBranchNodeId)
      ? targetBranchNodeId
      : existingFan?.targetBranchNodeId;
    const nextRelationshipFans = completeReplacement.length
      ? [
          ...otherFans,
          {
            sourceNodeId,
            relationType,
            visible: existingFan?.visible ?? true,
            ...(validTargetBranchNodeId ? { targetBranchNodeId: validTargetBranchNodeId } : {}),
          },
        ]
      : otherFans;

    if (
      JSON.stringify(state.relationships) === JSON.stringify(nextRelationships) &&
      JSON.stringify(state.relationshipFans) === JSON.stringify(nextRelationshipFans)
    ) return;

    state.pushHistory();
    set({
      relationships: nextRelationships,
      relationshipFans: nextRelationshipFans,
      saveStatus: "unsaved",
    });
  },

  clearRelationships: (sourceNodeId, rawRelationType) => {
    const relationType = canonicalRelationshipType(rawRelationType);
    if (!sourceNodeId || !relationType) return;
    const state = get();
    const groupKey = relationshipGroupKey(sourceNodeId, relationType);
    const nextRelationships = state.relationships.filter(
      (relationship) => relationshipGroupKey(relationship.sourceNodeId, relationship.relationType) !== groupKey
    );
    const nextRelationshipFans = state.relationshipFans.filter(
      (fan) => relationshipGroupKey(fan.sourceNodeId, fan.relationType) !== groupKey
    );
    if (
      nextRelationships.length === state.relationships.length &&
      nextRelationshipFans.length === state.relationshipFans.length
    ) return;
    state.pushHistory();
    set({
      relationships: nextRelationships,
      relationshipFans: nextRelationshipFans,
      saveStatus: "unsaved",
    });
  },

  setRelationshipFanVisible: (sourceNodeId, rawRelationType, visible) => {
    const relationType = canonicalRelationshipType(rawRelationType);
    if (!sourceNodeId || !relationType) return;
    const state = get();
    const groupKey = relationshipGroupKey(sourceNodeId, relationType);
    const hasRelationships = state.relationships.some(
      (relationship) => relationshipGroupKey(relationship.sourceNodeId, relationship.relationType) === groupKey
    );
    if (!hasRelationships) return;
    const existingFan = state.relationshipFans.find(
      (fan) => relationshipGroupKey(fan.sourceNodeId, fan.relationType) === groupKey
    );
    if (existingFan?.visible === visible) return;
    state.pushHistory();
    set({
      relationshipFans: [
        ...state.relationshipFans.filter(
          (fan) => relationshipGroupKey(fan.sourceNodeId, fan.relationType) !== groupKey
        ),
        {
          sourceNodeId,
          relationType,
          visible,
          ...(existingFan?.targetBranchNodeId ? { targetBranchNodeId: existingFan.targetBranchNodeId } : {}),
        },
      ],
      saveStatus: "unsaved",
    });
  },

  pushHistory: () => {
    const { nodes, edges, relationships, relationshipFans, layers, settings, history, historyIndex } = get();
    const entry = cloneState(nodes, edges, relationships, relationshipFans, layers, settings);
    const newHistory = history.slice(0, historyIndex + 1);
    if (!newHistory.length || !sameHistoryEntry(newHistory[newHistory.length - 1], entry)) {
      newHistory.push(entry);
    }
    if (newHistory.length > HISTORY_LIMIT) newHistory.shift();
    set({ history: newHistory, historyIndex: newHistory.length - 1 });
  },

  undo: () => {
    pendingTemplateEdits.flush();
    cancelPendingLayoutReflows();
    const { history, historyIndex, nodes, edges, relationships, relationshipFans, layers, settings } = get();
    if (historyIndex < 0) return;
    const current = cloneState(nodes, edges, relationships, relationshipFans, layers, settings);
    let targetIndex = historyIndex;
    if (history[targetIndex] && sameHistoryEntry(history[targetIndex], current)) targetIndex -= 1;
    if (targetIndex < 0) return;
    const nextHistory = history.slice();
    nextHistory[targetIndex + 1] = current;
    const entry = nextHistory[targetIndex];
    const restoredNodes = structuredClone(entry.nodes);
    const restoredEdges = structuredClone(entry.edges);
    set({
      nodes: restoredNodes,
      edges: restoredEdges,
      relationships: structuredClone(entry.relationships),
      relationshipFans: structuredClone(entry.relationshipFans),
      layers: structuredClone(entry.layers),
      settings: structuredClone(entry.settings),
      selectedNodeIds: restoredNodes.filter((node) => node.selected).map((node) => node.id),
      selectedEdgeIds: restoredEdges.filter((edge) => edge.selected).map((edge) => edge.id),
      history: nextHistory,
      historyIndex: targetIndex,
      saveStatus: "unsaved",
    });
  },

  redo: () => {
    pendingTemplateEdits.flush();
    cancelPendingLayoutReflows();
    const { history, historyIndex } = get();
    if (historyIndex >= history.length - 1) return;
    const newIndex = historyIndex + 1;
    const entry = history[newIndex];
    const restoredNodes = structuredClone(entry.nodes);
    const restoredEdges = structuredClone(entry.edges);
    set({
      nodes: restoredNodes,
      edges: restoredEdges,
      relationships: structuredClone(entry.relationships),
      relationshipFans: structuredClone(entry.relationshipFans),
      layers: structuredClone(entry.layers),
      settings: structuredClone(entry.settings),
      selectedNodeIds: restoredNodes.filter((node) => node.selected).map((node) => node.id),
      selectedEdgeIds: restoredEdges.filter((edge) => edge.selected).map((edge) => edge.id),
      historyIndex: newIndex,
      saveStatus: "unsaved",
    });
  },

  copySelected: () => {
    const { nodes, edges, selectedNodeIds } = get();
    if (!selectedNodeIds.length) return;
    const selection = selectionWithHierarchyDescendants(
      nodes,
      edges,
      selectedNodeIds
    );
    set({
      clipboard: {
        selectedNodeIds: [...selectedNodeIds],
        nodes: structuredClone(selection.nodes),
        edges: structuredClone(selection.edges),
      },
    });
  },

  paste: (payload, options) => {
    const { clipboard, nodes, edges, layers, board } = get();
    const source = payload ?? clipboard;
    if (!source || board?.accessRole === "viewer") return false;
    // Only an explicit destination creates a parent relationship.
    const parentId = options?.parentId ?? null;
    const parent = parentId ? objectPasteParent(nodes, [parentId]) : undefined;
    if (parentId && (!parent || layers.some(layer => layer.id === parent.data.layerId && layer.locked))) return false;
    const selection = clipboardSelection(source, options?.includeDescendants ?? true);
    if (!selection.nodes.length) return false;
    get().pushHistory();
    const { nodes: newNodes, edges: newEdges } = buildDuplicateSelection(
      selection.nodes,
      selection.edges,
      nodes
    );
    set({
      nodes: [...nodes.map((n) => ({ ...n, selected: false })), ...newNodes],
      edges: [...edges.map((edge) => ({ ...edge, selected: false })), ...newEdges],
      selectedNodeIds: newNodes.map((n) => n.id),
      selectedEdgeIds: [],
      saveStatus: "unsaved",
    });
    if (typeof window !== "undefined") requestAnimationFrame(() => requestAnimationFrame(() => {
      window.dispatchEvent(new CustomEvent("vidya:fitview", { detail: { nodeIds: newNodes.map(node => node.id) } }));
    }));
    if (parentId) {
      const hierarchy = buildHierarchy(newNodes, newEdges);
      for (const node of newNodes) {
        if (!hierarchy.get(node.id)?.parentId && !node.data.externalNote) {
          get().reparentNode(node.id, parentId);
        }
      }
    }
    return true;
  },

  insertImportedHierarchy: (sourceNodes, sourceEdges, sourceRootId) => {
    if (!sourceNodes.length) return null;
    const state = get();
    const insertion = remapHierarchyForBoardInsertion(
      { nodes: sourceNodes, edges: sourceEdges },
      sourceRootId,
      [
        ...state.nodes.map((node) => node.id),
        ...state.edges.map((edge) => edge.id),
      ]
    );
    const offset = findFreeDuplicateOffset(insertion.nodes, state.nodes);
    const insertedNodes = insertion.nodes.map((node) => ({
      ...node,
      position: {
        x: node.position.x + offset.x,
        y: node.position.y + offset.y,
      },
      selected: node.id === insertion.rootId,
    }));

    state.pushHistory();
    set({
      nodes: [
        ...state.nodes.map((node) =>
          node.selected ? { ...node, selected: false } : node
        ),
        ...insertedNodes,
      ],
      edges: [
        ...state.edges.map((edge) =>
          edge.selected ? { ...edge, selected: false } : edge
        ),
        ...insertion.edges,
      ],
      selectedNodeIds: [insertion.rootId],
      selectedEdgeIds: [],
      saveStatus: "unsaved",
    });
    return { ...insertion, nodes: insertedNodes };
  },

  duplicateNode: (nodeId) => {
    const { nodes, edges } = get();
    const selection = selectionWithHierarchyDescendants(nodes, edges, [nodeId]);
    if (!selection.nodes.length) return;
    get().pushHistory();
    const { nodes: newNodes, edges: newEdges } = buildDuplicateSelection(
      selection.nodes,
      selection.edges,
      nodes
    );
    const placed = placeDuplicatedFrames(nodes, newNodes);
    set({
      nodes: [
        ...placed.existingNodes.map((node) => ({ ...node, selected: false })),
        ...placed.duplicatedNodes,
      ],
      edges: [...edges.map((edge) => ({ ...edge, selected: false })), ...newEdges],
      selectedNodeIds: placed.duplicatedNodes.map((node) => node.id),
      selectedEdgeIds: [],
      saveStatus: "unsaved",
    });
  },

  duplicateSelected: () => {
    const { nodes, edges, selectedNodeIds } = get();
    if (!selectedNodeIds.length) return;
    get().pushHistory();
    const selection = selectionWithHierarchyDescendants(
      nodes,
      edges,
      selectedNodeIds
    );
    const { nodes: newNodes, edges: newEdges } = buildDuplicateSelection(
      selection.nodes,
      selection.edges,
      nodes
    );
    const placed = placeDuplicatedFrames(nodes, newNodes);
    set({
      nodes: [
        ...placed.existingNodes.map((node) => ({ ...node, selected: false })),
        ...placed.duplicatedNodes,
      ],
      edges: [...edges.map((edge) => ({ ...edge, selected: false })), ...newEdges],
      selectedNodeIds: placed.duplicatedNodes.map((node) => node.id),
      selectedEdgeIds: [],
      saveStatus: "unsaved",
    });
  },

  clearSelectedContent: () => {
    const { nodes, selectedNodeIds } = get();
    if (!selectedNodeIds.length) return;
    if (typeof window !== "undefined") {
      for (const name of ["vidya:clear-selected-text", "vidya:clear-table-cells"]) {
        const event = new CustomEvent(name, { cancelable: true, detail: { nodeIds: selectedNodeIds } });
        window.dispatchEvent(event);
        if (event.defaultPrevented) return;
      }
    }
    const cleared = clearSelectedNodeContents(nodes, new Set(selectedNodeIds));
    if (!cleared.clearedNodeIds.length) return;
    get().pushHistory();
    set({
      nodes: cleared.nodes,
      saveStatus: "unsaved",
    });
  },

  trimSelectedContent: () => {
    const { nodes, selectedNodeIds } = get();
    if (!selectedNodeIds.length) return 0;
    const trimmed = trimSelectedNodeContents(nodes, new Set(selectedNodeIds));
    if (!trimmed.trimmedNodeIds.length) return 0;
    get().pushHistory();
    set({
      nodes: trimmed.nodes,
      saveStatus: "unsaved",
    });
    requestNodeInternalsRefresh(trimmed.trimmedNodeIds);
    for (const nodeId of trimmed.trimmedNodeIds) {
      get().scheduleListReflow(nodeId);
      get().scheduleMatrixReflow(nodeId);
      get().scheduleStructuredReflow(nodeId);
    }
    return trimmed.trimmedNodeIds.length;
  },

  createRelationshipDiagram: (spec, anchorSunburstId, frameSize) => {
    const state = get();
    if (!spec || !spec.scope || !Array.isArray(spec.scope.sourceNodeIds)) return null;

    const id = generateId();
    const relationshipDiagramSpec = normalizeRelationshipDiagramSpec(spec, spec.scope);
    const { width, height } = relationshipDiagramDefaultSize(relationshipDiagramSpec, frameSize);
    const position = relationshipDiagramPosition(
      state.nodes,
      relationshipDiagramSpec,
      width,
      height,
      anchorSunburstId
    );
    const diagramNode: Node = {
      id,
      type: "relationshipDiagram",
      position,
      data: {
        title: relationshipDiagramSpec.title || "Relationship Diagram",
        background: relationshipDiagramSpec.background,
        relationshipDiagramSpec,
        tags: [],
      },
      style: { width, height },
      zIndex: 10,
      selected: true,
      selectable: true,
      draggable: true,
    };

    state.pushHistory();
    set({
      nodes: [
        ...state.nodes.map((node) => node.selected ? { ...node, selected: false } : node),
        diagramNode,
      ],
      edges: state.edges.map((edge) => edge.selected ? { ...edge, selected: false } : edge),
      selectedNodeIds: [id],
      selectedEdgeIds: [],
      saveStatus: "unsaved",
    });
    return id;
  },

  updateRelationshipDiagramSpec: (nodeId, patch, frameSize) => {
    const state = get();
    const node = state.nodes.find((candidate) =>
      candidate.id === nodeId && candidate.type === "relationshipDiagram"
    );
    if (!node) return;
    const data = (node.data ?? {}) as Record<string, unknown>;
    const currentSpec = data.relationshipDiagramSpec;
    if (!currentSpec || typeof currentSpec !== "object") return;

    const current = normalizeRelationshipDiagramSpec(currentSpec);
    const nextSpec = normalizeRelationshipDiagramSpec({
      ...current,
      ...structuredClone(patch),
      scope: patch.scope
        ? { ...current.scope, ...structuredClone(patch.scope) }
        : current.scope,
    }, current.scope);
    const specChanged = JSON.stringify(currentSpec) !== JSON.stringify(nextSpec);
    const requestedSize = frameSize
      ? relationshipDiagramDefaultSize(nextSpec, frameSize)
      : null;
    const currentSize = sizeOf(node);
    const frameChanged = !!requestedSize && (
      Math.abs(currentSize.w - requestedSize.width) >= 0.5
      || Math.abs(currentSize.h - requestedSize.height) >= 0.5
    );
    if (!specChanged && !frameChanged) return;

    state.pushHistory();
    set({
      nodes: state.nodes.map((candidate) => {
        if (candidate.id !== nodeId) return candidate;
        const layoutChanged = current.layout !== nextSpec.layout;
        const shouldResize = layoutChanged || frameChanged;
        const defaultSize = requestedSize ?? relationshipDiagramDefaultSize(nextSpec);
        const updatedCandidate = {
          ...candidate,
          data: {
            ...(candidate.data ?? {}),
            title: nextSpec.title || "Relationship Diagram",
            background: nextSpec.background,
            relationshipDiagramSpec: nextSpec,
          },
        };
        return shouldResize
          ? resetNodeDimensions(updatedCandidate, defaultSize.width, defaultSize.height)
          : updatedCandidate;
      }),
      saveStatus: "unsaved",
    });
  },

  deleteSelected: (mode) => {
    const {
      selectedNodeIds: liveSelectedNodeIds,
      selectedEdgeIds: liveSelectedEdgeIds,
      pendingHierarchyDelete,
      nodes,
      edges,
      relationships,
      relationshipFans,
    } = get();
    const selectedNodeIds = mode && pendingHierarchyDelete
      ? pendingHierarchyDelete.selectedNodeIds
      : liveSelectedNodeIds;
    const selectedEdgeIds = mode && pendingHierarchyDelete
      ? pendingHierarchyDelete.selectedEdgeIds
      : liveSelectedEdgeIds;
    if (!selectedNodeIds.length && !selectedEdgeIds.length) return;
    const directlySelectedNodes = new Set(selectedNodeIds);
    const descendantNodeIds = unselectedHierarchyDescendants(
      nodes,
      edges,
      directlySelectedNodes
    );
    if (!mode && descendantNodeIds.length) {
      set({
        pendingHierarchyDelete: {
          selectedNodeIds: [...selectedNodeIds],
          selectedEdgeIds: [...selectedEdgeIds],
          descendantNodeIds,
        },
      });
      return;
    }
    get().pushHistory();
    const selectedNodes = hierarchyDeletionNodeIds(
      nodes,
      edges,
      directlySelectedNodes,
      mode === "delete-branch"
    );
    const selectedEdges = new Set(selectedEdgeIds);
    const hierarchyMutation = deleteNodesPreservingHierarchy(
      nodes,
      edges,
      selectedNodes,
      (source, target) => createStructuralEdge(nodes, edges, source, target)
    );
    const deletedMatrixRoots = new Set(nodes
      .filter((node) => {
        const data = (node.data ?? {}) as Record<string, unknown>;
        return selectedNodes.has(node.id)
          && data.matrixCellRole === "header"
          && data.matrixRootId === node.id;
      })
      .map((node) => node.id));
    const matrixRootByNode = new Map(nodes.map((node) => {
      const data = (node.data ?? {}) as Record<string, unknown>;
      return [node.id, typeof data.matrixRootId === "string" ? data.matrixRootId : null] as const;
    }));
    const affectedMatrixRoots = new Set(nodes
      .filter((node) => selectedNodes.has(node.id))
      .map((node) => (node.data as { matrixRootId?: unknown } | undefined)?.matrixRootId)
      .filter((rootId): rootId is string => typeof rootId === "string" && !selectedNodes.has(rootId)));
    const selectedSunbursts = nodes.filter((node) => selectedNodes.has(node.id) && isAutoSunburstNode(node));
    const removedSunburstKeys = new Set(
      selectedSunbursts.map((node) => autoSunburstKey(node)).filter((key): key is string => !!key)
    );
    const restoredRootIds = new Set(selectedSunbursts
      .map((node) => (node.data as Record<string, unknown> | undefined)?.rootId)
      .filter((rootId): rootId is string => typeof rootId === "string"));
    const nextRelationships = relationships.filter(
      (relationship) =>
        !selectedNodes.has(relationship.sourceNodeId) &&
        !selectedNodes.has(relationship.targetNodeId)
    );
    const populatedRelationshipGroups = new Set(
      nextRelationships.map((relationship) =>
        relationshipGroupKey(relationship.sourceNodeId, relationship.relationType)
      )
    );
    const nextRelationshipFans = relationshipFans
      .filter((fan) =>
        !selectedNodes.has(fan.sourceNodeId) &&
        populatedRelationshipGroups.has(relationshipGroupKey(fan.sourceNodeId, fan.relationType))
      )
      .map((fan) => selectedNodes.has(fan.targetBranchNodeId ?? "")
        ? { ...fan, targetBranchNodeId: undefined }
        : fan);
    const nextNodes = hierarchyMutation.nodes
      .filter((node) => {
        const frameRootId = autoMatrixFrameKey(node);
        return !frameRootId || !deletedMatrixRoots.has(frameRootId);
      })
      .map((node) => {
        const matrixRootId = matrixRootByNode.get(node.id);
        const restoredNode = matrixRootId && deletedMatrixRoots.has(matrixRootId)
          ? restoreMatrixPresentation(node)
          : node;
        const data = (restoredNode.data ?? {}) as Record<string, unknown>;
        const restoreFromSunburst = typeof data.sunburstHiddenFor === "string"
          && removedSunburstKeys.has(data.sunburstHiddenFor);
        const restoreRootLayout = restoredRootIds.has(restoredNode.id) && data.layoutMode === "radial";
        if (!restoreFromSunburst && !restoreRootLayout) return restoredNode;
        const nextData = { ...data };
        if (restoreFromSunburst) delete nextData.sunburstHiddenFor;
        if (restoreRootLayout) delete nextData.layoutMode;
        return {
          ...restoredNode,
          ...(restoreFromSunburst ? { hidden: false } : {}),
          data: nextData,
        };
      });
    const compactedNodes = closeDeletedImageNoteGaps(nodes, nextNodes, new Set(get().layers.filter(layer => layer.locked).map(layer => layer.id)));
    let nextEdges = hierarchyMutation.edges
      .filter((edge) => !selectedEdges.has(edge.id))
      .map((edge) => {
        const sourceRootId = matrixRootByNode.get(edge.source);
        const targetRootId = matrixRootByNode.get(edge.target);
        const deletedRootId = sourceRootId && deletedMatrixRoots.has(sourceRootId)
          ? sourceRootId
          : targetRootId && deletedMatrixRoots.has(targetRootId) ? targetRootId : null;
        const data = (edge.data ?? {}) as Record<string, unknown>;
        const restoreFromSunburst = typeof data.hiddenInSunburstFor === "string"
          && removedSunburstKeys.has(data.hiddenInSunburstFor);
        if (!deletedRootId && !restoreFromSunburst) return edge;
        const nextData: Record<string, unknown> = { ...data };
        if (deletedRootId) {
          nextData.hiddenInMatrix = false;
          nextData.hiddenInMatrixFor = undefined;
          nextData.layoutMode = "freeForm";
        }
        if (restoreFromSunburst) {
          delete nextData.hiddenInSunburst;
          delete nextData.hiddenInSunburstFor;
          nextData.layoutMode = "freeForm";
        }
        const baseHidden = !!edge.hidden
          && data.hiddenInMatrix !== true
          && data.hiddenInSunburst !== true;
        return {
          ...edge,
          hidden: baseHidden
            || nextData.hiddenInMatrix === true
            || nextData.hiddenInSunburst === true,
          data: nextData,
        };
      });
    const changedHierarchyEdges = new Set(hierarchyMutation.changedEdgeIds);
    nextEdges = nextEdges.map((edge) => changedHierarchyEdges.has(edge.id)
      ? refreshStructuralEdge(
          edge,
          nextNodes,
          nextEdges,
          edges.find((previous) => previous.id === edge.id)
        )
      : edge);
    set({
      nodes: compactedNodes,
      edges: nextEdges,
      relationships: nextRelationships,
      relationshipFans: nextRelationshipFans,
      selectedNodeIds: [],
      selectedEdgeIds: [],
      pendingHierarchyDelete: null,
      saveStatus: "unsaved",
    });
    affectedMatrixRoots.forEach((rootId) => get().scheduleMatrixReflow(rootId));
    hierarchyMutation.affectedParentIds.forEach((parentId) => {
      get().scheduleListReflow(parentId);
      get().scheduleMatrixReflow(parentId);
      get().scheduleStructuredReflow(parentId);
    });
  },

  cancelHierarchyDelete: () => set({ pendingHierarchyDelete: null }),

  reparentNode: (nodeId, newParentId) => {
    const state = get();
    const result = reparentHierarchy(
      state.nodes,
      state.edges,
      nodeId,
      newParentId,
      (source, target) => createStructuralEdge(state.nodes, state.edges, source, target)
    );
    if (!result.changed) return false;
    const changedEdges = new Set(result.changedEdgeIds);
    const nextEdges = result.edges.map((edge) => changedEdges.has(edge.id)
      ? refreshStructuralEdge(
          edge,
          result.nodes,
          result.edges,
          state.edges.find((previous) => previous.id === edge.id)
        )
      : edge);
    set({ nodes: result.nodes, edges: nextEdges, saveStatus: "unsaved" });
    result.affectedParentIds.forEach((parentId) => {
      get().scheduleListReflow(parentId);
      get().scheduleMatrixReflow(parentId);
      get().scheduleStructuredReflow(parentId);
    });
    return true;
  },

  deleteEdges: (ids) => {
    if (!ids.length) return;
    const { nodes, edges, selectedEdgeIds } = get();
    const removeIds = new Set(ids);
    if (!edges.some((edge) => removeIds.has(edge.id))) return;
    get().pushHistory();
    const remainingEdges = edges.filter((edge) => !removeIds.has(edge.id));
    const detachedBySource = new Map<string, Set<string>>();
    for (const edge of edges) {
      if (!removeIds.has(edge.id)) continue;
      const target = nodes.find((node) => node.id === edge.target);
      const parentId = (target?.data as { parentId?: unknown } | undefined)?.parentId;
      const duplicateRemains = remainingEdges.some((candidate) => (
        candidate.source === edge.source && candidate.target === edge.target
      ));
      if (parentId !== edge.source || duplicateRemains) continue;
      const targets = detachedBySource.get(edge.source) ?? new Set<string>();
      targets.add(edge.target);
      detachedBySource.set(edge.source, targets);
    }
    set({
      nodes: nodes.map((node) => {
        const data = (node.data ?? {}) as Record<string, unknown>;
        const detachedTargets = detachedBySource.get(node.id);
        if (detachedTargets) {
          const childOrder = Array.isArray(data.childOrder) ? data.childOrder as string[] : [];
          return {
            ...node,
            data: { ...data, childOrder: childOrder.filter((childId) => !detachedTargets.has(childId)) },
          };
        }
        const parentId = typeof data.parentId === "string" ? data.parentId : null;
        if (parentId && detachedBySource.get(parentId)?.has(node.id)) {
          return { ...node, data: { ...data, parentId: null } };
        }
        return node;
      }),
      edges: remainingEdges,
      selectedEdgeIds: selectedEdgeIds.filter((id) => !removeIds.has(id)),
      saveStatus: "unsaved",
    });
    detachedBySource.forEach((_, sourceId) => get().scheduleStructuredReflow(sourceId));
  },

  clearConnectorJunction: (junctionId) => {
    const { nodes, edges } = get();
    if (!nodes.some((node) => node.id === junctionId && node.type === "junction")) return;
    get().pushHistory();
    const result = clearConnectorJunctionGraph(nodes, edges, junctionId);
    set({
      nodes: result.nodes.map((node) => ({ ...node, selected: false })),
      edges: result.edges.map((edge) => ({
        ...edge,
        selected: edge.id === result.mergedEdgeId,
      })),
      selectedNodeIds: [],
      selectedEdgeIds: result.mergedEdgeId ? [result.mergedEdgeId] : [],
      saveStatus: "unsaved",
    });
  },

  createNodeNote: (nodeId, nearPoint, attachmentId, newColumn = false) => {
    const { nodes, edges, settings } = get();
    const source = nodes.find((node) => node.id === nodeId);
    if (!source || ["junction", "frame", "sunburst", "relationshipDiagram"].includes(source.type ?? "")) {
      return null;
    }
    if (get().board?.accessRole === "viewer" || useUIStore.getState().presentationMode || source.data.locked || get().layers.some(layer => layer.id === source.data.layerId && layer.locked)) return null;
    const imageSource = attachmentId ? attachmentImageNode(source, attachmentId) : source;
    if (!imageSource) return null;
    const isImage = imageSource.type === "image";
    const existing = isImage ? nodes.find(node => node.data.noteForNodeId === nodeId && (attachmentId ? node.data.noteForAttachmentId === attachmentId : typeof node.data.imageNotesFor === "string")) : undefined;
    if (existing && !newColumn) {
      set({ nodes: nodes.map(node => ({ ...node, selected: node.id === existing.id })), selectedNodeIds: [existing.id], selectedEdgeIds: [] });
      focusImageNote(existing, nodeId, get().viewport);
      return existing.id;
    }
    const rowBatch = imageNotePairs(nodes).find(pair => pair.image.id === nodeId)?.batch ?? source.data.imageNotesBatchId ?? source.id;
    get().pushHistory();
    const noteId = generateId();
    const note = createExternalNoteNode(
      imageSource,
      nodes,
      noteId,
      settings.defaultScriptMode,
      nearPoint,
      settings.defaultFontSize
    );
    if (isImage) {
      note.data = { ...note.data, text: "", textColor: source.data.textColor,
        ...(attachmentId ? { noteForAttachmentId: attachmentId } : {
          imageNotesFor: String((source.data.image as { name?: string })?.name ?? "Image"),
          imageNotesBatchId: rowBatch,
        }),
      };
    }
    if (newColumn && existing) {
      const siblings = nodes.filter(node => node.data.noteForNodeId === nodeId && (attachmentId ? node.data.noteForAttachmentId === attachmentId : typeof node.data.imageNotesFor === "string"));
      const reference = siblings.reduce((last,node) => getNodeRect(node).right > getNodeRect(last).right ? node : last,existing);
      const rect = getNodeRect(reference);
      note.type = reference.type;
      note.position = { x: Math.max(getNodeRect(imageSource).right,...siblings.map(node => getNodeRect(node).right)) + 32, y: reference.position.y };
      note.style = { width: rect.width, height: Math.max(220,rect.height) };
      for (const key of ["shapeType","fontFamily","fontSize","textColor","fillColor","fillOpacity","borderColor","borderWidth","borderRadius","textAlign","textVerticalAlign"]) {
        if (reference.data[key] !== undefined) note.data[key] = reference.data[key];
        else delete note.data[key];
      }
      note.data.autoSizeMode = "height-only";
      note.data.userSize = { width: rect.width, height: Math.max(220,rect.height) };
    }
    const nextNodes = [...nodes.map((node) => ({ ...node, selected: false,
      ...(node.id === nodeId && isImage && !attachmentId ? { data: { ...node.data, imageNotesBatchId: rowBatch } } : {}),
    })), note];
    set({
      nodes: reflowImageNoteRows(nodes,nextNodes,new Set(get().layers.filter(layer => layer.locked).map(layer => layer.id))),
      edges: edges.map((edge) => ({ ...edge, selected: false })),
      selectedNodeIds: [noteId],
      selectedEdgeIds: [],
      saveStatus: "unsaved",
    });
    if (isImage) focusImageNote(note, nodeId, get().viewport);
    else requestNodeTextEdit(noteId);
    return noteId;
  },

  createChildNode: (parentId) => get().createChildNodes(parentId, 1),

  createChildNodes: (parentId, count, keepParentSelected = false) => {
    const { nodes, edges, settings } = get();
    const parent = nodes.find((n) => n.id === parentId);
    if (!parent || ["relationshipDiagram", "sunburst", "frame", "junction"].includes(parent.type ?? "")) return;
    const safeCount = Math.max(1, Math.min(48, Math.round(count)));
    get().pushHistory();
    const currentHierarchy = buildHierarchy(nodes, edges);
    const currentLayoutRoot = findLayoutRoot(parentId, nodes, currentHierarchy);
    const childIds = Array.from({ length: safeCount }, () => generateId());
    const existingChildCount = currentHierarchy.get(parentId)?.childIds.length ?? 0;
    const parentData = parent.data as Record<string, unknown>;
    const childType = childTypeFor(parent.type);
    const inheritedMode = currentLayoutRoot.mode ?? (parentData.layoutMode as LayoutMode | undefined);
    const manualFlowchart = usesManualFlowchartPlacement(parent, inheritedMode);
    const mode = manualFlowchart ? "freeForm" : inheritedMode ?? "horizontal";
    const hiddenInMatrix = mode === "matrix";
    const hiddenInSunburst = mode === "radial";
    const parentSize = getNodeDimensions(parent);
    const newNodes = childIds.map<Node>((childId, index) => {
      const data = {
        ...inheritStyle(parentData),
        fontSize: typeof parentData.fontSize === "number" ? parentData.fontSize : settings.defaultFontSize,
        text: "New Idea",
        tags: [],
        parentId,
        ...(childType === "shape" && { shapeType: (parentData.shapeType as string) ?? "rounded" }),
      };
      const draft: Node = {
        id: childId,
        type: childType,
        position: { x: 0, y: 0 },
        data,
        style: { ...(parent.style ?? {}), width: parentSize.width, height: parentSize.height },
      };
      // A new label can settle to a shorter box than its parent. Resolve that
      // size before positioning so side handles start on one horizontal axis.
      const sized = fitNodeAfterContentChange(
        draft,
        measuredOrEstimatedContent(data),
        "fit"
      );
      return placeNewChild(parent, sized, existingChildCount + index);
    });
    const newEdges = newNodes.map<Edge>((newNode) => {
      const route = routeForMode(mode, parent, newNode);
      return {
        id: generateId(),
        source: parentId,
        target: newNode.id,
        type: "branch",
        hidden: hiddenInMatrix || hiddenInSunburst,
        sourceHandle: route.sourceHandle,
        targetHandle: route.targetHandle,
        markerEnd: { type: MarkerType.ArrowClosed, color: "#6366f1" },
        data: {
          edgeType: "branch",
          curveStyle: manualFlowchart ? "step" : route.curveStyle,
          arrowEnd: true,
          hiddenInMatrix,
          hiddenInMatrixFor: hiddenInMatrix ? currentLayoutRoot.id : undefined,
          hiddenInSunburst,
          hiddenInSunburstFor: hiddenInSunburst ? sunburstFrameKey(currentLayoutRoot.id) : undefined,
          layoutMode: mode,
          ...(manualFlowchart && { manualRoute: true }),
        },
      };
    });
    // Record child in the parent's sibling order.
    const storedOrder = parentData.childOrder as string[] | undefined;
    const prevOrder = storedOrder?.length
      ? storedOrder
      : currentHierarchy.get(parentId)?.childIds ?? [];
    let nextNodes = [
      ...nodes.map((n) =>
        n.id === parentId
          ? { ...n, data: { ...n.data, childOrder: [...prevOrder, ...childIds] } }
          : n
      ),
      ...newNodes,
    ];
    let nextEdges = [...edges, ...newEdges];
    let nextHierarchy = buildHierarchy(nextNodes, nextEdges);
    if (manualFlowchart) {
      const manualized = manualizeFlowchartBranch(
        nextNodes,
        nextEdges,
        currentLayoutRoot.id,
        nextHierarchy
      );
      nextNodes = manualized.nodes;
      nextEdges = manualized.edges;
      nextHierarchy = buildHierarchy(nextNodes, nextEdges);
    }
    const layoutRoot = findLayoutRoot(parentId, nextNodes, nextHierarchy);
    const placementMode = layoutRoot.mode ?? mode;
    const useSunburst = placementMode === "radial";
    if (!manualFlowchart && placementMode === "mindMap") {
      nextNodes = persistMindMapRootSides(nextNodes, layoutRoot.id, nextHierarchy, {
        balanceUnassigned: new Set(childIds),
      });
    }
    let placedNodes = manualFlowchart
      ? placeFlowchartInsertions(nextNodes, nextEdges, childIds)
      : nextNodes;
    if (manualFlowchart) {
      nextEdges = rerouteFlowchartInsertionEdges(placedNodes, nextEdges, childIds);
    }
    if (!manualFlowchart && placementMode === "matrix") {
      const result = computeMatrixLayout(
        layoutRoot.id,
        nextHierarchy,
        new Map(nextNodes.filter((node) => !isAutoMatrixFrame(node)).map((node) => [node.id, node]))
      );
      placedNodes = applyMatrixResultToNodes(
        nextNodes,
        result,
        nextHierarchy,
        new Set(getSubtree(layoutRoot.id, nextHierarchy))
      );
    } else if (!manualFlowchart && !useSunburst) {
      const placements = placementMode === "list"
        ? computeListLayout(
            layoutRoot.id,
            nextHierarchy,
            new Map(nextNodes.map((node) => [node.id, node])),
            { preserveBranchAnchors: true }
          )
        : computeLayout(nextNodes, nextEdges, placementMode, { rootId: layoutRoot.id });
      placedNodes = applyPlacements(
        nextNodes,
        placements
      );
    }
    const styledLayout = manualFlowchart
      ? { nodes: placedNodes, edges: nextEdges }
      : applyLayoutPalette(
          placedNodes,
          nextEdges,
          nextHierarchy,
          layoutRoot.id,
          layoutRoot.mode ?? "freeForm",
          layoutSchemeValue(nextNodes, layoutRoot.id)
        );
    const rootScope = new Set(getSubtree(layoutRoot.id, nextHierarchy));
    const matrixNodes = placementMode === "matrix"
      ? withMatrixFrame(styledLayout.nodes, rootScope, matrixFrameKey(layoutRoot.id), true)
      : styledLayout.nodes;
    const finalNodes = useSunburst
      ? withSunburstNode(matrixNodes, nextHierarchy, rootScope, sunburstFrameKey(layoutRoot.id), layoutRoot.id, true)
      : matrixNodes;

    set({
      nodes: finalNodes.map((node) => ({
        ...node,
        selected: node.id === (keepParentSelected ? parentId : childIds[childIds.length - 1]),
      })),
      edges: styledLayout.edges.map((edge) => ({ ...edge, selected: false })),
      selectedEdgeIds: [],
      selectedNodeIds: keepParentSelected ? [parentId] : [childIds[childIds.length - 1]],
      saveStatus: "unsaved",
    });
    requestNodeInternalsRefresh(childIds);
    if (!keepParentSelected && childIds.length === 1) requestNodeTextEdit(childIds[0], true);
  },

  createSiblingNode: (nodeId) => {
    const { nodes, edges, settings } = get();
    const node = nodes.find((n) => n.id === nodeId);
    if (!node) return null;
    const currentHierarchy = buildHierarchy(nodes, edges);
    const parentId = currentHierarchy.get(nodeId)?.parentId;
    if (!parentId) return null;
    const parentNode = nodes.find((candidate) => candidate.id === parentId);
    if (!parentNode) return null;
    const layoutRoot = findLayoutRoot(nodeId, nodes, currentHierarchy);
    get().pushHistory();
    const siblingId = generateId();
    const nodeData = node.data as Record<string, unknown>;
    const sibType = childTypeFor(node.type);
    const parentData = (parentNode.data ?? {}) as Record<string, unknown>;
    const inheritedMode = layoutRoot.mode ?? (parentData.layoutMode as LayoutMode | undefined);
    const manualFlowchart = usesManualFlowchartPlacement(node, inheritedMode);
    const edgeMode = manualFlowchart ? "freeForm" : inheritedMode ?? "horizontal";
    const siblingSize = getNodeDimensions(node);
    const nodeRect = getNodeRect(node);
    const siblingTopLeft = { x: nodeRect.left, y: nodeRect.bottom + 36 };
    const newNode: Node = {
      id: siblingId,
      type: sibType,
      origin: node.origin,
      position: nodePositionFromTopLeft(node, siblingTopLeft, siblingSize),
      data: {
        ...inheritStyle(nodeData),
        fontSize: typeof nodeData.fontSize === "number" ? nodeData.fontSize : settings.defaultFontSize,
        text: "New Idea",
        tags: [],
        parentId,
        ...(sibType === "shape" && { shapeType: (nodeData.shapeType as string) ?? "rounded" }),
      },
      style: { ...(node.style ?? {}), width: siblingSize.width, height: siblingSize.height },
    };
    const newEdges = [...edges];
    const route = routeForMode(edgeMode, parentNode, newNode);
    const hiddenInMatrix = edgeMode === "matrix";
    const hiddenInSunburst = edgeMode === "radial";
    newEdges.push({
      id: generateId(),
      source: parentId,
      target: siblingId,
      type: "branch",
      hidden: hiddenInMatrix || hiddenInSunburst,
      sourceHandle: route.sourceHandle,
      targetHandle: route.targetHandle,
      markerEnd: { type: MarkerType.ArrowClosed, color: "#6366f1" },
      data: {
        edgeType: "branch",
        curveStyle: manualFlowchart ? "step" : route.curveStyle,
        arrowEnd: true,
        hiddenInMatrix,
        hiddenInMatrixFor: hiddenInMatrix ? layoutRoot.id : undefined,
        hiddenInSunburst,
        hiddenInSunburstFor: hiddenInSunburst ? sunburstFrameKey(layoutRoot.id) : undefined,
        layoutMode: edgeMode,
        ...(manualFlowchart && { manualRoute: true }),
      },
    });
    const siblingOrder = [...(currentHierarchy.get(parentId)?.childIds ?? [])];
    const insertionIndex = Math.max(0, siblingOrder.indexOf(nodeId) + 1);
    siblingOrder.splice(insertionIndex, 0, siblingId);
    let nextNodes = [
      ...nodes.map((candidate) => candidate.id === parentId
        ? { ...candidate, data: { ...(candidate.data ?? {}), childOrder: siblingOrder } }
        : candidate),
      newNode,
    ];
    let nextEdges = newEdges;
    let nextHierarchy = buildHierarchy(nextNodes, nextEdges);
    if (manualFlowchart) {
      const manualized = manualizeFlowchartBranch(
        nextNodes,
        nextEdges,
        layoutRoot.id,
        nextHierarchy
      );
      nextNodes = manualized.nodes;
      nextEdges = manualized.edges;
      nextHierarchy = buildHierarchy(nextNodes, nextEdges);
    }
    const nextLayoutRoot = findLayoutRoot(parentId, nextNodes, nextHierarchy);
    const placementMode = nextLayoutRoot.mode ?? edgeMode;
    const useSunburst = placementMode === "radial";
    if (!manualFlowchart && placementMode === "mindMap") {
      nextNodes = persistMindMapRootSides(nextNodes, nextLayoutRoot.id, nextHierarchy, {
        balanceUnassigned: new Set([siblingId]),
      });
    }
    const placedNodes = manualFlowchart
      ? placeFlowchartInsertions(nextNodes, nextEdges, [siblingId])
      : placementMode === "matrix"
      ? applyMatrixResultToNodes(
          nextNodes,
          computeMatrixLayout(
            nextLayoutRoot.id,
            nextHierarchy,
            new Map(nextNodes.filter((candidate) => !isAutoMatrixFrame(candidate)).map((candidate) => [candidate.id, candidate]))
          ),
          nextHierarchy,
          new Set(getSubtree(nextLayoutRoot.id, nextHierarchy))
        )
      : applyPlacements(
          nextNodes,
          !useSunburst
            ? placementMode === "list"
              ? computeListLayout(
                  nextLayoutRoot.id,
                  nextHierarchy,
                  new Map(nextNodes.map((candidate) => [candidate.id, candidate])),
                  { preserveBranchAnchors: true }
                )
              : computeLayout(nextNodes, nextEdges, placementMode, { rootId: nextLayoutRoot.id })
            : resolveInsertedNodeCollisions(nextNodes, siblingId)
        );
    if (manualFlowchart) {
      nextEdges = rerouteFlowchartInsertionEdges(placedNodes, nextEdges, [siblingId]);
    }
    const styledLayout = manualFlowchart
      ? { nodes: placedNodes, edges: nextEdges }
      : applyLayoutPalette(
          placedNodes,
          nextEdges,
          nextHierarchy,
          nextLayoutRoot.id,
          nextLayoutRoot.mode ?? "freeForm",
          layoutSchemeValue(nextNodes, nextLayoutRoot.id)
        );
    const rootScope = new Set(getSubtree(nextLayoutRoot.id, nextHierarchy));
    const matrixNodes = placementMode === "matrix"
      ? withMatrixFrame(styledLayout.nodes, rootScope, matrixFrameKey(nextLayoutRoot.id), true)
      : styledLayout.nodes;
    const finalNodes = useSunburst
      ? withSunburstNode(matrixNodes, nextHierarchy, rootScope, sunburstFrameKey(nextLayoutRoot.id), nextLayoutRoot.id, true)
      : matrixNodes;

    set({
      nodes: finalNodes.map((node) => ({ ...node, selected: node.id === siblingId })),
      edges: styledLayout.edges.map((edge) => ({ ...edge, selected: false })),
      selectedEdgeIds: [],
      selectedNodeIds: [siblingId],
      saveStatus: "unsaved",
    });
    get().scheduleListReflow(nodeId);
    get().scheduleMatrixReflow(nodeId);
    requestNodeInternalsRefresh([siblingId]);
    requestNodeTextEdit(siblingId, true);
    return siblingId;
  },

  moveSiblingNode: (nodeId, direction) => {
    const { nodes, edges } = get();
    const hierarchy = buildHierarchy(nodes, edges);
    const parentId = hierarchy.get(nodeId)?.parentId;
    if (!parentId) return;
    const order = [...(hierarchy.get(parentId)?.childIds ?? [])];
    const currentIndex = order.indexOf(nodeId);
    const nextIndex = currentIndex + direction;
    if (currentIndex < 0 || nextIndex < 0 || nextIndex >= order.length) return;
    [order[currentIndex], order[nextIndex]] = [order[nextIndex], order[currentIndex]];
    get().pushHistory();
    set({
      nodes: nodes.map((candidate) => candidate.id === parentId
        ? { ...candidate, data: { ...(candidate.data ?? {}), childOrder: order } }
        : candidate),
      saveStatus: "unsaved",
    });
    get().scheduleListReflow(nodeId);
    get().scheduleMatrixReflow(nodeId);
    get().scheduleStructuredReflow(nodeId);
  },

  updateNodeData: (nodeId, data) => {
    const editingNode = get().nodes.find(node => node.id === nodeId);
    if (typeof data.richText === "string" && editingNode?.data.cardTemplateId && !editingNode.data.freeCardLayout && !data.cardSections) {
      const template = get().settings.cardTemplates?.find(item => item.id === editingNode.data.cardTemplateId) ?? normalizeCardTemplates([editingNode.data.cardTemplateSnapshot])[0];
      if (template) {
        const sections = cardSectionsFromText(template, cardSections(editingNode.data), data.richText);
        data = { ...data, cardSections: sections, cardFieldValues: sections[0]?.values ?? {} };
      }
    }
    const sampleId = get().nodes.find(node => node.id === nodeId)?.data.sampleDesignId;
    if (typeof sampleId === "string" && typeof data.richText === "string") {
      get().updateSampleTemplate(sampleId, { richText: data.richText }, false);
      data = { ...data, richText: get().settings.sampleTemplates?.find(item => item.id === sampleId)?.richText ?? data.richText };
    }
    if (typeof data.richText === "string") {
      const templateId = get().nodes.find(node => node.id === nodeId)?.data.styleTemplateId;
      const template = get().settings.styleTemplates?.find(item => item.id === templateId);
      if (template) data = { ...data, richText: refreshTemplateRoles(data.richText, template.roles) };
    }
    const reflowSourceData = (get().nodes.find((node) => node.id === nodeId)?.data ?? {}) as Record<string, unknown>;
    set((state) => {
      const sourceNode = state.nodes.find((node) => node.id === nodeId);
      if (!sourceNode) return { nodes: state.nodes, saveStatus: "unsaved" };
      const sourceData = (sourceNode.data ?? {}) as Record<string, unknown>;
      const matrixRootId = sourceData.layoutMode === "matrix"
        ? sourceNode.id
        : typeof sourceData.matrixRootId === "string" ? sourceData.matrixRootId : null;
      const matrixRootData = matrixRootId
        ? (state.nodes.find((node) => node.id === matrixRootId)?.data ?? {}) as Record<string, unknown>
        : {};
      const resetsAncestorSpan = Object.prototype.hasOwnProperty.call(data, "matrixWidthOverride")
        || Object.prototype.hasOwnProperty.call(data, "matrixHeightOverride");
      const matrixDimensionContext = (() => {
        if (!matrixRootId || !resetsAncestorSpan) return null;
        const layoutNodes = state.nodes.filter((node) =>
          !isAutoMatrixFrame(node)
          && !isAutoSunburstNode(node)
          && node.type !== "relationshipDiagram"
        );
        const hierarchy = buildHierarchy(layoutNodes, state.edges);
        const byId = new Map(layoutNodes.map((node) => [node.id, node]));
        return {
          hierarchy,
          byId,
          geometryChange: matrixDimensionPatchGeometryChange(nodeId, data, hierarchy, byId),
        };
      })();
      const dimensionGeometryChange = matrixDimensionContext?.geometryChange
        ?? { width: false, height: false };
      const ancestorSpanResets = (() => {
        if (!matrixDimensionContext) return new Map();
        const effectivePatch = {
          ...(dimensionGeometryChange.width
            ? { matrixWidthOverride: data.matrixWidthOverride }
            : {}),
          ...(dimensionGeometryChange.height
            ? { matrixHeightOverride: data.matrixHeightOverride }
            : {}),
        };
        if (!Object.keys(effectivePatch).length) return new Map();
        return matrixAncestorSpanOverrideResets(
          nodeId,
          effectivePatch,
          matrixDimensionContext.hierarchy,
          matrixDimensionContext.byId
        );
      })();
      const requestedTableAxisResets = matrixTableOverrideResetAxes(
        data,
        matrixRootData.matrixTableSizeLocked === true
      );
      const resetTableAxes = {
        width: requestedTableAxisResets.width && dimensionGeometryChange.width,
        height: requestedTableAxisResets.height && dimensionGeometryChange.height,
      };
      const preserveOrientedMatrixComposition = !!matrixRootId
        && patchUsesOrientedMatrixComposition(data);
      const nodes = state.nodes.map((node) => {
        let nextData = node.data;
        let changed = false;
        if (node.id === nodeId) {
          nextData = { ...nextData, ...data };
          changed = true;
        }
        if (
          matrixRootId
          && node.id === matrixRootId
          && (
            resetTableAxes.width
            || resetTableAxes.height
            || preserveOrientedMatrixComposition
          )
        ) {
          nextData = {
            ...nextData,
            ...(resetTableAxes.width ? { matrixTableWidthOverride: undefined } : {}),
            ...(resetTableAxes.height ? { matrixTableHeightOverride: undefined } : {}),
            ...(preserveOrientedMatrixComposition
              ? { matrixCompositionMode: "oriented" as const }
              : {}),
          };
          changed = true;
        }
        const ancestorReset = ancestorSpanResets.get(node.id);
        if (ancestorReset) {
          nextData = {
            ...nextData,
            ...(ancestorReset.width ? { matrixWidthOverride: undefined } : {}),
            ...(ancestorReset.height ? { matrixHeightOverride: undefined } : {}),
          };
          changed = true;
        }
        return changed ? { ...node, data: nextData } : node;
      });
      // Border and effect edits refresh Fold copies immediately without changing geometry.
      const presentationOnly = matrixRootId && patchNeedsMatrixPresentationRefresh(data);
      const presentedNodes = presentationOnly
        ? refreshMatrixFramePresentation(nodes, matrixRootId)
        : nodes;
      return { nodes: data.mediaAttachments !== undefined || data.objectRotation !== undefined
        ? preserveAttachedExternalNoteOffsets(state.nodes, presentedNodes) : presentedNodes, saveStatus: "unsaved" };
    });
    // Matrix fill edits refresh the palette immediately. Cell-only overrides
    // preserve descendant colors; branch fills anchor their automatic shades.
    if (patchNeedsListReflow(data)) get().scheduleListReflow(nodeId);
    // Enabling gap borders also enables divisions, which is a paint-only toggle here.
    const matrixReflowPatch = "matrixBorderFillGaps" in data
      ? Object.fromEntries(Object.entries(data).filter(([key]) => key !== "matrixGridVisible"))
      : data;
    if (patchNeedsMatrixReflow(matrixReflowPatch, reflowSourceData)) get().scheduleMatrixReflow(nodeId);
    if (
      Object.prototype.hasOwnProperty.call(data, "layoutFoldCount")
      || Object.prototype.hasOwnProperty.call(data, "layoutFoldBreakAfter")
      || Object.prototype.hasOwnProperty.call(data, "layoutWrapAfter")
    ) {
      get().scheduleStructuredReflow(nodeId, true);
    }
  },

  resetMatrixDescendantFillOverrides: (nodeId) => {
    const { nodes, edges } = get();
    const layoutNodes = nodes.filter((node) =>
      !isAutoMatrixFrame(node)
      && !isAutoSunburstNode(node)
      && node.type !== "relationshipDiagram"
    );
    const hierarchy = buildHierarchy(layoutNodes, edges);
    const root = findLayoutRoot(nodeId, layoutNodes, hierarchy);
    if (root.mode !== "matrix") return 0;

    const reset = resetDescendantLayoutFillOverrides(nodes, hierarchy, nodeId);
    if (!reset.resetNodeIds.length) return 0;

    get().pushHistory();
    const styled = applyLayoutPalette(
      reset.nodes,
      edges,
      hierarchy,
      root.id,
      "matrix",
      layoutSchemeValue(reset.nodes, root.id)
    );
    set({
      nodes: styled.nodes,
      edges: styled.edges,
      saveStatus: "unsaved",
    });
    return reset.resetNodeIds.length;
  },

  resetMatrixLayout: (rootId) => {
    const { nodes, edges } = get();
    const layoutNodes = nodes.filter((node) =>
      !isAutoMatrixFrame(node)
      && !isAutoSunburstNode(node)
      && node.type !== "relationshipDiagram"
    );
    const root = layoutNodes.find((node) => node.id === rootId);
    const rootData = (root?.data ?? {}) as Record<string, unknown>;
    if (!root || rootData.layoutMode !== "matrix") return false;

    const hierarchy = buildHierarchy(layoutNodes, edges);
    const scopeIds = new Set(getSubtree(rootId, hierarchy));
    let changed = false;
    const nextNodes = nodes.map((node) => {
      if (!scopeIds.has(node.id)) return node;
      const data = (node.data ?? {}) as Record<string, unknown>;
      const nextData = clearMatrixLayoutOverrides(data, node.id === rootId);
      if (nextData === data) return node;
      changed = true;
      return { ...node, data: nextData };
    });

    if (changed) {
      get().pushHistory();
      set({ nodes: nextNodes, saveStatus: "unsaved" });
    }
    get().scheduleMatrixReflow(rootId);
    return changed;
  },

  setNodeLocked: (nodeId, locked) => {
    if (get().board?.accessRole === "viewer") return;
    const node = get().nodes.find((candidate) => candidate.id === nodeId);
    if (!node || ((node.data ?? {}) as Record<string, unknown>).locked === locked) return;
    get().pushHistory();
    set((state) => ({
      nodes: state.nodes.map((candidate) => candidate.id === nodeId
        ? {
            ...candidate,
            draggable: !locked,
            selectable: true,
            data: { ...(candidate.data ?? {}), locked },
          }
        : candidate),
      saveStatus: "unsaved",
    }));
  },

  setNodeAutoSizeMode: (nodeId, mode) => {
    const node = get().nodes.find((candidate) => candidate.id === nodeId);
    if (!node) return;
    const data = (node.data ?? {}) as Record<string, unknown>;
    if (resolveAutoSizeMode(data) === mode && data.autoSizeMode === mode) return;
    get().pushHistory();
    const currentSize = getNodeDimensions(node);
    set((state) => ({
      nodes: state.nodes.map((candidate) => candidate.id === nodeId
        ? {
            ...candidate,
            data: {
              ...(candidate.data ?? {}),
              autoSizeMode: mode,
              ...(mode === "smart" ? {} : { userSize: currentSize }),
            },
          }
        : candidate),
      saveStatus: "unsaved",
    }));
  },

  beginManualNodeResize: (nodeId) => {
    manualResizeBaseline = null;
    const nodes = get().nodes;
    const node = nodes.find((candidate) => candidate.id === nodeId);
    if (!node) return;
    get().pushHistory();
    const currentSize = getNodeDimensions(node);
    manualResizeBaseline = {
      nodeId,
      nodes: nodes.map(candidate => candidate.id === nodeId
        ? resetNodeDimensions(candidate, currentSize.width, currentSize.height) : candidate),
    };
    const data = (node.data ?? {}) as Record<string, unknown>;
    if (data.matrixCell === true) return;
    set((state) => ({
      nodes: state.nodes.map((candidate) => candidate.id === nodeId
        ? {
            ...candidate,
            data: {
              ...(candidate.data ?? {}),
              autoSizeMode: "fixed" as AutoSizeMode,
              userSize: currentSize,
            },
          }
        : candidate),
      saveStatus: "unsaved",
    }));
  },

  finishManualNodeResize: (nodeId, size) => {
    const resizeBefore = manualResizeBaseline?.nodeId === nodeId ? manualResizeBaseline.nodes : null;
    manualResizeBaseline = null;
    const resizedIds = resizeBefore ? new Set([nodeId]) : undefined;
    const node = get().nodes.find((candidate) => candidate.id === nodeId);
    if (!node) return;
    const nodeData = (node.data ?? {}) as Record<string, unknown>;
    if (nodeData.matrixCell === true) {
      const layoutOverride = nodeData.layoutSizeOverride as Partial<{
        mode: string;
        width: number;
        height: number;
      }> | undefined;
      const currentSize = layoutOverride?.mode === "matrix"
        && typeof layoutOverride.width === "number"
        && typeof layoutOverride.height === "number"
        ? { width: layoutOverride.width, height: layoutOverride.height }
        : getNodeDimensions(node);
      const currentColumnWidth = typeof nodeData.matrixColumnWidth === "number"
        ? nodeData.matrixColumnWidth
        : currentSize.width;
      const resize = resolveMatrixCellResize(currentSize, currentColumnWidth, size);
      if (!resize.resetTableWidth && !resize.resetTableHeight) return;
      const cellSizePatch = {
        ...(resize.width !== undefined ? { matrixWidthOverride: resize.width } : {}),
        ...(resize.height !== undefined ? { matrixHeightOverride: resize.height } : {}),
      };
      const matrixRootId = nodeData.layoutMode === "matrix"
        ? nodeId
        : typeof nodeData.matrixRootId === "string" ? nodeData.matrixRootId : null;
      const matrixRootData = matrixRootId
        ? (get().nodes.find((item) => item.id === matrixRootId)?.data ?? {}) as Record<string, unknown>
        : {};
      const tableSizeLocked = matrixRootData.matrixTableSizeLocked === true;
      set((state) => {
        const layoutNodes = state.nodes.filter((candidate) =>
          !isAutoMatrixFrame(candidate)
          && !isAutoSunburstNode(candidate)
          && candidate.type !== "relationshipDiagram"
        );
        const hierarchy = buildHierarchy(layoutNodes, state.edges);
        const byId = new Map(layoutNodes.map((candidate) => [candidate.id, candidate]));
        const dimensionGeometryChange = matrixDimensionPatchGeometryChange(
          nodeId,
          cellSizePatch,
          hierarchy,
          byId
        );
        const effectiveCellSizePatch = {
          ...(dimensionGeometryChange.width && resize.width !== undefined
            ? { matrixWidthOverride: resize.width }
            : {}),
          ...(dimensionGeometryChange.height && resize.height !== undefined
            ? { matrixHeightOverride: resize.height }
            : {}),
        };
        const ancestorSpanResets = matrixAncestorSpanOverrideResets(
          nodeId,
          effectiveCellSizePatch,
          hierarchy,
          byId
        );
        const nodes = state.nodes.map((candidate) => {
          let nextData = candidate.data;
          let changed = false;
          if (candidate.id === nodeId) {
            nextData = {
              ...nextData,
              ...cellSizePatch,
            };
            changed = true;
          }
          if (matrixRootId && candidate.id === matrixRootId && !tableSizeLocked) {
            nextData = {
              ...nextData,
              ...(resize.resetTableWidth && dimensionGeometryChange.width
                ? { matrixTableWidthOverride: undefined }
                : {}),
              ...(resize.resetTableHeight && dimensionGeometryChange.height
                ? { matrixTableHeightOverride: undefined }
                : {}),
            };
            changed = true;
          }
          const ancestorReset = ancestorSpanResets.get(candidate.id);
          if (ancestorReset) {
            nextData = {
              ...nextData,
              ...(ancestorReset.width ? { matrixWidthOverride: undefined } : {}),
              ...(ancestorReset.height ? { matrixHeightOverride: undefined } : {}),
            };
            changed = true;
          }
          return changed ? { ...candidate, data: nextData } : candidate;
        });
        return { nodes, saveStatus: "unsaved" };
      });
      requestNodeInternalsRefresh([nodeId]);
      get().scheduleMatrixReflow(nodeId);
      return;
    }
    const chartResize = resolveChartNodeResize(node.type, size);
    if (chartResize) {
      const { width, height } = chartResize.size;
      set((state) => ({
        nodes: spaceAfterGrowth(resizeBefore ? { ...state, nodes: resizeBefore } : state, state.nodes.map((candidate) => candidate.id === nodeId
          ? resetNodeDimensions({
              ...candidate,
              data: {
                ...(candidate.data ?? {}),
                ...chartResize.dataPatch,
              },
            }, width, height)
          : candidate), undefined, resizedIds),
        saveStatus: "unsaved",
      }));
      requestNodeInternalsRefresh([nodeId]);
      return;
    }
    const data = nodeData;
    let width = Math.max(60, Math.round(size.width));
    let height = Math.max(40, Math.round(size.height));
    const shapeType = String(data.shapeType ?? "");
    if (["circle", "diamond", "star", "flower"].includes(shapeType)) {
      const side = Math.max(width, height);
      width = side;
      height = side;
    }
    set((state) => ({
      nodes: spaceAfterGrowth(resizeBefore ? { ...state, nodes: resizeBefore } : state, reflowImageNoteRows(resizeBefore ?? state.nodes, state.nodes.map((candidate) => candidate.id === nodeId
        ? resetNodeDimensions({
            ...candidate,
            data: {
              ...(candidate.data ?? {}),
              autoSizeMode: "fixed" as AutoSizeMode,
              userSize: { width, height },
            },
          }, width, height)
        : candidate), new Set(state.layers.filter(layer => layer.locked).map(layer => layer.id))), undefined, resizedIds),
      saveStatus: "unsaved",
    }));
    requestNodeInternalsRefresh([nodeId]);
    get().scheduleListReflow(nodeId);
    get().scheduleMatrixReflow(nodeId);
    get().scheduleStructuredReflow(nodeId);
  },

  setNodeSize: (nodeId, size) => {
    manualResizeBaseline = null;
    if (!get().nodes.some((candidate) => candidate.id === nodeId)) return;
    get().pushHistory();
    get().finishManualNodeResize(nodeId, size);
  },

  fitNodeToStoredContent: (nodeId) => {
    const node = get().nodes.find((candidate) => candidate.id === nodeId);
    if (!node) return;
    get().pushHistory();
    const data = (node.data ?? {}) as Record<string, unknown>;
    const content = measuredOrEstimatedContent(data);
    const layoutMode = storedLayoutModeForNode(nodeId, get().nodes);
    let fitted: Node = {
      ...node,
      data: { ...(node.data ?? {}), autoSizeMode: "smart" as AutoSizeMode },
    };
    if (!layoutMode || layoutMode === "freeForm" || layoutMode === "fromParentFreeForm") {
      fitted = fitNodeAfterContentChange(fitted, content, "fit", "smart");
    }
    set((state) => ({
      nodes: spaceAfterGrowth(state, reflowImageNoteRows(state.nodes, state.nodes.map((candidate) => candidate.id === nodeId ? fitted : candidate), new Set(state.layers.filter(layer => layer.locked).map(layer => layer.id)))),
      saveStatus: "unsaved",
    }));
    requestNodeInternalsRefresh([nodeId]);
    get().scheduleListReflow(nodeId);
    get().scheduleMatrixReflow(nodeId);
    get().scheduleStructuredReflow(nodeId);
  },

  fitNodeToContent: (nodeId, contentSize, reason = "input") => {
    let geometryChanged = false;
    let intrinsicChanged = false;
    let activeLayoutMode: LayoutMode | undefined;
    set((state) => {
      const node = state.nodes.find((n) => n.id === nodeId);
      if (!node) return {};

      const normalizedContent = normalizedContentMeasurement(contentSize);
      activeLayoutMode = storedLayoutModeForNode(nodeId, state.nodes);
      const passiveHydrationMeasurement = state.hasHydratedBoard
        && state.saveStatus === "saved"
        // Width settling (including a changed zoom) reports "fit" too. Only
        // explicit edits should dirty a clean board; measurements are a cache.
        && (reason === "layout" || reason === "format" || reason === "blur" || reason === "fit");
      if (passiveHydrationMeasurement) {
        const data = (node.data ?? {}) as Record<string, unknown>;
        const matrixContent = activeLayoutMode === "matrix"
          ? matrixContentMeasurement(node, normalizedContent)
          : null;
        const previousIntrinsic = (activeLayoutMode === "matrix"
          ? data.matrixIntrinsicSize
          : data.intrinsicContentSize) as Partial<ContentSize> | undefined;
        if (
          !contentMeasurementChanged(previousIntrinsic, normalizedContent)
          && !(matrixContent && matrixMeasurementCellWidthChanged(previousIntrinsic, matrixContent))
        ) return {};
        return {
          nodes: state.nodes.map((candidate) => candidate.id === nodeId
            ? {
                ...candidate,
                data: {
                  ...(candidate.data ?? {}),
                  intrinsicContentSize: normalizedContent,
                  ...(matrixContent ? { matrixIntrinsicSize: matrixContent } : {}),
                },
              }
            : candidate),
        };
      }
      if (activeLayoutMode === "matrix") {
        const data = (node.data ?? {}) as Record<string, unknown>;
        const matrixContent = matrixContentMeasurement(node, normalizedContent);
        const previousIntrinsic = data.matrixIntrinsicSize as Partial<ContentSize> | undefined;
        intrinsicChanged = contentMeasurementChanged(previousIntrinsic, normalizedContent)
          || matrixMeasurementCellWidthChanged(previousIntrinsic, matrixContent);
        if (!intrinsicChanged) return {};
        return {
          nodes: state.nodes.map((candidate) => candidate.id === nodeId
            ? {
                ...candidate,
                data: {
                  ...(candidate.data ?? {}),
                  intrinsicContentSize: normalizedContent,
                  matrixIntrinsicSize: matrixContent,
                },
              }
            : candidate),
          saveStatus: "unsaved" as SaveStatus,
        };
      }

      const data = (node.data ?? {}) as Record<string, unknown>;
      const previousIntrinsic = data.intrinsicContentSize as Partial<ContentSize> | undefined;
      intrinsicChanged = contentMeasurementChanged(previousIntrinsic, normalizedContent);

      const override = data.layoutSizeOverride as Partial<{
        mode: LayoutMode;
        width: number;
        height: number;
      }> | undefined;
      if (override?.mode && supportsGeneratedLayoutSizing(override.mode)) {
        if (!intrinsicChanged) return {};
        return {
          nodes: state.nodes.map((candidate) => candidate.id === nodeId
            ? {
                ...candidate,
                data: { ...(candidate.data ?? {}), intrinsicContentSize: normalizedContent },
              }
            : candidate),
          saveStatus: "unsaved" as SaveStatus,
        };
      }

      const withMeasurement = {
        ...node,
        data: { ...(node.data ?? {}), intrinsicContentSize: normalizedContent },
      };
      let fitted = fitNodeAfterContentChange(withMeasurement, normalizedContent, reason);

      const prevStyle = (node.style ?? {}) as Record<string, unknown>;
      const nextStyle = (fitted.style ?? {}) as Record<string, unknown>;
      geometryChanged =
        node.position.x !== fitted.position.x ||
        node.position.y !== fitted.position.y ||
        prevStyle.width !== nextStyle.width ||
        prevStyle.height !== nextStyle.height;

      if (geometryChanged && resolveAutoSizeMode(data) === "height-only") {
        const nextSize = getNodeDimensions(fitted);
        fitted = {
          ...fitted,
          data: {
            ...(fitted.data ?? {}),
            userSize: nextSize,
          },
        };
      }

      if (!geometryChanged && !intrinsicChanged) return {};

      return {
        nodes: spaceAfterGrowth(state, reflowImageNoteRows(state.nodes, state.nodes.map((n) => (n.id === nodeId ? fitted : n)), new Set(state.layers.filter(layer => layer.locked).map(layer => layer.id)))),
        saveStatus: "unsaved" as SaveStatus,
      };
    });
    if (geometryChanged) {
      requestNodeInternalsRefresh([nodeId]);
      get().scheduleListReflow(nodeId);
      get().scheduleMatrixReflow(nodeId);
      get().scheduleStructuredReflow(nodeId);
    } else if (intrinsicChanged) {
      if (activeLayoutMode === "matrix") {
        if (matrixMeasurementNeedsReflow(reason)) get().scheduleMatrixReflow(nodeId);
      } else if (activeLayoutMode === "list") get().scheduleListReflow(nodeId);
      else if (activeLayoutMode) get().scheduleStructuredReflow(nodeId);
    }
  },

  resizeNodeToFitBounds: (nodeId, bounds) => {
    set((state) => {
      const node = state.nodes.find((n) => n.id === nodeId);
      if (!node) return {};

      const hierarchy = buildHierarchy(state.nodes, state.edges);
      const layoutMode = findLayoutRoot(nodeId, state.nodes, hierarchy).mode;
      const freeformSizing = !layoutMode || layoutMode === "freeForm";
      if (layoutMode === "matrix") {
        const data = (node.data ?? {}) as Record<string, unknown>;
        const normalSize = storedNodeSize(data.userSize) ?? getMatrixBaseSize(node);
        const width = Math.max(normalSize.width, Math.ceil(bounds.width));
        const height = Math.max(normalSize.height, Math.ceil(bounds.height));
        if (width <= normalSize.width + 1 && height <= normalSize.height + 1) return {};
        return {
          nodes: state.nodes.map((candidate) => candidate.id === nodeId
            ? { ...candidate, data: { ...(candidate.data ?? {}), userSize: { width, height } } }
            : candidate),
          saveStatus: "unsaved" as SaveStatus,
        };
      }

      const current = styleSizeOf(node);
      const maxWidth = freeformSizing ? MAX_FREEFORM_AUTOFIT_NODE_WIDTH : MAX_AUTOFIT_NODE_WIDTH;
      const maxHeight = freeformSizing ? MAX_FREEFORM_AUTOFIT_NODE_HEIGHT : MAX_AUTOFIT_NODE_HEIGHT;
      let width = Math.max(current.w, Math.min(maxWidth, Math.ceil(bounds.width)));
      let height = Math.max(current.h, Math.min(maxHeight, Math.ceil(bounds.height)));
      const shapeType = ((node.data ?? {}) as Record<string, unknown>).shapeType as string | undefined;
      if (shapeType === "circle" || shapeType === "diamond" || shapeType === "star" || shapeType === "flower") {
        const currentSquareSize = Math.max(current.w, current.h);
        const size = Math.max(
          currentSquareSize,
          Math.min(Math.max(width, height), maxHeight, maxWidth)
        );
        width = size;
        height = size;
      }

      if (width <= current.w + 1 && height <= current.h + 1) return {};

      const nextSize = { width, height };
      const topLeft = resizeAroundAnchor(getNodeRect(node), nextSize, "top-left");
      const fitted = resetNodeDimensions({
        ...node,
        position: nodePositionFromTopLeft(node, topLeft, nextSize),
      }, width, height);

      return {
        nodes: spaceAfterGrowth(state, reflowImageNoteRows(state.nodes, state.nodes.map((n) => (n.id === nodeId ? fitted : n)), new Set(state.layers.filter(layer => layer.locked).map(layer => layer.id)))),
        saveStatus: "unsaved" as SaveStatus,
      };
    });
    requestNodeInternalsRefresh([nodeId]);
    get().scheduleListReflow(nodeId);
    get().scheduleMatrixReflow(nodeId);
    get().scheduleStructuredReflow(nodeId);
  },

  convertNode: (nodeId, newType, extraData = {}) => {
    get().convertNodes([nodeId], newType, extraData);
  },

  convertNodes: (nodeIds, newType, extraData = {}) => {
    const targetIds = new Set(nodeIds);
    if (!targetIds.size) return;
    const { nodes, edges } = get();
    const convertedIds = nodes
      .filter((node) => targetIds.has(node.id))
      .map((node) => node.id);
    if (!convertedIds.length) return;
    const hierarchy = buildHierarchy(nodes, edges);
    get().pushHistory();

    set({
      nodes: nodes.map((node) => {
        if (!targetIds.has(node.id)) return node;
        const newData = { ...node.data, ...extraData };
        if (newType === "shape" && !newData.shapeType) newData.shapeType = "rounded";
        if (newType === "mindmap" && !newData.color) newData.color = "#818cf8";
        if (newType === "sticky" && !newData.color) newData.color = "yellow";

        const matrixMode = findLayoutRoot(node.id, nodes, hierarchy).mode === "matrix";
        const matrixBase = matrixMode ? getMatrixBaseSize(node) : null;
        const current = matrixBase ?? getNodeDimensions(node);
        const shapeType = newType === "shape"
          ? (newData.shapeType as string) ?? "rounded"
          : newType === "text"
            ? textFrameShapeType(normalizeTextFrameStyle(newData.textFrameStyle))
            : "rectangle";
        const content = measuredOrEstimatedContent(newData as Record<string, unknown>);
        const fittedSize = fitShapeToContent(shapeType, content, {
          nodeType: newType,
          currentSize: current,
          growOnly: false,
          borderWidth: typeof newData.borderWidth === "number" ? newData.borderWidth : 2,
          minWidth: newType === "sticky" ? 180 : MIN_AUTO_NODE_WIDTH,
          minHeight: newType === "sticky" ? 90 : newType === "shape" ? 70 : MIN_AUTO_NODE_HEIGHT,
          maxContentWidth: newType === "text" ? MAX_AUTO_TEXT_WIDTH : MAX_AUTO_CARD_WIDTH,
          maxWidth: MAX_AUTOFIT_NODE_WIDTH,
          maxHeight: MAX_AUTOFIT_NODE_HEIGHT,
          cornerRadius: typeof newData.borderRadius === "number"
            ? newData.borderRadius
            : effectiveCornerRadius(newData.cornerRadiusPercent, current, 20),
          textPadding: typeof newData.textPadding === "number"
            ? newData.textPadding
            : undefined,
        });

        const convertedData = {
          ...newData,
          autoSizeMode: resolveAutoSizeMode(newData as Record<string, unknown>),
          userSize: fittedSize,
        };
        const oldRect = getNodeRect(node);
        const topLeft = resizeAroundAnchor(oldRect, fittedSize, "center");
        const convertedNode = resetNodeDimensions({
          ...node,
          type: newType,
          data: convertedData,
          position: matrixMode
            ? node.position
            : nodePositionFromTopLeft(node, topLeft, fittedSize),
        }, fittedSize.width, fittedSize.height);
        return matrixMode ? { ...convertedNode, style: node.style } : convertedNode;
      }),
      saveStatus: "unsaved",
    });
    requestNodeInternalsRefresh(convertedIds);
    for (const nodeId of convertedIds) {
      get().scheduleListReflow(nodeId);
      get().scheduleMatrixReflow(nodeId);
      get().scheduleStructuredReflow(nodeId);
    }
  },

  scheduleListReflow: (nodeId) => {
    pendingListReflowNodeIds.add(nodeId);
    if (listReflowTimer) clearTimeout(listReflowTimer);
    listReflowTimer = setTimeout(() => {
      listReflowTimer = null;
      const requestedNodeIds = [...pendingListReflowNodeIds];
      pendingListReflowNodeIds.clear();
      const state = get();
      // Text edits ask both layout queues to run. Most boards have no List,
      // so avoid rebuilding their hierarchy just to discover there is no work.
      if (!state.nodes.some((node) => node.data.layoutMode === "list")) return;
      const layoutNodes = state.nodes.filter((node) => !isAutoMatrixFrame(node) && !isAutoSunburstNode(node));
      const hierarchy = buildHierarchy(layoutNodes, state.edges);
      const byId = new Map(layoutNodes.map((node) => [node.id, node]));
      const rootIds = new Set<string>();

      for (const requestedNodeId of requestedNodeIds) {
        if (!byId.has(requestedNodeId)) continue;
        const root = findLayoutRoot(requestedNodeId, layoutNodes, hierarchy);
        if (root.mode === "list") rootIds.add(root.id);
      }
      if (!rootIds.size) return;

      let changed = false;
      let nextNodes = state.nodes;
      let nextEdges = state.edges;
      for (const rootId of rootIds) {
        const styled = applyLayoutPalette(
          nextNodes,
          nextEdges,
          hierarchy,
          rootId,
          "list",
          layoutSchemeValue(nextNodes, rootId)
        );
        nextNodes = styled.nodes;
        nextEdges = styled.edges;
        const sizedNodes = applyGeneratedLayoutPresentation(nextNodes, hierarchy, rootId, "list");
        if (sizedNodes.some((node, index) => node !== nextNodes[index])) changed = true;
        nextNodes = sizedNodes;
        const currentById = new Map(nextNodes
          .filter((node) => !isAutoMatrixFrame(node) && !isAutoSunburstNode(node))
          .map((node) => [node.id, node]));
        let placements = computeListLayout(rootId, hierarchy, currentById, {
          preserveManualOverrides: true,
        });
        const foldSizedNodes = applyListFoldRootPresentation(
          nextNodes,
          hierarchy,
          rootId,
          placements
        );
        if (foldSizedNodes.some((node, index) => node !== nextNodes[index])) {
          changed = true;
          nextNodes = foldSizedNodes;
          placements = computeListLayout(
            rootId,
            hierarchy,
            new Map(nextNodes
              .filter((node) => !isAutoMatrixFrame(node) && !isAutoSunburstNode(node))
              .map((node) => [node.id, node])),
            { preserveManualOverrides: true }
          );
        }
        nextNodes = nextNodes.map((node) => {
          const placement = placements[node.id];
          if (!placement) return node;
          if (
            Math.abs(node.position.x - placement.x) < 0.75
            && Math.abs(node.position.y - placement.y) < 0.75
          ) return node;
          changed = true;
          return { ...node, position: { x: placement.x, y: placement.y } };
        });
      }
      if (changed || rootIds.size) {
        set({
          nodes: spaceAfterGrowth(state, preserveAttachedExternalNoteOffsets(state.nodes, nextNodes), rootIds),
          edges: nextEdges,
          saveStatus: "unsaved",
        });
      }
    }, 96);
  },

  scheduleMatrixReflow: (nodeId) => {
    pendingMatrixReflowNodeIds.add(nodeId);
    if (matrixReflowTimer) clearTimeout(matrixReflowTimer);
    matrixReflowTimer = setTimeout(() => {
      matrixReflowTimer = null;
      const pendingNodeIds = [...pendingMatrixReflowNodeIds];
      pendingMatrixReflowNodeIds.clear();
      const state = get();
      // Persisted Matrix ownership can survive without an explicit root mode.
      // Retain that compatibility while skipping unrelated boards entirely.
      if (!state.nodes.some((node) => node.data.layoutMode === "matrix"
        || typeof node.data.matrixRootId === "string")) return;
      const boardId = state.board?.id;
      const requestedNodeIds = pendingNodeIds.filter((requestedNodeId) => !textEditingSessions.defer(
        JSON.stringify(["matrix-input", boardId, requestedNodeId]),
        [requestedNodeId],
        () => {
          if (get().board?.id === boardId) get().scheduleMatrixReflow(requestedNodeId);
        }
      ));
      // The common typing path needs no hierarchy or subtree scan until blur.
      // Ancestor requests still use the root-wide editing guard below.
      if (!requestedNodeIds.length) return;
      const layoutNodes = state.nodes.filter((node) =>
        !isAutoMatrixFrame(node)
        && !isAutoSunburstNode(node)
        && node.type !== "relationshipDiagram"
      );
      const hierarchy = buildHierarchy(layoutNodes, state.edges);
      const byId = new Map(layoutNodes.map((node) => [node.id, node]));
      const rootIds = new Set<string>();

      for (const requestedNodeId of requestedNodeIds) {
        const node = byId.get(requestedNodeId);
        if (!node) continue;
        const data = (node.data ?? {}) as Record<string, unknown>;
        const storedRootId = typeof data.matrixRootId === "string" ? data.matrixRootId : null;
        const root = storedRootId && byId.has(storedRootId)
          ? { id: storedRootId, mode: "matrix" as LayoutMode }
          : findLayoutRoot(requestedNodeId, layoutNodes, hierarchy);
        if (root.mode === "matrix") rootIds.add(root.id);
      }
      if (!rootIds.size) return;

      let nextNodes = state.nodes;
      let nextEdges = state.edges;
      let siblingSpacingChanged = false;
      for (const rootId of rootIds) {
        if (textEditingSessions.defer(
          rootId,
          getSubtree(rootId, hierarchy),
          () => get().scheduleMatrixReflow(rootId)
        )) continue;
        const previouslyOwnedNodeIds = new Set(nextNodes
          .filter((node) => {
            const data = (node.data ?? {}) as Record<string, unknown>;
            return node.id === rootId || data.matrixRootId === rootId;
          })
          .map((node) => node.id));
        const currentLayoutNodes = nextNodes.filter((node) =>
          !isAutoMatrixFrame(node)
          && !isAutoSunburstNode(node)
          && node.type !== "relationshipDiagram"
        );
        const currentHierarchy = buildHierarchy(currentLayoutNodes, nextEdges);
        const currentById = new Map(currentLayoutNodes.map((node) => [node.id, node]));
        if (!currentById.has(rootId)) continue;
        const result = computeMatrixLayout(rootId, currentHierarchy, currentById);
        const scopeIds = new Set(getSubtree(rootId, currentHierarchy));
        nextNodes = applyMatrixResultToNodes(nextNodes, result, currentHierarchy, scopeIds);
        const styled = applyLayoutPalette(
          nextNodes,
          nextEdges,
          currentHierarchy,
          rootId,
          "matrix",
          layoutSchemeValue(nextNodes, rootId)
        );
        nextNodes = styled.nodes;
        nextEdges = styled.edges;
        nextNodes = withMatrixFrame(nextNodes, scopeIds, matrixFrameKey(rootId), true);
        const packedNodes = packSiblingsAfterNestedMatrix(nextNodes, currentHierarchy, rootId);
        if (packedNodes !== nextNodes) siblingSpacingChanged = true;
        nextNodes = packedNodes;
        nextEdges = nextEdges.map((edge) => {
          const data = (edge.data ?? {}) as Record<string, unknown>;
          const ownedByRoot = data.hiddenInMatrixFor === rootId
            || (data.hiddenInMatrix === true
              && (previouslyOwnedNodeIds.has(edge.source) || previouslyOwnedNodeIds.has(edge.target)));
          const hiddenInMatrix = isMatrixHierarchyEdge(edge, currentHierarchy, scopeIds);
          if (!ownedByRoot && !hiddenInMatrix) return edge;

          const baseHidden = !!edge.hidden
            && data.hiddenInMatrix !== true
            && data.hiddenInSunburst !== true;
          const hidden = baseHidden || hiddenInMatrix || data.hiddenInSunburst === true;
          const hiddenInMatrixFor = hiddenInMatrix ? rootId : undefined;
          if (
            edge.hidden === hidden
            && data.hiddenInMatrix === hiddenInMatrix
            && data.hiddenInMatrixFor === hiddenInMatrixFor
          ) return edge;
          return {
            ...edge,
            hidden,
            data: {
              ...data,
              hiddenInMatrix,
              hiddenInMatrixFor,
            },
          };
        });
      }

      const geometryChanged = [...rootIds].some((rootId) => matrixGeometryChanged(state.nodes, nextNodes, rootId));
      const edgesChanged = nextEdges.some((edge, index) => edge !== state.edges[index]);
      if (geometryChanged || edgesChanged || siblingSpacingChanged) {
        set({
          nodes: spaceAfterGrowth(state, preserveAttachedExternalNoteOffsets(state.nodes, nextNodes), rootIds),
          edges: nextEdges,
          saveStatus: "unsaved",
        });
      }
    }, 140);
  },

  scheduleStructuredReflow: (nodeId, forceAutomatic = false) => {
    pendingStructuredReflowNodeIds.add(nodeId);
    if (forceAutomatic) pendingForcedStructuredReflowNodeIds.add(nodeId);
    if (structuredReflowTimer) clearTimeout(structuredReflowTimer);
    structuredReflowTimer = setTimeout(() => {
      structuredReflowTimer = null;
      const requestedNodeIds = [...pendingStructuredReflowNodeIds];
      const forcedNodeIds = new Set(pendingForcedStructuredReflowNodeIds);
      pendingStructuredReflowNodeIds.clear();
      pendingForcedStructuredReflowNodeIds.clear();
      const state = get();
      const layoutNodes = state.nodes.filter((node) =>
        !isAutoMatrixFrame(node)
        && !isAutoSunburstNode(node)
        && node.type !== "relationshipDiagram"
      );
      const hierarchy = buildHierarchy(layoutNodes, state.edges);
      const byId = new Map(layoutNodes.map((node) => [node.id, node]));
      const roots = new Map<string, LayoutMode>();
      const forcedRootIds = new Set<string>();
      const supportedModes = new Set<LayoutMode>([
        "fromParentFreeForm",
        "mindMap",
        "horizontal",
        "vertical",
        "topDown",
        "linear",
      ]);
      for (const requestedNodeId of requestedNodeIds) {
        if (!byId.has(requestedNodeId)) continue;
        const root = findLayoutRoot(requestedNodeId, layoutNodes, hierarchy, supportedModes);
        if (root.mode && supportedModes.has(root.mode)) {
          roots.set(root.id, root.mode);
          if (forcedNodeIds.has(requestedNodeId)) forcedRootIds.add(root.id);
        }
      }
      if (!roots.size) return;

      let changed = false;
      let nodes = state.nodes;
      let nextEdges = state.edges;
      for (const [rootId, mode] of roots) {
        const forceRootLayout = forcedRootIds.has(rootId);
        if (mode === "mindMap") {
          const stabilizedNodes = persistMindMapRootSides(nodes, rootId, hierarchy);
          if (stabilizedNodes !== nodes) changed = true;
          nodes = stabilizedNodes;
        }
        const styled = applyLayoutPalette(
          nodes,
          nextEdges,
          hierarchy,
          rootId,
          mode,
          layoutSchemeValue(nodes, rootId)
        );
        nodes = styled.nodes;
        nextEdges = styled.edges;
        const sizedNodes = applyGeneratedLayoutPresentation(nodes, hierarchy, rootId, mode);
        if (sizedNodes.some((node, index) => node !== nodes[index])) changed = true;
        nodes = sizedNodes;
        const currentLayoutNodes = nodes.filter((node) =>
          !isAutoMatrixFrame(node)
          && !isAutoSunburstNode(node)
          && node.type !== "relationshipDiagram"
        );
        const placements = computeLayout(currentLayoutNodes, nextEdges, mode, { rootId });
        nodes = nodes.map((node) => {
          const placement = placements[node.id];
          if (!placement) return node;
          const nextNode = applyStructuredReflowPlacement(node, placement, forceRootLayout);
          if (nextNode !== node) changed = true;
          return nextNode;
        });
        const reroutedEdges = rerouteStructuredHierarchyEdges(
          nodes,
          nextEdges,
          rootId,
          mode
        );
        if (reroutedEdges !== nextEdges) changed = true;
        nextEdges = reroutedEdges;
      }
      if (changed || roots.size) {
        set({
          nodes: spaceAfterGrowth(state, preserveAttachedExternalNoteOffsets(state.nodes, nodes), new Set(roots.keys())),
          edges: nextEdges,
          saveStatus: "unsaved",
        });
      }
    }, 96);
  },

  markListManualOverride: (nodeIds, value) => {
    if (!nodeIds.length) return;
    const { nodes, edges } = get();
    const hierarchy = buildHierarchy(nodes, edges);
    const eligible = new Set(nodeIds.filter((nodeId) => {
      if (!value) return true;
      return findLayoutRoot(nodeId, nodes, hierarchy).mode === "list";
    }));
    if (!eligible.size) return;
    set({
      nodes: nodes.map((node) => {
        if (!eligible.has(node.id)) return node;
        const data = (node.data ?? {}) as Record<string, unknown>;
        if (value) return data.listManualOverride === true
          ? node
          : { ...node, data: { ...data, listManualOverride: true } };
        if (!("listManualOverride" in data)) return node;
        const { listManualOverride: _listManualOverride, ...rest } = data;
        void _listManualOverride;
        return { ...node, data: rest };
      }),
    });
  },

  markTreeManualOverride: (nodeIds, value) => {
    if (!nodeIds.length) return;
    const { nodes, edges } = get();
    const hierarchy = buildHierarchy(nodes, edges);
    const eligible = new Set(nodeIds.filter((nodeId) => {
      if (!value) return true;
      const mode = findLayoutRoot(nodeId, nodes, hierarchy).mode;
      return mode === "horizontal" || mode === "vertical" || mode === "topDown";
    }));
    if (!eligible.size) return;
    set({
      nodes: nodes.map((node) => {
        if (!eligible.has(node.id)) return node;
        const data = (node.data ?? {}) as Record<string, unknown>;
        if (value) return data.treeManualOverride === true
          ? node
          : { ...node, data: { ...data, treeManualOverride: true } };
        if (!("treeManualOverride" in data)) return node;
        const { treeManualOverride: _treeManualOverride, ...rest } = data;
        void _treeManualOverride;
        return { ...node, data: rest };
      }),
    });
  },

  applyLayout: (mode, rootIdOverride, options) => {
    const { nodes, selectedNodeIds } = get();
    let { edges } = get();
    if (!nodes.length) return;
    cancelPendingLayoutReflows();

    const rawLayoutNodes = nodes.filter((n) =>
      !isAutoMatrixFrame(n) &&
      !isAutoSunburstNode(n) &&
      n.type !== "relationshipDiagram"
    );
    const selectedRootId = rootIdOverride ?? (selectedNodeIds.length === 1 ? selectedNodeIds[0] : undefined);
    const rootId = selectedRootId && rawLayoutNodes.some((n) => n.id === selectedRootId) ? selectedRootId : undefined;
    if (!rootId) return;
    const rawHierarchy = buildHierarchy(rawLayoutNodes, edges);
    const selectedScopeIds = new Set(getSubtree(rootId, rawHierarchy));
    const sourceLayoutMode = findLayoutRoot(rootId, rawLayoutNodes, rawHierarchy).mode;
    const convertingLayout = sourceLayoutMode !== mode;
    const visibleLayoutNodes = mode === "radial"
      ? rawLayoutNodes
      : rawLayoutNodes.map((node) => selectedScopeIds.has(node.id) ? restoreSunburstPresentation(node) : node);
    const restoredLayoutNodes = visibleLayoutNodes.map((node) => selectedScopeIds.has(node.id)
      ? restoreGeneratedLayoutPresentation(node)
      : node);
    const presentationRestoredNodes = mode === "matrix"
      ? restoredLayoutNodes
      : restoredLayoutNodes.map((node) => selectedScopeIds.has(node.id) ? restoreMatrixPresentation(node) : node);
    let layoutNodes = convertingLayout
      ? presentationRestoredNodes.map((node) => selectedScopeIds.has(node.id)
        ? {
            ...node,
            data: applyLayoutConversionShapeDefault(
              clearLayoutNodeGeometry((node.data ?? {}) as Record<string, unknown>),
              node.type,
              mode
            ),
          }
        : node)
      : presentationRestoredNodes;
    const convertedTableIds = mode === "matrix"
      ? layoutNodes.filter(node => selectedScopeIds.has(node.id) && node.type === "table").map(node => node.id)
      : [];
    if (convertedTableIds.length) {
      const expanded = expandTablesForMatrix(layoutNodes, edges, selectedScopeIds, generateId);
      layoutNodes = expanded.nodes;
      edges = expanded.edges;
    }
    const sunburstEnabled = mode === "radial" && !!rootId;
    const sunburstKey = sunburstFrameKey(rootId);

    const hierarchy = buildHierarchy(layoutNodes, edges);
    const scopeIds = new Set(getSubtree(rootId, hierarchy));
    const hierarchyEdges = restoreImportedCardHierarchyEdges(
      layoutNodes,
      edges,
      scopeIds
    );
    const layoutEdges = convertingLayout
      ? hierarchyEdges.map((edge) => scopeIds.has(edge.source) && scopeIds.has(edge.target)
        ? { ...edge, data: clearLayoutEdgeRouting((edge.data ?? {}) as Record<string, unknown>) }
        : edge)
      : hierarchyEdges;
    const paletteSeed = applyLayoutPalette(
      layoutNodes,
      layoutEdges,
      hierarchy,
      rootId,
      mode,
      layoutSchemeValue(layoutNodes, rootId)
    );
    let preparedLayoutNodes = applyGeneratedLayoutPresentation(
      paletteSeed.nodes,
      hierarchy,
      rootId,
      mode
    );
    let byId = new Map(preparedLayoutNodes.map((n) => [n.id, n]));
    const matrixResult = mode === "matrix"
      ? computeMatrixLayout(rootId, hierarchy, byId)
      : null;
    let positions = matrixResult?.placements
      ?? (sunburstEnabled ? {} : computeLayout(preparedLayoutNodes, layoutEdges, mode, { rootId }));
    if (mode === "list") {
      const foldSizedNodes = applyListFoldRootPresentation(
        preparedLayoutNodes,
        hierarchy,
        rootId,
        positions
      );
      if (foldSizedNodes.some((node, index) => node !== preparedLayoutNodes[index])) {
        preparedLayoutNodes = foldSizedNodes;
        byId = new Map(preparedLayoutNodes.map((node) => [node.id, node]));
        positions = computeLayout(preparedLayoutNodes, layoutEdges, mode, { rootId });
      }
    }
    const sideStableLayoutNodes = mode === "mindMap"
      ? persistMindMapRootSides(preparedLayoutNodes, rootId, hierarchy, { placements: positions })
      : preparedLayoutNodes;

    if (options?.recordHistory !== false) get().pushHistory();

    // Reroute parent→child edges within scope, using post-layout geometry.
    const newEdges = layoutEdges.map((e) => {
      const originalData = (e.data ?? {}) as Record<string, unknown>;
      let edge = e;
      if (originalData.hiddenInSunburst && (!sunburstEnabled || originalData.hiddenInSunburstFor !== sunburstKey)) {
        const { hiddenInSunburst: _hiddenInSunburst, hiddenInSunburstFor: _hiddenInSunburstFor, ...restData } = originalData;
        void _hiddenInSunburst;
        void _hiddenInSunburstFor;
        edge = {
          ...e,
          hidden: e.hidden && !originalData.hiddenInSunburst && !originalData.hiddenInMatrix,
          data: restData,
        };
      }

      const touchesScope = scopeIds.has(e.source) || scopeIds.has(e.target);
      const insideScope = scopeIds.has(e.source) && scopeIds.has(e.target);
      if (!touchesScope) return edge;
      const edgeData = (edge.data ?? {}) as Record<string, unknown>;
      const baseHidden = !!edge.hidden && edgeData.hiddenInMatrix !== true && edgeData.hiddenInSunburst !== true;
      if (!insideScope) {
        const boundaryMode = scopeIds.has(edge.source)
          ? mode
          : findLayoutRoot(edge.source, preparedLayoutNodes, hierarchy).mode
            ?? edgeData.layoutMode as LayoutMode | undefined;
        return {
          ...edge,
          hidden: baseHidden,
          data: {
            ...edgeData,
            hiddenInMatrix: false,
            hiddenInMatrixFor: undefined,
            hiddenInSunburst: false,
            hiddenInSunburstFor: undefined,
            ...(boundaryMode ? { layoutMode: boundaryMode } : {}),
          },
        };
      }
      const parent = byId.get(edge.source);
      const child = byId.get(edge.target);
      if (!parent || !child) return edge;
      const pParent = positions[edge.source] ? { ...parent, position: positions[edge.source] } : parent;
      const pChild = positions[edge.target] ? { ...child, position: positions[edge.target] } : child;
      const route = routeForMode(mode, pParent, pChild);
      const anchored = edgeHasConnectorAnchor(edge);
      const hierarchyEdge = hierarchy.get(edge.target)?.parentId === edge.source;
      const hiddenInMatrix = mode === "matrix" && isMatrixHierarchyEdge(edge, hierarchy, scopeIds);
      const hiddenInSunburst = !!sunburstEnabled && hierarchyEdge;
      const curveStyle = edgeData.curveStyle ?? route.curveStyle;
      return rebindConnectorAnchorHandles({
        ...edge,
        ...(hierarchyEdge ? { type: "branch", reconnectable: false } : {}),
        hidden: baseHidden || hiddenInMatrix || hiddenInSunburst,
        sourceHandle: anchored ? edge.sourceHandle : route.sourceHandle,
        targetHandle: anchored ? edge.targetHandle : route.targetHandle,
        markerEnd: edge.markerEnd ?? { type: MarkerType.ArrowClosed, color: "#6366f1" },
        data: {
          ...(edge.data ?? {}),
          edgeType: "branch",
          curveStyle,
          hiddenInMatrix,
          hiddenInMatrixFor: hiddenInMatrix ? rootId : undefined,
          hiddenInSunburst,
          hiddenInSunburstFor: hiddenInSunburst ? sunburstKey : undefined,
          layoutMode: mode,
          ...(anchored ? { manualRoute: true, preserveHandles: true } : {}),
        },
      });
    });

    const laidOutNodes = matrixResult
      ? applyMatrixResultToNodes(sideStableLayoutNodes, matrixResult, hierarchy, scopeIds)
      : sideStableLayoutNodes.map((node) => {
          if (!scopeIds.has(node.id)) return node;
          const placement = positions[node.id];
          const h = hierarchy.get(node.id);
          let data: Record<string, unknown> = {
            ...clearMatrixPresentationData((node.data ?? {}) as Record<string, unknown>),
            parentId: h?.parentId ?? null,
            childOrder: h?.childIds ?? [],
          };
          if (node.id === rootId) {
            data.layoutMode = mode;
            if (mode === "radial") {
              data.layoutTextColorVersion = LAYOUT_TEXT_COLOR_VERSION;
            }
          } else if (mode === "list" && data.layoutMode !== undefined) {
            const { layoutMode: _layoutMode, ...rest } = data;
            void _layoutMode;
            data = rest;
          }
          if (mode === "list" && data.listManualOverride !== undefined) {
            const { listManualOverride: _listManualOverride, ...rest } = data;
            void _listManualOverride;
            data = rest;
          }
          if (data.treeManualOverride !== undefined) {
            const { treeManualOverride: _treeManualOverride, ...rest } = data;
            void _treeManualOverride;
            data = rest;
          }
          const style = placement?.width || placement?.height
            ? { ...(node.style ?? {}), width: placement.width, height: placement.height }
            : node.style;
          return {
            ...node,
            ...(placement ? { position: { x: placement.x, y: placement.y } } : {}),
            style,
            data,
          };
        });
    const paletteResult = applyLayoutPalette(
      laidOutNodes,
      newEdges,
      hierarchy,
      rootId,
      mode,
      layoutSchemeValue(preparedLayoutNodes, rootId)
    );
    const existingMatrixFrames = nodes.filter(isAutoMatrixFrame);
    const frameKey = matrixFrameKey(rootId);
    const framedNodes = withMatrixFrame(
      [...paletteResult.nodes, ...existingMatrixFrames],
      scopeIds,
      frameKey,
      mode === "matrix"
    );
    const newNodes = withSunburstNode(
      framedNodes,
      hierarchy,
      scopeIds,
      sunburstKey,
      rootId,
      sunburstEnabled
    );

    // Reflowing an existing table must not move the user back to its root.
    const matrixSelection = convertingLayout
      ? [rootId]
      : selectedNodeIds.filter((id) => newNodes.some((node) => node.id === id && !node.hidden));
    const selectedNodes = mode === "matrix"
      ? newNodes.map((node) => ({ ...node, selected: matrixSelection.includes(node.id) }))
      : newNodes;
    const spacedNodes = mode === "matrix"
      ? packSiblingsAfterNestedMatrix(selectedNodes, hierarchy, rootId)
      : selectedNodes;
    set({
      nodes: preserveAttachedExternalNoteOffsets(nodes, spacedNodes),
      edges: mode === "matrix"
        ? paletteResult.edges.map((edge) => edge.selected ? { ...edge, selected: false } : edge)
        : paletteResult.edges,
      ...(mode === "matrix" ? { selectedNodeIds: matrixSelection, selectedEdgeIds: [] } : {}),
      saveStatus: "unsaved",
    });
    if (convertedTableIds.length) {
      useUIStore.setState({ tableTextCell: null, selectedTableCell: null, wholeTableNodeId: null,
        fillingTableColumn: null, activeTextSelection: null });
    }
  },

  applyLayoutColorScheme: (rootId, scheme, resetOverrides = false) => {
    const { nodes, edges } = get();
    const hierarchyNodes = nodes.filter((node) =>
      !isAutoMatrixFrame(node)
      && !isAutoSunburstNode(node)
      && node.type !== "relationshipDiagram"
    );
    const hierarchy = buildHierarchy(hierarchyNodes, edges);
    const styled = applyScopedLayoutPalette(nodes, edges, hierarchy, rootId, { layoutColorScheme: scheme }, { resetOverrides });
    if (!styled) return;
    get().pushHistory();
    const scopeIds = new Set(getSubtree(styled.rootId, hierarchy));
    const nextNodes = styled.mode === "matrix"
      ? withMatrixFrame(styled.nodes, scopeIds, matrixFrameKey(styled.rootId), true)
      : styled.nodes;
    set({ nodes: nextNodes, edges: styled.edges, saveStatus: "unsaved" });
  },

  applyLayoutStartColor: (rootId, color) => {
    const normalizedColor = typeof color === "string" && color.trim()
      ? color.trim()
      : undefined;
    get().applyLayoutPalettePatch(rootId, { layoutStartColor: normalizedColor });
  },

  applyLayoutColorPattern: (rootId, pattern) => {
    get().applyLayoutPalettePatch(rootId, { layoutColorPattern: pattern });
  },

  applyLayoutEndColor: (rootId, color) => {
    const normalizedColor = typeof color === "string" && color.trim()
      ? color.trim()
      : undefined;
    get().applyLayoutPalettePatch(rootId, { layoutEndColor: normalizedColor });
  },

  applyLayoutPalettePatch: (rootId, patch) => {
    const { nodes, edges } = get();
    const hierarchyNodes = nodes.filter((node) =>
      !isAutoMatrixFrame(node)
      && !isAutoSunburstNode(node)
      && node.type !== "relationshipDiagram"
    );
    const resetBorderOverrides = "layoutBorderTreatment" in patch
      || "layoutBorderStyle" in patch
      || "layoutBorderWidth" in patch;
    const resetTextOverrides = "layoutTextTreatment" in patch;
    const hierarchy = buildHierarchy(hierarchyNodes, edges);
    const styled = applyScopedLayoutPalette(nodes, edges, hierarchy, rootId, {
      ...patch,
      ...("layoutColorPattern" in patch ? { matrixRowColorPattern: undefined } : {}),
      ...("layoutEndColor" in patch ? { matrixRowEndColor: undefined } : {}),
    }, { resetBorderOverrides, resetTextOverrides });
    if (!styled) return;
    get().pushHistory();
    const scopeIds = new Set(getSubtree(styled.rootId, hierarchy));
    const nextNodes = styled.mode === "matrix"
      ? withMatrixFrame(styled.nodes, scopeIds, matrixFrameKey(styled.rootId), true)
      : styled.nodes;
    set({ nodes: nextNodes, edges: styled.edges, saveStatus: "unsaved" });
  },

  updateBoardTitle: (title) =>
    set((state) => ({
      board: state.board ? { ...state.board, title } : null,
      saveStatus: "unsaved",
    })),

  performSearch: (query) => {
    const { nodes, edges } = get();
    if (!query.trim()) {
      set({ searchResults: [], searchQuery: query });
      return;
    }
    const results: string[] = [];
    for (const node of nodes) {
      const text = boardSearchText(node.data as Record<string, unknown>);
      if (boardSearchMatches(text, query)) {
        results.push(node.id);
      }
    }
    for (const edge of edges) {
      const label = String((edge.data as { label?: string })?.label ?? edge.label ?? "");
      if (boardSearchMatches(label, query)) {
        results.push(edge.id);
      }
    }
    set({ searchResults: results, searchQuery: query });
  },
}));
