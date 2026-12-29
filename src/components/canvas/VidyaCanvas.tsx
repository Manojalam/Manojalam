"use client";
import { rememberObjectStyle, withRememberedObjectStyle } from "@/lib/canvas/remembered-object-style";
import { boardNodeRect, resizeAlignmentGuides } from "@/lib/canvas/resize-alignment-guides";
import { useBoardAppearance } from "./useBoardAppearance";
import { clearBoardSearchHighlight, highlightBoardSearch, observeBoardSearch, type SearchFieldFilter } from "@/lib/canvas/search-highlight";
import { backupKey, writeBoardBackup, acknowledgeBoardBackup, saveErrorMessage, type BoardBackup } from "@/lib/storage/board-backup";
import { BoardBackupQueue } from "@/lib/storage/board-backup-queue";
import { pendingTemplateEdits } from "@/lib/canvas/text-editing-session";

import { imageNotePairs, reflowImageNoteRows } from "@/lib/canvas/image-note-pairs";
import { attachDroppedImage } from "@/lib/canvas/attach-dropped-image";
import { TEMPLATE_CLIPBOARD_MIME, copyTemplateContent, parseTemplateClipboard, pasteTemplateContent } from "@/lib/canvas/template-clipboard";

import { SelectedObjectDragSurfaces } from "./SelectedObjectDragSurfaces";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ReactFlow,
  Background,
  Panel,
  MiniMap,
  BackgroundVariant,
  useReactFlow,
  useStoreApi,
  useUpdateNodeInternals,
  useViewport,
  ReactFlowProvider,
  type Connection,
  type Node,
  type Edge,
  type Viewport,
  type OnNodesChange,
  type NodeChange,
  type OnEdgesChange,
  type SelectionDragHandler,
  type FinalConnectionState,
  type OnConnectStartParams,
  applyNodeChanges,
  applyEdgeChanges,
  ConnectionMode,
  MarkerType,
  SelectionMode,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { toast } from "sonner";
import { Focus, Minus, Plus } from "lucide-react";

import { nodeTypes } from "./nodes";
import { CanvasHandwriting } from "./CanvasHandwriting";
import { MatrixResizeHandles } from "./MatrixResizeHandles";
import { createTable, tablePlainText, type TableAddress } from "@/lib/canvas/table";
import { edgeTypes } from "./edges/VidyaEdge";
import { useCanvasStore } from "@/store/canvas-store";
import { useUIStore } from "@/store/ui-store";
import { generateId } from "@/lib/utils";
import { updateBoard, getBoardSaveBaseline } from "@/lib/storage/board-store";
import { AUTOSAVE_DELAY_MS, BOARD_CONTENT_VERSION } from "@/lib/config";
import { DEFAULT_BOARD_SETTINGS, type BoardContent, type VidyaEdgeData } from "@/lib/types";
import {
  getNodeDimensions,
  getNodeRect,
  isMatrixHierarchyEdge,
  resolveInsertedNodeCollisions,
  routeForMode,
  synchronizeNodeDimensions,
  type LayoutMode,
} from "@/lib/layout";
import { buildHierarchy, getSubtree } from "@/lib/layout/hierarchy";
import {
  alignmentSnapThreshold,
  preserveSnappedDragEndPositions,
  snapPointToGrid,
  snapRectToAlignment,
} from "@/lib/canvas/selection-geometry";
import { useDeviceProfile } from "@/lib/use-device-profile";
import { SelectionToolbar } from "./SelectionToolbar";
import { RelationshipSelectionToolbar } from "./RelationshipSelectionToolbar";
import { RelationshipDiagramDialog } from "./RelationshipDiagramDialog";
import { ExportDialog } from "./ExportDialog";
import { HierarchyDeleteDialog } from "./HierarchyDeleteDialog";
import { ObjectPasteDialog, requestObjectPaste } from "./ObjectPasteDialog";
import { ListTreeConnectors } from "./edges/ListTreeConnectors";
import { StructuredTreeConnectors } from "./edges/StructuredTreeConnectors";
import { renderedGridGap } from "@/lib/canvas/grid-density";
import {
  hierarchyNumberForNode,
  hierarchyNumberMap,
} from "@/lib/canvas/hierarchy-numbering";
import { createDisplayNodeProjection, createLayerNodeProjection, createNumberedNodeProjection } from "@/lib/canvas/display-nodes";
import { normalizeHexColor } from "@/lib/canvas/custom-colors";
import { boardColorCssValue } from "@/lib/canvas/board-colors";
import { boardTextureStyle } from "@/lib/canvas/board-textures";
import { addBoardImages, rememberImageInsertionPoint } from "@/lib/canvas/add-board-images";
import { plainTextToRichText } from "@/lib/canvas/rich-text-paste";
import { normalizeWholeTextFormat } from "@/lib/canvas/whole-text-format";
import { selectionNodeTextStylePatch, selectionNodeTextStyleValue, supportsSelectionTextStyle } from "@/lib/canvas/selection-text-style";
import {
  isExternalNoteNode,
  preserveAttachedExternalNoteOffsets,
} from "@/lib/canvas/node-note";
import { planNodeDragMovement } from "@/lib/canvas/drag-movement";
import { findMatrixReparentDropTarget, matrixReparentBranchIds } from "@/lib/canvas/reparent-drop-target";
import {
  isStandaloneFrameNode,
  resolveFrameDropCollisions,
} from "@/lib/canvas/frame-collision";
import { reconnectChangesEndpointNodes } from "@/lib/canvas/hierarchy-mutations";
import {
  isConnectorConnectionAllowed,
  usesManualFlowchartPlacement,
} from "@/lib/canvas/flowchart-behavior";
import {
  clearConnectorEndpointAnchor,
  connectorAnchorAtCanvasPoint,
  PERIMETER_HANDLE_ID,
  setConnectorEndpointAnchor,
  type ConnectorEndpoint,
} from "@/lib/canvas/connector-anchors";
import { suppressAutomaticEdgeReconnect } from "@/lib/canvas/connector-handle-interaction";
import {
  canvasLayerById,
  isCanvasItemLayerLocked,
  isCanvasItemLayerVisible,
} from "@/lib/canvas/layers";
import {
  findLogicalConnectorEdgeIds,
  refreshConnectorJunctionHandles,
  releaseConnectorJunctionRouteAnchors,
} from "@/lib/canvas/connector-junction";
import {
  createManojalamClipboardPayload,
  MANOJALAM_NODES_MIME,
  parseManojalamClipboard,
  selectionWithHierarchyDescendants,
  serializeManojalamClipboard,
  shouldHandleCanvasClipboard,
  visibleBoardSelection,
} from "@/lib/canvas/clipboard";
import {
  defaultTextCalloutAnchor,
  normalizeTextCalloutAnchor,
  normalizeTextCalloutDirection,
  normalizeTextFrameStyle,
} from "@/lib/canvas/text-callout";
import { useBoardRealtime } from "@/lib/collaboration/use-board-realtime";
import { NodeMediaLayer } from "./NodeMediaLayer";
import { PresentationControls } from "./PresentationControls";
import {
  applyPresentationStopGeometry,
  buildPresentationStops,
} from "@/lib/canvas/presentation";

// ── Alignment guide types ──────────────────────────────────────────────────
interface Guides { h: number[]; v: number[] }

const ALIGNMENT_SNAP_SCREEN_PX = 12;
const CONNECTED_CENTER_SNAP_SCREEN_PX = 24;
const MIN_CANVAS_ZOOM = 0.02;
// React Flow publishes each changed option to its store separately. Keep these
// identities stable so a text edit doesn't notify every canvas subscriber again.
const CANVAS_FIT_OPTIONS = { padding: 0.2, maxZoom: 2 };
const CANVAS_EDGE_OPTIONS = {
  type: "branch",
  markerEnd: { type: MarkerType.ArrowClosed, color: "#6366f1" },
};
const CANVAS_CONNECTION_STYLE = { stroke: "#4f46e5", strokeWidth: 2 };
const CANVAS_MULTI_SELECTION_KEYS = ["Meta", "Control", "Shift"];
const PAN_ALL_BUTTONS = [0, 1, 2];
const PAN_AUXILIARY_BUTTONS = [1, 2];
const MAX_CANVAS_ZOOM = 6;
const MIN_RADIAL_FIT_ZOOM = 0.25;
const MAX_RADIAL_FIT_ZOOM = 1.5;
const LONG_PRESS_PAN_MS = 180;
const LONG_PRESS_CANCEL_DISTANCE = 7;

function initialShapeSize(shapeType: string): { width: number; height: number } {
  if (shapeType === "circle" || shapeType === "diamond" || shapeType === "star" || shapeType === "flower") {
    return { width: 120, height: 120 };
  }
  if (shapeType === "leaf") return { width: 160, height: 96 };
  if (shapeType === "ellipse") return { width: 180, height: 110 };
  if (["document", "database", "predefinedProcess", "delay", "cloud"].includes(shapeType)) {
    return { width: 170, height: 96 };
  }
  return { width: 140, height: 80 };
}

function isNodeLocked(
  node: Node | undefined,
  layersById: ReturnType<typeof canvasLayerById> = new Map()
): boolean {
  return !!node && (
    (node.data as Record<string, unknown> | undefined)?.locked === true
    || isCanvasItemLayerLocked(node, layersById)
  );
}

function dragEventClientPoint(event: MouseEvent | TouchEvent): { x: number; y: number } | null {
  if ("clientX" in event) return { x: event.clientX, y: event.clientY };
  const touch = event.touches.item(0) ?? event.changedTouches.item(0);
  return touch ? { x: touch.clientX, y: touch.clientY } : null;
}

function applySynchronizedNodeChanges(changes: NodeChange<Node>[], nodes: Node[]): Node[] {
  const nextNodes = applyNodeChanges(changes, nodes);
  const resizedNodes = new Map(
    changes.flatMap((change) =>
      change.type === "dimensions" && change.dimensions
        ? [[change.id, { dimensions: change.dimensions, resizing: change.resizing === true }] as const]
        : []
    )
  );
  if (!resizedNodes.size) return nextNodes;

  return nextNodes.map((node) => {
    const resize = resizedNodes.get(node.id);
    if (!resize) return node;
    const { dimensions } = resize;
    if (node.type === "relationshipDiagram") {
      return synchronizeNodeDimensions(node, dimensions.width, dimensions.height);
    }
    const data = (node.data ?? {}) as Record<string, unknown>;
    const override = data.layoutSizeOverride as { mode?: unknown } | undefined;
    if ((data.userSize || resize.resizing) && override?.mode !== "matrix") {
      return {
        ...node,
        data: {
          ...data,
          ...(resize.resizing ? { autoSizeMode: "fixed" } : {}),
          userSize: { width: dimensions.width, height: dimensions.height },
        },
      };
    }
    return node;
  });
}

function touchPair(touches: React.TouchList) {
  const first = touches.item(0);
  const second = touches.item(1);
  if (!first || !second) return null;
  const center = {
    x: (first.clientX + second.clientX) / 2,
    y: (first.clientY + second.clientY) / 2,
  };
  const distance = Math.hypot(first.clientX - second.clientX, first.clientY - second.clientY);
  return { center, distance };
}

function shouldSkipLongPressPan(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return true;
  return Boolean(target.closest([
    "button",
    "input",
    "textarea",
    "select",
    "[contenteditable='true']",
    ".react-flow__handle",
    ".react-flow__resize-control",
    ".react-flow__edgeupdater",
  ].join(",")));
}

/** Renders guide lines in SCREEN coordinates using the live ReactFlow viewport */
function AlignmentGuides({ guides }: { guides: Guides }) {
  const vp = useViewport();
  if (!guides.h.length && !guides.v.length) return null;
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" style={{ zIndex: 9998 }}>
      {guides.h.map((fy, i) => (
        <div data-alignment-guide="horizontal" key={`h${i}`} className="absolute left-0 right-0"
          style={{ top: fy * vp.zoom + vp.y, height: 1, background: "#ef4444", opacity: 0.85 }} />
      ))}
      {guides.v.map((fx, i) => (
        <div data-alignment-guide="vertical" key={`v${i}`} className="absolute top-0 bottom-0"
          style={{ left: fx * vp.zoom + vp.x, width: 1, background: "#ef4444", opacity: 0.85 }} />
      ))}
    </div>
  );
}

function AdaptiveBackground({
  variant,
  baseGap,
  color,
}: {
  variant: BackgroundVariant;
  baseGap: number;
  color: string;
}) {
  const { zoom } = useViewport();
  return (
    <Background
      variant={variant}
      gap={renderedGridGap(baseGap, zoom)}
      size={variant === BackgroundVariant.Dots ? (zoom > 1.8 ? 1.2 : 1.5) : 1}
      color={color}
    />
  );
}

function CanvasZoomControls({ onFit }: { onFit: () => void }) {
  const { zoom } = useViewport();
  const { zoomTo } = useReactFlow();
  const changeZoom = (delta: number) => {
    const next = Math.max(MIN_CANVAS_ZOOM, Math.min(MAX_CANVAS_ZOOM, Math.round((zoom + delta) * 10) / 10));
    void zoomTo(next, { duration: 120 });
  };

  return (
    <Panel position="bottom-left" className="canvas-zoom-panel !m-3">
      <div className="canvas-zoom-controls flex items-center overflow-hidden rounded-lg border border-border bg-card shadow-md">
        <button type="button" title="Zoom out" aria-label="Zoom out" onClick={() => changeZoom(-0.1)}>
          <Minus className="h-3.5 w-3.5" />
        </button>
        <span className="min-w-12 border-x border-border px-1 text-center text-[10px] tabular-nums text-muted-foreground">
          {Math.round(zoom * 100)}%
        </span>
        <button type="button" title="Zoom in" aria-label="Zoom in" onClick={() => changeZoom(0.1)}>
          <Plus className="h-3.5 w-3.5" />
        </button>
        <button type="button" title="Fit board" aria-label="Fit board" className="border-l border-border" onClick={onFit}>
          <Focus className="h-3.5 w-3.5" />
        </button>
      </div>
    </Panel>
  );
}

// ─────────────────────────────────────────────────────────────────────────────

