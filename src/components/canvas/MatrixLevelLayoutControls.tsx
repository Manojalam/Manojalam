"use client";

import { useState } from "react";
import { resetMatrixDimensions } from "@/lib/canvas/matrix-dimensions";
import { useCanvasStore } from "@/store/canvas-store";
import { buildHierarchy } from "@/lib/layout/hierarchy";
import { setMatrixHierarchyBorders } from "@/lib/layout/matrix-frames";
import { applyMatrixLevelChoice, arrangeMatrixHeadingsAndItems, matrixLevelDepths, matrixLevelLayouts } from "@/lib/layout/matrix-level-layout";
import { matrixEffectiveLayoutChoices } from "@/lib/layout/matrix-layout";
import type { MatrixLevelLayout } from "@/lib/types";

export function MatrixLevelLayoutControls({ rootId }: { rootId: string }) {
  const nodes = useCanvasStore((state) => state.nodes);
  const edges = useCanvasStore((state) => state.edges);
  const [direction, setDirection] = useState<"horizontal" | "vertical">("horizontal");
  const [flow, setFlow] = useState<"row" | "column">("column");
  const hierarchy = buildHierarchy(nodes, edges);
  const root = nodes.find((node) => node.id === rootId);
  const rules = matrixLevelLayouts(root?.data.matrixLevelLayouts);
  const depths = matrixLevelDepths(rootId, hierarchy);
  const resolved = matrixEffectiveLayoutChoices(rootId, hierarchy, new Map(nodes.map((node) => [node.id, node])));
  const lastDepth = Math.max(2, ...depths.values());
  const levels = [...new Set([
    ...Array.from({ length: lastDepth + 1 }, (_, index) => String(index)),
    ...Object.keys(rules).filter((key) => key !== "all"),
  ])].sort((a, b) => Number(a) - Number(b));
  // Rules are stored on parents; name the level of cells those rules arrange.
  const label = (key: string) => ["Children", "Grandchildren", "Great-grandchildren"][Number(key)] ?? `Level ${Number(key) + 1}`;
  const value = (key: string, field: keyof MatrixLevelLayout) => {
    const values = new Set([...depths].filter(([, depth]) => String(depth) === key)
      .map(([id]) => resolved.get(id)?.[field]).filter(Boolean));
    if (values.size > 1) return "mixed";
    return [...values][0] ?? rules[key]?.[field] ?? rules.all?.[field]
      ?? (field === "orientation" ? "horizontal" : "column");
  };
  const apply = (level: string, choice: MatrixLevelLayout) => {
    const state = useCanvasStore.getState();
    state.pushHistory();
    useCanvasStore.setState({ nodes: applyMatrixLevelChoice(state.nodes, buildHierarchy(state.nodes, state.edges), rootId, level, choice), saveStatus: "unsaved" });
    state.scheduleMatrixReflow(rootId);
  };
  const selectClass = "min-w-0 rounded border border-border bg-background p-1";
  return (
    <div className="mb-2 space-y-2 rounded-md border border-border/70 bg-muted/35 p-2">
      <p className="text-[10px] font-medium">Matrix arrangement</p>
      <button type="button" className="w-full rounded border border-primary bg-primary/10 p-2 text-[10px] text-primary"
        onClick={() => {
          const state = useCanvasStore.getState();
          const hierarchy = buildHierarchy(state.nodes, state.edges);
          state.pushHistory();
          const widthsReset = resetMatrixDimensions(rootId, hierarchy, state.nodes, "width");
          const sizesReset = resetMatrixDimensions(rootId, hierarchy, widthsReset, "height");
          state.setNodes(sizesReset.map(node => node.id === rootId
            ? { ...node, data: { ...node.data, matrixDensity: "compact", matrixDensityUserSet: true } }
            : node));
          state.scheduleMatrixReflow(rootId);
        }}>
        Compact to content
      </button>
      <p className="text-[9px] leading-snug text-muted-foreground">Fits this Matrix to its text with small padding. Clears saved cell and overall sizes; keeps your arrangement and font sizes.</p>
      <label className="flex items-center gap-2 text-[10px]">
        <input type="checkbox" checked={root?.data.matrixHierarchyBorders === true}
          onChange={(event) => { const state = useCanvasStore.getState(); state.pushHistory(); useCanvasStore.setState({ nodes: setMatrixHierarchyBorders(state.nodes, rootId, event.target.checked), saveStatus: "unsaved" }); }} />
        Border around every children group
      </label>
      <p className="text-[10px] text-muted-foreground">Optional group enclosures, included in exports. Individual cell borders stay unchanged.</p>
      <button type="button" className="w-full rounded border border-primary bg-primary/10 p-2 text-[10px] text-primary"
        onClick={() => {
          const state = useCanvasStore.getState();
          state.pushHistory();
          useCanvasStore.setState({ nodes: arrangeMatrixHeadingsAndItems(state.nodes, buildHierarchy(state.nodes, state.edges), rootId), saveStatus: "unsaved" });
          state.scheduleMatrixReflow(rootId);
        }}>
        Stack headings, final items side by side
      </button>
      <p className="text-[9px] leading-snug text-muted-foreground">Stacks branches vertically, places their children to the right, and puts final items side by side. Removes existing folds.</p>
      <p className="text-[9px] leading-snug text-muted-foreground">
        Choose where each level sits relative to its parents, and how cells in each group line up.
      </p>
      <div className="space-y-1 rounded border border-border p-2 text-[9px]">
        <p className="font-medium">Set every level</p>
        <div className="grid grid-cols-2 gap-1">
          <label>Position
            <select aria-label="All levels position" className={`${selectClass} w-full`} value={direction}
              onChange={(event) => setDirection(event.target.value as typeof direction)}>
              <option value="horizontal">Right of parent</option><option value="vertical">Below parent</option>
            </select>
          </label>
          <label>Arrangement
            <select aria-label="All levels arrangement" className={`${selectClass} w-full`} value={flow}
              onChange={(event) => setFlow(event.target.value as typeof flow)}>
              <option value="row">Side by side</option><option value="column">Stacked</option>
            </select>
          </label>
        </div>
        <button type="button" className="w-full rounded border border-border bg-background p-1"
          onClick={() => apply("all", { orientation: direction, childFlow: flow })}>
          Apply to every cell
        </button>
        <p className="text-muted-foreground">Applies these choices to existing and new cells at every level.</p>
      </div>
      <p className="text-[10px] font-medium">Arrange each level</p>
      <p className="text-[9px] leading-snug text-muted-foreground">Each setting arranges the cells at that level. Folds can wrap side-by-side cells onto multiple lines.</p>
      <div className="grid grid-cols-[1fr_1fr_1fr] items-center gap-1 text-[9px]">
        <span>Level</span><span>Position</span><span>Arrangement</span>
        {levels.map((key) => (
          <div key={key} className="contents">
            <span className="font-medium">{label(key)}</span>
            <select aria-label={`${label(key)} position`} className={selectClass}
              value={value(key, "orientation")}
              onChange={(event) => apply(key, { orientation: event.target.value as "horizontal" | "vertical" })}>
              <option value="mixed" disabled>Mixed</option>
              <option value="horizontal">Right of parent</option><option value="vertical">Below parent</option>
            </select>
            <select aria-label={`${label(key)} arrangement`} className={selectClass}
              value={value(key, "childFlow")}
              onChange={(event) => apply(key, { childFlow: event.target.value as "row" | "column" })}>
              <option value="mixed" disabled>Mixed</option>
              <option value="row">Side by side</option><option value="column">Stacked</option>
            </select>
          </div>
        ))}
      </div>
      <p className="text-[9px] text-muted-foreground">Applies to every group at that level. Mixed means some groups use different arrangements.</p>
    </div>
  );
}
