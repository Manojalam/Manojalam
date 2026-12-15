"use client";
import { resolveLayoutFillGradient } from "@/lib/style-utils";
import { textEntryPoint, type TextEntryTarget } from "@/lib/canvas/text-entry";

import { memo, useState, useEffect, useRef, useCallback } from "react";
import { NodeResizer, type NodeProps } from "@xyflow/react";
import { Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { NodeHandles } from "./NodeHandles";
import {
  getFittedTextPresentation,
  resolveBorderColor,
  resolveBorderStyle,
  resolveBorderWidth,
  resolveFillColor,
  resolveFillOpacity,
  resolveLayoutVisualStyle,
  resolveNodeBorderRadius,
  resolveSurfaceEffectData,
  stickyNoteFoldColor,
  textMeasurementKey,
  themeAwareNodeFillColor,
} from "@/lib/style-utils";
import {
  shapeTextContentSize,
  resolveShapeTextPadding,
} from "@/lib/canvas/shape-fitting";
import { shouldConstrainTextToNode } from "@/lib/canvas/node-sizing";
import type { StickyNoteNodeData, InternalFillRegion, BorderLayer } from "@/lib/types";
import { useCanvasStore } from "@/store/canvas-store";
import { useUIStore } from "@/store/ui-store";
import { ObjectTextEditor, startInlineTemplate } from "../ObjectTextEditor";
import { InternalFillLayer } from "../InternalFillLayer";
import { BorderLayers } from "../BorderLayers";
import { NodeQuickActions } from "./NodeQuickActions";
import { HierarchyNumberBadge } from "./HierarchyNumberBadge";
import { useNodeTextEditRequest } from "./useNodeTextEditRequest";
import { useNodeManualResize } from "./useNodeManualResize";
import { objectRotationStyle } from "@/lib/canvas/object-rotation";
import { normalizeTextRotation, textRotationStyle } from "@/lib/canvas/text-rotation";
import { matrixCellBorderRadius } from "@/lib/layout/matrix-presentation";
import { useMatrixSharedBorder } from "./useMatrixSharedBorder";
import {
  surfaceEffectExportShadowLayers,
  surfaceEffectExportStyle,
  surfaceEffectFillStyle,
  surfaceEffectStyle,
} from "@/lib/canvas/surface-effects";

const STICKY_PALETTES: Record<string, { bg: string; border: string; shadow: string }> = {
  yellow: { bg: "#fef9c3", border: "#fde047", shadow: "#fef08a" },
  pink:   { bg: "#fce7f3", border: "#f9a8d4", shadow: "#fbcfe8" },
  blue:   { bg: "#dbeafe", border: "#93c5fd", shadow: "#bfdbfe" },
  green:  { bg: "#dcfce7", border: "#86efac", shadow: "#bbf7d0" },
  orange: { bg: "#ffedd5", border: "#fdba74", shadow: "#fed7aa" },
  purple: { bg: "#f3e8ff", border: "#d8b4fe", shadow: "#e9d5ff" },
};

function StickyNoteNodeComponent({ id, data, selected, width, height }: NodeProps) {
  const d  = data as StickyNoteNodeData;
  const dd = d as Record<string, unknown>;
  const updateNodeData = useCanvasStore((s) => s.updateNodeData);
  const fitNodeToContent = useCanvasStore((s) => s.fitNodeToContent);
  const pushHistory    = useCanvasStore((s) => s.pushHistory);
  const createChildNode = useCanvasStore((s) => s.createChildNode);

  const drawingModeNodeId   = useUIStore((s) => s.drawingModeNodeId);
  const drawingRegionColor  = useUIStore((s) => s.drawingRegionColor);
  const drawingRegionOpacity = useUIStore((s) => s.drawingRegionOpacity);
  const isDrawing           = drawingModeNodeId === id;

  const palette  = STICKY_PALETTES[d.color ?? "yellow"] ?? STICKY_PALETTES.yellow;
  const bg       = resolveLayoutVisualStyle(dd) && dd.layoutAutoFill !== false
    ? resolveFillColor(dd) ?? palette.bg
    : typeof dd.fillColor === "string" ? resolveFillColor({ ...dd, color: undefined, fillOpacity: typeof dd.fillOpacity === "number" ? dd.fillOpacity : 1 }) ?? palette.bg : palette.bg;
  const surfaceEffectData = resolveSurfaceEffectData(dd);
  const border   = resolveBorderColor(dd) ?? palette.border;
  const foldColor = stickyNoteFoldColor(bg, palette.bg, palette.shadow);
  const matrixCell   = dd.matrixCell === true;
  const matrixRole   = dd.matrixCellRole as string | undefined;
  const resolvedBorderWidth = resolveBorderWidth(dd);
  const sharedMatrixBorder = useMatrixSharedBorder(id, dd);
  const bWidth   = sharedMatrixBorder ? 0 : resolvedBorderWidth;
  const bStyle   = resolveBorderStyle(dd);
  const nodeSize = {
    width: typeof width === "number" && width > 0 ? width : 180,
    height: typeof height === "number" && height > 0 ? height : 90,
  };
  const bRadius  = matrixCell
    ? matrixCellBorderRadius(matrixRole)
    : resolveNodeBorderRadius(dd, nodeSize, 20);
  const borderLayers = (dd.borderLayers as BorderLayer[]) ?? [];
  const fillOpacity  = resolveFillOpacity(dd);
  const fillRegions  = (dd.internalFillRegions as InternalFillRegion[]) ?? [];
  const hasSurfaceEffect = typeof surfaceEffectData.surfaceEffect === "string";
  const exportEffectStyle = surfaceEffectExportStyle(surfaceEffectData, border, resolveLayoutFillGradient(dd));
  const exportShadowLayers = surfaceEffectExportShadowLayers(surfaceEffectData, border);
  const foldEffectStyle = surfaceEffectFillStyle(surfaceEffectData, border);

  const [editing, setEditing] = useState(false);
  const [editFocusPoint, setEditFocusPoint] = useState<TextEntryTarget | null>(null);
  const initialContent = (dd.richText as string) || d.text || "";
  const textPadding = resolveShapeTextPadding(dd.textPadding, nodeSize);
  const availableTextSize = shapeTextContentSize("rectangle", nodeSize, "sticky", { textPadding });
  const textPresentation = getFittedTextPresentation(dd, availableTextSize.width, 14, {
    availableHeight: availableTextSize.height,
    constrain: shouldConstrainTextToNode(dd, nodeSize),
    backgroundColor: bg,
  });
  const textRotation = normalizeTextRotation(dd.textRotation);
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

  const beginRequestedEdit = useCallback((target: TextEntryTarget | null) => {
    setEditFocusPoint(target);
    setEditing(true);
  }, []);
  useNodeTextEditRequest(id, beginRequestedEdit);

  const finishEditing = useCallback(() => {
    if (editDirty.current) {
      pushHistory();
      editDirty.current = false;
    }
    editHistoryCaptured.current = false;
    setEditing(false);
  }, [pushHistory]);

  useEffect(() => {
    if (!selected && editing) {
      const frame = requestAnimationFrame(finishEditing);
      return () => cancelAnimationFrame(frame);
    }
  }, [selected, editing, finishEditing]);

  return (
    <>
      <NodeResizer minWidth={matrixCell ? 80 : 140} minHeight={matrixCell ? 40 : 80} isVisible={selected && !isDrawing}
        lineStyle={{ borderColor: border, borderRadius: bRadius }} handleStyle={{ borderColor: border, backgroundColor: "white" }}
        onResizeStart={resizeControls.onResizeStart}
        onResizeEnd={resizeControls.onResizeEnd} />
      <div className="group relative h-full w-full">
        <NodeHandles nodeId={id} color={border} selected={selected} />
        <NodeQuickActions nodeId={id} color={border} selected={selected} />

        {/* Add connected child */}
        {!isDrawing && (
          <button
            data-export-ignore
            type="button"
            aria-label="Add connected child"
            className="absolute -right-3.5 -bottom-3.5 z-20 hidden h-7 w-7 items-center justify-center rounded-full border-2 border-background shadow-md transition-transform hover:scale-110 group-hover:flex"
            style={{ backgroundColor: border }}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(e) => { e.stopPropagation(); createChildNode(id); }}
            title="Add connected child"
          >
            <Plus className="h-3.5 w-3.5 text-white" />
          </button>
        )}

        <div
          className={cn(
            "absolute inset-0 p-1 transition-shadow",
            matrixCell && "overflow-hidden",
            selected && "ring-2 ring-primary ring-offset-2 ring-offset-background",
            !matrixCell && !hasSurfaceEffect && (selected ? "shadow-lg" : "shadow-md")
          )}
          data-export-surface-effect-shadow-layers={
            exportShadowLayers.length ? JSON.stringify(exportShadowLayers) : undefined
          }
          data-export-surface-effect-shadow={exportEffectStyle.boxShadow}
          style={{
            padding: textPadding,
            backgroundColor: themeAwareNodeFillColor(bg),
            border: `${bWidth}px ${bStyle} ${border}`,
            borderRadius: bRadius,
            ...surfaceEffectStyle(surfaceEffectData, border, resolveLayoutFillGradient(dd)),
            ...objectRotationStyle("sticky", dd),
          }}
          onDoubleClick={(event) => {
            if ((event.target as HTMLElement).closest("[contenteditable=true], input, textarea")) return;
            event.stopPropagation();
            if (isDrawing) return;
            editHistoryCaptured.current = false;
            editDirty.current = false;
            setEditFocusPoint(textEntryPoint(event));
            setEditing(true);
          }}
        >
        <HierarchyNumberBadge
          number={typeof dd.hierarchyNumber === "string" ? dd.hierarchyNumber : undefined}
        />
        {/* Extra border layers */}
        {!matrixCell && <BorderLayers layers={borderLayers} primaryWidth={bWidth} baseRadius={bRadius} />}

        {/* Internal fill regions (clipped to node bounds) */}
        {!matrixCell && <div className="absolute inset-0 overflow-hidden" style={{ borderRadius: bRadius }}>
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
        </div>}

        {/* Folded-corner decoration */}
        {!matrixCell && <div className="pointer-events-none absolute bottom-0 right-0 h-5 w-5"
          style={{
            backgroundColor: themeAwareNodeFillColor(foldColor),
            backgroundPosition: "bottom right",
            backgroundRepeat: "no-repeat",
            backgroundSize: `${nodeSize.width}px ${nodeSize.height}px`,
            borderRadius: `0 0 ${bRadius}px 0`,
            clipPath: "polygon(100% 0, 100% 100%, 0 100%)",
            ...foldEffectStyle,
          }} />
        }

        <div
          data-node-content-layer="true"
          data-node-owner={id}
          onPointerDownCapture={event => {
            if (!isDrawing && data.cardTemplateId) startInlineTemplate(event, id, editing, point => { setEditFocusPoint(point); setEditing(true); });
          }}
          className={cn(
            "relative z-10 text-sm",
            editing || data.cardTemplateId ? "nodrag nopan cursor-text" : "cursor-grab active:cursor-grabbing"
          )}
          style={{ color: "#374151" }}>
          <div className="w-full" style={{ ...textPresentation.style, ...textRotationStyle(textRotation) }}>
            <ObjectTextEditor data={data}
            nodeId={id}
            initialContent={initialContent}
            editable={editing}
            initialFocusPoint={editFocusPoint}
            className={cn(
              textPresentation.singleWord && "single-word-fit",
              textPresentation.constrained && !textPresentation.singleWord && "bounded-text-fit"
            )}
            measurementKey={textMeasurementKey(dd)}
            measurementWidth={availableTextSize.width}
            measurementFontSize={textPresentation.authoredFontSize}
            contentScale={textPresentation.scale}
            placeholder="Double-click to write…"
            blockAlign={dd.textAlign as "left" | "center" | "right" | "justify" | undefined}
            onChange={(html) => {
              captureTextHistory();
              const plain = html.replace(/<[^>]+>/g, "").trim();
              updateNodeData(id, { richText: html, text: plain });
            }}
            onContentSizeChange={(size, reason) => fitNodeToContent(id, size, reason)}
            onBlur={finishEditing}
            />
          </div>
        </div>
        </div>
      </div>
    </>
  );
}

export const StickyNoteNode = memo(StickyNoteNodeComponent);
