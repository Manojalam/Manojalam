"use client";

import { create } from "zustand";
import { LOCAL_STORAGE_KEYS } from "@/lib/config";
import type {
  ActiveTextSelection,
  AppSettings,
  CanvasTool,
  InlineTextFormatSnapshot,
  RelationshipSelectionSession,
  ShapeType,
} from "@/lib/types";
import { DEFAULT_APP_SETTINGS } from "@/lib/types";
import { normalizeAppSettings } from "@/lib/app-settings";
import type { ShapeFormatSnapshot } from "@/lib/canvas/shape-format";
import type { CopiedTableCell } from "@/lib/canvas/table-cell-clipboard";
import type { ExportFormat } from "@/lib/export/types";
import type { PresentationOrder } from "@/lib/canvas/presentation";

export type ShapeVariant = ShapeType;

export interface RelationshipDiagramRequest {
  mode: "create" | "edit";
  chartRootNodeId?: string;
  sourceNodeIds?: string[];
  diagramNodeId?: string;
}

export interface RelationshipDiagramItemSelection {
  diagramNodeId: string;
  itemId: string;
}

export interface BoardExportRequest {
  filename?: string;
  scope?: "board" | "selection" | "subtree" | "frame" | "node";
  nodeIds?: string[];
  frameId?: string;
  format?: ExportFormat;
  title?: string;
}

interface UIState {
  wholeTableNodeId: string | null;
  copiedTableCell: CopiedTableCell | null;
  tableTextCell: { nodeId: string; rowId: string; columnId: string } | null;
  selectedObjectField: { nodeId: string; field: string } | null;
  templateTextTarget: { nodeId: string; sectionId: string; repeatId: string; fieldId: string; columnId?: string; rowId?: string } | null;
  propertiesTab: "style" | "text" | "sutra" | "shape" | "layout" | "data" | "template" | "specific";
  objectToolsHost: { nodeId: string; element: HTMLDivElement } | null;
  boardPanel: "selection" | "templates" | "board" | null;
  setBoardPanel: (panel: "selection" | "templates" | "board" | null) => void;
  activeTool: CanvasTool;
  setActiveTool: (tool: CanvasTool) => void;
  touchSelectionMode: boolean;
  setTouchSelectionMode: (active: boolean) => void;
  canvasDragging: boolean;
  setCanvasDragging: (active: boolean) => void;
  connectorReconnectActive: boolean;
  setConnectorReconnectActive: (active: boolean) => void;
  /** One-shot override: move this node without its descendants or attached notes. */
  moveOnlyNodeId: string | null;
  setMoveOnlyNodeId: (nodeId: string | null) => void;
  connectorClickPoint: { edgeId: string; x: number; y: number } | null;
  setConnectorClickPoint: (point: { edgeId: string; x: number; y: number } | null) => void;
  relationshipSelection: RelationshipSelectionSession | null;
  startRelationshipSelection: (session: RelationshipSelectionSession) => void;
  toggleRelationshipTarget: (nodeId: string) => void;
  clearRelationshipTargets: () => void;
  cancelRelationshipSelection: () => void;
  relationshipDiagramRequest: RelationshipDiagramRequest | null;
  openRelationshipDiagram: (request: RelationshipDiagramRequest) => void;
  closeRelationshipDiagram: () => void;
  relationshipDiagramItemSelection: RelationshipDiagramItemSelection | null;
  setRelationshipDiagramItemSelection: (selection: RelationshipDiagramItemSelection | null) => void;
  selectedTableCell: { nodeId: string; columnId: string; rowId: string } | null;
  selectedTableCells: { nodeId: string; columnId: string; rowId: string }[];
  fillingTableColumn: { nodeId: string; columnId: string; rowId?: string } | null;
  pinnedCardNodeId: string | null;
  fillingCardNodeId: string | null;
  setFillingCardNodeId: (id: string | null) => void;
  boardExportRequest: BoardExportRequest | null;
  openBoardExport: (request?: BoardExportRequest) => void;
  closeBoardExport: () => void;
  inlineTextToolbarHost: { nodeId: string; element: HTMLDivElement } | null;
  activeTextSelection: ActiveTextSelection | null;
  setActiveTextSelection: (selection: ActiveTextSelection | null) => void;
  inlineFormatPainter: InlineTextFormatSnapshot | null;
  setInlineFormatPainter: (format: InlineTextFormatSnapshot | null) => void;
  shapeFormatPainter: ShapeFormatSnapshot | null;
  setShapeFormatPainter: (format: ShapeFormatSnapshot | null) => void;
  shapeVariant: ShapeVariant;
  setShapeVariant: (v: ShapeVariant) => void;
  /** ID of the node currently in free-draw internal-fill mode, or null */
  drawingModeNodeId: string | null;
  setDrawingModeNodeId: (id: string | null) => void;
  /** Fill color chosen for the next drawn region */
  drawingRegionColor: string;
  setDrawingRegionColor: (color: string) => void;
  /** Opacity (0–1) for the next drawn/added region */
  drawingRegionOpacity: number;
  setDrawingRegionOpacity: (o: number) => void;
  theme: "light" | "dark" | "system";
  setTheme: (theme: "light" | "dark" | "system") => void;
  sanskritPanelOpen: boolean;
  setSanskritPanelOpen: (open: boolean) => void;
  layoutPanelOpen: boolean;
  setLayoutPanelOpen: (open: boolean) => void;
  layersPanelOpen: boolean;
  setLayersPanelOpen: (open: boolean) => void;
  searchPanelOpen: boolean;
  setSearchPanelOpen: (open: boolean) => void;
  commandPaletteOpen: boolean;
  setCommandPaletteOpen: (open: boolean) => void;
  aiPanelOpen: boolean;
  setAiPanelOpen: (open: boolean) => void;
  presentationMode: boolean;
  presentationStep: number;
  presentationOrder: PresentationOrder;
  startPresentation: () => void;
  stopPresentation: () => void;
  setPresentationStep: (step: number) => void;
  setPresentationOrder: (order: PresentationOrder) => void;
  appSettings: AppSettings;
  updateAppSettings: (partial: Partial<AppSettings>) => void;
  loadAppSettings: () => void;
}

