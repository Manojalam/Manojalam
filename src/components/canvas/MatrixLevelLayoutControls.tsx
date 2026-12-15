"use client";

import { useState } from "react";
import { Network, Ruler } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { PropertyGroup } from "./PropertyGroup";
import { ExactNumberField } from "./ExactNumberField";
import { resetMatrixDimensions } from "@/lib/canvas/matrix-dimensions";
import { useCanvasStore } from "@/store/canvas-store";
import { buildHierarchy } from "@/lib/layout/hierarchy";
import { applyMatrixLevelChoice, applyMatrixLevelDimension, arrangeMatrixHeadingsAndItems, matrixLevelDepths, matrixLevelLayouts, matrixLevelDimensions, withMatrixLevelDefaults } from "@/lib/layout/matrix-level-layout";
import { matrixEffectiveLayoutChoices } from "@/lib/layout/matrix-layout";
import type { MatrixLevelLayout } from "@/lib/types";

export function MatrixLevelLayoutControls({ rootId }: { rootId: string }) {
  return <>
    <PropertyGroup label="Sizes by level" description="Cell defaults and sizing from final children" icon={Ruler} rememberKey="matrix-level-sizes">
      <LevelSizes rootId={rootId} />
    </PropertyGroup>
    <PropertyGroup label="Arrangement by level" description="Child positions, rows and columns" icon={Network} rememberKey="matrix-level-arrangement">
      <LevelArrangement rootId={rootId} />
    </PropertyGroup>
  </>;
}

function useMatrixLevels(rootId: string) {
  const nodes = useCanvasStore((state) => state.nodes);
  const edges = useCanvasStore((state) => state.edges);
  const hierarchy = buildHierarchy(nodes, edges);
  const root = nodes.find((node) => node.id === rootId);
  const depths = matrixLevelDepths(rootId, hierarchy);
  // A row targets cells one level below its stored parent-layout rule. Only
  // show levels that contain cells, not a phantom row below the deepest leaf.
  const levels = [...new Set([...depths.values()].filter(depth => depth > 0).map(depth => String(depth - 1)))]
    .sort((a, b) => Number(a) - Number(b));
  // Rules are stored on parents; name the level of cells those rules arrange.
  const label = (key: string) => ["Children", "Grandchildren", "Great-grandchildren"][Number(key)] ?? `Level ${Number(key) + 1}`;
  const selectedDepth = depths.get(nodes.find(node => node.selected && depths.has(node.id))?.id ?? "");
  return { nodes, hierarchy, root, depths, levels, label, selectedDepth };
}

function LevelSizes({ rootId }: { rootId: string }) {
  const { nodes, hierarchy, root, depths, levels, label, selectedDepth } = useMatrixLevels(rootId);
  const dimensions = matrixLevelDimensions(root?.data.matrixLevelDimensions);
  const sizedNodes = withMatrixLevelDefaults(rootId, hierarchy, new Map(nodes.map(node => [node.id, node])));
  const sizeControls = (depth: number, name: string) => (
    <div className="grid grid-cols-2 gap-2">
      <p className="col-span-2 flex items-center justify-between font-medium">
        {name}
        {selectedDepth === depth && <span className="rounded bg-primary/10 px-1.5 text-primary">Selected</span>}
      </p>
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
        return <div key={axis} className="min-w-0 space-y-1">
          <span className="text-muted-foreground">{axis === "width" ? "Width" : "Height"} (px)</span>
          <div className="flex min-w-0 gap-1">
            <ExactNumberField label={`${name} ${axis}`} value={mixed ? undefined : value} mixed={mixed}
              min={axis === "width" ? 80 : 40} max={axis === "width" ? 1200 : 6000} onCommit={commit} />
            <button type="button" className="rounded-md border px-1.5 hover:bg-muted" aria-label={`${name} auto ${axis}`} onClick={() => commit(undefined)}>Auto</button>
          </div>
        </div>;
      })}
    </div>
  );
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
    <div className="space-y-3 text-xs">
      <label className="flex items-center justify-between gap-2 font-medium">
        Size from final children
        <Switch checked={leafSizing} onCheckedChange={checked => setLeafSizing({
          matrixSizingMode: checked ? "children" : undefined,
          ...(checked ? { matrixLeafWidth: 320, matrixLeafHeight: 100, matrixLeafGap: 6 } : {}),
        })} />
      </label>
      {leafSizing && <div className="grid grid-cols-3 gap-2">
        {(["Width", "Height", "Gap"] as const).map(name => {
          const key = `matrixLeaf${name}`;
          const value = root?.data[key];
          return <label key={key} className="min-w-0 space-y-1">
            <span className="text-muted-foreground">{name} (px)</span>
            <ExactNumberField label={`Final children ${name.toLowerCase()}`} value={typeof value === "number" ? value : undefined}
              min={name === "Width" ? 80 : name === "Height" ? 40 : 0}
              max={name === "Width" ? 1200 : name === "Height" ? 6000 : 100}
              onCommit={value => setLeafSizing({ [key]: value })} />
          </label>;
        })}
      </div>}
      <p className="text-muted-foreground">{leafSizing
        ? "Parents span their children and gaps. Choose Empty slots under Rows & spacing to keep final widths exact."
        : "Sizes apply to current and new cells at each level. Changing a size unlocks the matrix. Auto fits the content."}</p>
      {sizeControls(0, "Parent / root")}
      {levels.map(key => <div key={key} className="border-t pt-3">
        {sizeControls(Number(key) + 1, label(key))}
      </div>)}
      <div className="space-y-2 border-t pt-3">
        <p className="text-muted-foreground">Compact to content clears all saved sizes and reduces padding. Text size and arrangement stay the same.</p>
        <button type="button" className="w-full rounded-md border p-2 font-medium hover:bg-muted"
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
      </div>
    </div>
  );
}

