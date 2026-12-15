"use client";
import { EditableObjectText } from "../EditableObjectText";
import { readFieldTemplates } from "@/lib/canvas/apply-content-template";

import { memo } from "react";
import { Handle, Position, NodeResizer, type NodeProps } from "@xyflow/react";
import { Copy } from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { SanskritCardNodeData } from "@/lib/types";
import { useCanvasStore } from "@/store/canvas-store";
import { toast } from "sonner";
import { NodeQuickActions } from "./NodeQuickActions";
import {
  getAuthoredTextStyle,
  getTextStyle,
  resolveBorderColor,
  resolveBorderStyle,
  resolveBorderWidth,
  resolveSurfaceStyle,
  resolveLayoutVisualStyle,
} from "@/lib/style-utils";
import { useNodeManualResize } from "./useNodeManualResize";
import { objectRotationStyle } from "@/lib/canvas/object-rotation";
import { matrixCellBorderRadius } from "@/lib/layout/matrix-presentation";
import { useMatrixSharedBorder } from "./useMatrixSharedBorder";
import { HierarchyNumberBadge } from "./HierarchyNumberBadge";

function SanskritCardNodeComponent({ id, data, selected }: NodeProps) {
  const d = data as SanskritCardNodeData;
  const fields = readFieldTemplates(data);
  const updateNodeData = useCanvasStore((s) => s.updateNodeData);
  const mode = d.displayMode ?? "both-stacked";
  const matrixCell = d.matrixCell === true;
  const matrixRadius = matrixCellBorderRadius(d.matrixCellRole);
  const dd = d as Record<string, unknown>;
  const sharedMatrixBorder = useMatrixSharedBorder(id, dd);
  const hierarchyNumber = typeof dd.hierarchyNumber === "string" ? dd.hierarchyNumber : undefined;
  const layoutStyle = resolveLayoutVisualStyle(dd);
  const accentColor = resolveBorderColor(dd) ?? "#d97706";
  const generatedStyle = {
    ...resolveSurfaceStyle(dd),
    borderColor: resolveBorderColor(dd),
    borderStyle: resolveBorderStyle(dd),
    borderWidth: sharedMatrixBorder ? 0 : layoutStyle || dd.borderWidth !== undefined ? resolveBorderWidth(dd) : undefined,
    color: getTextStyle(dd).color,
  };
  const authoredTextStyle = getAuthoredTextStyle(dd);
  const resizeControls = useNodeManualResize(id);

  const copyText = (text: string) => {
    navigator.clipboard.writeText(text);
    toast.success("Copied to clipboard");
  };

  const cycleMode = () => {
    const modes = ["devanagari", "iast", "both-stacked", "both-side"] as const;
    const idx = modes.indexOf(mode as typeof modes[number]);
    updateNodeData(id, { displayMode: modes[(idx + 1) % modes.length] });
  };

  return (
    <>
      <NodeResizer
        minWidth={280}
        minHeight={180}
        isVisible={selected && !matrixCell}
        onResizeStart={resizeControls.onResizeStart}
        onResizeEnd={resizeControls.onResizeEnd}
      />
      <div className="relative h-full w-full">
        <NodeQuickActions nodeId={id} color={accentColor} selected={selected} />
        <Handle type="target" position={Position.Left} />
        <Handle type="source" position={Position.Right} />
        <div
          className="pointer-events-none absolute inset-0 z-20"
          style={objectRotationStyle("sanskrit", dd)}
        >
          <HierarchyNumberBadge number={hierarchyNumber} />
        </div>
        <div
        data-node-content-layer="true"
        className={cn(
          "absolute inset-0 rounded-xl border border-amber-200/60 bg-gradient-to-br from-amber-50 to-orange-50 p-4 shadow-md dark:border-amber-800/40 dark:from-amber-950/40 dark:to-orange-950/30",
          matrixCell ? "overflow-hidden rounded-md shadow-none" : "",
          "h-full w-full",
          Boolean(data.fieldTemplates) && "nowheel overflow-auto",
          selected && "ring-2 ring-primary ring-offset-2"
        )}
        style={{
          ...generatedStyle,
          ...(matrixCell ? { borderRadius: matrixRadius } : {}),
          ...objectRotationStyle("sanskrit", dd),
        }}
      >
        <div className="mb-2 flex items-start justify-between gap-2">
          <div>
            <div className="font-semibold text-foreground" style={authoredTextStyle}><EditableObjectText nodeId={id} field="title" value={d.title || ""} fallback="Sanskrit Card" /></div>
            {(d.source || fields.source) && <div className="text-xs text-muted-foreground" style={authoredTextStyle}><EditableObjectText nodeId={id} field="source" value={d.source || ""} fallback="" /></div>}
          </div>
          <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={cycleMode}>
            {mode.replace("-", " ")}
          </Button>
        </div>

        {(mode === "devanagari" || mode === "both-stacked" || mode === "both-side") && (d.devanagari || fields.devanagari) && (
          <div className={cn(mode === "both-side" && "inline-block w-1/2 align-top")}>
            <div className="font-devanagari text-lg leading-relaxed text-foreground" style={authoredTextStyle}><EditableObjectText nodeId={id} field="devanagari" value={d.devanagari || ""} fallback="" /></div>
          </div>
        )}

        {(mode === "iast" || mode === "both-stacked" || mode === "both-side") && (d.iast || fields.iast) && (
          <div
            className={cn("font-iast text-sm italic text-muted-foreground", mode === "both-stacked" && "mt-1")}
            style={authoredTextStyle}
          >
            <EditableObjectText nodeId={id} field="iast" value={d.iast || ""} fallback="" />
          </div>
        )}

        {(d.translation || fields.translation) && (
          <div className="mt-2 border-t border-amber-200/50 pt-2 text-sm dark:border-amber-800/30" style={authoredTextStyle}>
            <EditableObjectText nodeId={id} field="translation" value={d.translation || ""} fallback="" />
          </div>
        )}

        {(d.grammarNotes || fields.grammarNotes) && (
          <div className="mt-1 text-xs text-muted-foreground" style={authoredTextStyle}><EditableObjectText nodeId={id} field="grammarNotes" value={d.grammarNotes || ""} fallback="" /></div>
        )}

        <div className="mt-2 flex flex-wrap gap-1">
          {d.tags?.map((tag) => (
            <Badge
              key={tag}
              variant="outline"
              className="text-[10px] bg-amber-100/50 dark:bg-amber-900/20"
              style={authoredTextStyle}
            >
              {tag}
            </Badge>
          ))}
        </div>

        <div className="mt-2 flex gap-1">
          {d.devanagari && (
            <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => copyText(d.devanagari)}>
              <Copy className="h-3 w-3" />
            </Button>
          )}
        </div>
        </div>
      </div>
    </>
  );
}

export const SanskritCardNode = memo(SanskritCardNodeComponent);
