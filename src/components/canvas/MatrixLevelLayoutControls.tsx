"use client";

import { useState } from "react";
import { ExactNumberField } from "./ExactNumberField";
import { resetMatrixDimensions } from "@/lib/canvas/matrix-dimensions";
import { useCanvasStore } from "@/store/canvas-store";
import { buildHierarchy } from "@/lib/layout/hierarchy";
import { setMatrixHierarchyBorders } from "@/lib/layout/matrix-frames";
import { applyMatrixLevelChoice, applyMatrixLevelDimension, arrangeMatrixHeadingsAndItems, matrixLevelDepths, matrixLevelLayouts, matrixLevelDimensions, withMatrixLevelDefaults } from "@/lib/layout/matrix-level-layout";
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
  const dimensions = matrixLevelDimensions(root?.data.matrixLevelDimensions);
  const depths = matrixLevelDepths(rootId, hierarchy);
  const resolved = matrixEffectiveLayoutChoices(rootId, hierarchy, new Map(nodes.map((node) => [node.id, node])));
  // A row targets cells one level below its stored parent-layout rule. Only
  // show levels that contain cells, not a phantom row below the deepest leaf.
  const levels = [...new Set([...depths.values()].filter(depth => depth > 0).map(depth => String(depth - 1)))]
    .sort((a, b) => Number(a) - Number(b));
  // Rules are stored on parents; name the level of cells those rules arrange.
  const label = (key: string) => ["Children", "Grandchildren", "Great-grandchildren"][Number(key)] ?? `Level ${Number(key) + 1}`;
  const selectedDepth = depths.get(nodes.find(node => node.selected && depths.has(node.id))?.id ?? "");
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
  const sizedNodes = withMatrixLevelDefaults(rootId, hierarchy, new Map(nodes.map(node => [node.id, node])));
  const sizeControls = (depth: number, name: string) => (
    <div className={`col-span-3 mb-2 grid grid-cols-2 gap-1 border-b border-border/50 pb-2 ${selectedDepth === depth ? "rounded bg-primary/10 p-1" : ""}`}>
      {(["width", "height"] as const).map(axis => {
        const values = new Set([...depths].filter(([, level]) => level === depth).map(([id]) => {
          const value = sizedNodes.get(id)?.data[axis === "width" ? "matrixWidthOverride" : "matrixHeightOverride"];
          return typeof value === "number" && value > 0 ? value : undefined;
        }));
        const mixed = values.size > 1;
        const value = values.size === 1 ? [...values][0] : dimensions[String(depth)]?.[axis];
        const commit = (value: number | undefined) => {
          const state = useCanvasStore.getState();
          state.pushHistory();
          state.setNodes(applyMatrixLevelDimension(state.nodes, buildHierarchy(state.nodes, state.edges), rootId, depth, axis, value));
          state.scheduleMatrixReflow(rootId);
        };
        return <label key={axis} className="min-w-0 space-y-1">
          <span>{axis === "width" ? "Width" : "Height"} (px)</span>
          <div className="flex min-w-0 gap-1">
            <ExactNumberField label={`${name} ${axis}`} value={mixed ? undefined : value} mixed={mixed}
              min={axis === "width" ? 80 : 40} max={axis === "width" ? 1200 : 6000} onCommit={commit} />
            <button type="button" className="rounded border border-border px-1" aria-label={`${name} auto ${axis}`} onClick={() => commit(undefined)}>Auto</button>
          </div>
        </label>;
      })}
    </div>
  );
  const selectClass = "min-w-0 rounded border border-border bg-background p-1";
  const leafSizing = root?.data.matrixSizingMode === "children";
  const setLeafSizing = (patch: Record<string, unknown>) => {
    const state = useCanvasStore.getState();
    state.pushHistory();
    state.setNodes(state.nodes.map(node => node.id === rootId ? { ...node, data: {
      ...node.data, ...patch, matrixTableWidthOverride: undefined,
      matrixTableHeightOverride: undefined, matrixTableSizeLocked: false,
    } } : node));
    state.scheduleMatrixReflow(rootId);
  };
  return (
    <div className="mb-2 space-y-2 rounded-md border border-border/70 bg-muted/35 p-2">
      <details open className="space-y-2 rounded border border-border p-2">
      <summary className="cursor-pointer text-[10px] font-medium">Sizes by level</summary>
      <label className="flex items-center gap-2 text-[10px]">
        <input type="checkbox" checked={leafSizing} onChange={event => setLeafSizing({
          matrixSizingMode: event.target.checked ? "children" : undefined,
          ...(event.target.checked ? { matrixLeafWidth: 320, matrixLeafHeight: 100, matrixLeafGap: 6 } : {}),
        })} />
        Size from final children
      </label>
      {leafSizing && <div className="space-y-2 rounded border border-primary p-2 text-[10px]">
        <p>Final cells use these sizes. Parents span their children plus gaps. Stretch can extend the last cell across missing columns; heights stay exact.</p>
        {(["Width", "Height", "Gap"] as const).map(name => {
          const key = `matrixLeaf${name}`;
          const value = root?.data[key];
          return <label key={key} className="flex items-center gap-2">
            <span className="w-24">{name} (px)</span>
            <ExactNumberField label={`Final children ${name.toLowerCase()}`} value={typeof value === "number" ? value : undefined}
              min={name === "Width" ? 80 : name === "Height" ? 40 : 0}
              max={name === "Width" ? 1200 : name === "Height" ? 6000 : 100}
              onCommit={value => setLeafSizing({ [key]: value })} />
          </label>;
        })}
        <p>Applies to final children at every depth, including new cells. Use Stretch to fill missing columns, or Empty slots to keep exact widths.</p>
      </div>}
      {selectedDepth !== undefined && <p className="text-[10px] font-medium text-primary">Selected cell: {selectedDepth === 0 ? "Parent / root" : label(String(selectedDepth - 1))}</p>}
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
      <div className="space-y-1 text-[9px]">
        <p className="font-medium">Parent / root</p>
        {sizeControls(0, "Parent / root")}
        {levels.map(key => <div key={key}>
          <p className="font-medium">{label(key)}</p>
          {sizeControls(Number(key) + 1, label(key))}
        </div>)}
      </div>
      <p className="text-[9px] text-muted-foreground">{leafSizing ? "Level sizes control parent label widths or header heights. Spanning dimensions come from children; final-cell sizes above take priority." : "Sizes apply to existing and new cells at that level. Auto fits content. A parent spanning rows must cover their combined height; cells sharing a row must align. Setting a level size releases the overall size lock."}</p>
      </details>
      <details open className="space-y-2 rounded border border-border p-2">
      <summary className="cursor-pointer text-[10px] font-medium">Arrangement by level</summary>
      <label className="flex items-center gap-2 text-[10px]">
        <input type="checkbox" checked={root?.data.matrixHierarchyBorders === true} disabled={root?.data.matrixBorderFillGaps === true}
          onChange={(event) => { const state = useCanvasStore.getState(); state.pushHistory(); useCanvasStore.setState({ nodes: setMatrixHierarchyBorders(state.nodes, rootId, event.target.checked), saveStatus: "unsaved" }); }} />
        Border around every children group
      </label>
      <p className="text-[10px] text-muted-foreground">{root?.data.matrixBorderFillGaps === true ? "Hidden while Fill gaps with border is on." : "Optional group enclosures, included in exports. Individual cell borders stay unchanged."}</p>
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
      </details>
    </div>
  );
}
