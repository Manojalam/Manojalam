"use client";

import { useCanvasStore } from "@/store/canvas-store";
import { buildHierarchy } from "@/lib/layout/hierarchy";
import { setMatrixHierarchyBorders } from "@/lib/layout/matrix-frames";
import { ExactNumberField } from "./ExactNumberField";

export function MatrixGroupControls({ rootId, parentId }: { rootId: string; parentId: string }) {
  const nodes = useCanvasStore(state => state.nodes);
  const edges = useCanvasStore(state => state.edges);
  const parent = nodes.find(node => node.id === parentId);
  const root = nodes.find(node => node.id === rootId);
  const children = buildHierarchy(nodes, edges).get(parentId)?.childIds ?? [];
  if (!parent) return null;
  const sharedBorder = root?.data.matrixBorderFillGaps === true;
  const enabled = parent.data.matrixChildrenGroupBorder === true || (root?.data.matrixHierarchyBorders === true && parent.data.matrixChildrenGroupBorder !== false);
  const border = (patch: Record<string, unknown>) => {
    const state = useCanvasStore.getState();
    state.pushHistory();
    const updated = state.nodes.map(node => node.id === parentId ? { ...node, data: { ...node.data, ...patch } } : node);
    useCanvasStore.setState({ nodes: setMatrixHierarchyBorders(updated, rootId, root?.data.matrixHierarchyBorders === true), saveStatus: "unsaved" });
  };
  return <section aria-label="Children group" className="mb-3 space-y-2 rounded-md border border-border p-2">
    <p className="text-xs font-medium">Selected parent’s children</p>
    {children.length ? <>
      <label className="block space-y-1 text-[10px]">Gap between children (px)
        <ExactNumberField label="Children group gap" value={typeof parent.data.matrixSiblingGap === "number" ? parent.data.matrixSiblingGap : undefined} min={0} max={240}
          onCommit={value => { const state = useCanvasStore.getState(); state.pushHistory(); state.updateNodeData(parentId, { matrixSiblingGap: value }); state.scheduleMatrixReflow(rootId); }} />
      </label>
      <p className="text-[9px] text-muted-foreground">Horizontal for a row; vertical for a column. Type a value and press Enter. Clear it to use automatic spacing.</p>
      <label className="flex items-center gap-2 text-[10px]"><input type="checkbox" checked={enabled} disabled={sharedBorder} onChange={event => border({ matrixChildrenGroupBorder: event.target.checked })} />Border around this children group</label>
      <p className="text-[9px] text-muted-foreground">{sharedBorder ? "Hidden while Fill gaps with border is on." : "One enclosure around the children and their descendants, excluding the selected parent. Included in exports."}</p>
      {enabled && !sharedBorder && <label className="block space-y-1 text-[10px]">Group border width (px)
        <ExactNumberField label="Children group border width" value={typeof parent.data.matrixChildrenBorderWidth === "number" ? parent.data.matrixChildrenBorderWidth : 2} min={.5} max={12} onCommit={value => border({ matrixChildrenBorderWidth: value })} />
      </label>}
    </> : <p className="text-[10px] text-muted-foreground">Select a parent with children to adjust their gap or apply a group border.</p>}
  </section>;
}
