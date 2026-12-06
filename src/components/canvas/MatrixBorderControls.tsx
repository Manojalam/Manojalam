"use client";

import { Switch } from "@/components/ui/switch";
import { useCanvasStore } from "@/store/canvas-store";
import { resolveBorderColor } from "@/lib/style-utils";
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
    <div className="mb-2 space-y-2 rounded-md border border-border/70 bg-muted/35 p-2" data-matrix-border-controls>
      <label className="flex items-center justify-between gap-3 text-[10px] font-medium">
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
      <p className="text-[9px] leading-snug text-muted-foreground">
        Replaces the empty space between cells with a solid border. Cell sizes and positions stay the same.
      </p>
      <details className="rounded border border-border p-2">
        <summary className="flex cursor-pointer items-center gap-2 text-[10px] font-medium">
          <span className="h-3 w-3 rounded-sm border border-border" style={{ backgroundColor: customColor ?? resolveBorderColor(data) ?? "#334155" }} />
          Matrix border color
        </summary>
        <div className="mt-2">
          <ColorSwatchPicker value={customColor} automatic={!customColor}
            onChange={color => apply({ matrixBorderColor: color || undefined })}
            onClear={() => apply({ matrixBorderColor: "transparent" })} size="sm" />
          <button type="button" className="mt-2 w-full rounded border border-border p-1 text-[10px]"
            onClick={() => apply({ matrixBorderColor: undefined })}>
            Use automatic border color
          </button>
        </div>
      </details>
    </div>
  );
}
