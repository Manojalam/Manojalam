import test from "node:test";
import assert from "node:assert/strict";
import type { Node } from "@xyflow/react";
import { getNodeDimensions } from "../layout";
import { resizeSelectionOnly } from "./selection-sizing";
import { pushNodesRightOfSelectionGrowth } from "./selection-geometry";

const box = (id: string, x: number, y: number, width = 780, height = 460): Node => ({
  id, type: "shape", position: { x, y }, style: { width, height }, data: {},
});

test("matching a slightly offset new shape does not widen existing column gaps", () => {
  const nodes = [box("left", 0, 0), box("middle", 820, 0), box("right", 1640, 0), box("new", 40, 500, 180, 80)];
  const sizes = new Map([["left", { width: 780, height: 460 }], ["new", { width: 780, height: 460 }]]);
  // Reproduce the old behavior: a new shape only 40px off-column shifted both other columns.
  const previous = pushNodesRightOfSelectionGrowth(nodes, new Map([...sizes].map(([id, size]) => [id, size.width])));
  assert.equal(previous.get("middle")?.x, 860);
  assert.equal(previous.get("right")?.x, 1680);
  const resized = resizeSelectionOnly(nodes, sizes);
  assert.deepEqual(resized.map((node) => node.position), nodes.map((node) => node.position));
  assert.equal(resized[1], nodes[1]);
  assert.equal(resized[2], nodes[2]);
  assert.deepEqual(getNodeDimensions(resized[3]), { width: 780, height: 460 });
  assert.deepEqual(resizeSelectionOnly(resized, sizes).map((node) => node.position), nodes.map((node) => node.position));
});

test("growing selected heights and widths leaves unselected rows, locked nodes and metadata untouched", () => {
  const nodes = [box("selected", 0, 0), box("below", 0, 500), box("locked", 820, 500)];
  nodes[2].data = { locked: true, parentId: "selected" };
  const result = resizeSelectionOnly(nodes, new Map([["selected", { width: 1000, height: 900 }]]));
  assert.equal(result[1], nodes[1]);
  assert.equal(result[2], nodes[2]);
  assert.deepEqual(result[0].position, nodes[0].position);
  assert.deepEqual(getNodeDimensions(result[0]), { width: 1000, height: 900 });
});
