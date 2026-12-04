"use client";

import { useMemo } from "react";
import { Panel, ViewportPortal, type Node } from "@xyflow/react";
import { useCanvasStore } from "@/store/canvas-store";
import { matrixHierarchyGuides } from "@/lib/layout/matrix-hierarchy-guides";

const colors = { parent: "#d97706", selected: "#4f46e5", child: "#0d9488" };

export function MatrixHierarchyGuides({ nodes }: { nodes: Node[] }) {
  const edges = useCanvasStore((state) => state.edges);
  const selectedIds = useCanvasStore((state) => state.selectedNodeIds);
  const guides = useMemo(() => matrixHierarchyGuides(nodes, edges, selectedIds), [nodes, edges, selectedIds]);
  if (!guides.branches.length && !guides.highlights.length) return null;
  return <>
    <ViewportPortal>
      <svg data-export-ignore data-matrix-hierarchy-guides aria-hidden="true" className="pointer-events-none absolute left-0 top-0 overflow-visible" style={{ width: 1, height: 1, zIndex: 30 }}>
        {guides.branches.map((branch) => <path key={branch.id} data-matrix-branch={branch.id} d={branch.path} fill="none" stroke="#6366f1" strokeOpacity={branch.depth === 1 ? .8 : .45} strokeWidth={branch.depth === 1 ? 2.5 : 1.25} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />)}
        {guides.highlights.map(({ id, role, rect }) => <rect key={id} data-matrix-relation={role} data-matrix-cell={id} x={rect.left + 2} y={rect.top + 2} width={Math.max(0, rect.width - 4)} height={Math.max(0, rect.height - 4)} rx={3} fill={colors[role]} fillOpacity={.10} stroke={colors[role]} strokeWidth={3} vectorEffect="non-scaling-stroke" />)}
      </svg>
    </ViewportPortal>
    {guides.path.length > 0 && <Panel position="top-left" data-export-ignore className="pointer-events-none max-w-[min(70vw,48rem)] rounded-lg border bg-popover/95 p-2 text-popover-foreground shadow-sm">
      <nav aria-label="Selected cell ancestry" className="flex flex-wrap items-center gap-1 text-xs">
        {guides.path.map((item, index) => <span key={item.id} className="flex items-center gap-1">{index > 0 && <span aria-hidden="true">→</span>}<span className="max-w-48 truncate" title={item.label}>{item.label}</span></span>)}
      </nav>
      <div className="mt-1 flex gap-3 text-[10px]">
        {(["parent", "selected", "child"] as const).map((role) => <span key={role} className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm" style={{ background: colors[role] }} />{role === "child" ? "Direct children" : role === "parent" ? "Parent" : "Selected cell"}</span>)}
      </div>
    </Panel>}
  </>;
}
