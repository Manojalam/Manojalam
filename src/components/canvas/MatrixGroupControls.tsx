"use client";

import { useCanvasStore } from "@/store/canvas-store";
import { Switch } from "@/components/ui/switch";
import { setMatrixHierarchyBorders } from "@/lib/layout/matrix-frames";
import { ExactNumberField } from "./ExactNumberField";

export function MatrixGroupControls({ rootId, parentId }: { rootId: string; parentId: string }) {
  const parent = useCanvasStore(state => state.nodes.find(node => node.id === parentId));
  const root = useCanvasStore(state => state.nodes.find(node => node.id === rootId));
  if (!parent) return null;
  const sharedBorder = root?.data.matrixBorderFillGaps === true;
  const enabled = parent.data.matrixChildrenGroupBorder === true || (root?.data.matrixHierarchyBorders === true && parent.data.matrixChildrenGroupBorder !== false);
  const border = (patch: Record<string, unknown>) => {
    const state = useCanvasStore.getState();
    state.pushHistory();
    const updated = state.nodes.map(node => node.id === parentId ? { ...node, data: { ...node.data, ...patch } } : node);
    useCanvasStore.setState({ nodes: setMatrixHierarchyBorders(updated, rootId, root?.data.matrixHierarchyBorders === true), saveStatus: "unsaved" });
  };
  return <section aria-label="Parent group" className="space-y-3 text-xs">
    <label className="grid grid-cols-[1fr_5rem] items-center gap-2">
      Gap between children (px)
      <ExactNumberField label="Children group gap" value={typeof parent.data.matrixSiblingGap === "number" ? parent.data.matrixSiblingGap : undefined} min={0} max={240}
        onCommit={value => {
          const state = useCanvasStore.getState();
          state.pushHistory();
          state.updateNodeData(parentId, { matrixSiblingGap: value });
          state.scheduleMatrixReflow(rootId);
        }} />
    </label>
    <div className="space-y-1">
      <label className="flex items-center justify-between gap-2">
        Border around this group
        <Switch checked={enabled} disabled={sharedBorder} onCheckedChange={checked => border({ matrixChildrenGroupBorder: checked })} />
      </label>
      <p className="text-muted-foreground">{sharedBorder
        ? "Turn off Fill gaps with border in Matrix borders to show group borders."
        : "Includes this parent and all its descendants."}</p>
    </div>
    {enabled && !sharedBorder && <label className="grid grid-cols-[1fr_5rem] items-center gap-2">
      Group border width (px)
      <ExactNumberField label="Group border width" value={typeof parent.data.matrixChildrenBorderWidth === "number" ? parent.data.matrixChildrenBorderWidth : 2} min={.5} max={12} onCommit={value => border({ matrixChildrenBorderWidth: value })} />
    </label>}
  </section>;
}
