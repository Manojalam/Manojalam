"use client";

import { memo, useState, useEffect, useRef, useCallback } from "react";
import { Handle, Position, NodeResizer, type NodeProps } from "@xyflow/react";
import { Plus, ChevronDown, Lock } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  getFittedTextPresentation, resolveFillColor, resolveBorderColor,
  resolveBorderWidth, resolveNodeBorderRadius, resolveFillOpacity,
  resolveBorderStyle, resolveAccentColor, textMeasurementKey,
  themeAwareNodeFillColor,
} from "@/lib/style-utils";
import {
  shapeTextContentSize,
  resolveShapeTextPadding,
} from "@/lib/canvas/shape-fitting";
import { shouldConstrainTextToNode } from "@/lib/canvas/node-sizing";
import type { MindMapNodeData, InternalFillRegion, BorderLayer } from "@/lib/types";
import { useCanvasStore } from "@/store/canvas-store";
import { useUIStore } from "@/store/ui-store";
import { ObjectTextEditor, startInlineTemplate } from "../ObjectTextEditor";
import { textEntryPoint, type TextEntryTarget } from "@/lib/canvas/text-entry";
import { InternalFillLayer } from "../InternalFillLayer";
import { BorderLayers } from "../BorderLayers";
import { NodeQuickActions } from "./NodeQuickActions";
import { HierarchyNumberBadge } from "./HierarchyNumberBadge";
import { useNodeTextEditRequest } from "./useNodeTextEditRequest";
import { useNodeManualResize } from "./useNodeManualResize";
import { normalizeTextRotation, textRotationStyle } from "@/lib/canvas/text-rotation";
import { matrixCellBorderRadius } from "@/lib/layout/matrix-presentation";
import { useMatrixSharedBorder } from "./useMatrixSharedBorder";

