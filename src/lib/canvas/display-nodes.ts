import type { Node } from "@xyflow/react";
import type { CanvasLayer } from "../types";
import { isCanvasItemLayerLocked, isCanvasItemLayerVisible } from "./layers";
import { keepsFrameBehindOnSelection } from "./layer-order";

/** Source nodes are immutable. Keep derived nodes stable until their input changes. */
function cachedNodeProjection(project: (node: Node) => Node): (node: Node) => Node {
  const cache = new WeakMap<Node, Node>();
  return (node) => {
    const cached = cache.get(node);
    if (cached) return cached;
    const result = project(node);
    cache.set(node, result);
    return result;
  };
}

export function createNumberedNodeProjection(): (node: Node, number: string | undefined) => Node {
  const cache = new WeakMap<Node, { number: string; node: Node }>();
  return (node, number) => {
    if (!number) return node;
    const cached = cache.get(node);
    if (cached?.number === number) return cached.node;
    const result = { ...node, data: { ...(node.data ?? {}), hierarchyNumber: number } };
    cache.set(node, { number, node: result });
    return result;
  };
}

export function createLayerNodeProjection(layersById: ReadonlyMap<string, CanvasLayer>) {
  return cachedNodeProjection((node) => isCanvasItemLayerVisible(node, layersById)
    ? node
    : { ...node, hidden: true, selected: false });
}

export interface DisplayNodeOptions {
  canEdit: boolean;
  presentationMode: boolean;
  presentationOverview: boolean;
  activePresentationNodeIds: ReadonlySet<string>;
  layersById: ReadonlyMap<string, CanvasLayer>;
  relationshipChartRootNodeId?: string;
}

/** Create a new projector when display settings change, reuse it across node edits. */
export function createDisplayNodeProjection(options: DisplayNodeOptions) {
  return cachedNodeProjection((source) => {
    const { canEdit, presentationMode, layersById } = options;
    let node: Node & { resizable?: boolean } = source;
    if (!canEdit || presentationMode) {
      node = { ...node, draggable: false, connectable: false, selectable: false,
        style: { ...(node.style ?? {}), pointerEvents: "none" } };
    } else {
      const data = (node.data ?? {}) as Record<string, unknown>;
      const layerLocked = isCanvasItemLayerLocked(node, layersById);
      const locked = data.locked === true || layerLocked;
      if (data.matrixCell === true) {
        node = { ...node, draggable: !locked,
          ...(locked ? { selectable: !layerLocked } : {}),
          ...(layerLocked ? { selectable: false, connectable: false } : {}),
          resizable: true };
      } else if (locked) {
        node = { ...node, draggable: false, selectable: !layerLocked,
          ...(layerLocked ? { selectable: false, connectable: false } : {}) };
      }
    }
    if (keepsFrameBehindOnSelection(node)) {
      node = { ...node, className: [node.className, "frame-selection-keeps-layer"].filter(Boolean).join(" ") };
    }
    if (presentationMode && !options.presentationOverview) {
      node = { ...node, style: { ...(node.style ?? {}),
        opacity: options.activePresentationNodeIds.has(node.id) ? 1 : 0.055,
        transition: "opacity 260ms ease", pointerEvents: "none" } };
    }
    if (options.relationshipChartRootNodeId !== undefined && !presentationMode) {
      const data = (node.data ?? {}) as Record<string, unknown>;
      const isActiveChart = node.type === "sunburst" && data.rootId === options.relationshipChartRootNodeId;
      if (!isActiveChart && !node.hidden) {
        node = { ...node, style: { ...(node.style ?? {}), opacity: 0.2, pointerEvents: "none" } };
      }
    }
    return node;
  });
}
