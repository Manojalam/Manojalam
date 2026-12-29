"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { FileImage, FileText, FileType2, Gauge, ImageDown, Layers3, Link2 } from "lucide-react";
import { useViewport, type Edge, type Node } from "@xyflow/react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  resolveExportTargetWithBounds,
  resolveSelectedSubtreeRoots,
} from "@/lib/export/bounds";
import { ExportError } from "@/lib/export/errors";
import { exportNameOverride } from "@/lib/export/filename";
import { visualExportTitle } from "@/lib/export/selection-title";
import { createPngExportPlan } from "@/lib/export/limits";
import { exportBoardVisual } from "@/lib/export/pipeline";
import { downloadBoardPdf } from "@/lib/export/browser-pdf";
import { exportHierarchySections } from "@/lib/export/hierarchy-section-export";
import { orderExportPages, resolveObjectPageExportPlan, type ExportPageOrder } from "@/lib/export/object-pages";
import { groupPdfObjects, resolvePdfObjectPageLayouts, type PdfObjectArrangement, type PdfObjectPageFit } from "@/lib/export/pdf-object-layout";
import {
  resolveHierarchySectionExportPlan,
  type HierarchySectionExportPlan,
} from "@/lib/export/hierarchy-sections";
import {
  exportFormatSupportsTransparency,
  OPAQUE_EXPORT_FALLBACK_BACKGROUND,
  resolveElementExportBackground,
} from "@/lib/export/background";
import { boardTextureStyle } from "@/lib/canvas/board-textures";
import { resolvePdfPageSize, type PdfPaperSize, type PdfPageOrientation } from "@/lib/export/pdf";
import type { ExportFormat, ExportPlan, ExportScope } from "@/lib/export/types";
import { resolvedFoldSectionCount } from "@/lib/layout/child-group-wrap";
import { buildHierarchy } from "@/lib/layout/hierarchy";
import { cn } from "@/lib/utils";
import { useCanvasStore } from "@/store/canvas-store";
import { useUIStore, type BoardExportRequest } from "@/store/ui-store";

type DialogScope = "board" | "selection" | "subtree" | "frame";
type ScaleChoice = "1" | "2" | "3" | "4" | "custom";
type OpaqueFallback = "black" | "white";
type HierarchyOutputMode = "whole" | "folds" | "children";

const DEFAULT_PADDING = 12;
const EMPTY_IDS: string[] = [];

function formatDimension(value: number): string {
  return Math.max(1, Math.ceil(value)).toLocaleString();
}

function formatScale(value: number): string {
  const formatted = value >= 0.01
    ? Number(value.toFixed(2)).toString()
    : Number(value.toPrecision(3)).toString();
  return `${formatted}×`;
}

function readableExportLabel(data: Record<string, unknown>, fallback: string): string {
  const value = [data.text, data.title, data.richText]
    .find((candidate): candidate is string =>
      typeof candidate === "string" && candidate.trim().length > 0);
  return value
    ?.replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 72) || fallback;
}

function preferredHierarchyOutputMode(
  parent: Node | undefined,
  childCount: number
): HierarchyOutputMode {
  if (!parent || childCount < 1) return "whole";
  const data = (parent.data ?? {}) as Record<string, unknown>;
  if (resolvedFoldSectionCount(data, childCount) > 1) return "folds";
  return data.layoutMode === "matrix" ? "children" : "whole";
}

function requestInitialScope(
  request: BoardExportRequest,
  hasSelection: boolean,
  hasSubtree: boolean
): DialogScope {
  if (request.scope === "frame") return "frame";
  if (request.scope === "subtree") return hasSubtree ? "subtree" : "selection";
  if (request.scope === "node") return "selection";
  if (request.scope === "selection") return hasSubtree ? "subtree" : "selection";
  return request.scope === "board"
    ? "board"
    : hasSubtree
      ? "subtree"
      : hasSelection ? "selection" : "board";
}

function reportPreparationFailure(error: unknown): ExportError {
  const exportError = error instanceof ExportError
    ? error
    : new ExportError({
        stage: "resolve-bounds",
        cause: error,
        message: "The selected board content could not be measured for export.",
      });
  console.error("[Manojalam export]", {
    event: "manojalam.export",
    status: "failed",
    timestamp: new Date().toISOString(),
    ...exportError.toJSON(),
  }, exportError.cause ?? exportError);
  return exportError;
}

type ExportDialogProps = { request: BoardExportRequest; nodes: Node[]; edges: Edge[] };

