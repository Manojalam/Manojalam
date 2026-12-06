"use client";

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { buildHierarchy, getLayoutOwnedSubtree } from "@/lib/layout/hierarchy";
import { applyMatrixLevelFillColor, matrixLevelFillColors } from "@/lib/layout/matrix-level-colors";
import { useCanvasStore } from "@/store/canvas-store";
import { ColorSwatchPicker } from "./ColorSwatchPicker";

function levelLabel(depth: number): string {
  return ["Parent / root", "Children", "Grandchildren", "Great-grandchildren"][depth] ?? `Level ${depth}`;
}

export function MatrixLevelColorControls({ rootId }: { rootId: string }) {
  const nodes = useCanvasStore(state => state.nodes);
  const edges = useCanvasStore(state => state.edges);
  const root = nodes.find(node => node.id === rootId);
  if (!root) return null;
  const hierarchy = buildHierarchy(nodes, edges);
  const rootDepth = hierarchy.get(rootId)?.depth ?? 0;
  const ownedIds = new Set(getLayoutOwnedSubtree(rootId, hierarchy, nodes));
  const colors = matrixLevelFillColors(root.data.matrixLevelFillColors);
  const depths = [...new Set([
    ...[...ownedIds].map(id => Math.max(0, (hierarchy.get(id)?.depth ?? rootDepth) - rootDepth)),
    ...Object.keys(colors).map(Number),
  ])].sort((a, b) => a - b);
  const selected = nodes.find(node => node.selected && ownedIds.has(node.id));
  const selectedDepth = selected ? (hierarchy.get(selected.id)?.depth ?? rootDepth) - rootDepth : undefined;
  const apply = (depth: number, color?: string) => {
    const state = useCanvasStore.getState();
    const result = applyMatrixLevelFillColor(state.nodes, state.edges, rootId, depth, color);
    state.pushHistory();
    useCanvasStore.setState({ ...result, saveStatus: "unsaved" });
  };

  return <div className="space-y-2" data-matrix-level-color-controls>
    <p className="text-[10px] text-muted-foreground">Set the fill for every cell at a level, including new cells. Other levels keep their colors.</p>
    <div className="space-y-1">
      {depths.map(depth => {
        const name = levelLabel(depth);
        const color = colors[String(depth)];
        return <div key={depth} className={`flex items-center gap-2 rounded p-1 ${selectedDepth === depth ? "bg-primary/10" : ""}`} data-color-level={depth}>
          <span className="min-w-0 flex-1 text-[10px] font-medium">{name}</span>
          <Popover>
            <PopoverTrigger asChild>
              <button type="button" aria-label={`${name} fill color`} className="flex h-8 min-w-24 items-center gap-2 rounded border border-border bg-background px-2 text-[10px]">
                <span className="h-4 w-4 rounded-sm border border-border" style={{ background: color ?? "linear-gradient(135deg, #fda4af, #86efac, #93c5fd)" }} />
                <span>{color === "transparent" ? "Clear" : color ? "Custom" : "Auto"}</span>
              </button>
            </PopoverTrigger>
            <PopoverContent side="left" align="start" className="max-h-[70vh] w-80 overflow-y-auto" aria-label={`${name} color picker`}>
              <p className="mb-2 text-xs font-medium">{name} fill color</p>
              <ColorSwatchPicker value={color} automatic={!color} size="sm"
                onChange={value => apply(depth, value || "transparent")}
                onClear={() => apply(depth, "transparent")} />
            </PopoverContent>
          </Popover>
          <button type="button" aria-label={`${name} automatic fill`} disabled={!color} onClick={() => apply(depth)}
            className="h-8 rounded border border-border px-2 text-[10px] disabled:opacity-40">Auto</button>
        </div>;
      })}
    </div>
    <p className="text-[9px] text-muted-foreground">Choosing a level color replaces existing cell fills at that level. You can still change one cell afterward in Fill.</p>
  </div>;
}
