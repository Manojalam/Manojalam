"use client";
import { EditableObjectText } from "../EditableObjectText";
import { readFieldTemplates } from "@/lib/canvas/apply-content-template";

import { memo } from "react";
import { Handle, Position, NodeResizer, type NodeProps } from "@xyflow/react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import type { GrammarCardNodeData } from "@/lib/types";
import { GRAMMAR_CATEGORY_LABELS } from "@/lib/sanskrit/transliterate";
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

function GrammarCardNodeComponent({ id, data, selected }: NodeProps) {
  const d = data as GrammarCardNodeData;
  const matrixCell = d.matrixCell === true;
  const matrixRadius = matrixCellBorderRadius(d.matrixCellRole);
  const dd = d as Record<string, unknown>;
  const sharedMatrixBorder = useMatrixSharedBorder(id, dd);
  const hierarchyNumber = typeof dd.hierarchyNumber === "string" ? dd.hierarchyNumber : undefined;
  const layoutStyle = resolveLayoutVisualStyle(dd);
  const accentColor = resolveBorderColor(dd) ?? "#4f46e5";
  const generatedStyle = {
    ...resolveSurfaceStyle(dd),
    borderColor: resolveBorderColor(dd),
    borderStyle: resolveBorderStyle(dd),
    borderWidth: sharedMatrixBorder ? 0 : layoutStyle || dd.borderWidth !== undefined ? resolveBorderWidth(dd) : undefined,
    color: getTextStyle(dd).color,
  };
  const authoredTextStyle = getAuthoredTextStyle(dd);
  const resizeControls = useNodeManualResize(id);

  return (
    <>
      <NodeResizer
        minWidth={280}
        minHeight={160}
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
          style={objectRotationStyle("grammar", dd)}
        >
          <HierarchyNumberBadge number={hierarchyNumber} />
        </div>
        <div
        data-node-content-layer="true"
        className={cn(
          "absolute inset-0 rounded-xl border border-indigo-200/60 bg-gradient-to-br from-indigo-50/80 to-slate-50 p-4 shadow-md dark:border-indigo-800/40 dark:from-indigo-950/30 dark:to-slate-900/50",
          matrixCell ? "overflow-hidden rounded-md shadow-none" : "",
          "h-full w-full",
          Boolean(data.fieldTemplates) && "nowheel overflow-auto",
          selected && "ring-2 ring-primary ring-offset-2"
        )}
        style={{
          ...generatedStyle,
          ...(matrixCell ? { borderRadius: matrixRadius } : {}),
          ...objectRotationStyle("grammar", dd),
        }}
      >
        <div className="mb-2 flex items-center justify-between gap-2">
          <div className="font-semibold" style={authoredTextStyle}><EditableObjectText nodeId={id} field="topic" value={d.topic || ""} fallback="Grammar Rule" /></div>
          <Badge
            className="bg-indigo-100 text-indigo-800 dark:bg-indigo-900 dark:text-indigo-200 text-[10px]"
            style={authoredTextStyle}
          >
            {GRAMMAR_CATEGORY_LABELS[d.category] ?? d.category}
          </Badge>
        </div>

        <div
          className="rounded-lg border border-indigo-100 bg-white/60 p-2 text-sm dark:border-indigo-900 dark:bg-indigo-950/20"
          style={authoredTextStyle}
        >
          <EditableObjectText nodeId={id} field="rule" value={d.rule || ""} fallback="Enter rule..." />
        </div>

        {d.examples && d.examples.length > 0 && (
          <div className="mt-2">
            <p className="text-xs font-medium text-muted-foreground" style={authoredTextStyle}>Examples</p>
            {d.examples.map((ex, i) => (
              <p key={i} className="font-devanagari mt-0.5 text-sm" style={authoredTextStyle}>{ex}</p>
            ))}
          </div>
        )}

        {(d.exceptions || readFieldTemplates(data).exceptions) && (
          <div className="mt-2 text-xs text-muted-foreground" style={authoredTextStyle}>
            <span className="font-medium">Exceptions:</span> <EditableObjectText nodeId={id} field="exceptions" value={d.exceptions || ""} fallback="" />
          </div>
        )}

        {d.tags && d.tags.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1">
            {d.tags.map((tag) => (
              <Badge key={tag} variant="outline" className="text-[10px]" style={authoredTextStyle}>{tag}</Badge>
            ))}
          </div>
        )}
        </div>
      </div>
    </>
  );
}

export const GrammarCardNode = memo(GrammarCardNodeComponent);