function ExportDialogOpen({ request, nodes, edges }: ExportDialogProps) {
  const close = useUIStore((state) => state.closeBoardExport);
  const selectedNodeIds = useCanvasStore((state) => state.selectedNodeIds);
  const selectedEdgeIds = useCanvasStore((state) => state.selectedEdgeIds);
  const boardTitle = useCanvasStore((state) => state.board?.title ?? "board");
  const exportName = useRef<HTMLInputElement>(null);
  const canvasTexture = useCanvasStore((state) => state.settings.canvasTexture);
  const viewportTransform = useViewport();
  const requestedNodeIds = request.nodeIds?.length ? request.nodeIds : selectedNodeIds;
  const requestedEdgeIds = request.scope === "node" ? EMPTY_IDS : selectedEdgeIds;
  const hasSelection = requestedNodeIds.length > 0 || requestedEdgeIds.length > 0;
  const selectedSubtreeRoots = useMemo(
    () => resolveSelectedSubtreeRoots(requestedNodeIds, nodes, edges),
    [edges, nodes, requestedNodeIds]
  );
  const subtreeRootIds = selectedSubtreeRoots.rootIds;
  const hasSubtree = selectedSubtreeRoots.hasVisibleDescendants;
  const selectedFrameId = request.frameId
    ?? nodes.find((node) => requestedNodeIds.includes(node.id) && node.type === "frame")?.id;
  const hierarchy = useMemo(() => buildHierarchy(nodes, edges), [edges, nodes]);
  const visibleNodeIds = useMemo(
    () => new Set(nodes.filter((node) => node.hidden !== true).map((node) => node.id)),
    [nodes]
  );
  const selectedSectionParentNodes = subtreeRootIds.flatMap((nodeId) => {
    const node = nodes.find((candidate) => candidate.id === nodeId && candidate.hidden !== true);
    const childIds = hierarchy.get(nodeId)?.childIds.filter((childId) =>
      visibleNodeIds.has(childId)) ?? [];
    return node && childIds.length > 0 ? [node] : [];
  });
  const boardSectionParentNodes = nodes.filter((node) => {
    if (node.hidden === true) return false;
    const childIds = hierarchy.get(node.id)?.childIds.filter((childId) =>
      visibleNodeIds.has(childId)) ?? [];
    if (childIds.length === 0) return false;
    const data = (node.data ?? {}) as Record<string, unknown>;
    return data.layoutMode === "matrix"
      || resolvedFoldSectionCount(data, childIds.length) > 1;
  });
  const initialScopeKind = requestInitialScope(request, hasSelection, hasSubtree);
  const initialSectionParent = selectedSectionParentNodes[0] ?? boardSectionParentNodes[0];
  const initialSectionParentChildCount = initialSectionParent
    ? hierarchy.get(initialSectionParent.id)?.childIds.filter((childId) =>
        visibleNodeIds.has(childId)).length ?? 0
    : 0;
  const [measurement, setMeasurement] = useState<{ root: HTMLElement } | null>(null);
  const root = measurement?.root;
  const [scopeKind, setScopeKind] = useState<DialogScope>(initialScopeKind);
  const requestedFormat = request.format ?? "png";
  const [format, setFormat] = useState<ExportFormat>(requestedFormat);
  const [rasterPdfFallback, setRasterPdfFallback] = useState(false);
  const [pdfObjectPages, setPdfObjectPages] = useState(true);
  const [objectsPerPageInput, setObjectsPerPageInput] = useState("1");
  const [objectArrangement, setObjectArrangement] = useState<PdfObjectArrangement>("auto");
  const [objectsAcrossInput, setObjectsAcrossInput] = useState("2");
  const [pdfPageFit, setPdfPageFit] = useState<PdfObjectPageFit>("content");
  const [pdfMarginInput, setPdfMarginInput] = useState("2");
  const [pageOrder, setPageOrder] = useState<ExportPageOrder>("left-to-right");
  const [reversePageOrder, setReversePageOrder] = useState(false);
  const pdfOrientation: PdfPageOrientation = "auto";
  const [scaleChoice, setScaleChoice] = useState<ScaleChoice>("2");
  const [customScale, setCustomScale] = useState(2);
  const [padding, setPadding] = useState(DEFAULT_PADDING);
  const [includeBackground, setIncludeBackground] = useState(true);
  const [opaqueFallback, setOpaqueFallback] = useState<OpaqueFallback>("black");
  const [hierarchyOutputMode, setHierarchyOutputMode] = useState<HierarchyOutputMode>(
    initialScopeKind === "board" || requestedFormat === "pdf"
      ? "whole"
      : preferredHierarchyOutputMode(
          initialSectionParent,
          initialSectionParentChildCount
        )
  );
  const [selectedHierarchySectionIds, setSelectedHierarchySectionIds] = useState<string[] | null>(null);
  const [selectedHierarchyFoldIds, setSelectedHierarchyFoldIds] = useState<string[] | null>(null);
  const [sectionParentId, setSectionParentId] = useState<string | null>(
    selectedSectionParentNodes[0]?.id ?? boardSectionParentNodes[0]?.id ?? null
  );
  const [pdfPaperSize, setPdfPaperSize] = useState<PdfPaperSize>("a4");
  const [exporting, setExporting] = useState(false);
  const objectMode = format === "pdf" && pdfObjectPages;
  const abortControllerRef = useRef<AbortController | null>(null);
  const sectionParentNodes = scopeKind === "subtree"
    ? selectedSectionParentNodes
    : scopeKind === "board" ? boardSectionParentNodes : [];
  const sectionParentNodeId = sectionParentNodes.find(
    (node) => node.id === sectionParentId
  )?.id ?? sectionParentNodes[0]?.id;

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const element = document.querySelector<HTMLElement>("[data-board-export-root]");
      if (element) setMeasurement({ root: element });
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  const requestedScale = scaleChoice === "custom" ? customScale : Number(scaleChoice);
  const exportScope = useMemo<ExportScope | null>(() => {
    if (scopeKind === "board") return { kind: "board" };
    if (scopeKind === "frame") {
      return selectedFrameId ? { kind: "frame", frameId: selectedFrameId } : null;
    }
    if (scopeKind === "subtree") {
      return subtreeRootIds.length > 0
        ? {
            kind: "subtree",
            rootId: subtreeRootIds[0],
            rootIds: subtreeRootIds,
          }
        : null;
    }
    return {
      kind: "selection",
      nodeIds: requestedNodeIds,
      edgeIds: requestedEdgeIds,
    };
  }, [requestedEdgeIds, requestedNodeIds, scopeKind, selectedFrameId, subtreeRootIds]);

  const exportTitle = useMemo(() => visualExportTitle(exportScope, nodes, boardTitle, request.title),
    [exportScope, nodes, boardTitle, request.title]);
  const suggestedName = exportTitle.replace(/[\r\n]+/g, " ");
  const previousSuggestion = useRef(suggestedName);
  useEffect(() => {
    // Switching scope should update only an untouched suggestion.
    const input = exportName.current;
    if (input && input.value === previousSuggestion.current) input.value = suggestedName;
    previousSuggestion.current = suggestedName;
  }, [suggestedName]);

  const resolved = useMemo(() => {
    if (!root || !exportScope) return { value: null, error: null };
    try {
      return {
        value: resolveExportTargetWithBounds(exportScope, nodes, edges, {
          padding,
          dom: {
            root,
            flowContainer: root,
            viewport: viewportTransform,
          },
        }),
        error: null,
      };
    } catch (error) {
      return {
        value: null,
        error: reportPreparationFailure(error),
      };
    }
  }, [edges, exportScope, nodes, padding, root, viewportTransform]);

  const hierarchySectionPlanning = useMemo<{
    value: HierarchySectionExportPlan | null;
    error: ExportError | null;
  }>(() => {
    const selectedParentIds = scopeKind === "subtree"
      ? new Set(subtreeRootIds)
      : null;
    const eligibleParentIds = nodes.flatMap((node) => {
      if (node.hidden === true) return [];
      const childIds = hierarchy.get(node.id)?.childIds.filter((childId) =>
        visibleNodeIds.has(childId)) ?? [];
      if (childIds.length === 0) return [];
      if (scopeKind === "subtree") {
        return selectedParentIds?.has(node.id) ? [node.id] : [];
      }
      const data = (node.data ?? {}) as Record<string, unknown>;
      return data.layoutMode === "matrix"
        || resolvedFoldSectionCount(data, childIds.length) > 1
        ? [node.id]
        : [];
    });
    const plannedParentId = eligibleParentIds.includes(sectionParentId ?? "")
      ? sectionParentId
      : eligibleParentIds[0];
    if (
      !root
      || !plannedParentId
      || (scopeKind !== "subtree" && scopeKind !== "board")
    ) {
      return { value: null, error: null };
    }
    try {
      return {
        value: resolveHierarchySectionExportPlan(plannedParentId, nodes, edges, {
          padding,
          dom: {
            root,
            flowContainer: root,
            viewport: viewportTransform,
          },
        }),
        error: null,
      };
    } catch (error) {
      return {
        value: null,
        error: reportPreparationFailure(error),
      };
    }
  }, [
    edges,
    hierarchy,
    nodes,
    padding,
    root,
    sectionParentId,
    scopeKind,
    subtreeRootIds,
    visibleNodeIds,
    viewportTransform,
  ]);
  const hierarchySectionPlan = hierarchySectionPlanning.value;
  const allHierarchySectionIds = useMemo(
    () => hierarchySectionPlan?.sections.map((section) => section.id) ?? [],
    [hierarchySectionPlan]
  );
  const allHierarchyFoldIds = useMemo(
    () => hierarchySectionPlan?.folds.map((fold) => fold.id) ?? [],
    [hierarchySectionPlan]
  );
  const effectiveSelectedHierarchySectionIds = selectedHierarchySectionIds ?? allHierarchySectionIds;
  const effectiveSelectedHierarchyFoldIds = selectedHierarchyFoldIds ?? allHierarchyFoldIds;
  const selectedHierarchySectionIdSet = useMemo(
    () => new Set(effectiveSelectedHierarchySectionIds),
    [effectiveSelectedHierarchySectionIds]
  );
  const selectedHierarchyFoldIdSet = useMemo(
    () => new Set(effectiveSelectedHierarchyFoldIds),
    [effectiveSelectedHierarchyFoldIds]
  );
  const selectedHierarchyChildSections = useMemo(
    () => hierarchySectionPlan?.sections.filter((section) =>
      selectedHierarchySectionIdSet.has(section.id)) ?? [],
    [hierarchySectionPlan, selectedHierarchySectionIdSet]
  );
  const selectedHierarchyFolds = useMemo(
    () => hierarchySectionPlan?.folds.filter((fold) =>
      selectedHierarchyFoldIdSet.has(fold.id)) ?? [],
    [hierarchySectionPlan, selectedHierarchyFoldIdSet]
  );
  const effectiveHierarchyOutputMode = (
    hierarchyOutputMode === "folds"
    && (hierarchySectionPlan?.folds.length ?? 0) < 2
  ) ? "children" : hierarchyOutputMode;
  const unorderedHierarchySections = effectiveHierarchyOutputMode === "folds"
    ? selectedHierarchyFolds
    : selectedHierarchyChildSections;
  const selectedHierarchySections = useMemo(() => format === "pdf"
    ? orderExportPages(unorderedHierarchySections, pageOrder, reversePageOrder)
    : unorderedHierarchySections, [format, unorderedHierarchySections, pageOrder, reversePageOrder]);
  const availableHierarchySections = effectiveHierarchyOutputMode === "folds"
    ? hierarchySectionPlan?.folds ?? []
    : hierarchySectionPlan?.sections ?? [];
  const hierarchyOutputItemLabel = effectiveHierarchyOutputMode === "folds"
    ? "fold"
    : "child section";
  const sectionMode = (
    !objectMode && effectiveHierarchyOutputMode !== "whole"
    && (scopeKind === "subtree" || scopeKind === "board")
    && !!hierarchySectionPlan
  );
  const objectPagePlanning = useMemo(() => {
    if (!objectMode || !measurement || !exportScope) return { pages: [], error: null, skipped: 0 };
    const { root } = measurement;
    let skipped = 0;
    try {
      const pages = resolveObjectPageExportPlan(exportScope, nodes, edges, {
        padding, order: pageOrder, reverse: reversePageOrder,
        dom: { root, flowContainer: root, viewport: viewportTransform },
        onSkipEmptySticky: () => { skipped++; },
      });
      return { pages, error: null, skipped };
    } catch (error) {
      return { pages: [], error: reportPreparationFailure(error), skipped: 0 };
    }
  }, [objectMode, measurement, exportScope, nodes, edges, padding, pageOrder, reversePageOrder, viewportTransform]);
  const needsMeasurement = objectPagePlanning.error?.code === "INVALID_BOUNDS";
  useEffect(() => {
    // Offscreen nodes mount when the dialog opens. Give layout one more
    // frame, without continuously retrying a genuinely unsized object.
    if (!needsMeasurement || !root) return;
    const frame = window.requestAnimationFrame(() => setMeasurement({ root }));
    return () => window.cancelAnimationFrame(frame);
  }, [needsMeasurement, root]);
  const outputPages = objectMode ? objectPagePlanning.pages : selectedHierarchySections;
  const pagedMode = objectMode || sectionMode;
  const outputItemLabel = objectMode ? "object" : hierarchyOutputItemLabel;
  const pdfLayout = useMemo(() => ({
    objectsPerPage: objectMode ? Number(objectsPerPageInput) : 1,
    arrangement: objectMode && Number(objectsPerPageInput) > 1 ? objectArrangement : "auto" as const,
    columns: objectMode && Number(objectsPerPageInput) > 1 && objectArrangement === "grid" ? Number(objectsAcrossInput) : undefined,
    order: pageOrder, paperSize: pdfPaperSize, orientation: pdfOrientation,
    margin: Number(pdfMarginInput), fit: pdfPageFit,
  }), [objectMode, objectsPerPageInput, objectArrangement, objectsAcrossInput, pageOrder, pdfPaperSize, pdfOrientation, pdfMarginInput, pdfPageFit]);
  const pdfLayoutPlanning = useMemo(() => {
    if (format !== "pdf" || !pagedMode) return { groups: [], layouts: [], error: null };
    try {
      if (objectMode && (!objectsPerPageInput.trim() || !Number.isSafeInteger(pdfLayout.objectsPerPage) || pdfLayout.objectsPerPage < 1)) {
        throw new RangeError("Objects per page must be a whole number of at least 1.");
      }
      if (objectMode && pdfLayout.objectsPerPage > 1 && objectArrangement === "grid" && (!objectsAcrossInput.trim() || !Number.isSafeInteger(pdfLayout.columns) || Number(pdfLayout.columns) < 1)) {
        throw new RangeError("Objects across must be a whole number of at least 1.");
      }
      if (!pdfMarginInput.trim() || !Number.isFinite(pdfLayout.margin) || pdfLayout.margin < 0 || pdfLayout.margin > 144) {
        throw new RangeError("Page margin must be between 0 and 144 pt.");
      }
      return {
        groups: groupPdfObjects(outputPages, pdfLayout.objectsPerPage),
        layouts: resolvePdfObjectPageLayouts(outputPages.map(page => ({
          width: Math.max(1, Math.ceil(page.bounds.width)), height: Math.max(1, Math.ceil(page.bounds.height)),
        })), pdfLayout),
        error: null,
      };
    } catch (error) {
      return { groups: [], layouts: [], error: error instanceof Error ? error.message : "Choose valid PDF page settings." };
    }
  }, [format, pagedMode, objectMode, objectsPerPageInput, objectArrangement, objectsAcrossInput, pdfMarginInput, outputPages, pdfLayout]);
  const pdfPageCount = pdfLayoutPlanning.groups.length;

  const browserPdf = format === "pdf" && !sectionMode && !rasterPdfFallback;
  const rasterPlanning = useMemo(() => {
    if (!resolved.value || format === "svg") return { plan: null, error: null };
    try {
      return {
        plan: createPngExportPlan(resolved.value.bounds, requestedScale),
        error: null,
      };
    } catch (error) {
      return {
        plan: null,
        error: error instanceof Error ? error.message : "Choose a valid export scale greater than zero.",
      };
    }
  }, [format, requestedScale, resolved.value]);
  const rasterPlan = rasterPlanning.plan;
  const hierarchyRasterPlanning = useMemo(() => {
    if (!pagedMode || browserPdf || format === "svg") return { plans: [], error: null };
    try {
      return {
        plans: outputPages.map((section) =>
          createPngExportPlan(section.bounds, requestedScale)),
        error: null,
      };
    } catch (error) {
      return {
        plans: [],
        error: error instanceof Error
          ? error.message
          : "Choose a valid export scale greater than zero.",
      };
    }
  }, [format, requestedScale, pagedMode, outputPages, browserPdf]);

  const boardBackground = useMemo(() => {
    if (!root) return { background: "#ffffff", appearanceBackground: "#ffffff" };
    return resolveElementExportBackground(root);
  }, [root]);
  const boardIsTransparent = boardBackground.background === null;
  // Include the visible matte even when the board paint is translucent, so
  // image viewers cannot change the appearance of the gaps between objects.
  const includedBoardBackground = boardBackground.appearanceBackground;
  const formatSupportsTransparency = exportFormatSupportsTransparency(format);
  const opaqueFallbackBackground = opaqueFallback === "black"
    ? OPAQUE_EXPORT_FALLBACK_BACKGROUND
    : "#ffffff";
  const exportBackground = includeBackground
    ? includedBoardBackground
    : formatSupportsTransparency
      ? null
      : opaqueFallbackBackground;

  const selectFormat = (nextFormat: ExportFormat) => {
    setFormat(nextFormat);
    if (nextFormat === "pdf") setHierarchyOutputMode("whole");
  };

  const fitToSafeSize = () => {
    const safeScale = pagedMode
      ? Math.min(...hierarchyRasterPlanning.plans.map((plan) => plan.effectiveScale))
      : rasterPlan?.effectiveScale;
    if (!safeScale || !Number.isFinite(safeScale)) return;
    setScaleChoice("custom");
    setCustomScale(safeScale);
  };

  const submit = async () => {
    if (pdfLayoutPlanning.error) { toast.error(pdfLayoutPlanning.error); return; }
    const filename = exportNameOverride(exportName.current?.value, suggestedName);
    if (browserPdf) { await printSelectablePdf(filename); return; }
    if (!root || (!pagedMode && !resolved.value)) {
      toast.error(
        objectPagePlanning.error?.userMessage ?? hierarchySectionPlanning.error?.userMessage
        ?? resolved.error?.userMessage
        ?? "The board export area is not ready."
      );
      return;
    }
    if (pagedMode && outputPages.length === 0) {
      toast.error(objectPagePlanning.error?.userMessage ?? `Select at least one ${outputItemLabel} to export.`);
      return;
    }
    if (
      format !== "svg"
      && (pagedMode ? hierarchyRasterPlanning.plans.length === 0 : !rasterPlan)
    ) {
      toast.error(
        pagedMode
          ? hierarchyRasterPlanning.error ?? "Choose a valid export scale greater than zero."
          : rasterPlanning.error ?? "Choose a valid export scale greater than zero."
      );
      return;
    }

    setExporting(true);
    const abortController = new AbortController();
    abortControllerRef.current = abortController;
    const toastId = toast.loading(`Preparing ${format.toUpperCase()} export…`);
    try {
      if (pagedMode) {
        const result = await exportHierarchySections({
          viewport: root,
          sections: outputPages,
          format,
          requestedScale,
          filename,
          title: exportTitle,
          background: exportBackground,
          backgroundTexture: includeBackground ? boardTextureStyle(canvasTexture) : null,
          appearanceBackground: boardBackground.appearanceBackground,
          viewportTransform,
          pdfPaperSize,
          pdfOrientation,
          pdfLayout: format === "pdf" ? pdfLayout : undefined,
          signal: abortController.signal,
          onProgress: (completed, total) => {
            toast.loading(
              `Preparing ${format.toUpperCase()} ${outputItemLabel} ${completed} of ${total}…`,
              { id: toastId }
            );
          },
        });
        const adjusted = result.adjusted
          ? ` at the safe ${formatScale(result.effectiveScale)} scale`
          : "";
        const outputDescription = format === "pdf"
          ? `${result.pageCount} printable page${result.pageCount === 1 ? "" : "s"}`
          : `${result.outputCount} separate ${format.toUpperCase()} file${result.outputCount === 1 ? "" : "s"}`;
        toast.success(
          `${outputDescription} download initiated${adjusted}.`,
          { id: toastId }
        );
        close();
        return;
      }
      if (!resolved.value) return;
      const result = await exportBoardVisual({
        viewport: root,
        bounds: resolved.value.bounds,
        nodeIds: resolved.value.target.renderNodeIds,
        edgeIds: resolved.value.target.edgeIds,
        scopeKind: resolved.value.target.scopeKind,
        format,
        requestedScale,
        filename,
        title: exportTitle,
        background: exportBackground,
        backgroundTexture: includeBackground ? boardTextureStyle(canvasTexture) : null,
        appearanceBackground: boardBackground.appearanceBackground,
        viewportTransform,
        signal: abortController.signal,
      });
      const adjusted = result.plan?.adjusted
        ? ` at the safe ${formatScale(result.effectiveScale)} scale`
        : "";
      const outputSize = format === "pdf"
        ? `single page, ${result.width.toLocaleString()} × ${result.height.toLocaleString()} pt`
        : `${result.width.toLocaleString()} × ${result.height.toLocaleString()}`;
      toast.success(
        `${format.toUpperCase()} download initiated${adjusted} (${outputSize}).`,
        { id: toastId }
      );
      close();
    } catch (error) {
      const message = error instanceof ExportError
        ? error.userMessage
        : error instanceof Error ? error.message : `Unable to export ${format.toUpperCase()}.`;
      toast.error(message, { id: toastId, duration: 8_000 });
    } finally {
      if (abortControllerRef.current === abortController) {
        abortControllerRef.current = null;
      }
      setExporting(false);
    }
  };

  const printSelectablePdf = async (filename?: string) => {
    const target = objectMode ? outputPages[0] : resolved.value && {
      bounds: resolved.value.bounds,
      nodeIds: resolved.value.target.renderNodeIds,
      edgeIds: resolved.value.target.edgeIds,
    };
    if (!root || !target || sectionMode) return;
    setExporting(true);
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const toastId = toast.loading("Preparing PDF download...");
    try {
      await downloadBoardPdf({
        viewport: root, bounds: target.bounds,
        nodeIds: target.nodeIds, edgeIds: target.edgeIds,
        filename,
        title: exportTitle, background: exportBackground,
        backgroundTexture: includeBackground ? boardTextureStyle(canvasTexture) : null,
        appearanceBackground: boardBackground.appearanceBackground,
        pages: objectMode ? outputPages : undefined,
        pdfPaperSize, pdfOrientation,
        pdfLayout: objectMode ? pdfLayout : undefined,
        onProgress: (completed, total) => toast.loading(`Preparing PDF ${objectMode ? "object" : "page"} ${completed} of ${total}…`, { id: toastId }),
        signal: controller.signal,
      });
      toast.success("PDF download started.", { id: toastId });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to prepare PDF. You can choose the image-based PDF fallback.", { id: toastId, duration: 8000 });
    } finally {
      if (abortControllerRef.current === controller) abortControllerRef.current = null;
      setExporting(false);
    }
  };

  const closeDialog = () => {
    abortControllerRef.current?.abort();
    close();
  };

  const sectionBounds = pagedMode && outputPages.length > 0
    ? {
        width: Math.max(...outputPages.map((section) => section.bounds.width)),
        height: Math.max(...outputPages.map((section) => section.bounds.height)),
      }
    : null;
  const bounds = sectionBounds ?? resolved.value?.bounds;
  const printPlacement = format === "pdf" && pagedMode ? pdfLayoutPlanning.layouts[0] : null;
  const printPage = printPlacement
    ? { width: printPlacement.pageWidth, height: printPlacement.pageHeight }
    : browserPdf && bounds ? resolvePdfPageSize(bounds.width, bounds.height) : null;
  const outputWidth = printPage ? printPage.width : pagedMode
    ? format !== "svg"
      ? Math.max(0, ...hierarchyRasterPlanning.plans.map((plan) => plan.outputWidth))
      : sectionBounds ? Math.ceil(sectionBounds.width) : null
    : format !== "svg"
      ? rasterPlan?.outputWidth
      : bounds ? Math.ceil(bounds.width) : null;
  const outputHeight = printPage ? printPage.height : pagedMode
    ? format !== "svg"
      ? Math.max(0, ...hierarchyRasterPlanning.plans.map((plan) => plan.outputHeight))
      : sectionBounds ? Math.ceil(sectionBounds.height) : null
    : format !== "svg"
      ? rasterPlan?.outputHeight
      : bounds ? Math.ceil(bounds.height) : null;
  const megapixels = format !== "svg" && !browserPdf
    ? pagedMode
      ? hierarchyRasterPlanning.plans.reduce((total, plan) => total + plan.megapixels, 0)
      : rasterPlan?.megapixels
    : null;
  const activeRasterPlans = browserPdf ? [] : pagedMode ? hierarchyRasterPlanning.plans : rasterPlan ? [rasterPlan] : [];
  const activeAdjusted = activeRasterPlans.some((plan) => plan.adjusted);
  const activeEffectiveScale = activeRasterPlans.length > 0
    ? Math.min(...activeRasterPlans.map((plan) => plan.effectiveScale))
    : null;
  const limitingRasterPlan = activeRasterPlans.reduce(
    (limiting, plan) => !limiting || plan.effectiveScale < limiting.effectiveScale ? plan : limiting,
    null as ExportPlan | null
  );
  const preparationError = pdfLayoutPlanning.error ?? (objectMode
    ? objectPagePlanning.error?.userMessage ?? (browserPdf ? undefined : hierarchyRasterPlanning.error)
    : sectionMode
    ? hierarchySectionPlanning.error?.userMessage ?? hierarchyRasterPlanning.error
    : resolved.error?.userMessage ?? (browserPdf ? undefined : rasterPlanning.error));
  const canExport = !!root
    && !pdfLayoutPlanning.error
    && (pagedMode ? outputPages.length > 0 : !!resolved.value)
    && (browserPdf || format === "svg" || activeRasterPlans.length > 0);

  return (
    <Dialog open onOpenChange={(open) => !open && closeDialog()}>
      <DialogContent
        className="h-[min(92dvh,760px)] max-h-[calc(100dvh-1rem)] w-[min(94vw,38rem)] max-w-2xl grid-rows-[auto_minmax(0,1fr)_auto] gap-0 overflow-hidden p-0"
        aria-busy={exporting}
      >
        <DialogHeader className="border-b px-6 py-5 pr-12">
          <DialogTitle className="flex items-center gap-2">
            <ImageDown className="h-5 w-5 text-primary" />
            Export board
          </DialogTitle>
          <DialogDescription>
            Export any visible board content with tight bounds as PNG, JPG, SVG, or a clickable PDF.
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 space-y-5 overflow-y-auto overscroll-contain px-6 py-5 touch-pan-y">
          <section className="space-y-2.5">
            <Label className="text-xs">Content</Label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="group" aria-label="Export content scope">
              {([
                ["board", "Whole board", "Export every visible board object"],
                ["selection", "Selection", "Export only the selected objects"],
                ["subtree", "Parent + children", "Include each selected parent, its visible descendants, attached text notes, and internal connections"],
                ["frame", "Selected frame", "Export the selected frame and its visible contents"],
              ] as Array<[DialogScope, string, string]>).map(([value, label, title]) => {
                const disabled = value === "selection"
                  ? !hasSelection
                  : value === "subtree"
                    ? !hasSubtree
                    : value === "frame"
                      ? !selectedFrameId
                      : false;
                return (
                  <button
                    key={value}
                    type="button"
                    disabled={disabled}
                    title={title}
                    aria-pressed={scopeKind === value}
                    onClick={() => {
                      setScopeKind(value);
                      if (value === "subtree") {
                        const selectedParent = selectedSectionParentNodes.find(
                          (node) => node.id === sectionParentId
                        ) ?? selectedSectionParentNodes[0];
                        const childCount = selectedParent
                          ? hierarchy.get(selectedParent.id)?.childIds.filter((childId) =>
                              visibleNodeIds.has(childId)).length ?? 0
                          : 0;
                        setHierarchyOutputMode(
                          preferredHierarchyOutputMode(selectedParent, childCount)
                        );
                      }
                      if (value === "board") setHierarchyOutputMode("whole");
                    }}
                    className={cn(
                      "rounded-lg border px-3 py-2 text-[11px] font-medium transition-colors",
                      scopeKind === value ? "border-primary bg-primary/10 text-primary" : "border-border hover:bg-muted",
                      disabled && "cursor-not-allowed opacity-40"
                    )}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
            {objectMode && objectPagePlanning.error ? (
              <div className="text-xs text-destructive" role="alert">
                {objectPagePlanning.error.userMessage}
                {needsMeasurement && root && (
                  <Button variant="outline" size="sm" className="mt-2 block" onClick={() => setMeasurement({ root })}>
                    Measure again
                  </Button>
                )}
              </div>
            ) : objectMode ? (
              <p className="text-[10px] text-muted-foreground">
                {outputPages.length} object{outputPages.length === 1 ? "" : "s"}
                {!pdfLayoutPlanning.error && ` · ${pdfPageCount} page${pdfPageCount === 1 ? "" : "s"}`}
                {objectPagePlanning.skipped > 0 && ` · Skipped ${objectPagePlanning.skipped} empty sticky note${objectPagePlanning.skipped === 1 ? "" : "s"} with no visible area`}
              </p>
            ) : sectionMode ? (
              <p className="text-[10px] text-muted-foreground">
                {selectedHierarchySections.length} of {availableHierarchySections.length} {
                  hierarchyOutputItemLabel
                }{availableHierarchySections.length === 1 ? "" : "s"} selected
              </p>
            ) : resolved.value && (
              <p className="text-[10px] text-muted-foreground">
                {resolved.value.target.nodeIds.length} visible node{resolved.value.target.nodeIds.length === 1 ? "" : "s"}
                {" · "}{resolved.value.target.edgeIds.length} connection{resolved.value.target.edgeIds.length === 1 ? "" : "s"}
              </p>
            )}
            {scopeKind === "subtree" && hasSubtree && (
              <p className="text-[10px] text-muted-foreground">
                Includes {
                  subtreeRootIds.length === 1
                    ? "the selected parent and all of its"
                    : "each selected parent and all of their"
                } visible descendants, attached text notes, and connections within {
                  subtreeRootIds.length === 1 ? "the branch" : "those branches"
                }.
              </p>
            )}
          </section>

          <label className="block space-y-1.5 text-xs font-medium">
            File name <span className="font-normal text-muted-foreground">(optional)</span>
            <Input ref={exportName} aria-label="File name" defaultValue={request.filename || suggestedName}
              autoComplete="off" placeholder="Use default name" disabled={exporting} />
            <span className="block text-[11px] font-normal text-muted-foreground">
              {sectionMode && format !== "pdf"
                ? "Each file gets its section number, label and extension automatically."
                : "Edit the name or clear it to use the default. The extension is added automatically."}
            </span>
          </label>

          {hierarchySectionPlan && (scopeKind === "subtree" || scopeKind === "board") && (format !== "pdf" || sectionMode) && (
            <section className="space-y-2.5">
              <Label className="text-xs">Hierarchy output</Label>
              {sectionParentNodes.length > 1 && (
                <label className="block rounded-lg border bg-muted/20 p-2">
                  <span className="block text-[9px] font-medium text-muted-foreground">
                    Parent to split
                  </span>
                  <select
                    value={sectionParentNodeId ?? ""}
                    onChange={(event) => {
                      setSectionParentId(event.target.value);
                      setSelectedHierarchyFoldIds(null);
                      setSelectedHierarchySectionIds(null);
                    }}
                    className="mt-1 h-8 w-full rounded-md border border-border bg-background px-2 text-xs outline-none focus:border-primary"
                  >
                    {sectionParentNodes.map((node, index) => (
                      <option key={node.id} value={node.id}>
                        {readableExportLabel(
                          (node.data ?? {}) as Record<string, unknown>,
                          `Parent ${index + 1}`
                        )}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {format !== "pdf" && <div
                className={cn(
                  "grid gap-2",
                  hierarchySectionPlan.folds.length > 1 ? "sm:grid-cols-3" : "grid-cols-2"
                )}
                role="group"
                aria-label="Hierarchy export arrangement"
              >
                <button
                  type="button"
                  aria-pressed={effectiveHierarchyOutputMode === "whole"}
                  onClick={() => setHierarchyOutputMode("whole")}
                  className={cn(
                    "rounded-lg border px-3 py-2 text-left",
                    effectiveHierarchyOutputMode === "whole"
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border hover:bg-muted"
                  )}
                >
                  <span className="block text-[11px] font-medium">
                    {scopeKind === "board"
                      ? "Whole board"
                      : subtreeRootIds.length > 1 ? "Whole selected branches" : "Whole branch"}
                  </span>
                  <span className="mt-0.5 block text-[9px] text-muted-foreground">
                    One complete file
                  </span>
                </button>
                {hierarchySectionPlan.folds.length > 1 && (
                  <button
                    type="button"
                    aria-pressed={effectiveHierarchyOutputMode === "folds"}
                    onClick={() => setHierarchyOutputMode("folds")}
                    className={cn(
                      "rounded-lg border px-3 py-2 text-left",
                      effectiveHierarchyOutputMode === "folds"
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border hover:bg-muted"
                    )}
                  >
                    <span className="block text-[11px] font-medium">Folds</span>
                    <span className="mt-0.5 block text-[9px] text-muted-foreground">
                      {hierarchySectionPlan.folds.length} authored fold pages
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  aria-pressed={effectiveHierarchyOutputMode === "children"}
                  onClick={() => setHierarchyOutputMode("children")}
                  className={cn(
                    "rounded-lg border px-3 py-2 text-left",
                    effectiveHierarchyOutputMode === "children"
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border hover:bg-muted"
                  )}
                >
                  <span className="block text-[11px] font-medium">Individual children</span>
                  <span className="mt-0.5 block text-[9px] text-muted-foreground">
                    {hierarchySectionPlan.sections.length} direct child pages
                  </span>
                </button>
              </div>}
              {sectionMode && (
                <div className="rounded-lg border p-3">
                  <div className="mb-2 flex items-center justify-between gap-3">
                    <p className="text-[10px] font-medium">
                      Choose one, several, or all {
                        effectiveHierarchyOutputMode === "folds" ? "folds" : "children"
                      }
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        className="text-[9px] font-medium text-primary hover:underline"
                        onClick={() => {
                          if (effectiveHierarchyOutputMode === "folds") {
                            setSelectedHierarchyFoldIds(allHierarchyFoldIds);
                          } else {
                            setSelectedHierarchySectionIds(allHierarchySectionIds);
                          }
                        }}
                      >
                        Select all
                      </button>
                      <button
                        type="button"
                        className="text-[9px] font-medium text-muted-foreground hover:text-foreground"
                        onClick={() => {
                          if (effectiveHierarchyOutputMode === "folds") {
                            setSelectedHierarchyFoldIds([]);
                          } else {
                            setSelectedHierarchySectionIds([]);
                          }
                        }}
                      >
                        Clear
                      </button>
                    </div>
                  </div>
                  <div className="max-h-36 space-y-1.5 overflow-y-auto pr-1">
                    {availableHierarchySections.map((section) => {
                      const checked = effectiveHierarchyOutputMode === "folds"
                        ? selectedHierarchyFoldIdSet.has(section.id)
                        : selectedHierarchySectionIdSet.has(section.id);
                      return (
                        <label
                          key={section.id}
                          className="flex cursor-pointer items-start gap-2 rounded-md px-2 py-1.5 hover:bg-muted"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => {
                              if (effectiveHierarchyOutputMode === "folds") {
                                const next = new Set(effectiveSelectedHierarchyFoldIds);
                                if (checked) next.delete(section.id);
                                else next.add(section.id);
                                setSelectedHierarchyFoldIds(
                                  hierarchySectionPlan.folds
                                    .map((candidate) => candidate.id)
                                    .filter((id) => next.has(id))
                                );
                              } else {
                                const next = new Set(effectiveSelectedHierarchySectionIds);
                                if (checked) next.delete(section.id);
                                else next.add(section.id);
                                setSelectedHierarchySectionIds(
                                  hierarchySectionPlan.sections
                                    .map((candidate) => candidate.id)
                                    .filter((id) => next.has(id))
                                );
                              }
                            }}
                            className="mt-0.5 h-3.5 w-3.5 accent-primary"
                          />
                          <span className="min-w-0 text-[10px] leading-snug">
                            {effectiveHierarchyOutputMode === "children" && (
                              <span className="mr-1 text-muted-foreground">{section.index + 1}.</span>
                            )}
                            {section.label}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                  <p className="mt-2 text-[9px] leading-snug text-muted-foreground">
                    {hierarchySectionPlan.parentIsMatrix
                      ? "The Matrix parent is repeated as a full-width header and resized for every selected output."
                      : "The selected parent and its original hierarchy connections are included with every selected output."}
                  </p>
                </div>
              )}
            </section>
          )}

          <section className="space-y-2.5">
            <Label className="text-xs">Format</Label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="group" aria-label="Export file format">
              <button
                type="button"
                aria-pressed={format === "png"}
                onClick={() => selectFormat("png")}
                className={cn("flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-xs", format === "png" ? "border-primary bg-primary/10 text-primary" : "border-border")}
              >
                <FileImage className="h-4 w-4" /> PNG
              </button>
              <button
                type="button"
                aria-pressed={format === "jpg"}
                onClick={() => selectFormat("jpg")}
                className={cn("flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-xs", format === "jpg" ? "border-primary bg-primary/10 text-primary" : "border-border")}
              >
                <FileImage className="h-4 w-4" /> JPG
              </button>
              <button
                type="button"
                aria-pressed={format === "svg"}
                onClick={() => selectFormat("svg")}
                className={cn("flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-xs", format === "svg" ? "border-primary bg-primary/10 text-primary" : "border-border")}
              >
                <FileType2 className="h-4 w-4" /> SVG
              </button>
              <button
                type="button"
                aria-pressed={format === "pdf"}
                onClick={() => selectFormat("pdf")}
                className={cn("flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-xs", format === "pdf" ? "border-primary bg-primary/10 text-primary" : "border-border")}
              >
                <FileText className="h-4 w-4" /> PDF
              </button>
            </div>
          </section>

          {format === "pdf" && (
            <section className="space-y-2.5">
              <label className="block space-y-1.5 text-xs">
                <span className="font-medium">PDF pages</span>
                <select
                  aria-label="PDF pages"
                  value={objectMode ? "objects" : sectionMode ? effectiveHierarchyOutputMode : "whole"}
                  onChange={(event) => {
                    const mode = event.target.value;
                    setPdfObjectPages(mode === "objects");
                    setHierarchyOutputMode(mode === "objects" ? "whole" : mode as HierarchyOutputMode);
                  }}
                  className="h-9 w-full rounded-md border border-border bg-background px-2 outline-none focus:border-primary"
                >
                  <option value="whole">Continuous board</option>
                  <option value="objects">Objects per page</option>
                  {hierarchySectionPlan && (scopeKind === "board" || scopeKind === "subtree") && <>
                    {hierarchySectionPlan.folds.length > 1 && <option value="folds">One fold per page</option>}
                    <option value="children">One child section per page</option>
                  </>}
                </select>
              </label>
              {objectMode && <>
                <label className="block space-y-1.5 text-xs">
                  <span className="font-medium">Objects per page</span>
                  <Input type="number" min={1} step={1} value={objectsPerPageInput}
                    aria-label="Objects per page" disabled={exporting}
                    onChange={event => setObjectsPerPageInput(event.target.value)} className="h-9" />
                </label>
                <label className="block space-y-1.5 text-xs">
                  <span className="font-medium">Object arrangement</span>
                  <select aria-label="Object arrangement" value={objectArrangement}
                    disabled={exporting || !(Number(objectsPerPageInput) > 1)}
                    onChange={event => setObjectArrangement(event.target.value as PdfObjectArrangement)}
                    className="h-9 w-full rounded-md border border-border bg-background px-2 outline-none focus:border-primary disabled:opacity-50">
                    <option value="auto">Automatic</option>
                    <option value="grid">Grid — choose objects across</option>
                    <option value="side-by-side">Side by side</option>
                    <option value="stacked">Stacked</option>
                  </select>
                </label>
                {objectArrangement === "grid" && <label className="block space-y-1.5 text-xs">
                  <span className="font-medium">Objects across</span>
                  <Input type="number" min={1} step={1} value={objectsAcrossInput}
                    aria-label="Objects across" disabled={exporting || !(Number(objectsPerPageInput) > 1)}
                    onChange={event => setObjectsAcrossInput(event.target.value)} className="h-9" />
                </label>}
                <p className="text-[10px] text-muted-foreground">
                  {objectArrangement === "grid"
                    ? "Fills each row left to right, then continues down, using up to your chosen number across."
                    : objectArrangement === "side-by-side"
                      ? "Objects share one horizontal row on each page."
                      : objectArrangement === "stacked"
                        ? "Objects stack vertically in one column on each page."
                        : "Automatically chooses the grid that keeps objects largest."}
                  {" "}Objects keep their proportions. Tables, frames, and parents with their children stay together. The last page uses the remaining objects.
                </p>
              </>}
              {pagedMode && <>
                <label className="block space-y-1.5 text-xs">
                  <span className="font-medium">Page order</span>
                  <select
                    aria-label="Page order"
                    value={pageOrder}
                    onChange={(event) => setPageOrder(event.target.value as ExportPageOrder)}
                    className="h-9 w-full rounded-md border border-border bg-background px-2 outline-none focus:border-primary"
                  >
                    <option value="left-to-right">Left to right, then down</option>
                    <option value="top-to-bottom">Top to bottom, then right</option>
                  </select>
                </label>
                {objectMode && <p className="text-[10px] text-muted-foreground">
                  Chooses the order of objects from the board. Arrangement controls their positions on each page.
                </p>}
                <label className="flex items-center gap-2 text-xs">
                  <input type="checkbox" checked={reversePageOrder} onChange={(event) => setReversePageOrder(event.target.checked)} />
                  {objectMode ? "Reverse object order" : "Reverse page order"}
                </label>
                <div className="rounded-lg border bg-muted/20 p-3">
                  <p className="mb-2 text-[10px] font-medium">Page preview · {pdfPageCount} {pdfPageCount === 1 ? "page" : "pages"}</p>
                  <ol aria-label="PDF page preview" className="max-h-32 list-decimal space-y-1 overflow-y-auto pl-5 text-[10px]">
                    {pdfLayoutPlanning.groups.map((group) => <li key={group.map(page => page.id).join("|")}>
                      {group.map(page => page.label).join(" · ")}
                    </li>)}
                  </ol>
                </div>
              </>}
            </section>
          )}

          {!sectionMode && format === "pdf" && (
            <section className="space-y-2 rounded-lg border p-3" aria-label="Selectable PDF">
              <p className="text-xs font-semibold">{objectMode ? "Download a PDF with objects arranged on pages" : "Download a continuous PDF"}</p>
              <p className="text-xs text-muted-foreground">Export PDF downloads the file directly. Text and simple shapes stay vector; glows and some effects may be images. The board is processed by our server to create the PDF.</p>
              <p className="text-[10px] text-muted-foreground">Vector text has no resolution setting. Choose the image fallback below to set its pixel resolution or export without signing in.</p>
              <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={rasterPdfFallback} disabled={exporting} onChange={event => setRasterPdfFallback(event.target.checked)} />Use image-based PDF fallback with searchable text</label>
              <p className="text-[10px] text-muted-foreground">Original text is included for searching and copying. {objectMode ? "Your objects-per-page and fitting settings apply to both PDF options." : "Very long boards are scaled proportionally to fit one custom page."}</p>
              <p className="text-[10px] text-muted-foreground">PDF preserves your selected fonts. For device fonts, Chrome or Edge may ask for local font access; only the required font files are sent with this export. If a font cannot be embedded, choose image PDF to keep its appearance. Fonts are never silently replaced.</p>
            </section>
          )}
          {pagedMode && format === "pdf" && (
            <section className="space-y-2.5">
              <label className="block space-y-1.5 text-xs">
                <span className="font-medium">Page fitting</span>
                <select aria-label="PDF page fit" value={pdfPageFit} disabled={exporting}
                  onChange={event => setPdfPageFit(event.target.value as PdfObjectPageFit)}
                  className="h-9 w-full rounded-md border border-border bg-background px-2 outline-none focus:border-primary">
                  <option value="paper">Fit to paper</option>
                  <option value="content">Fit page to content</option>
                </select>
              </label>
              <p className="text-[10px] text-muted-foreground">
                {pdfPageFit === "content"
                  ? "Fits each page to the selected paper, then trims unused space around the content and margin. Final pages can be smaller than the paper."
                  : "Fits content proportionally on A4 or Letter. Space may remain when the content has a different shape from the paper."}
              </p>
              <label className="block space-y-1.5 text-xs">
                <span className="font-medium">Page margin (pt)</span>
                <Input type="number" min={0} max={144} step={1} value={pdfMarginInput}
                  aria-label="PDF page margin" disabled={exporting}
                  onChange={event => setPdfMarginInput(event.target.value)} className="h-9" />
              </label>
              {pdfPageFit === "content" && <p className="text-[10px] text-muted-foreground">
                Use 0 for no added page border. Padding below controls the space included around each object.
              </p>}
              <Label className="text-xs">{pdfPageFit === "content" ? "Paper size before trimming" : "Print paper"}</Label>
              <div className="grid grid-cols-2 gap-2" role="group" aria-label="PDF paper size">
                {([
                  ["letter", "Letter", "8.5 × 11 in"],
                  ["a4", "A4", "210 × 297 mm"],
                ] as Array<[PdfPaperSize, string, string]>).map(([value, label, detail]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={pdfPaperSize === value}
                    disabled={exporting}
                    onClick={() => setPdfPaperSize(value)}
                    className={cn(
                      "rounded-lg border px-3 py-2 text-left",
                      pdfPaperSize === value
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border hover:bg-muted"
                    )}
                  >
                    <span className="block text-[11px] font-medium">{label}</span>
                    <span className="mt-0.5 block text-[9px] text-muted-foreground">{detail}</span>
                  </button>
                ))}
              </div>
              <p className="text-[9px] text-muted-foreground">
                Portrait or landscape is chosen automatically for each group. Text remains searchable and copyable.
              </p>
            </section>
          )}

          {format !== "svg" && !browserPdf && (
            <section className="space-y-3">
              <Label className="text-xs">Resolution</Label>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-5" role="group" aria-label={`${format.toUpperCase()} export scale`}>
                {(["1", "2", "3", "4", "custom"] as ScaleChoice[]).map((value) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={scaleChoice === value}
                    onClick={() => setScaleChoice(value)}
                    className={cn(
                      "rounded-lg border px-2 py-2 text-[11px] font-medium",
                      scaleChoice === value ? "border-primary bg-primary/10 text-primary" : "border-border"
                    )}
                  >
                    {value === "custom" ? "Custom" : `${value}×`}
                  </button>
                ))}
              </div>
              {scaleChoice === "custom" && (
                <div className="flex items-center gap-3">
                  <Input
                    type="number"
                    min="0.000001"
                    max="20"
                    step="any"
                    value={customScale}
                    onChange={(event) => setCustomScale(Number(event.target.value))}
                    className="h-9"
                    aria-label="Custom export scale"
                  />
                  <span className="shrink-0 text-xs text-muted-foreground">times source size</span>
                </div>
              )}
            </section>
          )}

          <section className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="export-padding" className="text-xs">Padding</Label>
                <Input aria-label="Exact export padding" className="h-7 w-16" type="number" min={0} max={96} value={padding} onChange={event => setPadding(Math.max(0, Math.min(96, Number(event.target.value))))} />
              </div>
              <input
                id="export-padding"
                type="range"
                min="0"
                max="96"
                step="4"
                value={padding}
                onChange={(event) => setPadding(Number(event.target.value))}
                className="w-full accent-primary"
              />
            </div>
            <div className="flex items-center justify-between gap-4 rounded-lg border px-3 py-2.5">
              <div>
                <Label className="text-xs">Board background</Label>
                <p className="text-[9px] text-muted-foreground">
                  {includeBackground
                    ? boardIsTransparent
                      ? "Using the current theme backdrop."
                    : "Matches the background visible on the board."
                    : formatSupportsTransparency
                      ? "Transparent outer pixels and authored transparent text boxes."
                      : `${opaqueFallback === "black" ? "Black" : "White"} fallback matte; ${format.toUpperCase()} cannot be transparent.`}
                </p>
              </div>
              <Switch
                checked={includeBackground}
                onCheckedChange={setIncludeBackground}
                aria-label="Include board background"
              />
            </div>
            {!formatSupportsTransparency && !includeBackground && (
              <div className="space-y-2 sm:col-span-2">
                <Label className="text-xs">Fallback matte</Label>
                <div className="grid grid-cols-2 gap-2" role="group" aria-label="Opaque export fallback matte">
                  {(["black", "white"] as OpaqueFallback[]).map((value) => (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={opaqueFallback === value}
                      onClick={() => setOpaqueFallback(value)}
                      className={cn(
                        "rounded-lg border px-3 py-2 text-[11px] font-medium",
                        opaqueFallback === value
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-border"
                      )}
                    >
                      {value === "black" ? "Black" : "White"}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>

          <section className="rounded-xl border bg-muted/30 p-4" aria-live="polite">
            <div className="mb-3 flex items-center gap-2">
              <Gauge className="h-4 w-4 text-primary" />
              <p className="text-xs font-semibold">Export calculation</p>
            </div>
            {preparationError ? (
              <p className="text-xs text-destructive" role="alert">{preparationError}</p>
            ) : pagedMode && outputPages.length === 0 ? (
              <p className="text-xs text-destructive" role="alert">
                Select at least one {outputItemLabel}.
              </p>
            ) : bounds && outputWidth && outputHeight ? (
              <div className="grid grid-cols-2 gap-x-5 gap-y-2 text-[11px]">
                <span className="text-muted-foreground">
                  {pagedMode ? `Largest ${outputItemLabel}` : "Content"}
                </span>
                <span className="text-right font-medium">{formatDimension(bounds.width)} × {formatDimension(bounds.height)}</span>
                <span className="text-muted-foreground">Scale</span>
                <span className="text-right font-medium">
                  {browserPdf ? "Vector text" : format !== "svg" && activeEffectiveScale ? formatScale(activeEffectiveScale) : "Vector"}
                </span>
                <span className="text-muted-foreground">
                  {format === "pdf" && pagedMode ? "First PDF page" : browserPdf ? "Custom page" : pagedMode ? "Largest image" : format === "pdf" ? "Embedded image" : "Output"}
                </span>
                <span className="text-right font-medium">
                  {`${outputWidth.toLocaleString()} × ${outputHeight.toLocaleString()}${printPage ? " pt" : format === "pdf" ? " px" : ""}`}
                </span>
                {megapixels !== null && megapixels !== undefined && (
                  <>
                    <span className="text-muted-foreground">
                      {pagedMode ? "Combined pixels" : "Pixels"}
                    </span>
                    <span className="text-right font-medium">{megapixels.toFixed(1)} MP</span>
                  </>
                )}
                <span className="text-muted-foreground">Status</span>
                <span className={cn("text-right font-semibold", activeAdjusted ? "text-amber-600" : "text-emerald-600")}>
                  {pagedMode
                    ? format === "pdf"
                      ? `${pdfPageCount} page${pdfPageCount === 1 ? "" : "s"} · ${pdfPageFit === "content" ? "Fitted to content" : pdfPaperSize === "letter" ? "Letter" : "A4"}`
                      : `${outputPages.length} separate ${format.toUpperCase()} file${outputPages.length === 1 ? "" : "s"}`
                    : format === "svg"
                      ? "Vector · no canvas limit"
                      : format === "pdf"
                        ? browserPdf ? "Single page · direct download" : "Single page · image fallback"
                        : activeAdjusted ? "Adjusted to safe size" : "Safe"}
                </span>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">Measuring the visible board content…</p>
            )}
            {activeAdjusted && limitingRasterPlan && (
              <div className="mt-3 rounded-lg bg-amber-500/10 p-3 text-[10px] leading-relaxed text-amber-800 dark:text-amber-200">
                {pagedMode ? `At least one selected ${outputItemLabel} is` : "This content is"} too large for {formatScale(limitingRasterPlan.requestedScale)} {format.toUpperCase()} export. It will export at the safe {formatScale(limitingRasterPlan.effectiveScale)} scale, with the largest constrained image producing {limitingRasterPlan.outputWidth.toLocaleString()} × {limitingRasterPlan.outputHeight.toLocaleString()} pixels.
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button type="button" variant="outline" size="sm" className="h-7 text-[10px]" onClick={fitToSafeSize}>
                    Fit to safe {format.toUpperCase()} size
                  </Button>
                  <Button type="button" variant="outline" size="sm" className="h-7 text-[10px]" onClick={() => selectFormat("svg")}>
                    Export as SVG instead
                  </Button>
                </div>
              </div>
            )}
            {format === "svg" && bounds && (bounds.width > 8_000 || bounds.height > 8_000) && (
              <p className="mt-3 flex items-center gap-2 rounded-lg bg-blue-500/10 p-2 text-[10px] text-blue-700 dark:text-blue-200">
                <Layers3 className="h-3.5 w-3.5" /> SVG is recommended for very large vector boards.
              </p>
            )}
            {format === "pdf" && (
              <p className="mt-3 flex items-center gap-2 rounded-lg bg-blue-500/10 p-2 text-[10px] text-blue-700 dark:text-blue-200">
                <Link2 className="h-3.5 w-3.5" />
                {pagedMode
                  ? "Objects keep their proportions; chart links remain clickable on every page."
                  : "Links in chart text remain clickable in the PDF."}
              </p>
            )}
            {sectionMode && format !== "pdf" && selectedHierarchySections.length > 1 && (
              <p className="mt-3 flex items-center gap-2 rounded-lg bg-blue-500/10 p-2 text-[10px] text-blue-700 dark:text-blue-200">
                <Layers3 className="h-3.5 w-3.5" />
                Your browser may ask permission to allow the {selectedHierarchySections.length} separate downloads.
              </p>
            )}
          </section>
        </div>

        <div className="flex flex-col gap-3 border-t bg-background px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[10px] text-muted-foreground sm:max-w-[55%]">
            Editor controls, panels, minimap, and hidden content are excluded.
          </p>
          <div className="flex justify-end gap-2">
            <Button className="max-sm:flex-1" variant="outline" onClick={closeDialog}>
              {exporting ? "Cancel export" : "Cancel"}
            </Button>
            <Button className="max-sm:flex-1" onClick={() => void submit()} disabled={exporting || !canExport}>
              {exporting
                ? "Exporting…"
                : objectMode && objectPagePlanning.error ? "Export PDF"
                : pagedMode
                  ? format === "pdf"
                    ? `Export ${pdfPageCount} page${pdfPageCount === 1 ? "" : "s"}`
                    : `Export ${outputPages.length} ${outputItemLabel}${outputPages.length === 1 ? "" : "s"}`
                  : `Export ${format.toUpperCase()}`}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function ExportDialog(props: ExportDialogProps) {
  const { request } = props;
  const key = [request.scope ?? "auto", request.frameId ?? "", request.format ?? "", ...(request.nodeIds ?? [])].join(":");
  return <ExportDialogOpen key={key} {...props} />;
}
