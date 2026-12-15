"use client";
import { resolveLayoutFillGradient } from "@/lib/style-utils";
import { textEntryPoint, type TextEntryTarget } from "@/lib/canvas/text-entry";

import { memo, useState, useEffect, useRef, useCallback } from "react";
import { NodeResizer, type NodeProps } from "@xyflow/react";
import { Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { NodeHandles } from "./NodeHandles";
import {
  getFittedTextPresentation, resolveFillColor, resolveBorderColor,
  resolveBorderWidth, resolveNodeBorderRadius, resolveFillOpacity, resolveBorderStyle,
  resolveSurfaceEffectData, textMeasurementKey, themeAwareNodeFillColor,
} from "@/lib/style-utils";
import {
  shapeTextContentSize,
  resolveShapeTextPadding,
} from "@/lib/canvas/shape-fitting";
import {
  normalizeTextCalloutDirection,
  normalizeTextCalloutAnchor,
  normalizeTextFrameStyle,
  relativeTextCalloutTip,
  textCalloutDirectionForTip,
  textFrameBodyBox,
  textFrameContentSize,
} from "@/lib/canvas/text-callout";
import { shouldConstrainTextToNode } from "@/lib/canvas/node-sizing";
import type { TextBlockNodeData, InternalFillRegion, BorderLayer } from "@/lib/types";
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
import {
  attachedExternalNoteCalloutAnchor,
  constrainTextCalloutAnchorToOwner,
} from "@/lib/canvas/node-note";
import { matrixCellBorderRadius } from "@/lib/layout/matrix-presentation";
import { useMatrixSharedBorder } from "./useMatrixSharedBorder";
import {
  surfaceEffectExportShadowLayers,
  surfaceEffectExportStyle,
  surfaceEffectFilter,
  surfaceEffectStyle,
} from "@/lib/canvas/surface-effects";
import { TextCalloutSurface } from "../TextCalloutSurface";

function TextBlockNodeComponent({
  id,
  data,
  selected,
  width,
  height,
  positionAbsoluteX,
  positionAbsoluteY,
}: NodeProps) {
  const d  = data as TextBlockNodeData;
  const dd = d as Record<string, unknown>;
  const updateNodeData = useCanvasStore((s) => s.updateNodeData);
  const fitNodeToContent = useCanvasStore((s) => s.fitNodeToContent);
  const pushHistory    = useCanvasStore((s) => s.pushHistory);
  const createChildNode = useCanvasStore((s) => s.createChildNode);
  const noteOwnerId = dd.externalNote === true && typeof dd.noteForNodeId === "string"
    ? dd.noteForNodeId
    : null;
  const noteOwner = useCanvasStore((s) =>
    noteOwnerId ? s.nodes.find((node) => node.id === noteOwnerId) : undefined
  );

  const drawingModeNodeId   = useUIStore((s) => s.drawingModeNodeId);
  const drawingRegionColor  = useUIStore((s) => s.drawingRegionColor);
  const drawingRegionOpacity = useUIStore((s) => s.drawingRegionOpacity);
  const isDrawing           = drawingModeNodeId === id;

  const fillColor    = resolveFillColor(dd);
  const surfaceEffectData = resolveSurfaceEffectData(dd);
  const borderColor  = resolveBorderColor(dd);
  const matrixCell   = dd.matrixCell === true;
  const matrixRole   = dd.matrixCellRole as string | undefined;
  const textFrameStyle = matrixCell ? "plain" : normalizeTextFrameStyle(dd.textFrameStyle);
  const textCalloutDirection = normalizeTextCalloutDirection(dd.textCalloutDirection);
  const resolvedBorderWidth = resolveBorderWidth(dd);
  const sharedMatrixBorder = useMatrixSharedBorder(id, dd);
  const bWidth       = sharedMatrixBorder ? 0 : resolvedBorderWidth;
  const nodeSize = {
    width: typeof width === "number" && width > 0 ? width : 240,
    height: typeof height === "number" && height > 0 ? height : 56,
  };
  const bRadius      = matrixCell
    ? matrixCellBorderRadius(matrixRole)
    : resolveNodeBorderRadius(dd, nodeSize, 32);
  const bStyle       = resolveBorderStyle(dd);
  const borderLayers = (dd.borderLayers as BorderLayer[]) ?? [];
  const fillOpacity  = resolveFillOpacity(dd);
  const fillRegions  = (dd.internalFillRegions as InternalFillRegion[]) ?? [];

  const attachedCalloutAnchor = noteOwner
    ? attachedExternalNoteCalloutAnchor({
        id,
        type: "text",
        position: { x: positionAbsoluteX, y: positionAbsoluteY },
        style: nodeSize,
        data: d,
      }, noteOwner)
    : null;
  const textCalloutAnchor = attachedCalloutAnchor
    ?? normalizeTextCalloutAnchor(dd.textCalloutAnchor);
  const textCalloutTailTip = relativeTextCalloutTip(
    { x: positionAbsoluteX, y: positionAbsoluteY },
    nodeSize,
    textCalloutDirection,
    textCalloutAnchor
  );
  const renderedTextCalloutDirection = attachedCalloutAnchor || textFrameStyle === "speech"
    ? textCalloutDirectionForTip(nodeSize, textCalloutTailTip, textCalloutDirection)
    : textCalloutDirection;
  const [editing, setEditing] = useState(false);
  const [editFocusPoint, setEditFocusPoint] = useState<TextEntryTarget | null>(null);
  const initialContent = (dd.richText as string) || d.text || "";
  const textPadding = resolveShapeTextPadding(dd.textPadding, nodeSize);
  const availableTextSize = textFrameStyle === "plain"
    ? shapeTextContentSize("rectangle", nodeSize, "text", { textPadding })
    : textFrameContentSize(nodeSize, textFrameStyle, renderedTextCalloutDirection, typeof dd.textPadding === "number" ? textPadding : 8);
  const textPresentation = getFittedTextPresentation(dd, availableTextSize.width, 14, {
    availableHeight: availableTextSize.height,
    constrain: shouldConstrainTextToNode(dd, nodeSize),
    backgroundColor: fillColor,
  });
  const textRotation = normalizeTextRotation(dd.textRotation);
  const resizeControls = useNodeManualResize(id);
  const textFrameBody = textFrameBodyBox(textFrameStyle, renderedTextCalloutDirection);
  const hasTextFrame = textFrameStyle !== "plain";
  const exportEffectStyle = surfaceEffectExportStyle(
    hasTextFrame ? {} : surfaceEffectData,
    borderColor,
    resolveLayoutFillGradient(dd)
  );
  const exportShadowLayers = surfaceEffectExportShadowLayers(
    hasTextFrame ? {} : surfaceEffectData,
    borderColor
  );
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
      <NodeResizer
        minWidth={matrixCell ? 80 : 160}
        minHeight={40}
        isVisible={selected && !isDrawing}
        lineStyle={{ borderRadius: bRadius }}
        onResizeStart={resizeControls.onResizeStart}
        onResizeEnd={resizeControls.onResizeEnd}
      />
      <div className="group relative h-full w-full">
        <NodeHandles nodeId={id} color={borderColor ?? "#6366f1"} selected={selected} />
        <NodeQuickActions nodeId={id} color={borderColor ?? "#6366f1"} selected={selected} />

        {/* Add connected child */}
        {!isDrawing && (
          <button
            data-export-ignore
            type="button"
            aria-label="Add connected child"
            className="absolute -right-3.5 -bottom-3.5 z-20 hidden h-7 w-7 items-center justify-center rounded-full border-2 border-background shadow-md transition-transform hover:scale-110 group-hover:flex"
            style={{ backgroundColor: borderColor ?? "#6366f1" }}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(e) => { e.stopPropagation(); createChildNode(id); }}
            title="Add connected child"
          >
            <Plus className="h-3.5 w-3.5 text-white" />
          </button>
        )}

        <div
          className={cn(
            "absolute inset-0",
            !hasTextFrame && "p-1",
            matrixCell && (editing ? "overflow-y-auto overscroll-contain nowheel" : "overflow-hidden"),
            selected && !hasTextFrame && "ring-2 ring-primary ring-offset-2 ring-offset-background"
          )}
          data-export-surface-effect-shadow-layers={
            exportShadowLayers.length ? JSON.stringify(exportShadowLayers) : undefined
          }
          data-export-surface-effect-shadow={exportEffectStyle.boxShadow}
          style={{
            ...(hasTextFrame ? {} : {
              padding: textPadding,
              backgroundColor: themeAwareNodeFillColor(fillColor) ?? "transparent",
              border: bWidth > 0 ? `${bWidth}px ${bStyle} ${borderColor ?? (matrixCell ? "#94a3b8" : "transparent")}` : undefined,
              borderRadius: bRadius,
              ...surfaceEffectStyle(surfaceEffectData, borderColor, resolveLayoutFillGradient(dd)),
            }),
            ...objectRotationStyle("text", dd),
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
        {hasTextFrame && (
          <TextCalloutSurface
            style={textFrameStyle}
            direction={renderedTextCalloutDirection}
            fillColor={themeAwareNodeFillColor(fillColor) ?? "var(--card)"}
            paint={surfaceEffectStyle(surfaceEffectData, borderColor, resolveLayoutFillGradient(dd))}
            borderColor={borderColor ?? "var(--border)"}
            borderWidth={bWidth}
            borderStyle={bStyle}
            selected={selected}
            filter={surfaceEffectFilter(surfaceEffectData, borderColor)}
            size={nodeSize}
            tailTip={textCalloutTailTip}
            tailDragTitle={noteOwner ? "Drag within the parent shape" : undefined}
            onTailDragStart={pushHistory}
            onTailTipChange={(anchor) => {
              const constrainedAnchor = noteOwner
                ? constrainTextCalloutAnchorToOwner(noteOwner, anchor)
                : null;
              const canvasAnchor = constrainedAnchor?.canvasAnchor ?? anchor;
              const nextTip = {
                x: canvasAnchor.x - positionAbsoluteX,
                y: canvasAnchor.y - positionAbsoluteY,
              };
              updateNodeData(id, {
                textCalloutAnchor: constrainedAnchor ? undefined : canvasAnchor,
                ...(constrainedAnchor
                  ? { textCalloutOwnerAnchor: constrainedAnchor.ownerAnchor }
                  : {}),
                textCalloutDirection: textCalloutDirectionForTip(
                  nodeSize,
                  nextTip,
                  renderedTextCalloutDirection
                ),
              });
            }}
          />
        )}

        {/* Extra border layers */}
        {!matrixCell && !hasTextFrame && (
          <BorderLayers layers={borderLayers} primaryWidth={bWidth} baseRadius={bRadius} />
        )}

        {/* Internal fill regions (clipped to node bounds) */}
        {!matrixCell && !hasTextFrame && <div className="absolute inset-0 overflow-hidden" style={{ borderRadius: bRadius }}>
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

        <div
          data-node-content-layer="true"
          data-node-owner={id}
          onPointerDownCapture={event => {
            if (!isDrawing && data.cardTemplateId) startInlineTemplate(event, id, editing, point => { setEditFocusPoint(point); setEditing(true); });
          }}
          className={cn(
            "z-10 text-sm text-foreground",
            hasTextFrame ? "absolute flex items-center p-2" : "relative",
            editing || data.cardTemplateId ? "nodrag nopan cursor-text" : "cursor-grab active:cursor-grabbing"
          )}
          style={hasTextFrame ? {
            padding: typeof dd.textPadding === "number" ? textPadding : 8,
            left: `${textFrameBody.x}%`,
            top: `${textFrameBody.y}%`,
            width: `${textFrameBody.width}%`,
            height: `${textFrameBody.height}%`,
          } : undefined}
        >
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
            placeholder="Double-click to type…"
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

export const TextBlockNode = memo(TextBlockNodeComponent);
