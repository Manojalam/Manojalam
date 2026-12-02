import type { Node } from "@xyflow/react";
import { resetNodeDimensions } from "../layout";

/** Size matching is local to its targets; nearby freeform objects are not layout children. */
export function resizeSelectionOnly(
  nodes: Node[],
  targetSizes: ReadonlyMap<string, { width: number; height: number }>
): Node[] {
  return nodes.map((node) => {
    const target = targetSizes.get(node.id);
    if (!target) return node;
    return resetNodeDimensions({
      ...node,
      data: { ...node.data, autoSizeMode: "fixed", userSize: target },
    }, target.width, target.height);
  });
}