function LevelArrangement({ rootId }: { rootId: string }) {
  const { nodes, hierarchy, root, depths, levels, label, selectedDepth } = useMatrixLevels(rootId);
  const [direction, setDirection] = useState<"horizontal" | "vertical">("horizontal");
  const [flow, setFlow] = useState<"row" | "column">("column");
  const rules = matrixLevelLayouts(root?.data.matrixLevelLayouts);
  const resolved = matrixEffectiveLayoutChoices(rootId, hierarchy, new Map(nodes.map((node) => [node.id, node])));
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
  const selectClass = "mt-1 h-8 w-full min-w-0 rounded-md border bg-background px-1";
  return (
    <div className="space-y-3 text-xs">
      <div className="space-y-2">
        <p className="font-medium">All levels</p>
        <div className="grid grid-cols-2 gap-2">
          <label>Position
            <select aria-label="All levels position" className={selectClass} value={direction}
              onChange={(event) => setDirection(event.target.value as typeof direction)}>
              <option value="horizontal">Right of parent</option><option value="vertical">Below parent</option>
            </select>
          </label>
          <label>Arrangement
            <select aria-label="All levels arrangement" className={selectClass} value={flow}
              onChange={(event) => setFlow(event.target.value as typeof flow)}>
              <option value="row">Side by side</option><option value="column">Stacked</option>
            </select>
          </label>
        </div>
        <button type="button" className="w-full rounded-md border bg-background p-2 font-medium hover:bg-muted"
          onClick={() => apply("all", { orientation: direction, childFlow: flow })}>
          Apply to every cell
        </button>
      </div>
      {levels.map(key => (
        <div key={key} className="grid grid-cols-2 gap-2 border-t pt-3">
          <p className="col-span-2 flex items-center justify-between font-medium">
            {label(key)}
            {selectedDepth === Number(key) + 1 && <span className="rounded bg-primary/10 px-1.5 text-primary">Selected</span>}
          </p>
          <label>Position
            <select aria-label={`${label(key)} position`} className={selectClass}
              value={value(key, "orientation")}
              onChange={(event) => apply(key, { orientation: event.target.value as "horizontal" | "vertical" })}>
              <option value="mixed" disabled>Mixed</option>
              <option value="horizontal">Right of parent</option><option value="vertical">Below parent</option>
            </select>
          </label>
          <label>Arrangement
            <select aria-label={`${label(key)} arrangement`} className={selectClass}
              value={value(key, "childFlow")}
              onChange={(event) => apply(key, { childFlow: event.target.value as "row" | "column" })}>
              <option value="mixed" disabled>Mixed</option>
              <option value="row">Side by side</option><option value="column">Stacked</option>
            </select>
          </label>
        </div>
      ))}
      <p className="text-muted-foreground">Mixed means some groups at this level have different settings.</p>
      <div className="space-y-2 border-t pt-3">
        <p className="text-muted-foreground">This preset stacks branches with children on the right and removes existing folds.</p>
        <button type="button" className="w-full rounded-md border p-2 font-medium hover:bg-muted"
          onClick={() => {
            const state = useCanvasStore.getState();
            state.pushHistory();
            useCanvasStore.setState({ nodes: arrangeMatrixHeadingsAndItems(state.nodes, buildHierarchy(state.nodes, state.edges), rootId), saveStatus: "unsaved" });
            state.scheduleMatrixReflow(rootId);
          }}>
          Stack headings, final items side by side
        </button>
      </div>
    </div>
  );
}