function MindMapNodeComponent({ id, data, selected, width, height }: NodeProps) {
  const d  = data as MindMapNodeData;
  const dd = d as Record<string, unknown>;
  const updateNodeData  = useCanvasStore((s) => s.updateNodeData);
  const fitNodeToContent = useCanvasStore((s) => s.fitNodeToContent);
  const createChildNode = useCanvasStore((s) => s.createChildNode);
  const pushHistory     = useCanvasStore((s) => s.pushHistory);

  const drawingModeNodeId   = useUIStore((s) => s.drawingModeNodeId);
  const drawingRegionColor  = useUIStore((s) => s.drawingRegionColor);
  const drawingRegionOpacity = useUIStore((s) => s.drawingRegionOpacity);
  const isDrawing           = drawingModeNodeId === id;

  const nodeColor    = resolveAccentColor(dd) ?? d.color ?? "#6366f1";
  const fillColor    = resolveFillColor(dd);
  const borderColor  = resolveBorderColor(dd);
  const matrixCell   = dd.matrixCell === true;
  const matrixRole   = dd.matrixCellRole as string | undefined;
  const resolvedBorderWidth = resolveBorderWidth(dd);
  const sharedMatrixBorder = useMatrixSharedBorder(id, dd);
  const borderWidth  = sharedMatrixBorder ? 0 : resolvedBorderWidth;
  const nodeSize = {
    width: typeof width === "number" && width > 0 ? width : 180,
    height: typeof height === "number" && height > 0 ? height : 72,
  };
  const borderRadius = matrixCell
    ? matrixCellBorderRadius(matrixRole)
    : resolveNodeBorderRadius(dd, nodeSize, 40);
  const bStyle       = resolveBorderStyle(dd);
  const borderLayers = (dd.borderLayers as BorderLayer[]) ?? [];
  const fillOpacity  = resolveFillOpacity(dd);
  const fillRegions  = (dd.internalFillRegions as InternalFillRegion[]) ?? [];

  const [editing, setEditing] = useState(false);
  const [editFocusPoint, setEditFocusPoint] = useState<TextEntryTarget | null>(null);
  const initialContent = (dd.richText as string) || d.text || "";
  const textPadding = resolveShapeTextPadding(dd.textPadding, nodeSize);
  const availableTextSize = shapeTextContentSize("rectangle", nodeSize, "mindmap", { textPadding });
  const textPresentation = getFittedTextPresentation(dd, availableTextSize.width, 14, {
    availableHeight: availableTextSize.height,
    constrain: shouldConstrainTextToNode(dd, nodeSize),
    backgroundColor: fillColor,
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

  const startEditing = (clientX: number, clientY: number) => {
    if (d.locked || isDrawing) return;
    editHistoryCaptured.current = false;
    editDirty.current = false;
    setEditFocusPoint(textEntryPoint({ clientX, clientY }));
    setEditing(true);
  };

  const commitEdit = useCallback(() => {
    if (editDirty.current) {
      pushHistory();
      editDirty.current = false;
    }
    editHistoryCaptured.current = false;
    setEditing(false);
  }, [pushHistory]);

  useEffect(() => {
    if (!selected && editing) {
      const frame = requestAnimationFrame(commitEdit);
      return () => cancelAnimationFrame(frame);
    }
  }, [selected, editing, commitEdit]);

  return (
    <>
      <NodeResizer
        minWidth={matrixCell ? 80 : 120}
        minHeight={40}
        isVisible={selected && !isDrawing}
        lineStyle={{ borderRadius }}
        onResizeStart={resizeControls.onResizeStart}
        onResizeEnd={resizeControls.onResizeEnd}
      />
      <div
        className={cn(
          "group relative h-full w-full p-1 transition-shadow",
          matrixCell ? "shadow-none" : "shadow-md",
          selected && "ring-2 ring-primary ring-offset-2 ring-offset-background shadow-lg",
          d.locked && "opacity-75"
        )}
        style={{
          padding: textPadding,
          backgroundColor: themeAwareNodeFillColor(fillColor),
          border: `${borderWidth}px ${bStyle} ${borderColor ?? nodeColor}`,
          borderRadius,
        }}
        onDoubleClick={(event) => {
            if ((event.target as HTMLElement).closest("[contenteditable=true], input, textarea")) return;
          event.stopPropagation();
          startEditing(event.clientX, event.clientY);
        }}
      >
        {/* Extra border layers — expand outward, not clipped */}
        {!matrixCell && <BorderLayers layers={borderLayers} primaryWidth={borderWidth} baseRadius={borderRadius} />}
        <NodeQuickActions nodeId={id} color={borderColor ?? nodeColor} selected={selected} />

        <Handle type="target" position={Position.Left}
          className="!h-3 !w-3 !rounded-full !border-2 !border-background !opacity-0 group-hover:!opacity-100 transition-opacity"
          style={{ background: nodeColor }} />
        <Handle type="source" position={Position.Right}
          className="!h-3 !w-3 !rounded-full !border-2 !border-background !opacity-0 group-hover:!opacity-100 transition-opacity"
          style={{ background: nodeColor }} />

        {/* Internal fill regions (below text, clipped to node bounds) */}
        {!matrixCell && <div className="absolute inset-0 overflow-hidden" style={{ borderRadius }}>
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

        {d.locked && <Lock className="absolute right-2 top-2 h-3 w-3 text-muted-foreground" />}
        <HierarchyNumberBadge
          number={typeof dd.hierarchyNumber === "string" ? dd.hierarchyNumber : undefined}
        />

        <div
          data-node-content-layer="true"
          data-node-owner={id}
          onPointerDownCapture={event => {
            if (!isDrawing && data.cardTemplateId) startInlineTemplate(event, id, editing, point => { setEditFocusPoint(point); setEditing(true); });
          }}
          className={cn(
            "relative z-10 text-sm font-medium",
            editing || data.cardTemplateId ? "nodrag nopan cursor-text" : "cursor-grab active:cursor-grabbing"
          )}>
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
            placeholder="Double-click to edit…"
            blockAlign={dd.textAlign as "left" | "center" | "right" | "justify" | undefined}
            onChange={(html) => {
              captureTextHistory();
              const plain = html.replace(/<[^>]+>/g, "").trim();
              updateNodeData(id, { richText: html, text: plain });
            }}
            onContentSizeChange={(size, reason) => fitNodeToContent(id, size, reason)}
            onBlur={commitEdit}
            />
          </div>
        </div>

        {d.tags && d.tags.length > 0 && (
          <div className="relative z-10 mt-1.5 flex flex-wrap gap-1">
            {d.tags.slice(0, 4).map((tag) => (
              <span key={tag} className="rounded-full px-1.5 py-0.5 text-[10px] font-medium"
                style={{ backgroundColor: `color-mix(in srgb, ${nodeColor} 15%, transparent)`, color: nodeColor }}>{tag}</span>
            ))}
          </div>
        )}

        {!d.locked && !isDrawing && (
          <button
            data-export-ignore
            type="button"
            aria-label="Add connected child"
            className="absolute -right-3.5 -bottom-3.5 hidden h-7 w-7 items-center justify-center rounded-full border-2 border-background shadow-md transition-transform hover:scale-110 group-hover:flex"
            style={{ backgroundColor: nodeColor }}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(e) => { e.stopPropagation(); createChildNode(id); }}>
            <Plus className="h-3.5 w-3.5 text-white" />
          </button>
        )}

        {d.collapsed !== undefined && (
          <button
            data-export-ignore
            className="absolute -left-3 top-1/2 -translate-y-1/2 flex h-5 w-5 items-center justify-center rounded-full bg-muted shadow-sm"
            onClick={() => updateNodeData(id, { collapsed: !d.collapsed })}>
            {d.collapsed ? <ChevronDown className="h-3 w-3 text-muted-foreground" /> : <ChevronDown className="h-3 w-3 text-muted-foreground" />}
          </button>
        )}
      </div>
    </>
  );
}

export const MindMapNode = memo(MindMapNodeComponent);
