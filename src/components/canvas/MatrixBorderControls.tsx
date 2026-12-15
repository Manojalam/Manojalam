"use client";

import { Switch } from "@/components/ui/switch";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useCanvasStore } from "@/store/canvas-store";
import { resolveBorderColor } from "@/lib/style-utils";
import { setMatrixHierarchyBorders } from "@/lib/layout/matrix-frames";
import { ColorSwatchPicker } from "./ColorSwatchPicker";

export function MatrixBorderControls({ rootId }: { rootId: string }) {
  const root = useCanvasStore(state => state.nodes.find(node => node.id === rootId));
  if (!root) return null;
  const data = root.data;
  const customColor = typeof data.matrixBorderColor === "string" ? data.matrixBorderColor : undefined;
  const apply = (patch: Record<string, unknown>) => {
    const state = useCanvasStore.getState();
    state.pushHistory();
    state.updateNodeData(rootId, patch);
  };
  return (
    <div className="space-y-3 text-xs" data-matrix-border-controls>
      <Popover>
        <PopoverTrigger asChild>
          <button type="button" className="flex w-full items-center justify-between gap-2 rounded-md border bg-background px-2 py-2 hover:bg-muted">
            Matrix border color
            <span className="flex items-center gap-2 text-muted-foreground">
              {customColor === "transparent" ? "Clear" : customColor ? "Custom" : "Auto"}
              <span className="size-4 rounded-sm border" style={{ backgroundColor: customColor ?? resolveBorderColor(data) ?? "#334155" }} />
            </span>
          </button>
        </PopoverTrigger>
        <PopoverContent side="left" align="start" className="max-h-[70vh] w-80 overflow-y-auto" aria-label="Matrix border color picker">
          <p className="mb-2 text-xs font-medium">Matrix border color</p>
          <ColorSwatchPicker value={customColor} automatic={!customColor}
            onChange={color => apply({ matrixBorderColor: color || undefined })}
            onClear={() => apply({ matrixBorderColor: "transparent" })} size="sm" />
          <button type="button" className="mt-2 w-full rounded-md border py-1.5 text-xs hover:bg-muted"
            onClick={() => apply({ matrixBorderColor: undefined })}>
            Use automatic border color
          </button>
        </PopoverContent>
      </Popover>
      <label className="flex items-center justify-between gap-3">
        Fill gaps with border
        <Switch
          checked={data.matrixBorderFillGaps === true}
          onCheckedChange={checked => apply({
            matrixBorderFillGaps: checked ? true : undefined,
            ...(checked ? { matrixGridVisible: true } : {}),
          })}
          aria-label="Fill Matrix gaps with border"
        />
      </label>
      <label className="flex items-center justify-between gap-3">
        Border around every group
        <Switch checked={data.matrixHierarchyBorders === true} disabled={data.matrixBorderFillGaps === true}
          onCheckedChange={checked => {
            const state = useCanvasStore.getState();
            state.pushHistory();
            useCanvasStore.setState({ nodes: setMatrixHierarchyBorders(state.nodes, rootId, checked), saveStatus: "unsaved" });
          }} />
      </label>
      <p className="text-muted-foreground">
        {data.matrixBorderFillGaps === true
          ? "Shared borders hide separate cell and group outlines. Turn off Fill gaps with border to show them."
          : "Each group includes its parent and all descendants. Fill gaps with border replaces separate outlines with one shared border."}
      </p>
    </div>
  );
}