function VidyaCanvasInner({
  boardId,
  canEdit,
}: {
  boardId: string;
  canEdit: boolean;
}) {
  useBoardRealtime(boardId);
  // Targeted selectors — each only re-renders when its slice changes
  const nodes       = useCanvasStore((s) => s.nodes);
  const edges       = useCanvasStore((s) => s.edges);
  const layers      = useCanvasStore((s) => s.layers);
  const settings    = useCanvasStore((s) => s.settings);
  useBoardAppearance();
  const saveStatus  = useCanvasStore((s) => s.saveStatus);
  const hasHydratedBoard = useCanvasStore((s) => s.hasHydratedBoard);
  const hasUserChangedBoard = useCanvasStore((s) => s.hasUserChangedBoard);
  const setNodes    = useCanvasStore((s) => s.setNodes);
  const setEdges    = useCanvasStore((s) => s.setEdges);
  const setStoredViewport = useCanvasStore((s) => s.setViewport);
  const activeTool  = useUIStore((s) => s.activeTool);
  const touchSelectionMode = useUIStore((s) => s.touchSelectionMode);
  const relationshipSelection = useUIStore((s) => s.relationshipSelection);
  const boardExportRequest = useUIStore((s) => s.boardExportRequest);
  const presentationMode = useUIStore((s) => s.presentationMode);
  const presentationStep = useUIStore((s) => s.presentationStep);
  const presentationOrder = useUIStore((s) => s.presentationOrder);
  const device = useDeviceProfile();
  const isTouchDevice = device.input !== "mouse";
  const layersById = useMemo(() => canvasLayerById(layers), [layers]);

  const { screenToFlowPosition, fitView, fitBounds, setCenter, zoomTo, getViewport, setViewport: setFlowViewport } = useReactFlow();
  const flowStore = useStoreApi();
  const updateNodeInternals = useUpdateNodeInternals();
  const [spacePressed, setSpacePressed] = useState(false);
  useEffect(() => useCanvasStore.subscribe((state, previous) => {
    if (state.selectedNodeIds.length !== 1 || state.board?.accessRole === "viewer") return;
    const id = state.selectedNodeIds[0];
    const node = state.nodes.find(item => item.id === id);
    const old = previous.nodes.find(item => item.id === id);
    if (node && (previous.selectedNodeIds[0] !== id || node.data !== old?.data)) rememberObjectStyle(node);
  }), []);
  const [guides, setGuides] = useState<Guides>({ h: [], v: [] });
  const pinchRef = useRef<{
    distance: number;
    flowCenter: { x: number; y: number };
    startZoom: number;
  } | null>(null);
  const longPressPanRef = useRef<{
    pointerId: number;
    start: { x: number; y: number };
    startViewport: Viewport;
    lastViewport: Viewport;
    active: boolean;
    timeout: number;
  } | null>(null);
  const suppressNextContextMenuRef = useRef(false);
  const lastPointerScreenRef = useRef<{ x: number; y: number } | null>(null);
  const measuredLayoutFramesRef = useRef<number[]>([]);
  const [initialViewport] = useState(() => useCanvasStore.getState().viewport);
  const dragStartRef = useRef<{
    source: { x: number; y: number };
    positions: Map<string, { x: number; y: number }>;
    axis: "x" | "y" | null;
    matrixRootId: string | null;
    moveAsGroup: boolean;
    moveOnly: boolean;
    selectedNodeIds: string[];
  } | null>(null);

  const zoomByStep = useCallback((delta: number) => {
    const current = getViewport().zoom;
    const next = Math.max(MIN_CANVAS_ZOOM, Math.min(MAX_CANVAS_ZOOM, Math.round((current + delta) * 10) / 10));
    void zoomTo(next, { duration: 120 });
  }, [getViewport, zoomTo]);

  const fitBoard = useCallback((duration = 0) => {
    // React Flow's queued fitView can wait indefinitely for one unmeasured
    // object. Read the layer-resolved geometry only when the user asks to fit.
    const { nodes, nodeLookup } = flowStore.getState();
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    for (const node of nodeLookup.values()) {
      if (node.hidden) continue;
      const { x, y } = node.measured.width && node.measured.height
        ? node.internals.positionAbsolute
        : boardNodeRect(node, nodes);
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      const { width, height } = getNodeDimensions(node);
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x + width);
      bottom = Math.max(bottom, y + height);
    }
    if (left === Infinity) return;
    // On phones the inspector floats over the board instead of beside it.
    if (device.kind === "phone") useUIStore.getState().setBoardPanel(null);
    void fitBounds(
      { x: left, y: top, width: right - left, height: bottom - top },
      { padding: CANVAS_FIT_OPTIONS.padding, duration }
    );
  }, [device.kind, fitBounds, flowStore]);

  const projectNumberedNode = useMemo(() => createNumberedNodeProjection(), []);
  const numberedNodes = useMemo(() => {
    const numbers = hierarchyNumberMap(nodes, edges);
    if (!numbers.size) return nodes;
    return nodes.map((node) => projectNumberedNode(node, hierarchyNumberForNode(node, numbers)));
  }, [edges, nodes, projectNumberedNode]);

  const projectLayerNode = useMemo(() => createLayerNodeProjection(layersById), [layersById]);
  const layerResolvedNodes = useMemo(() => numberedNodes.map(projectLayerNode), [numberedNodes, projectLayerNode]);
  const layerResolvedEdges = useMemo(() => edges.map((edge) =>
    isCanvasItemLayerVisible(edge, layersById)
      ? edge
      : { ...edge, hidden: true, selected: false }
  ), [edges, layersById]);

  const presentationStops = useMemo(
    () => presentationMode ? buildPresentationStops(layerResolvedNodes, layerResolvedEdges, presentationOrder) : [],
    [layerResolvedEdges, layerResolvedNodes, presentationMode, presentationOrder]
  );
  const activePresentationStop = presentationStops[
    Math.min(presentationStep, Math.max(0, presentationStops.length - 1))
  ];
  const activePresentationNodeIds = useMemo(
    () => new Set(activePresentationStop?.nodeIds ?? []),
    [activePresentationStop]
  );

  const relationshipChartRootNodeId = relationshipSelection?.chartRootNodeId;
  const projectDisplayNode = useMemo(() => createDisplayNodeProjection({
    canEdit,
    presentationMode,
    presentationOverview: activePresentationStop?.kind === "overview",
    activePresentationNodeIds,
    layersById,
    relationshipChartRootNodeId,
  }), [activePresentationNodeIds, activePresentationStop?.kind, canEdit, layersById, presentationMode, relationshipChartRootNodeId]);
  const displayNodes = useMemo(() => {
    const presentationNodes = presentationMode
      ? applyPresentationStopGeometry(layerResolvedNodes, activePresentationStop)
      : layerResolvedNodes;
    return presentationNodes.map(projectDisplayNode);
  }, [
    activePresentationStop,
    layerResolvedNodes,
    presentationMode,
    projectDisplayNode,
  ]);

  const displayEdges = useMemo(() => {
    const shapeBoundEdges = suppressAutomaticEdgeReconnect(layerResolvedEdges);
    let resolvedEdges = (!canEdit || presentationMode)
      ? shapeBoundEdges.map((edge) => ({
        ...edge,
        selectable: false,
        reconnectable: false,
        style: { ...(edge.style ?? {}), pointerEvents: "none" as const },
      }))
      : shapeBoundEdges;

    resolvedEdges = resolvedEdges.map((edge) => isCanvasItemLayerLocked(edge, layersById)
      ? { ...edge, selectable: false, reconnectable: false }
      : edge);

    if (presentationMode && activePresentationStop?.kind !== "overview") {
      resolvedEdges = resolvedEdges.map((edge) => {
        const active = activePresentationNodeIds.has(edge.source)
          && activePresentationNodeIds.has(edge.target);
        return {
          ...edge,
          animated: false,
          style: {
            ...(edge.style ?? {}),
            opacity: active ? 1 : 0.04,
            transition: "opacity 260ms ease",
            pointerEvents: "none" as const,
          },
        };
      });
    }

    if (!relationshipSelection || presentationMode) return resolvedEdges;
    return resolvedEdges.map((edge) => ({
      ...edge,
      animated: false,
      style: { ...(edge.style ?? {}), opacity: 0.12 },
    }));
  }, [
    activePresentationNodeIds,
    activePresentationStop?.kind,
    canEdit,
    layerResolvedEdges,
    layersById,
    presentationMode,
    relationshipSelection,
  ]);

  // Serialize saves so an edit made during an in-flight request cannot be
  // overwritten by an older response. Every queued job verifies its board id
  // before reading the global store, which also prevents cross-board writes.
  const backupQueueRef = useRef(new BoardBackupQueue<BoardBackup>());
  const backupEditRef = useRef(0);
  const flushLocalBackupRef = useRef<() => void>(() => {});
  const preserveBackup = useCallback((snapshot: ReturnType<typeof useCanvasStore.getState>) => {
    const edit = backupEditRef.current;
    const job = backupQueueRef.current.enqueue(snapshot, async () => {
      // Looking up the session here can trigger a token refresh precisely
      // when the network is unavailable. Keep this write local to the editor.
      const board = snapshot.board!;
      const backup = await writeBoardBackup(backupKey(snapshot.recoveryUserId, board.id), {
        ...board,
        content: { version: BOARD_CONTENT_VERSION, nodes: snapshot.nodes, edges: snapshot.edges,
          relationships: snapshot.relationships, relationshipFans: snapshot.relationshipFans,
          layers: snapshot.layers, viewport: snapshot.viewport, settings: snapshot.settings } as BoardContent,
      }, snapshot.saveBaseUpdatedAt);
      return backup;
    });
    return job.then(backup => {
      if (useCanvasStore.getState().board?.id === snapshot.board?.id && edit === backupEditRef.current) useCanvasStore.setState({ backupStatus: "saved" });
      return backup;
    });
  }, []);

  // Local persistence is independent of network progress, including edits made
  // while a large initial image upload is still running.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let queued: ReturnType<typeof useCanvasStore.getState> | undefined;
    const flush = () => {
      clearTimeout(timer);
      const snapshot = queued;
      queued = undefined;
      if (snapshot) void preserveBackup(snapshot).catch(error => {
        if (useCanvasStore.getState().board?.id === boardId) useCanvasStore.setState({ backupStatus: "error", saveError: `Local backup failed: ${saveErrorMessage(error)}` });
      });
    };
    flushLocalBackupRef.current = flush;
    const unsubscribe = useCanvasStore.subscribe((state, previous) => {
      if (!canEdit || state.board?.id !== boardId || !state.hasHydratedBoard || state.saveStatus !== "unsaved") return;
      if (state.nodes === previous.nodes && state.edges === previous.edges && state.settings === previous.settings && state.board === previous.board && state.relationships === previous.relationships && state.relationshipFans === previous.relationshipFans && state.layers === previous.layers) return;
      backupEditRef.current++;
      queued = state;
      useCanvasStore.setState({ backupStatus: "pending" });
      clearTimeout(timer);
      timer = setTimeout(flush, 200);
    });
    const flushDraftAndBackup = () => {
      if (useCanvasStore.getState().board?.id === boardId) pendingTemplateEdits.flush();
      flush();
    };
    const onHidden = () => { if (document.visibilityState === "hidden") flushDraftAndBackup(); };
    document.addEventListener("visibilitychange", onHidden);
    window.addEventListener("beforeunload", flushDraftAndBackup);
    window.addEventListener("pagehide", flushDraftAndBackup);
    return () => {
      flushDraftAndBackup();
      unsubscribe();
      document.removeEventListener("visibilitychange", onHidden);
      window.removeEventListener("beforeunload", flushDraftAndBackup);
      window.removeEventListener("pagehide", flushDraftAndBackup);
      flushLocalBackupRef.current = () => {};
    };
  }, [boardId, canEdit, preserveBackup]);

  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const saveSessionRef = useRef({ id: boardId, baseline: getBoardSaveBaseline(boardId) });
  useEffect(() => {
    if (saveSessionRef.current.id !== boardId) {
      saveSessionRef.current = { id: boardId, baseline: getBoardSaveBaseline(boardId) };
    }
    return useCanvasStore.subscribe((state, previous) => {
      // Only an accepted board load/realtime update replaces this editor's base.
      // Background exports or previews must not advance an unsaved editor's base.
      if (state.board?.id === boardId && state.saveStatus === "saved"
        && state.board.content !== previous.board?.content) {
        saveSessionRef.current.baseline = getBoardSaveBaseline(boardId);
      }
    });
  }, [boardId]);
  const cancelAutosave = useRef<(() => void) | null>(null);
  const enqueueSave = useCallback(() => {
    if (!canEdit || useCanvasStore.getState().board?.id !== boardId) return;
    pendingTemplateEdits.flush();
    const state = useCanvasStore.getState();
    if (state.board?.id !== boardId || !state.hasHydratedBoard || !state.hasUserChangedBoard || state.saveStatus === "saved" || state.saveConflict) return;
    // Keep a snapshot for unmount, but use the latest state if this board is still open.
    // Selection/measurement updates can replace arrays without making the board dirty.
    const captured = state;
    const session = saveSessionRef.current;
    saveQueueRef.current = saveQueueRef.current.catch(() => undefined).then(async () => {
      // A queued upload may start after the user has begun a new word. Save
      // the latest committed board without interrupting that newer draft.
      const current = useCanvasStore.getState();
      const snapshot = current.board?.id === boardId ? current : captured;
      if (snapshot.saveStatus === "saved" || snapshot.saveConflict) return;
      // Drain the debounced local write before creating the upload's backup.
      // Otherwise that older timer can replace the acknowledged revision after
      // a fast save and falsely resurrect an unsynced draft on the next load.
      flushLocalBackupRef.current();
      const title = snapshot.board!.title;
      const content = {
        version: BOARD_CONTENT_VERSION,
        nodes: snapshot.nodes, edges: snapshot.edges, relationships: snapshot.relationships,
        relationshipFans: snapshot.relationshipFans, layers: snapshot.layers,
        // Keep the saved opening view for compatibility; live navigation belongs
        // to this tab and is persisted separately by setViewport.
        viewport: session.baseline?.content.viewport ?? snapshot.board!.content.viewport,
        settings: snapshot.settings,
      } as BoardContent;
      if (current.board?.id === boardId) current.setSaveStatus("saving");
      let backup;
      try { backup = await preserveBackup(snapshot); }
      catch (error) {
        if (useCanvasStore.getState().board?.id === boardId) useCanvasStore.setState({ backupStatus: "error", saveError: `Local backup failed: ${saveErrorMessage(error)}` });
      }
      try {
        const saved = await updateBoard(boardId, { title, content }, session.baseline);
        if (!saved) throw new Error("Board could not be saved.");
        session.baseline = saved;
        if (backup) await acknowledgeBoardBackup(backup.id, backup.revision, { backup, updatedAt: saved.updatedAt });
        const latest = useCanvasStore.getState();
        if (latest.board?.id === boardId) {
          useCanvasStore.setState({ saveBaseUpdatedAt: saved.updatedAt });
        }
        if (latest.board?.id === boardId && latest.saveStatus === "saving") {
          latest.setSaveStatus(pendingTemplateEdits.hasPending ? "unsaved" : "saved");
          if (backup) useCanvasStore.setState({ saveError: null });
        }
      } catch (error) {
        const latest = useCanvasStore.getState();
        if (latest.board?.id === boardId) {
          const code = (error as { code?: string })?.code;
          useCanvasStore.setState({
            saveError: saveErrorMessage(error),
            ...(code === "PT409" || code === "40001" ? { saveConflict: true } : {}),
          });
          if (latest.saveStatus !== "unsaved") latest.setSaveStatus("error");
        }
      }
    });
  }, [boardId, canEdit, preserveBackup]);

  const flushSave = useCallback(() => {
    cancelAutosave.current?.();
    cancelAutosave.current = null;
    enqueueSave();
  }, [enqueueSave]);

  useEffect(() => {
    // A click can change the active table cell before the previous editor
    // receives blur. Commit first so the new target reads the latest values.
    const beforeAction = (event: PointerEvent) => {
      if (!pendingTemplateEdits.hasPending) return;
      if (event.target instanceof globalThis.Node && document.activeElement?.contains(event.target)
        && document.activeElement.matches('[contenteditable="true"]')) return;
      pendingTemplateEdits.flush();
    };
    // Template field panels stop keyboard events before they reach the
    // canvas shortcuts. A save requested there must include the draft.
    const saveDraft = (event: KeyboardEvent) => {
      if (!pendingTemplateEdits.hasPending || !canEdit || event.defaultPrevented
        || !(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey || event.key.toLowerCase() !== "s") return;
      event.preventDefault();
      flushSave();
    };
    window.addEventListener("pointerdown", beforeAction, true);
    window.addEventListener("keydown", saveDraft, true);
    return () => {
      window.removeEventListener("pointerdown", beforeAction, true);
      window.removeEventListener("keydown", saveDraft, true);
    };
  }, [canEdit, flushSave]);

  useEffect(() => {
    if (!canEdit || saveStatus !== "unsaved" || !hasHydratedBoard) return;
    if (!hasUserChangedBoard) {
      useCanvasStore.setState({ hasUserChangedBoard: true });
    }
    const cancel = pendingTemplateEdits.scheduleAutosave(AUTOSAVE_DELAY_MS, enqueueSave);
    cancelAutosave.current = cancel;
    return () => {
      cancel();
      cancelAutosave.current = null;
    };
  }, [canEdit, saveStatus, hasHydratedBoard, hasUserChangedBoard, enqueueSave]);

  useEffect(() => {
    const onVisibility = () => { if (document.visibilityState === "hidden") flushSave(); };
    const onUnload = (event: BeforeUnloadEvent) => {
      const state = useCanvasStore.getState();
      if (canEdit && state.board?.id === boardId && state.saveStatus !== "saved") {
        flushSave();
        event.preventDefault();
        event.returnValue = "";
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("beforeunload", onUnload);
    window.addEventListener("vidya:retry-save", flushSave);
    window.addEventListener("online", flushSave);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("beforeunload", onUnload);
      window.removeEventListener("vidya:retry-save", flushSave);
      window.removeEventListener("online", flushSave);
      flushSave();
    };
  }, [boardId, canEdit, flushSave]);

  // Measured table/outline layouts wait for React Flow to refresh rendered
  // dimensions before the store performs one atomic placement transaction.
  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<{
        mode?: LayoutMode;
        rootId?: string;
        nodeIds?: string[];
        fitAfter?: boolean;
        recordHistory?: boolean;
      }>).detail;
      if ((detail?.mode !== "list" && detail?.mode !== "matrix") || !detail.rootId || !detail.nodeIds?.length) return;

      measuredLayoutFramesRef.current.forEach(cancelAnimationFrame);
      measuredLayoutFramesRef.current = [];
      updateNodeInternals(detail.nodeIds);
      const first = requestAnimationFrame(() => {
        const second = requestAnimationFrame(() => {
          useCanvasStore.getState().applyLayout(
            detail.mode!,
            detail.rootId,
            { recordHistory: detail.recordHistory }
          );
          if (detail.fitAfter) {
            const third = requestAnimationFrame(() => {
              const current = useCanvasStore.getState();
              const fittedIds = getSubtree(detail.rootId!, buildHierarchy(current.nodes, current.edges));
              window.dispatchEvent(new CustomEvent("vidya:fitview", {
                detail: {
                  nodeIds: fittedIds,
                  mode: detail.mode,
                  rootId: detail.rootId,
                  forceFit: true,
                },
              }));
            });
            measuredLayoutFramesRef.current = [third];
          }
        });
        measuredLayoutFramesRef.current = [second];
      });
      measuredLayoutFramesRef.current = [first];
    };
    window.addEventListener("vidya:apply-measured-layout", handler);
    return () => {
      window.removeEventListener("vidya:apply-measured-layout", handler);
      measuredLayoutFramesRef.current.forEach(cancelAnimationFrame);
      measuredLayoutFramesRef.current = [];
    };
  }, [updateNodeInternals]);

  useEffect(() => {
    const handler = (event: Event) => {
      const nodeIds = (event as CustomEvent<{ nodeIds?: string[] }>).detail?.nodeIds;
      if (nodeIds?.length) updateNodeInternals(nodeIds);
    };
    window.addEventListener("vidya:update-node-internals", handler);
    return () => window.removeEventListener("vidya:update-node-internals", handler);
  }, [updateNodeInternals]);

  // Viewport changes are explicit. Layout application never dispatches this
  // event; only visible Fit/Focus controls do.
  useEffect(() => {
    let searchGeneration = 0;
    let stopWatching = () => {};
    let lastSearchTarget = "";
    const handler = (event: Event) => {
      const generation = ++searchGeneration;
      stopWatching();
      clearBoardSearchHighlight();
      const detail = (event as CustomEvent<{
        nodeIds?: string[];
        mode?: LayoutMode;
        rootId?: string;
        forceFit?: boolean;
        searchFocus?: boolean;
        field?: SearchFieldFilter;
        cells?: readonly TableAddress[];
        query?: string;
        occurrence?: number;
        findRanges?: (root: Element) => Range[];
      }>).detail;
      const nodeIds = detail?.nodeIds;
      const state = useCanvasStore.getState();
      const currentLayersById = canvasLayerById(state.layers);
      const targetNodes = nodeIds?.length
        ? state.nodes.filter((node) =>
            nodeIds.includes(node.id)
            && !node.hidden
            && isCanvasItemLayerVisible(node, currentLayersById)
          )
        : undefined;
      if (detail?.searchFocus) {
        if (!targetNodes?.length) return;
        const node = targetNodes[0];
        let x = node.position.x, y = node.position.y;
        let parentId = node.parentId;
        const visited = new Set([node.id]);
        while (parentId && !visited.has(parentId)) {
          visited.add(parentId);
          const parent = state.nodes.find(item => item.id === parentId);
          if (!parent) break;
          x += parent.position.x; y += parent.position.y; parentId = parent.parentId;
        }
        // Mount virtualized content at a readable zoom, then center the actual word.
        // Fitting the whole object made large tables shrink to unreadable sizes.
        void (async () => {
          const selector = `.react-flow__node[data-id="${CSS.escape(node.id)}"]`;
          const searchTarget = JSON.stringify([node.id, detail.query, detail.field, detail.cells]);
          const sameObject = lastSearchTarget === searchTarget;
          let revealed = false;
          if (!document.querySelector(selector)) {
            revealed = true;
            await setCenter(x + 150, y + 75, { zoom: 1 });
          }
          for (let attempt = 0; attempt < 90; attempt++) {
            await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
            if (generation !== searchGeneration) return;
            const element = document.querySelector(selector);
            const ranges = element ? highlightBoardSearch(element, detail.query ?? "", detail.occurrence ?? 0, detail.field, detail.cells, detail.findRanges) : [];
            if (!element || !ranges.length) {
              // A node can disappear between the initial DOM check and this frame.
              if (!revealed) { revealed = true; await setCenter(x + 150, y + 75, { zoom: 1 }); }
              continue;
            }
            const occurrence = Math.min(detail.occurrence ?? 0, ranges.length - 1);
            const report = (currentRanges: Range[]) => {
              if (!currentRanges.length || generation !== searchGeneration) return;
              window.dispatchEvent(new CustomEvent("vidya:search-match-count", {
                detail: { nodeId: node.id, query: detail.query, cells: detail.cells, count: currentRanges.length },
              }));
            };
            report(ranges);
            const container = element.closest(".react-flow__nodes");
            if (container) stopWatching = observeBoardSearch(container, selector, detail.query ?? "", occurrence, report, detail.field, detail.cells, detail.findRanges);
            const rect = ranges[occurrence].getBoundingClientRect();
            const canvas = element.closest(".react-flow")?.getBoundingClientRect();
            const toolbar = document.querySelector('[aria-label="Board match navigation"]')?.getBoundingClientRect();
            const visibleTop = Math.max(canvas?.top ?? 0, toolbar?.bottom ?? 0) + 24;
            const alreadyVisible = canvas && rect.top >= visibleTop && rect.bottom <= canvas.bottom - 60
              && rect.left >= canvas.left + 24 && rect.right <= canvas.right - 24;
            lastSearchTarget = searchTarget;
            if (!sameObject || !alreadyVisible) {
              const point = screenToFlowPosition({ x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 });
              await setCenter(point.x, point.y, { zoom: 1, duration: 150 });
            }
            if (generation !== searchGeneration) return;
            // Centering can cause an editor to remount: repaint against the final DOM.
            const current = document.querySelector(selector);
            if (current) report(highlightBoardSearch(current, detail.query ?? "", occurrence, detail.field, detail.cells, detail.findRanges));
            return;
          }
        })();
        return;
      }
      const radialFit = detail?.mode === "radial";
      if (!nodeIds?.length && !radialFit) {
        fitBoard(400);
        return;
      }
      void fitView({
        padding: 0.2,
        duration: 400,
        ...(targetNodes?.length ? { nodes: targetNodes } : {}),
        ...(radialFit ? { minZoom: MIN_RADIAL_FIT_ZOOM, maxZoom: MAX_RADIAL_FIT_ZOOM } : {}),
      });
    };
    window.addEventListener("vidya:fitview", handler);
    const cancelSearch = () => { searchGeneration++; stopWatching(); lastSearchTarget = ""; clearBoardSearchHighlight(); };
    const clear = (event: KeyboardEvent) => {
      // A nested control such as the template picker can consume Escape without closing Find.
      if (event.key === "Escape" && !event.defaultPrevented && !event.isComposing) cancelSearch();
    };
    window.addEventListener("vidya:clear-search", cancelSearch);
    window.addEventListener("keydown", clear);
    return () => {
      searchGeneration++;
      stopWatching();
      clearBoardSearchHighlight();
      window.removeEventListener("vidya:fitview", handler);
      window.removeEventListener("keydown", clear);
      window.removeEventListener("vidya:clear-search", cancelSearch);
    };
  }, [fitBoard, fitView, setCenter, screenToFlowPosition]);

  useEffect(() => {
    const preview = (event: Event) => {
      const detail = (event as CustomEvent<{ rect: ReturnType<typeof getNodeRect>; excludedIds: string[] } | null>).detail;
      if (!detail) { setGuides({ h: [], v: [] }); return; }
      const state = useCanvasStore.getState();
      const layers = canvasLayerById(state.layers);
      const others = state.nodes.filter(node => !detail.excludedIds.includes(node.id) && !node.hidden && node.type !== "frame" && isCanvasItemLayerVisible(node, layers));
      setGuides(resizeAlignmentGuides(detail.rect, others.map(node => boardNodeRect(node, state.nodes)), alignmentSnapThreshold(getViewport().zoom, 4)));
    };
    window.addEventListener("canvas-resize-preview", preview);
    return () => window.removeEventListener("canvas-resize-preview", preview);
  }, [getViewport]);

  // ── onNodesChange ──────────────────────────────────────────────────
  // KEY DESIGN:
  // - "dimensions" and "select" changes come from React Flow internally on
  //   every render/layout pass. They must NOT set saveStatus:"unsaved" or
  //   they trigger an endless re-render cascade that crashes Chrome.
  // - "position" (dragging) also fires many times per second — same rule.
  // - Only "add" / "remove" are real user edits that mark the board dirty.
  // - Drag-end history is pushed by onNodeDragStop (fires once on mouse-up).
  const onNodesChange: OnNodesChange = useCallback(
    (changes) => {
      if (!canEdit) {
        const dimensionChanges = changes.filter((change) => change.type === "dimensions");
        if (dimensionChanges.length) {
          useCanvasStore.setState((state) => ({
            nodes: preserveAttachedExternalNoteOffsets(
              state.nodes,
              applySynchronizedNodeChanges(dimensionChanges, state.nodes)
            ),
          }));
        }
        return;
      }
      if (useUIStore.getState().relationshipSelection) {
        const dimensionChanges = changes.filter((change) => change.type === "dimensions");
        if (dimensionChanges.length) {
          useCanvasStore.setState((state) => ({
            nodes: applySynchronizedNodeChanges(dimensionChanges, state.nodes),
          }));
        }
        return;
      }
      const activeDragIds = new Set(dragStartRef.current?.positions.keys() ?? []);
      const releaseSafeChanges = preserveSnappedDragEndPositions(changes, activeDragIds);
      const currentState = useCanvasStore.getState();
      const currentLayersById = canvasLayerById(currentState.layers);
      const lockedIds = new Set(currentState.nodes
        .filter((node) => isNodeLocked(node, currentLayersById))
        .map((node) => node.id));
      const acceptedChanges = releaseSafeChanges.filter((change) =>
        change.type !== "position" || !lockedIds.has(change.id)
      );
      if (!acceptedChanges.length) return;
      const isStructural = acceptedChanges.some((c) => c.type === "remove" || c.type === "add");

      if (isStructural) {
        useCanvasStore.getState().pushHistory();
        // Structural changes mark the board dirty via setNodes
        setNodes((nds) => applyNodeChanges(acceptedChanges, nds));
      } else {
        // Dimension / position / select — update nodes WITHOUT touching saveStatus
        useCanvasStore.setState((state) => ({
          nodes: reflowImageNoteRows(state.nodes, preserveAttachedExternalNoteOffsets(
            state.nodes,
            applySynchronizedNodeChanges(acceptedChanges, state.nodes)
          ), new Set(state.layers.filter(layer => layer.locked).map(layer => layer.id))),
        }));
      }

      const stateAfterChanges = useCanvasStore.getState();
      const resizeChanges = acceptedChanges.filter(change => change.type === "dimensions" && change.resizing !== undefined);
      if (resizeChanges.length) {
        const resizing = stateAfterChanges.nodes.filter(node => node.resizing);
        if (!resizing.length) setGuides({ h: [], v: [] });
        else {
          const others = stateAfterChanges.nodes.filter(node => !node.resizing && !node.hidden && node.type !== "frame" && isCanvasItemLayerVisible(node, currentLayersById));
          const matches = resizing.map(node => resizeAlignmentGuides(boardNodeRect(node, stateAfterChanges.nodes), others.map(other => boardNodeRect(other, stateAfterChanges.nodes)), alignmentSnapThreshold(getViewport().zoom, 4)));
          setGuides({ h: [...new Set(matches.flatMap(match => match.h))], v: [...new Set(matches.flatMap(match => match.v))] });
        }
      }
      const canReflowMeasuredLayouts = stateAfterChanges.hasUserChangedBoard
        || stateAfterChanges.saveStatus === "unsaved";
      if (canReflowMeasuredLayouts) {
        for (const change of acceptedChanges) {
          if (change.type === "dimensions") {
            stateAfterChanges.scheduleListReflow(change.id);
            stateAfterChanges.scheduleMatrixReflow(change.id);
          }
        }
      }

      // Keep selectedNodeIds in sync (only when selection actually changed)
      if (acceptedChanges.some((c) => c.type === "select")) {
        const state = useCanvasStore.getState();
        const selectedNodeIds = state.nodes.filter((node) => node.selected).map((node) => node.id);
        useCanvasStore.setState({
          selectedNodeIds,
          selectedEdgeIds: state.edges.filter((edge) => edge.selected).map((edge) => edge.id),
        });
        const ui = useUIStore.getState();
        if (
          ui.moveOnlyNodeId
          && (selectedNodeIds.length !== 1 || selectedNodeIds[0] !== ui.moveOnlyNodeId)
        ) {
          ui.setMoveOnlyNodeId(null);
        }
      }
    },
    [canEdit, setNodes, getViewport]
  );

  const onNodeDragStart = useCallback((event: MouseEvent | TouchEvent, draggedNode: Node) => {
    if (useUIStore.getState().relationshipSelection) return;
    const state = useCanvasStore.getState();
    const storedDraggedNode = state.nodes.find((node) => node.id === draggedNode.id);
    if (isNodeLocked(storedDraggedNode, canvasLayerById(state.layers))) return;
    state.pushHistory();
    const draggedData = (draggedNode.data ?? {}) as Record<string, unknown>;
    const byId = new Map(state.nodes.map((node) => [node.id, node]));
    const pairs = imageNotePairs(state.nodes);
    const paired = pairs.some(pair => pair.image.id === draggedNode.id || pair.note.id === draggedNode.id);
    // Persist legacy links before an individual spacing adjustment changes their alignment.
    if (paired) state.setNodes(nodes => nodes.map(node => {
      const pair = pairs.find(pair => pair.note.id === node.id || pair.image.id === node.id);
      return pair ? { ...node, data: { ...node.data, imageNotesBatchId: pair.batch, ...(pair.note.id === node.id ? { noteForNodeId: pair.image.id } : {}) } } : node;
    }));
    const moveOnly = (event.altKey && paired) || (useUIStore.getState().moveOnlyNodeId === draggedNode.id && state.selectedNodeIds.length === 1);
    const { movingIds, matrixRootId, moveAsGroup } = planNodeDragMovement(
      state.nodes,
      state.edges,
      draggedNode.id,
      state.selectedNodeIds,
      moveOnly
    );
    useCanvasStore.setState((current) => ({
      nodes: current.nodes.map((node) => {
        if (!movingIds.includes(node.id) || node.type !== "text") return node;
        const data = (node.data ?? {}) as Record<string, unknown>;
        if (
          normalizeTextFrameStyle(data.textFrameStyle) !== "speech"
          || normalizeTextCalloutAnchor(data.textCalloutAnchor)
        ) return node;
        const rect = getNodeRect(node);
        return {
          ...node,
          data: {
            ...data,
            textCalloutAnchor: defaultTextCalloutAnchor(
              { x: rect.x, y: rect.y },
              getNodeDimensions(node),
              normalizeTextCalloutDirection(data.textCalloutDirection)
            ),
          },
        };
      }),
    }));
    dragStartRef.current = {
      source: { ...draggedNode.position },
      positions: new Map(state.nodes
        .filter((node) => movingIds.includes(node.id))
        .map((node) => [node.id, { ...node.position }])),
      axis: null,
      matrixRootId,
      moveAsGroup,
      moveOnly,
      selectedNodeIds: [...state.selectedNodeIds],
    };
    const movingJunctionIds = new Set(movingIds.filter((nodeId) => byId.get(nodeId)?.type === "junction"));
    if (movingJunctionIds.size) {
      useCanvasStore.setState((current) => ({
        edges: releaseConnectorJunctionRouteAnchors(current.edges, movingJunctionIds),
      }));
    }
    const preservesWholeLayout = moveAsGroup && typeof draggedData.layoutMode === "string";
    if (!matrixRootId && !preservesWholeLayout) {
      state.markListManualOverride(movingIds, true);
      state.markTreeManualOverride(movingIds, true);
    }
    // Notes are routing-neutral: dragging one must not switch connector paths
    // or move labels derived from those paths.
    useUIStore.getState().setCanvasDragging(!isExternalNoteNode(storedDraggedNode ?? draggedNode));
  }, []);

  // Alignment snapping, guides, and Shift axis-lock — live during drag.
  const onNodeDrag = useCallback((event: MouseEvent | TouchEvent, draggedNode: Node) => {
    const drag = dragStartRef.current;
    let moveX = 0;
    let moveY = 0;
    if (drag) {
      const dx = draggedNode.position.x - drag.source.x;
      const dy = draggedNode.position.y - drag.source.y;
      if (event.shiftKey && !drag.axis && Math.hypot(dx, dy) > 4) {
        drag.axis = Math.abs(dx) >= Math.abs(dy) ? "x" : "y";
      }
      moveX = drag.axis === "y" ? 0 : dx;
      moveY = drag.axis === "x" ? 0 : dy;
    }

    const state = useCanvasStore.getState();
    const storedDragged = state.nodes.find((node) => node.id === draggedNode.id) ?? draggedNode;
    const draggedStart = drag?.positions.get(draggedNode.id) ?? draggedNode.position;
    const unsnappedPosition = drag
      ? { x: draggedStart.x + moveX, y: draggedStart.y + moveY }
      : draggedNode.position;
    const movingIds = new Set(drag?.positions.keys() ?? [draggedNode.id]);
    const currentLayersById = canvasLayerById(state.layers);
    const movingJunctionIds = new Set(Array.from(movingIds).filter((nodeId) => (
      state.nodes.find((node) => node.id === nodeId)?.type === "junction"
    )));
    const draggedRect = getNodeRect({ ...storedDragged, position: unsnappedPosition });
    const alignmentCandidates = state.nodes.filter((node) => {
      if (
        movingIds.has(node.id)
        || node.hidden
        || !isCanvasItemLayerVisible(node, currentLayersById)
        || node.type === "frame"
      ) return false;
      if (!drag?.matrixRootId) return true;
      const data = (node.data ?? {}) as Record<string, unknown>;
      return data.matrixRootId !== drag.matrixRootId && data.matrixFrameFor !== drag.matrixRootId;
    });
    const connectedIds = new Set<string>();
    for (const edge of state.edges) {
      if (edge.hidden || !isCanvasItemLayerVisible(edge, currentLayersById)) continue;
      if (movingIds.has(edge.source) && !movingIds.has(edge.target)) connectedIds.add(edge.target);
      if (movingIds.has(edge.target) && !movingIds.has(edge.source)) connectedIds.add(edge.source);
    }
    const snappingDisabled = event.altKey || isExternalNoteNode(storedDragged);
    const zoom = getViewport().zoom;
    const snapOptions = {
      allowX: drag?.axis !== "y",
      allowY: drag?.axis !== "x",
    };
    const generalSnap = snappingDisabled
      ? { dx: 0, dy: 0, horizontalGuides: [], verticalGuides: [] }
      : snapRectToAlignment(
          draggedRect,
          alignmentCandidates.map(getNodeRect),
          {
            ...snapOptions,
            threshold: alignmentSnapThreshold(zoom, ALIGNMENT_SNAP_SCREEN_PX),
          }
        );
    const connectedCenterSnap = snappingDisabled
      ? { dx: 0, dy: 0, horizontalGuides: [], verticalGuides: [] }
      : snapRectToAlignment(
          draggedRect,
          alignmentCandidates.filter((node) => connectedIds.has(node.id)).map(getNodeRect),
          {
            ...snapOptions,
            centersOnly: true,
            threshold: alignmentSnapThreshold(zoom, CONNECTED_CENTER_SNAP_SCREEN_PX, 64),
          }
        );
    const gridSpacing = state.settings.gridSpacing
      ?? state.settings.gridSize
      ?? DEFAULT_BOARD_SETTINGS.gridSpacing
      ?? 32;
    const gridPosition = !snappingDisabled && state.settings.snapToGrid
      ? snapPointToGrid(unsnappedPosition, gridSpacing)
      : unsnappedPosition;
    const gridDelta = {
      x: snapOptions.allowX ? gridPosition.x - unsnappedPosition.x : 0,
      y: snapOptions.allowY ? gridPosition.y - unsnappedPosition.y : 0,
    };
    const snap = {
      dx: connectedCenterSnap.verticalGuides.length
        ? connectedCenterSnap.dx
        : generalSnap.verticalGuides.length ? generalSnap.dx : gridDelta.x,
      dy: connectedCenterSnap.horizontalGuides.length
        ? connectedCenterSnap.dy
        : generalSnap.horizontalGuides.length ? generalSnap.dy : gridDelta.y,
      verticalGuides: connectedCenterSnap.verticalGuides.length
        ? connectedCenterSnap.verticalGuides
        : generalSnap.verticalGuides,
      horizontalGuides: connectedCenterSnap.horizontalGuides.length
        ? connectedCenterSnap.horizontalGuides
        : generalSnap.horizontalGuides,
    };

    useCanvasStore.setState((current) => {
      const nextNodes = current.nodes.map((node) => {
        const start = drag?.positions.get(node.id);
        if (start) {
          return {
            ...node,
            position: {
              x: start.x + moveX + snap.dx,
              y: start.y + moveY + snap.dy,
            },
          };
        }
        if (!drag && node.id === draggedNode.id) {
          return {
            ...node,
            position: {
              x: unsnappedPosition.x + snap.dx,
              y: unsnappedPosition.y + snap.dy,
            },
          };
        }
        return node;
      });
      return {
        nodes: preserveAttachedExternalNoteOffsets(current.nodes, nextNodes),
        edges: refreshConnectorJunctionHandles(nextNodes, current.edges, movingJunctionIds),
      };
    });
    setGuides({ h: snap.horizontalGuides, v: snap.verticalGuides });
  }, [getViewport]);

  // Push history when a drag ends (safe: fires once, not on every frame)
  const onNodeDragStop = useCallback((event: MouseEvent | TouchEvent, draggedNode: Node) => {
    if (useUIStore.getState().relationshipSelection) return;
    setGuides({ h: [], v: [] });
    const drag = dragStartRef.current;
    const movedIds = new Set(drag?.positions.keys() ?? []);
    let state = useCanvasStore.getState();
    if (attachDroppedImage(draggedNode.id, movedIds)) {
      dragStartRef.current = null;
      useUIStore.getState().setCanvasDragging(false);
      useUIStore.getState().setMoveOnlyNodeId(null);
      state.setSaveStatus("unsaved");
      return;
    }
    const pointer = dragEventClientPoint(event);
    const dropPoint = pointer ? screenToFlowPosition(pointer) : null;
    const draggedStart = drag?.positions.get(draggedNode.id);
    const droppedNode = state.nodes.find((node) => node.id === draggedNode.id);
    if (drag && dropPoint) {
      const layersById = canvasLayerById(state.layers);
      const newParentId = findMatrixReparentDropTarget(
        state.nodes, state.edges, draggedNode.id, movedIds, dropPoint,
        drag.selectedNodeIds, drag.moveOnly, node => isNodeLocked(node, layersById)
      );
      if (newParentId) {
        const sources = drag.selectedNodeIds.includes(draggedNode.id) ? drag.selectedNodeIds : [draggedNode.id];
        for (const id of matrixReparentBranchIds(state.nodes, state.edges, sources)) {
          state.reparentNode(id, newParentId);
        }
        state = useCanvasStore.getState();
      }
    }
    if (draggedStart && droppedNode) {
      const placements = resolveFrameDropCollisions(
        state.nodes,
        movedIds,
        {
          x: droppedNode.position.x - draggedStart.x,
          y: droppedNode.position.y - draggedStart.y,
        },
        dropPoint ?? undefined
      );
      const displacedIds = Object.keys(placements);
      if (displacedIds.length) {
        displacedIds.forEach((nodeId) => movedIds.add(nodeId));
        useCanvasStore.setState((current) => {
          const nextNodes = current.nodes.map((node) => placements[node.id]
            ? { ...node, position: placements[node.id] }
            : node);
          return {
            nodes: preserveAttachedExternalNoteOffsets(current.nodes, nextNodes),
          };
        });
        state = useCanvasStore.getState();
      }
    }
    const byId = new Map(state.nodes.map((node) => [node.id, node]));
    const reroutedEdges = state.edges.map((edge) => {
      if (!movedIds.has(edge.source) && !movedIds.has(edge.target)) return edge;
      const sourceNode = byId.get(edge.source);
      const targetNode = byId.get(edge.target);
      if (!sourceNode || !targetNode) return edge;
      const edgeData = (edge.data ?? {}) as Record<string, unknown>;
      if (edgeData.hiddenInMatrix === true) return edge;
      if (edgeData.preserveHandles === true) return edge;
      const mode = ((edgeData.layoutMode ?? (sourceNode.data as Record<string, unknown>).layoutMode ?? "freeForm") as LayoutMode);
      const route = routeForMode(mode, sourceNode, targetNode);
      return { ...edge, sourceHandle: route.sourceHandle, targetHandle: route.targetHandle };
    });
    useCanvasStore.setState({ edges: reroutedEdges });
    dragStartRef.current = null;
    const ui = useUIStore.getState();
    ui.setCanvasDragging(false);
    if (ui.moveOnlyNodeId && movedIds.has(ui.moveOnlyNodeId)) ui.setMoveOnlyNodeId(null);
    state.setSaveStatus("unsaved");
    // Translating a complete Matrix does not change its geometry. Reflowing
    // here can apply newly measured text sizes and resize cells on mouse-up.
    if (drag?.matrixRootId && !movedIds.has(drag.matrixRootId)) {
      state.scheduleMatrixReflow(drag.matrixRootId);
    }
  }, [screenToFlowPosition]);

  const onNodeClick = useCallback((event: React.MouseEvent, node: Node) => {
    if (useUIStore.getState().presentationMode) return;
    if (useUIStore.getState().relationshipSelection) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    const groupId = (node.data as Record<string, unknown> | undefined)?.groupId;
    if (typeof groupId !== "string" || event.metaKey || event.ctrlKey || event.shiftKey) return;
    useCanvasStore.setState((state) => {
      const currentLayersById = canvasLayerById(state.layers);
      const groupIds = state.nodes
        .filter((candidate) =>
          (candidate.data as Record<string, unknown> | undefined)?.groupId === groupId
          && isCanvasItemLayerVisible(candidate, currentLayersById)
          && !isNodeLocked(candidate, currentLayersById)
        )
        .map((candidate) => candidate.id);
      if (groupIds.length < 2) return {};
      const selected = new Set(groupIds);
      return {
        nodes: state.nodes.map((candidate) => ({ ...candidate, selected: selected.has(candidate.id) })),
        edges: state.edges.map((edge) => edge.selected ? { ...edge, selected: false } : edge),
        selectedNodeIds: groupIds,
        selectedEdgeIds: [],
      };
    });
  }, []);

  const onEdgesChange: OnEdgesChange = useCallback(
    (changes) => {
      if (!canEdit) return;
      if (useUIStore.getState().relationshipSelection) return;
      const isStructural = changes.some((c) => c.type === "remove" || c.type === "add");
      if (isStructural) {
        useCanvasStore.getState().pushHistory();
        setEdges((eds) => applyEdgeChanges(changes, eds));
      } else {
        useCanvasStore.setState((state) => ({
          edges: applyEdgeChanges(changes, state.edges),
        }));
      }

      if (changes.some((c) => c.type === "select")) {
        const state = useCanvasStore.getState();
        useCanvasStore.setState({
          selectedNodeIds: state.nodes.filter((node) => node.selected).map((node) => node.id),
          selectedEdgeIds: state.edges.filter((edge) => edge.selected).map((edge) => edge.id),
        });
      }
    },
    [canEdit, setEdges]
  );

  const onEdgeClick = useCallback((event: React.MouseEvent, edge: Edge) => {
    if (useUIStore.getState().presentationMode) return;
    if (useUIStore.getState().relationshipSelection) return;
    event.stopPropagation();
    const clickPoint = screenToFlowPosition({ x: event.clientX, y: event.clientY });
    useUIStore.getState().setConnectorClickPoint({ edgeId: edge.id, ...clickPoint });
    const additive = event.metaKey || event.ctrlKey || event.shiftKey;
    useCanvasStore.setState((state) => {
      const logicalEdgeIds = findLogicalConnectorEdgeIds(state.edges, edge.id);
      const selectedEdgeIds = new Set(additive ? state.selectedEdgeIds : []);
      // React Flow applies its selection change before invoking this callback.
      // The event edge is the pre-click snapshot; reading the updated store here
      // would immediately undo an additive selection (and reselect a removal).
      const logicalConnectorSelected = edge.selected === true;
      if (additive && logicalConnectorSelected) {
        logicalEdgeIds.forEach((edgeId) => selectedEdgeIds.delete(edgeId));
      } else {
        logicalEdgeIds.forEach((edgeId) => selectedEdgeIds.add(edgeId));
      }
      const selectedNodeIds = additive ? state.selectedNodeIds : [];
      const selectedNodes = new Set(selectedNodeIds);
      return {
        nodes: state.nodes.map((node) => ({ ...node, selected: selectedNodes.has(node.id) })),
        edges: state.edges.map((candidate) => ({ ...candidate, selected: selectedEdgeIds.has(candidate.id) })),
        selectedNodeIds,
        selectedEdgeIds: Array.from(selectedEdgeIds),
      };
    });
  }, [screenToFlowPosition]);

  const connectionStartRef = useRef<{
    nodeId: string;
    handleId: string | null;
    point: { x: number; y: number };
  } | null>(null);
  const lastCreatedEdgeIdRef = useRef<string | null>(null);
  const pendingReconnectRef = useRef<{
    edgeId: string;
    endpoint: ConnectorEndpoint;
    nodeId: string;
    handleId: string | null;
  } | null>(null);

  const onConnectStart = useCallback((
    event: MouseEvent | TouchEvent,
    params: OnConnectStartParams
  ) => {
    const clientPoint = dragEventClientPoint(event);
    connectionStartRef.current = clientPoint && params.nodeId
      ? {
          nodeId: params.nodeId,
          handleId: params.handleId,
          point: screenToFlowPosition(clientPoint),
        }
      : null;
  }, [screenToFlowPosition]);

  const onConnect = useCallback(
    (connection: {
      source: string; target: string;
      sourceHandle?: string | null; targetHandle?: string | null;
    }) => {
      if (useUIStore.getState().relationshipSelection) return;
      const cs = useCanvasStore.getState();
      const source = cs.nodes.find((n) => n.id === connection.source);
      const targetNode = cs.nodes.find((n) => n.id === connection.target);
      if (isStandaloneFrameNode(source) || isStandaloneFrameNode(targetNode)) {
        toast.info("Frames are containers and cannot be connected.");
        return;
      }
      cs.pushHistory();
      const sourceData = (source?.data ?? {}) as Record<string, unknown>;
      const matrixRoot = typeof sourceData.matrixRootId === "string"
        ? cs.nodes.find((node) => node.id === sourceData.matrixRootId)
        : null;
      const configuredMode = (((matrixRoot?.data as { layoutMode?: LayoutMode } | undefined)?.layoutMode
        ?? sourceData.layoutMode
        ?? "freeForm") as LayoutMode);
      const flowchartEndpoint = source?.type === "shape"
        ? source
        : targetNode?.type === "shape" ? targetNode : null;
      const junctionConnection = source?.type === "junction" || targetNode?.type === "junction";
      const terminatesAtJunction = targetNode?.type === "junction";
      const flowchartConnection = junctionConnection || (!!flowchartEndpoint
        && usesManualFlowchartPlacement(flowchartEndpoint, configuredMode));
      const mode: LayoutMode = flowchartConnection ? "freeForm" : configuredMode;
      const route = source && targetNode ? routeForMode(mode, source, targetNode) : null;
      const hasParent = targetNode && (targetNode.data as { parentId?: string | null }).parentId;
      const recordHierarchy = !!targetNode && !hasParent && !junctionConnection;
      const hiddenInMatrix = mode === "matrix" && !hasParent;
      const hiddenInSunburst = mode === "radial";
      const newEdge: Edge = {
        id: generateId(),
        source: connection.source,
        target: connection.target,
        sourceHandle: connection.sourceHandle ?? route?.sourceHandle ?? undefined,
        targetHandle: connection.targetHandle ?? route?.targetHandle ?? undefined,
        type: "branch",
        hidden: hiddenInMatrix || hiddenInSunburst,
        reconnectable: false,
        markerEnd: terminatesAtJunction
          ? undefined
          : { type: MarkerType.ArrowClosed, color: "#6366f1" },
        data: {
          edgeType: "branch",
          curveStyle: flowchartConnection ? "step" : route?.curveStyle ?? "smooth",
          manualRoute: flowchartConnection,
          preserveHandles: flowchartConnection
            && (!!connection.sourceHandle || !!connection.targetHandle),
          arrowEnd: !terminatesAtJunction,
          hiddenInMatrix,
          hiddenInMatrixFor: hiddenInMatrix ? matrixRoot?.id : undefined,
          hiddenInSunburst,
          hiddenInSunburstFor: hiddenInSunburst ? connection.source : undefined,
          layoutMode: mode,
        },
      };
      lastCreatedEdgeIdRef.current = newEdge.id;
      // Record a new hierarchy relation atomically and select the connection so
      // its direct label editor is immediately available.
      useCanvasStore.setState((state) => ({
        nodes: state.nodes.map((node) => {
          const data = (node.data ?? {}) as Record<string, unknown>;
          if (recordHierarchy && node.id === connection.target) {
            return { ...node, selected: false, data: { ...data, parentId: connection.source } };
          }
          if (recordHierarchy && node.id === connection.source) {
            const childOrder = Array.isArray(data.childOrder) ? data.childOrder as string[] : [];
            return {
              ...node,
              selected: false,
              data: {
                ...data,
                childOrder: childOrder.includes(connection.target)
                  ? childOrder
                  : [...childOrder, connection.target],
              },
            };
          }
          return node.selected ? { ...node, selected: false } : node;
        }),
        edges: [...state.edges.map((edge) => edge.selected ? { ...edge, selected: false } : edge), { ...newEdge, selected: true }],
        selectedNodeIds: [],
        selectedEdgeIds: [newEdge.id],
        saveStatus: "unsaved",
      }));
      if (recordHierarchy) {
        requestAnimationFrame(() => {
          const nextState = useCanvasStore.getState();
          if (mode === "matrix") {
            nextState.scheduleMatrixReflow(connection.source);
          } else if (mode === "list") {
            nextState.scheduleListReflow(connection.source);
          } else if (
            mode === "fromParentFreeForm"
            || mode === "mindMap"
            || mode === "horizontal"
            || mode === "vertical"
            || mode === "topDown"
            || mode === "linear"
          ) {
            nextState.scheduleStructuredReflow(connection.source);
          }
        });
      }
    },
    []
  );

  const onConnectEnd = useCallback((
    event: MouseEvent | TouchEvent,
    connectionState: FinalConnectionState
  ) => {
    const edgeId = lastCreatedEdgeIdRef.current;
    const start = connectionStartRef.current;
    lastCreatedEdgeIdRef.current = null;
    connectionStartRef.current = null;
    if (!edgeId || connectionState.isValid !== true) return;

    const clientPoint = dragEventClientPoint(event);
    const endPoint = clientPoint ? screenToFlowPosition(clientPoint) : null;
    const targetNodeId = connectionState.toNode?.id;
      useCanvasStore.setState((state) => ({
        edges: state.edges.map((edge) => {
          if (edge.id !== edgeId) return edge;
          const edgeData = (edge.data ?? {}) as VidyaEdgeData;
          const automaticLinearConnection = edgeData.layoutMode === "linear"
            && edgeData.manualRoute !== true;
          let anchored = edge;
          if (!automaticLinearConnection && start?.handleId === PERIMETER_HANDLE_ID) {
            const sourceNode = state.nodes.find((node) => node.id === start.nodeId);
            if (sourceNode) {
            anchored = setConnectorEndpointAnchor(
              anchored,
              "source",
              connectorAnchorAtCanvasPoint(sourceNode, getNodeRect(sourceNode), start.point)
            );
          }
        }
          if (
            !automaticLinearConnection
            &&
            endPoint
            && targetNodeId
          && connectionState.toHandle?.id === PERIMETER_HANDLE_ID
        ) {
          const targetNode = state.nodes.find((node) => node.id === targetNodeId);
          if (targetNode) {
            anchored = setConnectorEndpointAnchor(
              anchored,
              "target",
              connectorAnchorAtCanvasPoint(targetNode, getNodeRect(targetNode), endPoint)
            );
          }
        }
        return anchored;
      }),
      saveStatus: "unsaved",
    }));
  }, [screenToFlowPosition]);

  const reconnectingEdgeIdRef = useRef<string | null>(null);
  const onReconnectStart = useCallback((_event: React.MouseEvent, edge: Edge) => {
    reconnectingEdgeIdRef.current = edge.id;
    pendingReconnectRef.current = null;
    useUIStore.getState().setConnectorReconnectActive(true);
  }, []);

  useEffect(() => () => {
    useUIStore.getState().setConnectorReconnectActive(false);
  }, []);

  const isValidConnection = useCallback((connection: Connection | Edge) => {
    return isConnectorConnectionAllowed(
      useCanvasStore.getState().edges,
      connection,
      reconnectingEdgeIdRef.current
    );
  }, []);

  const onReconnect = useCallback((oldEdge: Edge, connection: Connection) => {
    if (useUIStore.getState().relationshipSelection) return;
    const cs = useCanvasStore.getState();
    const source = cs.nodes.find((n) => n.id === connection.source);
    const target = cs.nodes.find((n) => n.id === connection.target);
    if (!source || !target || source.id === target.id) return;

    const sourceChanged = oldEdge.source !== connection.source
      || oldEdge.sourceHandle !== connection.sourceHandle;
    const targetChanged = oldEdge.target !== connection.target
      || oldEdge.targetHandle !== connection.targetHandle;
    const movedEndpoint: ConnectorEndpoint | null = sourceChanged && !targetChanged
      ? "source"
      : targetChanged ? "target" : null;
    const movedNodeId = movedEndpoint === "source" ? connection.source : connection.target;
    const movedHandleId = movedEndpoint === "source"
      ? connection.sourceHandle
      : movedEndpoint === "target" ? connection.targetHandle : null;
    pendingReconnectRef.current = movedEndpoint
      ? {
          edgeId: oldEdge.id,
          endpoint: movedEndpoint,
          nodeId: movedNodeId,
          handleId: movedHandleId,
        }
      : null;

    cs.pushHistory();
    const currentHierarchy = buildHierarchy(cs.nodes, cs.edges);
    const wasHierarchyEdge = currentHierarchy.get(oldEdge.target)?.parentId === oldEdge.source;
    const sourceData = (source.data ?? {}) as Record<string, unknown>;
    const matrixRoot = typeof sourceData.matrixRootId === "string"
      ? cs.nodes.find((node) => node.id === sourceData.matrixRootId)
      : null;
    const configuredMode = (((matrixRoot?.data as { layoutMode?: LayoutMode } | undefined)?.layoutMode
      ?? sourceData.layoutMode
      ?? "freeForm") as LayoutMode);
    const flowchartEndpoint = source.type === "shape" ? source : target.type === "shape" ? target : null;
    const junctionConnection = source.type === "junction" || target.type === "junction";
    const terminatesAtJunction = target.type === "junction";
    const flowchartConnection = junctionConnection || (!!flowchartEndpoint
      && usesManualFlowchartPlacement(flowchartEndpoint, configuredMode));
    const mode: LayoutMode = flowchartConnection ? "freeForm" : configuredMode;
    const route = routeForMode(mode, source, target);
    // Reconnecting a cross-link must not silently rewrite the canonical tree.
    // Only an edge that was already structural transfers parent metadata.
    const hierarchyChanged = wasHierarchyEdge
      && reconnectChangesEndpointNodes(oldEdge, connection);
    const transferHierarchy = hierarchyChanged && !junctionConnection;
    const nextNodes = hierarchyChanged ? cs.nodes.map((node) => {
      const data = node.data as Record<string, unknown>;
      let nextData = data;
      if (node.id === oldEdge.target && data.parentId === oldEdge.source) {
        nextData = { ...nextData, parentId: null };
      }
      if (node.id === oldEdge.source) {
        nextData = {
          ...nextData,
          childOrder: ((nextData.childOrder as string[] | undefined) ?? []).filter((id) => id !== oldEdge.target),
        };
      }
      if (transferHierarchy && node.id === connection.source) {
        const childOrder = (nextData.childOrder as string[] | undefined) ?? [];
        nextData = {
          ...nextData,
          childOrder: childOrder.includes(connection.target) ? childOrder : [...childOrder, connection.target],
        };
      }
      if (transferHierarchy && node.id === connection.target) {
        nextData = { ...nextData, parentId: connection.source };
      }
      return nextData === data ? node : { ...node, data: nextData };
    }) : cs.nodes;
    const nextHierarchy = buildHierarchy(nextNodes, cs.edges.map((edge) => edge.id === oldEdge.id
      ? { ...edge, source: connection.source, target: connection.target }
      : edge));
    const matrixScope = matrixRoot ? new Set(getSubtree(matrixRoot.id, nextHierarchy)) : null;
    const hierarchyEdge = nextHierarchy.get(connection.target)?.parentId === connection.source;
    const hiddenInMatrix = mode === "matrix"
      && !!matrixScope
      && isMatrixHierarchyEdge(
        { source: connection.source, target: connection.target },
        nextHierarchy,
        matrixScope
      );
    const hiddenInSunburst = mode === "radial" && hierarchyEdge;

    const nextEdges = cs.edges.map((edge) => {
      if (edge.id !== oldEdge.id) return edge;
      const edgeData = (edge.data ?? {}) as Record<string, unknown>;
      const baseHidden = !!edge.hidden
        && edgeData.hiddenInMatrix !== true
        && edgeData.hiddenInSunburst !== true;
      let reconnected: Edge = {
        ...edge,
        source: connection.source,
        target: connection.target,
        sourceHandle: connection.sourceHandle ?? route.sourceHandle,
        targetHandle: connection.targetHandle ?? route.targetHandle,
        hidden: baseHidden || hiddenInMatrix || hiddenInSunburst,
        reconnectable: false,
        markerEnd: terminatesAtJunction
          ? undefined
          : edge.markerEnd ?? { type: MarkerType.ArrowClosed, color: "#6366f1" },
        data: {
          ...edgeData,
          waypoints: undefined,
          waypointOrigin: undefined,
          edgeType: "branch",
          curveStyle: edgeData.curveStyle ?? (flowchartConnection ? "step" : route.curveStyle),
          manualRoute: flowchartConnection
            || movedHandleId === PERIMETER_HANDLE_ID
            || edgeData.manualRoute === true,
          preserveHandles: true,
          arrowEnd: !terminatesAtJunction,
          hiddenInMatrix,
          hiddenInMatrixFor: hiddenInMatrix ? matrixRoot?.id : undefined,
          hiddenInSunburst,
          hiddenInSunburstFor: hiddenInSunburst ? connection.source : undefined,
          layoutMode: mode,
        },
      };
      if (movedEndpoint) {
        reconnected = clearConnectorEndpointAnchor(reconnected, movedEndpoint);
      }
      return reconnected;
    });

    useCanvasStore.setState({ nodes: nextNodes, edges: nextEdges, saveStatus: "unsaved" });
    requestAnimationFrame(() => {
      cs.scheduleMatrixReflow(oldEdge.source);
      cs.scheduleMatrixReflow(connection.source);
      if (hierarchyChanged) {
        cs.scheduleStructuredReflow(oldEdge.source);
        cs.scheduleStructuredReflow(connection.source);
      }
    });
  }, []);

  const onReconnectEnd = useCallback((
    event: MouseEvent | TouchEvent,
    _edge: Edge,
    _handleType: "source" | "target",
    connectionState: FinalConnectionState
  ) => {
    const pending = pendingReconnectRef.current;
    reconnectingEdgeIdRef.current = null;
    pendingReconnectRef.current = null;
    useUIStore.getState().setConnectorReconnectActive(false);
    if (
      !pending
      || pending.handleId !== PERIMETER_HANDLE_ID
      || connectionState.isValid !== true
    ) return;
    const clientPoint = dragEventClientPoint(event);
    if (!clientPoint) return;
    const flowPoint = screenToFlowPosition(clientPoint);
    useCanvasStore.setState((state) => ({
      edges: state.edges.map((edge) => {
        if (edge.id !== pending.edgeId) return edge;
        const node = state.nodes.find((candidate) => candidate.id === pending.nodeId);
        if (!node) return edge;
        return setConnectorEndpointAnchor(
          edge,
          pending.endpoint,
          connectorAnchorAtCanvasPoint(node, getNodeRect(node), flowPoint)
        );
      }),
      saveStatus: "unsaved",
    }));
  }, [screenToFlowPosition]);

  const onPaneClick = useCallback(
    (event: React.MouseEvent) => {
      if (useUIStore.getState().presentationMode) return;
      if (useUIStore.getState().relationshipSelection) return;
      const tool = useUIStore.getState().activeTool;
      if (tool === "select" || tool === "pan") {
        useCanvasStore.setState((state) => ({
          edges: state.edges.map((edge) => edge.selected ? { ...edge, selected: false } : edge),
          selectedEdgeIds: [],
        }));
        return;
      }
      const position = screenToFlowPosition({ x: event.clientX, y: event.clientY });
      useCanvasStore.getState().pushHistory();

      let newNode: Node | null = null;
      const id = generateId();
      const defaultFontSize = useCanvasStore.getState().settings.defaultFontSize;

      switch (tool) {
        case "table": {
          const table = createTable();
          newNode = { id, type: "table", position, selected: true, data: { table, text: tablePlainText(table), fontSize: defaultFontSize, tags: [] }, style: { width: 600 } };
          break;
        }
        case "mindmap":
          newNode = { id, type: "shape", position,
            data: { shapeType: "rounded", text: "New Idea", scriptMode: "plain", color: "#818cf8", fontSize: defaultFontSize, tags: [] },
            style: { width: 180 } };
          break;
        case "sticky":
          newNode = { id, type: "sticky", position,
            data: { text: "", color: "yellow", fontSize: defaultFontSize, tags: [] },
            style: { width: 180 } };
          break;
        case "text":
          newNode = { id, type: "text", position,
            data: { text: "", scriptMode: "plain", fontSize: defaultFontSize, tags: [] },
            style: { width: 240 } };
          break;
        case "shape": {
          const sv = useUIStore.getState().shapeVariant ?? "rounded";
          const size = initialShapeSize(sv);
          newNode = { id, type: "shape", position,
            data: { shapeType: sv, text: "", color: "#4262ff", fontSize: defaultFontSize, tags: [], ...(sv === "flower" && { petalCount: 8 }) },
            style: size };
          break;
        }
        case "frame":
          newNode = { id, type: "frame", position,
            data: { title: "Frame", color: "#6366f1", background: "#6366f108", tags: [] },
            style: { width: 400, height: 300 }, zIndex: -1 };
          break;
        case "sanskrit":
          newNode = { id, type: "sanskrit", position,
            data: { title: "Sanskrit Card", devanagari: "", iast: "", displayMode: "both-stacked", tags: [] },
            style: { width: 320 } };
          break;
        case "shloka":
          newNode = { id, type: "shloka", position,
            data: { title: "Śloka", devanagari: "", iast: "", memorizationStatus: "new", tags: [] },
            style: { width: 360 } };
          break;
        case "grammar":
          newNode = { id, type: "grammar", position,
            data: { topic: "Grammar Rule", category: "sandhi", rule: "", examples: [], tags: ["सन्धिः"] },
            style: { width: 300 } };
          break;
      }

      if (newNode) {
        newNode = withRememberedObjectStyle(newNode);
        setNodes((nds) => {
          const next = [...nds.map(node => ({ ...node, selected: false })), { ...newNode!, selected: true }];
          const placements = resolveInsertedNodeCollisions(next, newNode!.id);
          return next.map((n) => placements[n.id] ? { ...n, position: placements[n.id] } : n);
        });
        useUIStore.getState().setActiveTool("select");
        useCanvasStore.getState().setSelectedNodeIds([id]);
      }
    },
    [screenToFlowPosition, setNodes]  // stable deps
  );

  const pastePlainTextOnCanvas = useCallback((value: string) => {
    const text = value.replace(/\r\n/g, "\n").trimEnd();
    if (!text.trim()) return;
    const bounds = document.querySelector<HTMLElement>(".vidya-canvas-bg")?.getBoundingClientRect();
    const pointer = lastPointerScreenRef.current;
    const pointerInsideCanvas = !!bounds && !!pointer
      && pointer.x >= bounds.left && pointer.x <= bounds.right
      && pointer.y >= bounds.top && pointer.y <= bounds.bottom;
    const screenPoint = pointerInsideCanvas && pointer
      ? pointer
      : bounds
        ? { x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 }
        : { x: window.innerWidth / 2, y: window.innerHeight / 2 };
    const flowPoint = screenToFlowPosition(screenPoint);
    const id = generateId();
    const store = useCanvasStore.getState();
    const newNode: Node = {
      id,
      type: "text",
      position: { x: flowPoint.x - 140, y: flowPoint.y - 28 },
      data: {
        text,
        richText: plainTextToRichText(text),
        fontSize: store.settings.defaultFontSize,
        autoSizeMode: "smart",
        scriptMode: "plain",
        tags: [],
      },
      style: { width: 280 },
      selected: true,
    };

    store.pushHistory();
    useCanvasStore.setState((state) => {
      const candidateNodes = [...state.nodes, newNode];
      const placements = resolveInsertedNodeCollisions(candidateNodes, id);
      return {
        nodes: preserveAttachedExternalNoteOffsets(
          state.nodes,
          candidateNodes.map((node) => ({
            ...node,
            selected: node.id === id,
            ...(placements[node.id] ? { position: placements[node.id] } : {}),
          }))
        ),
        edges: state.edges.map((edge) => edge.selected ? { ...edge, selected: false } : edge),
        selectedNodeIds: [id],
        selectedEdgeIds: [],
        saveStatus: "unsaved",
      };
    });
    toast.success("Pasted text as a new text object.", {
      action: { label: "Undo", onClick: () => useCanvasStore.getState().undo() },
    });
  }, [screenToFlowPosition]);

  useEffect(() => {
    // Only canvas targets qualify. Sidebar inputs and highlighted text keep native clipboard behavior.
    const templateTarget = (event: ClipboardEvent) => {
      const active = document.activeElement;
      if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) return;
      if (window.getSelection()?.toString()) return;
      const element = event.target instanceof Element ? event.target : active;
      const owner = element?.closest<HTMLElement>(".react-flow__node");
      if (!owner && !shouldHandleCanvasClipboard(event.target, active)) return;
      const store = useCanvasStore.getState();
      if (store.selectedNodeIds.length > 1) return;
      const node = owner ? store.nodes.find(item => item.id === owner.dataset.id) : store.selectedNodeIds.length === 1 ? store.nodes.find(item => item.id === store.selectedNodeIds[0]) : undefined;
      if (!node || !store.selectedNodeIds.includes(node.id)) return;
      const cellElement = element?.closest<HTMLElement>("[data-cell-row][data-cell-column]");
      const selectedCell = useUIStore.getState().selectedTableCell;
      const cell = cellElement ? { rowId: cellElement.dataset.cellRow!, columnId: cellElement.dataset.cellColumn! } : selectedCell?.nodeId === node.id ? selectedCell : undefined;
      const objectField = useUIStore.getState().selectedObjectField;
      const field = element?.closest<HTMLElement>("[data-object-text-field]")?.dataset.objectTextField ?? (objectField?.nodeId === node.id ? objectField.field : undefined);
      return { node, cell, field };
    };
    const isRowClipboard = () =>
      document.activeElement?.closest('[data-select-template-row][aria-pressed="true"], [data-template-row-actions]');
    const copyTemplate = (event: ClipboardEvent) => {
      if (event.defaultPrevented || useUIStore.getState().presentationMode || !event.clipboardData) return;
      if (isRowClipboard()) return;
      const target = templateTarget(event);
      if (!target) return;
      const content = copyTemplateContent(target.node, useCanvasStore.getState().settings.cardTemplates ?? [], target.cell, target.field);
      if (!content) return;
      if (!target.cell) useCanvasStore.getState().copySelected();
      const textNode = pasteTemplateContent({ id: "template-copy", type: "text", position: { x: 0, y: 0 }, data: {} }, content);
      event.clipboardData.setData(TEMPLATE_CLIPBOARD_MIME, JSON.stringify(content));
      const store = useCanvasStore.getState();
      const objectSelection = target.cell
        ? { nodes: [textNode], edges: [] }
        : selectionWithHierarchyDescendants(store.nodes, store.edges, [target.node.id]);
      event.clipboardData.setData(MANOJALAM_NODES_MIME, serializeManojalamClipboard(createManojalamClipboardPayload(objectSelection.nodes, objectSelection.edges, [target.cell ? textNode.id : target.node.id])));
      event.clipboardData.setData("text/plain", String(textNode.data.text ?? ""));
      event.clipboardData.setData("text/html", String(textNode.data.richText ?? ""));
      event.preventDefault(); event.stopImmediatePropagation();
    };
    const pasteTemplate = (event: ClipboardEvent) => {
      if (!canEdit || event.defaultPrevented || isRowClipboard() || useUIStore.getState().presentationMode || !event.clipboardData) return;
      const content = parseTemplateClipboard(event.clipboardData.getData(TEMPLATE_CLIPBOARD_MIME));
      const target = templateTarget(event);
      if (!content) return;
      const objects = parseManojalamClipboard(event.clipboardData.getData(MANOJALAM_NODES_MIME));
      const owner = (event.target instanceof Element ? event.target : document.activeElement)?.closest(".react-flow__node");
      if (objects && (!target || (!target.cell && objects.nodes.some(node => node.id === target.node.id)))
        && !window.getSelection()?.toString() && (owner || shouldHandleCanvasClipboard(event.target, document.activeElement))) {
        event.preventDefault(); event.stopImmediatePropagation();
        requestObjectPaste(objects);
        return;
      }
      if (!target) return;
      const store = useCanvasStore.getState();
      if (store.layers.some(layer => layer.id === target.node.data.layerId && layer.locked)) return;
      const next = pasteTemplateContent(target.node, content, target.cell, target.field);
      if (next === target.node) return;
      event.preventDefault(); event.stopImmediatePropagation();
      store.pushHistory();
      store.updateNodeData(next.id, next.data);
      toast.success("Pasted template and values.");
    };
    const handleCopy = (event: ClipboardEvent) => {
      if (event.defaultPrevented || window.getSelection()?.toString()) return;
      if (useUIStore.getState().presentationMode) return;
      if (!shouldHandleCanvasClipboard(event.target, document.activeElement)) return;
      const store = useCanvasStore.getState();
      if (!event.clipboardData || !store.selectedNodeIds.length) return;
      const {
        nodes: selectedNodes,
        edges: selectedEdges,
      } = selectionWithHierarchyDescendants(
        store.nodes,
        store.edges,
        store.selectedNodeIds
      );
      if (!selectedNodes.length) return;
      const payload = createManojalamClipboardPayload(selectedNodes, selectedEdges, store.selectedNodeIds);
      try {
        event.clipboardData.setData(MANOJALAM_NODES_MIME, serializeManojalamClipboard(payload));
      } catch {
        // Some mobile browsers reject custom types; plain text still works.
      }
      event.clipboardData.setData("text/plain", selectedNodes.map((node) => {
        const data = (node.data ?? {}) as Record<string, unknown>;
        return String(data.text ?? data.title ?? data.devanagari ?? "");
      }).filter(Boolean).join("\n"));
      event.preventDefault();
      store.copySelected();
    };

    // Capture image paste before a node's text editor can consume or ignore it.
    // Ordinary text and sidebar fields retain their own native paste behavior.
    const pasteImages = (event: ClipboardEvent) => {
      if (!canEdit || event.defaultPrevented || isRowClipboard() || useUIStore.getState().presentationMode) return;
      const clipboard = event.clipboardData;
      if (!clipboard || clipboard.getData(MANOJALAM_NODES_MIME) || clipboard.getData(TEMPLATE_CLIPBOARD_MIME)) return;
      const element = event.target instanceof Element ? event.target : document.activeElement;
      const owner = element?.closest<HTMLElement>(".react-flow__node");
      if (!owner && !shouldHandleCanvasClipboard(event.target, document.activeElement)) return;
      const images = Array.from(clipboard.files).filter(file => file.type.startsWith("image/"));
      if (!images.length) {
        for (const item of Array.from(clipboard.items)) {
          if (item.kind !== "file" || !item.type.startsWith("image/")) continue;
          const file = item.getAsFile();
          if (file) images.push(file);
        }
      }
      if (!images.length) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const ids = useCanvasStore.getState().selectedNodeIds;
      if (ids.length > 1) {
        toast.error("Select one element to attach the image, or click empty canvas to paste it on the board.");
        return;
      }
      void addBoardImages(images, ids[0] ?? owner?.dataset.id, undefined, lastPointerScreenRef.current ? screenToFlowPosition(lastPointerScreenRef.current) : undefined);
    };

    const handlePaste = (event: ClipboardEvent) => {
      if (!canEdit || event.defaultPrevented || isRowClipboard()) return;
      if (useUIStore.getState().presentationMode) return;
      const clipboard = event.clipboardData;
      if (!clipboard) return;
      const nodePayload = parseManojalamClipboard(clipboard.getData(MANOJALAM_NODES_MIME));
      const owner = (event.target instanceof Element ? event.target : document.activeElement)?.closest<HTMLElement>(".react-flow__node");
      const copyingObject = !!nodePayload && !!owner && !window.getSelection()?.toString()
        && (nodePayload.nodes.some(node => node.id === owner.dataset.id) || !useCanvasStore.getState().selectedNodeIds.includes(owner.dataset.id!));
      if (!copyingObject && !shouldHandleCanvasClipboard(event.target, document.activeElement)) return;
      if (nodePayload) {
        event.preventDefault();
        event.stopPropagation();
        requestObjectPaste(nodePayload);
        return;
      }

      const plainText = clipboard.getData("text/plain");
      if (!plainText.trim()) return;
      event.preventDefault();
      event.stopPropagation();
      pastePlainTextOnCanvas(plainText);
    };

    window.addEventListener("copy", copyTemplate, true);
    window.addEventListener("paste", pasteImages, true);
    window.addEventListener("paste", pasteTemplate, true);
    window.addEventListener("copy", handleCopy);
    window.addEventListener("paste", handlePaste);
    return () => {
      window.removeEventListener("copy", copyTemplate, true);
      window.removeEventListener("paste", pasteImages, true);
      window.removeEventListener("paste", pasteTemplate, true);
      window.removeEventListener("copy", handleCopy);
      window.removeEventListener("paste", handlePaste);
    };
  }, [canEdit, pastePlainTextOnCanvas, screenToFlowPosition]);

  // ── Keyboard shortcuts ─────────────────────────────────────────────
  // CRITICAL FIX: use getState() instead of subscribing to `store`
  // so canvas edits do not reinstall the keyboard handlers.
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || useUIStore.getState().searchPanelOpen) return;
      // Tab, Enter and Space navigate and activate controls in the inspector.
      if (e.target instanceof Element && e.target.closest("#board-properties") && !e.ctrlKey && !e.metaKey && e.key !== "Escape") return;
      if (!shouldHandleCanvasClipboard(e.target, document.activeElement)) return;
      if (useUIStore.getState().presentationMode) return;

      if (e.code === "Space") { setSpacePressed(true); e.preventDefault(); return; }

      const mod = e.metaKey || e.ctrlKey;
      const cs  = useCanvasStore.getState();
      const ui  = useUIStore.getState();

      if (mod && e.key.toLowerCase() === "f" && !e.shiftKey) {
        e.preventDefault();
        ui.setSearchPanelOpen(true);
        return;
      }

      if (!canEdit) {
        if (e.key === "f" || e.key === "F") {
          e.preventDefault();
          if (mod) ui.setSearchPanelOpen(true);
          else fitBoard();
        } else if (e.key === "+" || e.key === "=") {
          e.preventDefault();
          zoomByStep(0.1);
        } else if (e.key === "-") {
          e.preventDefault();
          zoomByStep(-0.1);
        }
        return;
      }

      if (ui.relationshipSelection) {
        if (e.key === "Escape") {
          e.preventDefault();
          useUIStore.setState({ relationshipSelection: null });
        } else if (e.key === "Enter") {
          e.preventDefault();
          window.dispatchEvent(new Event("vidya:commit-relationships"));
        } else if (e.key === "+" || e.key === "=") {
          e.preventDefault();
          zoomByStep(0.1);
        } else if (e.key === "-") {
          e.preventDefault();
          zoomByStep(-0.1);
        } else if (!mod && (e.key === "f" || e.key === "F")) {
          e.preventDefault();
          fitBoard();
        }
        return;
      }

      if (mod && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "b") {
        // A selected Matrix cell is an object, not an active text editor.
        // Use the same whole-object formatting as the toolbar. Table cells
        // handle their own shortcut inside their active editor.
        const layersById = canvasLayerById(cs.layers);
        const targets = cs.nodes.filter(node => cs.selectedNodeIds.includes(node.id)
          && node.type !== "table" && !node.hidden
          && !isNodeLocked(node, layersById)
          && isCanvasItemLayerVisible(node, layersById)
          && supportsSelectionTextStyle(node));
        if (!targets.length) return;
        e.preventDefault();
        if (e.repeat) return;
        const value = targets.every(node => selectionNodeTextStyleValue(node, "fontWeight") === "bold")
          ? "normal" : "bold";
        cs.pushHistory();
        for (const node of targets) {
          cs.updateNodeData(node.id, selectionNodeTextStylePatch(node, "fontWeight", value,
            normalizeWholeTextFormat(node.data, "fontWeight", value)));
        }
        return;
      }
      if (mod && e.key.toLowerCase() === "a") {
        // Ctrl/Cmd+A belongs to the board only. Text inputs and TipTap
        // editors were filtered above, so their native select-all remains
        // untouched. Select visible nodes and connectors as one board set.
        e.preventDefault();
        const currentLayersById = canvasLayerById(cs.layers);
        const { nodeIds: selectableNodeIds, edgeIds: selectableEdgeIds } = visibleBoardSelection(
          cs.nodes.filter((node) =>
            isCanvasItemLayerVisible(node, currentLayersById)
            && !isCanvasItemLayerLocked(node, currentLayersById)
          ),
          cs.edges.filter((edge) =>
            isCanvasItemLayerVisible(edge, currentLayersById)
            && !isCanvasItemLayerLocked(edge, currentLayersById)
          )
        );
        const nodeIds = new Set(selectableNodeIds);
        const edgeIds = new Set(selectableEdgeIds);
        useCanvasStore.setState((state) => ({
          nodes: state.nodes.map((node) => ({
            ...node,
            selected: nodeIds.has(node.id),
          })),
          edges: state.edges.map((edge) => ({
            ...edge,
            selected: edgeIds.has(edge.id),
          })),
          selectedNodeIds: selectableNodeIds,
          selectedEdgeIds: selectableEdgeIds,
        }));
      }
      else if (mod && e.shiftKey && e.key === "z") { e.preventDefault(); cs.redo(); }
      else if (mod && e.key === "z")           { e.preventDefault(); cs.undo(); }
      else if (mod && e.key === "s")           { e.preventDefault(); flushSave(); }
      else if (mod && e.key === "d")           { e.preventDefault(); cs.duplicateSelected(); }
      else if ((e.key === "Delete" || e.key === "Backspace") && !mod) { cs.deleteSelected(); }
      else if (e.key === "Tab") {
        const selectedNode = cs.nodes.find((node) => node.id === cs.selectedNodeIds[0]);
        if (selectedNode && !["relationshipDiagram", "sunburst", "frame", "junction"].includes(selectedNode.type ?? "")) {
          e.preventDefault();
          cs.createChildNode(selectedNode.id);
        }
      }
      else if (e.key === "Enter" && !e.shiftKey) {
        const selectedNode = cs.nodes.find((node) => node.id === cs.selectedNodeIds[0]);
        if (selectedNode && !["relationshipDiagram", "sunburst", "frame", "junction"].includes(selectedNode.type ?? "")) {
          e.preventDefault();
          cs.createSiblingNode(selectedNode.id);
        }
      }
      else if (e.key === "Escape") { ui.setActiveTool("select"); ui.setTouchSelectionMode(false); }
      else if (!mod && (e.key === "f" || e.key === "F")) { fitBoard(); }
      else if (e.key === "+" || e.key === "=") { zoomByStep(0.1); }
      else if (e.key === "-")                  { zoomByStep(-0.1); }
      else if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key) && cs.selectedNodeIds.length) {
        e.preventDefault();
        if (!e.repeat) cs.pushHistory();
        const amount = e.shiftKey ? 10 : 1;
        const dx = e.key === "ArrowLeft" ? -amount : e.key === "ArrowRight" ? amount : 0;
        const dy = e.key === "ArrowUp" ? -amount : e.key === "ArrowDown" ? amount : 0;
        const selected = new Set(cs.selectedNodeIds);
        useCanvasStore.setState((state) => ({
          nodes: preserveAttachedExternalNoteOffsets(
            state.nodes,
            state.nodes.map((node) => selected.has(node.id)
              ? { ...node, position: { x: node.position.x + dx, y: node.position.y + dy } }
              : node)
          ),
          saveStatus: "unsaved",
        }));
      }
      else if (!mod && !e.shiftKey && e.key.length === 1) {
        const shortcuts: Record<string, string> = { v:"select", h:"pan", m:"mindmap", s:"sticky", t:"text", c:"connector", r:"shape" };
        const t = shortcuts[e.key.toLowerCase()];
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        if (t) ui.setActiveTool(t as any);
      }

      if (mod && e.key === "k") { e.preventDefault(); ui.setCommandPaletteOpen(true); }
    };

    const handleKeyUp = (e: KeyboardEvent) => { if (e.code === "Space") setSpacePressed(false); };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
    };
  }, [canEdit, fitBoard, flushSave, zoomByStep]);

  const bgVariant =
    settings.background === "grid"  ? BackgroundVariant.Lines :
    settings.background === "dots"  ? BackgroundVariant.Dots  : undefined;
  const gridSpacing = settings.gridSpacing ?? settings.gridSize ?? DEFAULT_BOARD_SETTINGS.gridSpacing ?? 32;
  const canvasBackgroundColor = boardColorCssValue(
    settings.canvasBackgroundColor,
    "canvas",
    settings.canvasBackgroundMode
  );
  const canvasTextureStyle = boardTextureStyle(settings.canvasTexture);
  const gridColor = boardColorCssValue(settings.gridColor, "grid", settings.gridColorMode);

  const clearLongPressPan = useCallback(() => {
    if (longPressPanRef.current) window.clearTimeout(longPressPanRef.current.timeout);
    longPressPanRef.current = null;
  }, []);

  // Resolve modified object clicks before child editors replace the selection.
  const modifiedObjectClick = useRef<{ id: string; x: number; y: number } | null>(null);
  const captureObjectSelection = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    modifiedObjectClick.current = null;
    if (event.button !== 0 || !(event.shiftKey || event.ctrlKey || event.metaKey)) return false;
    const ui = useUIStore.getState();
    if (!canEdit || ui.presentationMode || ui.relationshipSelection || ui.activeTool !== "select") return false;
    const target = event.target instanceof Element ? event.target : null;
    const element = target?.closest<HTMLElement>(".react-flow__node[data-id]");
    if (!element || !target) return false;
    const moveHandle = target.closest('[aria-label="Move object"], [aria-label="Move table"]');
    if (!moveHandle && target.closest('button, input, textarea, select, a[href], .react-flow__handle, .react-flow__resize-control, [data-template-toggle]')) return false;
    const state = useCanvasStore.getState();
    const node = state.nodes.find(item => item.id === element.dataset.id);
    if (!node || node.selectable === false || isNodeLocked(node, canvasLayerById(state.layers))) return false;
    const singleSelected = state.selectedNodeIds.length === 1 && state.selectedNodeIds[0] === node.id;
    const editor = target.closest('[contenteditable="true"]');
    if (event.shiftKey && !event.ctrlKey && !event.metaKey && singleSelected && !moveHandle
      && (node.type === "table" || (editor && editor.contains(document.activeElement)))) return false;
    modifiedObjectClick.current = { id: node.id, x: event.clientX, y: event.clientY };
    event.preventDefault();
    event.stopPropagation();
    return true;
  }, [canEdit]);
  const onObjectClickCapture = useCallback((event: React.MouseEvent<HTMLDivElement>) => {
    const click = modifiedObjectClick.current;
    modifiedObjectClick.current = null;
    if (!click) return;
    event.preventDefault();
    event.stopPropagation();
    if (Math.hypot(event.clientX - click.x, event.clientY - click.y) > 5) return;
    useCanvasStore.setState(state => {
      const ids = new Set(state.selectedNodeIds);
      if (ids.has(click.id)) ids.delete(click.id); else ids.add(click.id);
      return { nodes: state.nodes.map(node => node.selected === ids.has(node.id) ? node : { ...node, selected: ids.has(node.id) }), selectedNodeIds: [...ids] };
    });
  }, []);

  const onPointerDownCapture = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    if (captureObjectSelection(event)) return;
    lastPointerScreenRef.current = { x: event.clientX, y: event.clientY };
    const target = event.target instanceof Element ? event.target : null;
    const boardId = useCanvasStore.getState().board?.id;
    if (boardId && (target?.closest(".react-flow__node") || target?.classList.contains("react-flow__pane"))) {
      rememberImageInsertionPoint(boardId, screenToFlowPosition(lastPointerScreenRef.current));
    }
    if (!isTouchDevice || (event.pointerType !== "touch" && event.pointerType !== "pen")) return;
    if (touchSelectionMode) return;
    if (!event.isPrimary || activeTool === "pen" || activeTool === "connector" || useUIStore.getState().drawingModeNodeId) return;
    if (shouldSkipLongPressPan(event.target)) return;

    clearLongPressPan();
    const start = { x: event.clientX, y: event.clientY };
    const viewport = getViewport();
    const pointerId = event.pointerId;
    const timeout = window.setTimeout(() => {
      const current = longPressPanRef.current;
      if (current?.pointerId === pointerId) current.active = true;
    }, LONG_PRESS_PAN_MS);

    longPressPanRef.current = {
      pointerId,
      start,
      startViewport: viewport,
      lastViewport: viewport,
      active: false,
      timeout,
    };
  }, [activeTool, captureObjectSelection, clearLongPressPan, getViewport, isTouchDevice, touchSelectionMode, screenToFlowPosition]);

  const onPointerMoveCapture = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    lastPointerScreenRef.current = { x: event.clientX, y: event.clientY };
    const pan = longPressPanRef.current;
    if (!pan || pan.pointerId !== event.pointerId) return;

    const dx = event.clientX - pan.start.x;
    const dy = event.clientY - pan.start.y;
    if (!pan.active) {
      if (Math.hypot(dx, dy) > LONG_PRESS_CANCEL_DISTANCE) clearLongPressPan();
      return;
    }

    const nextViewport = {
      x: pan.startViewport.x + dx,
      y: pan.startViewport.y + dy,
      zoom: pan.startViewport.zoom,
    };
    pan.lastViewport = nextViewport;
    suppressNextContextMenuRef.current = true;
    void setFlowViewport(nextViewport, { duration: 0 });
    event.preventDefault();
    event.stopPropagation();
  }, [clearLongPressPan, setFlowViewport]);

  const onPointerEndCapture = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    const pan = longPressPanRef.current;
    if (!pan || pan.pointerId !== event.pointerId) return;
    if (pan.active && !presentationMode) setStoredViewport(pan.lastViewport);
    clearLongPressPan();
  }, [clearLongPressPan, presentationMode, setStoredViewport]);

  const onContextMenuCapture = useCallback((event: React.MouseEvent<HTMLDivElement>) => {
    if (!suppressNextContextMenuRef.current) return;
    suppressNextContextMenuRef.current = false;
    event.preventDefault();
    event.stopPropagation();
  }, []);

  const onTouchStartCapture = useCallback((event: React.TouchEvent<HTMLDivElement>) => {
    if (useUIStore.getState().activeTool === "pen" || !isTouchDevice || event.touches.length !== 2) return;
    clearLongPressPan();
    const pair = touchPair(event.touches);
    if (!pair || pair.distance <= 0) return;
    const viewport = getViewport();
    pinchRef.current = {
      distance: pair.distance,
      flowCenter: screenToFlowPosition(pair.center),
      startZoom: viewport.zoom,
    };
    event.preventDefault();
    event.stopPropagation();
  }, [clearLongPressPan, getViewport, isTouchDevice, screenToFlowPosition]);

  const onTouchMoveCapture = useCallback((event: React.TouchEvent<HTMLDivElement>) => {
    const pinch = pinchRef.current;
    if (!isTouchDevice || !pinch || event.touches.length !== 2) return;
    const pair = touchPair(event.touches);
    if (!pair || pair.distance <= 0) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const localCenter = {
      x: pair.center.x - bounds.left,
      y: pair.center.y - bounds.top,
    };
    const zoom = Math.max(MIN_CANVAS_ZOOM, Math.min(MAX_CANVAS_ZOOM, pinch.startZoom * (pair.distance / pinch.distance)));
    void setFlowViewport({
      x: localCenter.x - pinch.flowCenter.x * zoom,
      y: localCenter.y - pinch.flowCenter.y * zoom,
      zoom,
    }, { duration: 0 });
    event.preventDefault();
    event.stopPropagation();
  }, [isTouchDevice, setFlowViewport]);

  const onTouchEndCapture = useCallback((event: React.TouchEvent<HTMLDivElement>) => {
    if (!pinchRef.current || event.touches.length >= 2) return;
    pinchRef.current = null;
    if (!presentationMode) setStoredViewport(getViewport());
  }, [getViewport, presentationMode, setStoredViewport]);

  const onSelectionDragStart = useCallback<SelectionDragHandler>((event, selected) => {
    if (selected[0]) onNodeDragStart(event.nativeEvent ?? event, selected[0]);
  }, [onNodeDragStart]);
  const onSelectionDrag = useCallback<SelectionDragHandler>((event, selected) => {
    if (selected[0]) onNodeDrag(event.nativeEvent ?? event, selected[0]);
  }, [onNodeDrag]);
  const onSelectionDragStop = useCallback<SelectionDragHandler>((event, selected) => {
    if (selected[0]) onNodeDragStop(event.nativeEvent ?? event, selected[0]);
  }, [onNodeDragStop]);
  const onMoveEnd = useCallback((_event: MouseEvent | TouchEvent | null, viewport: Viewport) => {
    if (!presentationMode) setStoredViewport(viewport);
  }, [presentationMode, setStoredViewport]);

  return (
    <>
    <ReactFlow
      data-board-export-root
      data-board-label-box-guides={!presentationMode && settings.showLabelBoxGuides === true ? "true" : undefined}
      nodes={displayNodes}
      edges={displayEdges}
      onNodesChange={onNodesChange}
      onEdgesChange={onEdgesChange}
      onConnect={onConnect}
      onConnectStart={onConnectStart}
      onConnectEnd={onConnectEnd}
      onClickConnectStart={onConnectStart}
      onClickConnectEnd={onConnectEnd}
      isValidConnection={isValidConnection}
      onReconnect={onReconnect}
      onReconnectStart={onReconnectStart}
      onReconnectEnd={onReconnectEnd}
      onEdgeClick={onEdgeClick}
      onPaneClick={onPaneClick}
      onNodeClick={onNodeClick}
      onNodeDragStart={onNodeDragStart}
      onNodeDrag={onNodeDrag}
      onNodeDragStop={onNodeDragStop}
      onSelectionDragStart={onSelectionDragStart}
      onSelectionDrag={onSelectionDrag}
      onSelectionDragStop={onSelectionDragStop}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      connectionMode={ConnectionMode.Loose}
      connectOnClick
      connectionLineStyle={CANVAS_CONNECTION_STYLE}
      nodesDraggable={canEdit && !presentationMode && !relationshipSelection}
      nodesConnectable={canEdit && !presentationMode && !relationshipSelection}
      elementsSelectable={canEdit && !presentationMode && !relationshipSelection}
      edgesReconnectable={false}
      minZoom={MIN_CANVAS_ZOOM}
      maxZoom={MAX_CANVAS_ZOOM}
      onlyRenderVisibleElements={!boardExportRequest}
      defaultViewport={initialViewport}
      fitViewOptions={CANVAS_FIT_OPTIONS}
      snapToGrid={false}
      panOnDrag={presentationMode
        ? PAN_ALL_BUTTONS
        : !canEdit
        ? PAN_ALL_BUTTONS
        : relationshipSelection
        ? PAN_ALL_BUTTONS
        : isTouchDevice
          ? !touchSelectionMode
          : activeTool === "pan" || spacePressed ? PAN_ALL_BUTTONS : PAN_AUXILIARY_BUTTONS}
      selectionOnDrag={canEdit && !presentationMode && !relationshipSelection && (touchSelectionMode || (!isTouchDevice && activeTool === "select"))}
      selectionMode={SelectionMode.Partial}
      multiSelectionKeyCode={CANVAS_MULTI_SELECTION_KEYS}
      panOnScroll
      zoomOnScroll
      zoomOnPinch
      zoomOnDoubleClick={false}
      noPanClassName={isTouchDevice ? "rf-no-pan" : "nopan"}
      preventScrolling
      nodeClickDistance={isTouchDevice ? 8 : 0}
      paneClickDistance={isTouchDevice ? 8 : 0}
      nodeDragThreshold={isTouchDevice ? 6 : 3}
      connectionRadius={isTouchDevice ? 42 : 28}
      deleteKeyCode={null}
      onClickCapture={onObjectClickCapture}
      onPointerDownCapture={onPointerDownCapture}
      onPointerMoveCapture={onPointerMoveCapture}
      onPointerUpCapture={onPointerEndCapture}
      onPointerCancelCapture={onPointerEndCapture}
      onContextMenuCapture={onContextMenuCapture}
      onTouchStartCapture={onTouchStartCapture}
      onTouchMoveCapture={onTouchMoveCapture}
      onTouchEndCapture={onTouchEndCapture}
      onTouchCancelCapture={onTouchEndCapture}
      defaultEdgeOptions={CANVAS_EDGE_OPTIONS}
      onMoveEnd={onMoveEnd}
      className="vidya-canvas-bg"
      data-board-link-color={normalizeHexColor(settings.linkColor) ?? undefined}
      style={{
        fontFamily: settings.defaultFont,
        "--board-canvas-bg": canvasBackgroundColor,
        "--board-link-color": normalizeHexColor(settings.linkColor) ?? undefined,
        ...canvasTextureStyle,
      } as React.CSSProperties}
    >
      {bgVariant !== undefined && (
        <AdaptiveBackground variant={bgVariant} baseGap={gridSpacing} color={gridColor} />
      )}
      {canEdit && !presentationMode && <CanvasHandwriting />}
      <ListTreeConnectors />
      <StructuredTreeConnectors />
      {canEdit && !presentationMode && !relationshipSelection && <SelectionToolbar />}
      {canEdit && !presentationMode && !relationshipSelection && <MatrixResizeHandles />}
      {canEdit && !presentationMode && !relationshipSelection && activeTool === "select" && <SelectedObjectDragSurfaces nodes={displayNodes} />}
      <NodeMediaLayer nodes={displayNodes} />
      {canEdit && !presentationMode && <RelationshipSelectionToolbar />}
      {canEdit && !presentationMode && <AlignmentGuides guides={guides} />}
      {!presentationMode && <CanvasZoomControls onFit={() => fitBoard(300)} />}
      {!presentationMode && <MiniMap nodeColor={(n) => (n.data as { color?: string })?.color ?? "#6366f1"}
        maskColor="rgba(0,0,0,0.06)" position="bottom-right" pannable zoomable />}
      {presentationMode && (
        <PresentationControls nodes={displayNodes} stops={presentationStops} />
      )}
    </ReactFlow>
    {!presentationMode && <RelationshipDiagramDialog />}
    {!presentationMode && boardExportRequest && (
      <ExportDialog request={boardExportRequest} nodes={layerResolvedNodes} edges={layerResolvedEdges} />
    )}
    {!presentationMode && <HierarchyDeleteDialog />}
    {!presentationMode && canEdit && <ObjectPasteDialog key={boardId} />}
    </>
  );
}

export function VidyaCanvas({
  boardId,
  canEdit = true,
}: {
  boardId: string;
  canEdit?: boolean;
}) {
  return (
    <ReactFlowProvider>
      <div className="h-full w-full">
        <VidyaCanvasInner boardId={boardId} canEdit={canEdit} />
      </div>
    </ReactFlowProvider>
  );
}
