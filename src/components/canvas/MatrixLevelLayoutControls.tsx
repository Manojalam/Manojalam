"use client";

import { useState } from "react";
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
  const label = (key: string) => ["Root", "Children", "Grandchildren", "Great-grandchildren"][Number(key)] ?? `Level ${Number(key) + 1}`;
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
      <p className="text-[10px] font-medium">Children layout</p>
      <label className="flex items-center gap-2 text-[10px]">
        <input type="checkbox" checked={root?.data.matrixHierarchyBorders !== false}
          onChange={(event) => { const state = useCanvasStore.getState(); state.pushHistory(); useCanvasStore.setState({ nodes: setMatrixHierarchyBorders(state.nodes, rootId, event.target.checked), saveStatus: "unsaved" }); }} />
        Hierarchy borders (included in exports)
      </label>
      <p className="text-[10px] text-muted-foreground">Strong boundaries enclose major branches; finer boundaries separate their subgroups and cells.</p>
      <button type="button" className="w-full rounded border border-primary bg-primary/10 p-2 text-[10px] text-primary"
        onClick={() => {
          const state = useCanvasStore.getState();
          state.pushHistory();
          useCanvasStore.setState({ nodes: arrangeMatrixHeadingsAndItems(state.nodes, buildHierarchy(state.nodes, state.edges), rootId), saveStatus: "unsaved" });
          state.scheduleMatrixReflow(rootId);
        }}>
        Stack headings, row of final items
      </button>
      <p className="text-[9px] leading-snug text-muted-foreground">Stacks branches vertically, places their children to the right, and puts final items side by side. Removes existing folds.</p>
      <p className="text-[9px] leading-snug text-muted-foreground">
        Right / Down places children relative to their parent. Row puts children side by side; Column stacks them vertically.
        For children stacked beside a parent, choose Right + Column.
      </p>
      <div className="space-y-1 rounded border border-border p-2 text-[9px]">
        <p className="font-medium">Set every level</p>
        <div className="grid grid-cols-2 gap-1">
          <label>Children sit
            <select aria-label="Every cell child direction" className={`${selectClass} w-full`} value={direction}
              onChange={(event) => setDirection(event.target.value as typeof direction)}>
              <option value="horizontal">Right</option><option value="vertical">Down</option>
            </select>
          </label>
          <label>Arrange children
            <select aria-label="Every cell child arrangement" className={`${selectClass} w-full`} value={flow}
              onChange={(event) => setFlow(event.target.value as typeof flow)}>
              <option value="row">Row</option><option value="column">Column</option>
            </select>
          </label>
        </div>
        <button type="button" className="w-full rounded border border-border bg-background p-1"
          onClick={() => apply("all", { orientation: direction, childFlow: flow })}>
          Apply to every cell
        </button>
        <p className="text-muted-foreground">Applies these choices to existing and new cells at every level.</p>
      </div>
      <p className="text-[10px] font-medium">Current layout by parent level</p>
      <p className="text-[9px] leading-snug text-muted-foreground">Each row names the parents, not the cells being arranged. For example, Grandchildren controls their great-grandchildren. Existing folds can wrap a Row into several rows; the action above removes those folds.</p>
      <div className="grid grid-cols-[1fr_1fr_1fr] items-center gap-1 text-[9px]">
        <span>Parent level</span><span>Children sit</span><span>Arrange children</span>
        {levels.map((key) => (
          <div key={key} className="contents">
            <span className="font-medium">{label(key)}</span>
            <select aria-label={`${label(key)} child direction`} className={selectClass}
              value={value(key, "orientation")}
              onChange={(event) => apply(key, { orientation: event.target.value as "horizontal" | "vertical" })}>
              <option value="mixed" disabled>Mixed</option>
              <option value="horizontal">Right</option><option value="vertical">Down</option>
            </select>
            <select aria-label={`${label(key)} child arrangement`} className={selectClass}
              value={value(key, "childFlow")}
              onChange={(event) => apply(key, { childFlow: event.target.value as "row" | "column" })}>
              <option value="mixed" disabled>Mixed</option>
              <option value="row">Row</option><option value="column">Column</option>
            </select>
          </div>
        ))}
      </div>
      <p className="text-[9px] text-muted-foreground">Changing a level applies that choice to every parent on that level. Mixed means those parents currently use different choices.</p>
    </div>
  );
}