function sameActiveTextSelection(
  current: ActiveTextSelection | null,
  next: ActiveTextSelection | null
): boolean {
  if (current === next) return true;
  if (!current || !next) return false;
  return current.nodeId === next.nodeId
    && current.editorId === next.editorId
    && current.hasSelection === next.hasSelection
    && current.bold === next.bold
    && current.italic === next.italic
    && current.underline === next.underline
    && current.strike === next.strike
    && current.superscript === next.superscript
    && current.subscript === next.subscript
    && current.lineSpacing === next.lineSpacing
    && current.paragraphIndent === next.paragraphIndent
    && current.firstLineIndent === next.firstLineIndent
    && current.tabSize === next.tabSize
    && current.textColorMixed === next.textColorMixed
    && current.fontSize === next.fontSize
    && current.fontFamily === next.fontFamily
    && current.textColor === next.textColor
    && current.highlightColor === next.highlightColor
    && current.textAlign === next.textAlign;
}

export const useUIStore = create<UIState>((set, get) => ({
  propertiesTab: "style",
  objectToolsHost: null,
  boardPanel: "selection",
  setBoardPanel: (boardPanel) => set({ boardPanel, ...(boardPanel === "templates" ? { propertiesTab: "template" as const } : {}), layoutPanelOpen: false, layersPanelOpen: false }),
  activeTool: "select",
  setActiveTool: (tool) => set({
    activeTool: tool,
    ...(tool !== "select" ? { touchSelectionMode: false } : {}),
  }),
  touchSelectionMode: false,
  setTouchSelectionMode: (active) => set({
    touchSelectionMode: active,
    activeTool: active ? "select" : get().activeTool,
  }),
  canvasDragging: false,
  setCanvasDragging: (active) => set({ canvasDragging: active }),
  connectorReconnectActive: false,
  setConnectorReconnectActive: (active) => set({ connectorReconnectActive: active }),
  moveOnlyNodeId: null,
  setMoveOnlyNodeId: (nodeId) => set({ moveOnlyNodeId: nodeId }),
  connectorClickPoint: null,
  setConnectorClickPoint: (point) => set({ connectorClickPoint: point }),
  relationshipSelection: null,
  startRelationshipSelection: (session) => set({
    activeTool: "select",
    touchSelectionMode: false,
    drawingModeNodeId: null,
    relationshipSelection: {
      ...session,
      draftTargetIds: Array.from(new Set(session.draftTargetIds)).filter(
        (nodeId) => nodeId !== session.sourceNodeId
      ),
    },
  }),
  toggleRelationshipTarget: (nodeId) => set((state) => {
    const session = state.relationshipSelection;
    if (!session || nodeId === session.sourceNodeId) return {};
    const selected = new Set(session.draftTargetIds);
    if (selected.has(nodeId)) selected.delete(nodeId);
    else selected.add(nodeId);
    return {
      relationshipSelection: {
        ...session,
        draftTargetIds: Array.from(selected),
      },
    };
  }),
  clearRelationshipTargets: () => set((state) => state.relationshipSelection
    ? { relationshipSelection: { ...state.relationshipSelection, draftTargetIds: [] } }
    : {}),
  cancelRelationshipSelection: () => set({ relationshipSelection: null }),
  relationshipDiagramRequest: null,
  openRelationshipDiagram: (request) => set({
    relationshipDiagramRequest: {
      ...request,
      sourceNodeIds: request.sourceNodeIds
        ? Array.from(new Set(request.sourceNodeIds))
        : undefined,
    },
  }),
  closeRelationshipDiagram: () => set({ relationshipDiagramRequest: null }),
  relationshipDiagramItemSelection: null,
  setRelationshipDiagramItemSelection: (selection) => set({
    relationshipDiagramItemSelection: selection,
  }),
  selectedTableCell: null,
  selectedTableCells: [],
  tableTextCell: null,
  selectedObjectField: null,
  wholeTableNodeId: null,
  copiedTableCell: null,
  fillingTableColumn: null,
  templateTextTarget: null,
  pinnedCardNodeId: null,
  fillingCardNodeId: null,
  setFillingCardNodeId: (id) => set({ fillingCardNodeId: id, pinnedCardNodeId: null }),
  boardExportRequest: null,
  openBoardExport: (request = {}) => set({
    boardExportRequest: {
      ...request,
      nodeIds: request.nodeIds
        ? Array.from(new Set(request.nodeIds))
        : undefined,
    },
  }),
  closeBoardExport: () => set({ boardExportRequest: null }),
  inlineTextToolbarHost: null,
  activeTextSelection: null,
  setActiveTextSelection: (selection) => set((state) =>
    sameActiveTextSelection(state.activeTextSelection, selection)
      ? state
      : { activeTextSelection: selection }
  ),
  inlineFormatPainter: null,
  setInlineFormatPainter: (format) => set({ inlineFormatPainter: format }),
  shapeFormatPainter: null,
  setShapeFormatPainter: (format) => set({ shapeFormatPainter: format }),
  shapeVariant: "rounded",
  setShapeVariant: (v) => set({ shapeVariant: v }),
  drawingModeNodeId: null,
  setDrawingModeNodeId: (id) => set({ drawingModeNodeId: id }),
  drawingRegionColor: "#ef4444",
  setDrawingRegionColor: (color) => set({ drawingRegionColor: color }),
  drawingRegionOpacity: 0.3,
  setDrawingRegionOpacity: (o) => set({ drawingRegionOpacity: o }),
  theme: "system",
  setTheme: (theme) => {
    set({ theme });
    const settings = { ...get().appSettings, theme };
    localStorage.setItem(LOCAL_STORAGE_KEYS.settings, JSON.stringify(settings));
    set({ appSettings: settings });
  },
  sanskritPanelOpen: false,
  setSanskritPanelOpen: (open) => set({ sanskritPanelOpen: open }),
  layoutPanelOpen: false,
  setLayoutPanelOpen: (open) => set({
    layoutPanelOpen: open,
    ...(open ? { layersPanelOpen: false } : {}),
  }),
  layersPanelOpen: false,
  setLayersPanelOpen: (open) => set({
    layersPanelOpen: open,
    ...(open ? { layoutPanelOpen: false } : {}),
  }),
  searchPanelOpen: false,
  setSearchPanelOpen: (open) => set({ searchPanelOpen: open }),
  commandPaletteOpen: false,
  setCommandPaletteOpen: (open) => set({ commandPaletteOpen: open }),
  aiPanelOpen: false,
  setAiPanelOpen: (open) => set({ aiPanelOpen: open }),
  presentationMode: false,
  presentationStep: 0,
  presentationOrder: "rows",
  startPresentation: () => set({
    presentationMode: true,
    presentationStep: 0,
    activeTool: "pan",
    touchSelectionMode: false,
    relationshipSelection: null,
    relationshipDiagramItemSelection: null,
    connectorClickPoint: null,
    drawingModeNodeId: null,
    layoutPanelOpen: false,
    layersPanelOpen: false,
    sanskritPanelOpen: false,
    searchPanelOpen: false,
    commandPaletteOpen: false,
    aiPanelOpen: false,
  }),
  stopPresentation: () => set({ presentationMode: false, presentationStep: 0 }),
  setPresentationStep: (step) => set({ presentationStep: Math.max(0, Math.floor(step)) }),
  setPresentationOrder: (presentationOrder) => set((state) =>
    state.presentationOrder === presentationOrder
      ? state
      : { presentationOrder, presentationStep: 0 }
  ),
  appSettings: { ...DEFAULT_APP_SETTINGS },
  updateAppSettings: (partial) => {
    const settings = normalizeAppSettings({ ...get().appSettings, ...partial });
    localStorage.setItem(LOCAL_STORAGE_KEYS.settings, JSON.stringify(settings));
    set({ appSettings: settings });
  },
  loadAppSettings: () => {
    try {
      const raw = localStorage.getItem(LOCAL_STORAGE_KEYS.settings);
      const settings = normalizeAppSettings(raw ? JSON.parse(raw) : undefined);
      set({ appSettings: settings, theme: settings.theme });
    } catch {
      set({
        appSettings: { ...DEFAULT_APP_SETTINGS },
        theme: DEFAULT_APP_SETTINGS.theme,
      });
    }
  },
}));

export const TOOL_SHORTCUTS: Record<string, CanvasTool> = {
  v: "select",
  h: "pan",
  m: "mindmap",
  s: "sticky",
  t: "text",
  c: "connector",
  r: "shape",
};

export const TOOL_LABELS: Record<CanvasTool, string> = {
  select: "Select",
  pan: "Hand / Pan",
  mindmap: "Mind-map Node",
  sticky: "Sticky Note",
  text: "Text Block",
  shape: "Shape",
  table: "Table",
  connector: "Connector",
  frame: "Frame",
  pen: "Pen (placeholder)",
  image: "Image (placeholder)",
  sanskrit: "Sanskrit Card",
  shloka: "Śloka Card",
  grammar: "Grammar Card",
};

export const TOOL_KEYS: Partial<Record<CanvasTool, string>> = {
  select: "V",
  pan: "H",
  mindmap: "M",
  sticky: "S",
  text: "T",
  connector: "C",
  shape: "R",
};
