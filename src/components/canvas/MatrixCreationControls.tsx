"use client";

import { Plus, Rows3 } from "lucide-react";
import { buildHierarchy } from "@/lib/layout/hierarchy";
import { useCanvasStore } from "@/store/canvas-store";

/** Child creation lives alongside the relevant branch controls. */
export function MatrixCreationControls({ nodeId }: { nodeId: string }) {
  const nodes = useCanvasStore(state => state.nodes);
  const edges = useCanvasStore(state => state.edges);
  const layers = useCanvasStore(state => state.layers);
  const viewer = useCanvasStore(state => state.board?.accessRole === "viewer");
  const node = nodes.find(item => item.id === nodeId);
  const parentId = buildHierarchy(nodes, edges).get(nodeId)?.parentId;
  const parent = nodes.find(item => item.id === parentId);
  const locked = (item: typeof node) => item?.data.locked === true
    || layers.some(layer => layer.id === item?.data.layerId && layer.locked);
  if (!node) return null;
  return <div role="group" aria-label="Matrix creation" className="grid grid-cols-2 gap-2 border-b border-foreground/10 px-3 py-2">
    <button type="button" aria-label="Add child" title="Add a child to the selected item (Tab)"
      disabled={viewer || locked(node)}
      className="flex items-center justify-center gap-1 rounded border px-2 py-2 text-xs hover:bg-accent disabled:opacity-50"
      onClick={() => useCanvasStore.getState().createChildNode(nodeId)}>
      <Plus size={14} /> Add child <kbd className="ml-1 text-[10px] text-muted-foreground">Tab</kbd>
    </button>
    <button type="button" aria-label="Add sibling"
      title={parent ? "Add an item alongside the selected item (Enter)" : "This item has no parent; select a child to add a sibling"}
      disabled={viewer || locked(node) || !parent || locked(parent)}
      className="flex items-center justify-center gap-1 rounded border px-2 py-2 text-xs hover:bg-accent disabled:opacity-50"
      onClick={() => useCanvasStore.getState().createSiblingNode(nodeId)}>
      <Rows3 size={14} /> Add sibling <kbd className="ml-1 text-[10px] text-muted-foreground">Enter</kbd>
    </button>
  </div>;
}
