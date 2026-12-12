import assert from "node:assert/strict";
import test from "node:test";
import type { Node } from "@xyflow/react";
import { makeRoomForNodeGrowth } from "./growth-spacing";

function node(id: string, x: number, y: number, width = 100, height = 100, data = {}): Node {
  return { id, type: "shape", position: { x, y }, style: { width, height }, data };
}
function resize(nodes: Node[], id: string, width: number, height: number): Node[] {
  return nodes.map(item => item.id === id ? { ...item, style: { width, height } } : item);
}
function position(nodes: Node[], id: string) { return nodes.find(item => item.id === id)!.position; }

test("height growth retains gaps through a nearby chain and leaves unrelated objects alone", () => {
  const before = [node("a", 0, 0), node("b", 0, 120), node("c", 10, 250),
    node("right", 150, 0), node("above", 0, -120), node("far", 0, 1000)];
  const after = makeRoomForNodeGrowth(before, resize(before, "a", 100, 180));
  assert.deepEqual(position(after, "b"), { x: 0, y: 200 });
  assert.deepEqual(position(after, "c"), { x: 10, y: 330 });
  for (const id of ["right", "above", "far"]) assert.equal(after.find(n => n.id === id), before.find(n => n.id === id));
  assert.equal(after[0].style!.height, 180);
});

test("width growth moves right neighbours without moving the row below", () => {
  const before = [node("a", 0, 0), node("b", 125, 0), node("c", 250, 5), node("below", 0, 140)];
  const after = makeRoomForNodeGrowth(before, resize(before, "a", 200, 100));
  assert.equal(position(after, "b").x, 225);
  assert.equal(position(after, "c").x, 350);
  assert.equal(after[3], before[3]);
});

test("growth keeps space even before a small existing gap becomes an overlap", () => {
  const before = [node("a", 0, 0), node("b", 0, 120)];
  const after = makeRoomForNodeGrowth(before, resize(before, "a", 100, 105));
  assert.equal(position(after, "b").y, 125);
});

test("distant objects move only once growth reaches them, retaining their original gap", () => {
  const before = [node("a", 0, 0), node("b", 0, 300)];
  const small = resize(before, "a", 100, 150);
  assert.equal(makeRoomForNodeGrowth(before, small), small);
  assert.equal(position(makeRoomForNodeGrowth(before, resize(before, "a", 100, 350)), "b").y, 550);
});

test("table style dimensions take precedence over stale React Flow measurements", () => {
  const table = { ...node("table", 0, 0), type: "table", measured: { width: 100, height: 100 }, width: 100, height: 100 };
  const before = [table, node("below", 0, 120)];
  assert.equal(position(makeRoomForNodeGrowth(before, resize(before, "table", 100, 240)), "below").y, 260);
});

test("no-growth edits, ordinary moves, shrink, and passive measured echoes keep the requested array", () => {
  const before = [node("a", 0, 0), node("b", 0, 120)];
  const options = { get edges(): never { throw new Error("No hierarchy work for an unchanged size"); } };
  for (const after of [before, [...before], resize(before, "a", 80, 80),
    before.map(n => n.id === "a" ? { ...n, data: { text: "typed" } } : n),
    before.map(n => n.id === "a" ? { ...n, position: { x: 0, y: 90 } } : n),
    before.map(n => n.id === "a" ? { ...n, measured: { width: 100, height: 100 } } : n)]) {
    assert.equal(makeRoomForNodeGrowth(before, after, options), after);
  }
});

test("locked and hidden objects/layers are not moved", () => {
  const before = [node("a", 0, 0), node("locked", 0, 120, 100, 100, { locked: true }),
    { ...node("hidden", 0, 120), hidden: true },
    node("locked-layer", 0, 120, 100, 100, { layerId: "locked" }),
    node("hidden-layer", 0, 120, 100, 100, { layerId: "hidden" })];
  const after = makeRoomForNodeGrowth(before, resize(before, "a", 100, 200), {
    lockedLayerIds: new Set(["locked"]), hiddenLayerIds: new Set(["hidden"]),
  });
  before.slice(1).forEach((item, index) => assert.equal(after[index + 1], item));
});

test("explicit groups and attached callouts move together; a locked group is kept intact", () => {
  const before = [node("a", 0, 0), node("b", 0, 120, 100, 100, { groupId: "g" }),
    node("c", 200, 140, 100, 100, { groupId: "g" }),
    node("note", 320, 140, 80, 50, { externalNote: true, noteForNodeId: "c", textCalloutAnchor: { x: 300, y: 150 } })];
  const after = makeRoomForNodeGrowth(before, resize(before, "a", 100, 180));
  assert.equal(position(after, "b").y, 200);
  assert.equal(position(after, "c").y, 220);
  assert.equal(position(after, "note").y, 220);
  assert.deepEqual(after[3].data.textCalloutAnchor, { x: 300, y: 230 });
  const locked = before.map(n => n.id === "c" ? { ...n, data: { ...n.data, locked: true } } : n);
  const lockedAfter = makeRoomForNodeGrowth(locked, resize(locked, "a", 100, 180));
  assert.equal(lockedAfter[1], locked[1]); assert.equal(lockedAfter[2], locked[2]);
});

test("frames carry their pre-existing contents and do not adopt newly covered neighbours", () => {
  const frame = { ...node("frame", 0, 120, 200, 200), type: "frame" };
  const before = [node("a", 0, 0), frame, node("inside", 20, 140), node("outside", 250, 140)];
  const after = makeRoomForNodeGrowth(before, resize(before, "a", 100, 180));
  assert.equal(position(after, "frame").y, 200);
  assert.equal(position(after, "inside").y, 220);
  assert.equal(after[3], before[3]);
  const expanded = makeRoomForNodeGrowth(before, resize(before, "frame", 350, 200));
  assert.equal(position(expanded, "outside").x, 400);
  assert.equal(expanded[2], before[2]);
});

test("Matrix units move together and their own cells are never collision targets", () => {
  const before = [node("a", 0, 0), node("matrix", 0, 120, 200, 30, { layoutMode: "matrix" }),
    node("left", 0, 160, 100, 100, { matrixRootId: "matrix", parentId: "matrix" }),
    node("right", 110, 160, 100, 100, { matrixRootId: "matrix", parentId: "matrix" })];
  const after = makeRoomForNodeGrowth(before, resize(before, "a", 100, 180));
  assert.equal(position(after, "matrix").y, 200);
  assert.equal(position(after, "left").y, 240);
  assert.equal(position(after, "right").y, 240);
  const outside = [...before, node("below", 0, 280, 200, 80)];
  const larger = makeRoomForNodeGrowth(outside, resize(outside, "left", 100, 200));
  assert.equal(larger[3], outside[3]);
  assert.equal(position(larger, "below").y, 380);
});

test("generated locked Matrix border artwork follows its movable Matrix", () => {
  const before = [node("a", 0, 0), node("matrix", 0, 120, 200, 30, { layoutMode: "matrix" }),
    node("cell", 0, 160, 200, 100, { matrixRootId: "matrix", parentId: "matrix" }),
    { ...node("artwork", 0, 120, 200, 140, { matrixFrameFor: "matrix", locked: true }), type: "frame", selectable: false, draggable: false }];
  const after = makeRoomForNodeGrowth(before, resize(before, "a", 100, 180));
  assert.equal(position(after, "matrix").y, 200);
  assert.equal(position(after, "cell").y, 240);
  assert.equal(position(after, "artwork").y, 200);
  const locked = before.map(n => n.id === "matrix" ? { ...n, data: { ...n.data, locked: true } } : n);
  const lockedAfter = makeRoomForNodeGrowth(locked, resize(locked, "a", 100, 180));
  assert.equal(lockedAfter[1], locked[1]);
  assert.equal(lockedAfter[3], locked[3]);
});

test("layout output growth uses the branch aggregate even when only child positions changed", () => {
  const before = [node("root", 0, 0, 100, 100, { layoutMode: "vertical" }),
    node("child", 0, 120, 100, 100, { parentId: "root" }), node("below", 0, 240)];
  const requested = before.map(n => n.id === "child" ? { ...n, position: { x: 0, y: 200 } } : n);
  const after = makeRoomForNodeGrowth(before, requested, { layoutRootIds: new Set(["root"]) });
  assert.equal(position(after, "child").y, 200);
  assert.equal(position(after, "below").y, 320);
});

test("candidate pruning respects changed layout positions, not the previous distance alone", () => {
  const before = [node("source", 0, 0), node("formerly-near", 0, 120), node("formerly-far", 0, 1000)];
  const requested = resize(before, "source", 100, 200).map(n => n.id === "formerly-near"
    ? { ...n, position: { x: 0, y: 5000 } }
    : n.id === "formerly-far" ? { ...n, position: { x: 0, y: 150 } } : n);
  const after = makeRoomForNodeGrowth(before, requested);
  assert.equal(position(after, "formerly-near").y, 5000);
  assert.equal(position(after, "formerly-far").y, 1100);
});

test("ordinary cross-linked objects remain independent", () => {
  const before = [node("a", 0, 0), node("b", 0, 120)];
  const after = makeRoomForNodeGrowth(before, resize(before, "a", 100, 160), { edges: [{ id: "edge", source: "a", target: "b" }] });
  assert.equal(position(after, "b").y, 180);
});

test("relative React Flow children inherit a translation once, including nested children", () => {
  const before = [node("a", 0, 0), node("parent", 0, 120, 200, 200),
    { ...node("child", 20, 20), parentId: "parent" },
    { ...node("grandchild", 5, 5, 20, 20), parentId: "child" }];
  const after = makeRoomForNodeGrowth(before, resize(before, "a", 100, 180));
  assert.equal(position(after, "parent").y, 200);
  assert.deepEqual(position(after, "child"), { x: 20, y: 20 });
  assert.deepEqual(position(after, "grandchild"), { x: 5, y: 5 });
});

test("nonzero node origin can grow at a stable top-left", () => {
  const before = [{ ...node("a", 50, 50), origin: [0.5, 0.5] as [number, number] }, node("b", 0, 120)];
  const after = before.map(n => n.id === "a" ? { ...n, position: { x: 50, y: 100 }, style: { width: 100, height: 200 } } : n);
  assert.equal(position(makeRoomForNodeGrowth(before, after), "b").y, 220);
});

test("moving a relative parent while its child grows does not trigger automatic spacing", () => {
  const before = [node("parent", 0, 0, 100, 100),
    { ...node("child", 0, 0), parentId: "parent" }, node("below", 0, 120)];
  const requested = before.map(n => n.id === "parent" ? { ...n, position: { x: 0, y: 50 } }
    : n.id === "child" ? { ...n, style: { width: 100, height: 200 } } : n);
  assert.equal(makeRoomForNodeGrowth(before, requested), requested);
});

test("an invisible frame does not claim and freeze a visible object inside its former bounds", () => {
  const before = [node("a", 0, 0), { ...node("frame", 0, 120, 200, 200, { layerId: "hidden" }), type: "frame" }, node("b", 0, 120)];
  const after = makeRoomForNodeGrowth(before, resize(before, "a", 100, 180), { hiddenLayerIds: new Set(["hidden"]) });
  assert.equal(after[1], before[1]);
  assert.equal(position(after, "b").y, 200);
});

test("both-axis expansion chooses deterministic positions regardless of array order", () => {
  const before = [node("a", 0, 0), node("below", 0, 120), node("right", 120, 0), node("corner", 120, 120)];
  const after = makeRoomForNodeGrowth(before, resize(before, "a", 200, 200));
  const reversed = makeRoomForNodeGrowth([...before].reverse(), resize([...before].reverse(), "a", 200, 200));
  after.forEach(item => assert.deepEqual(item.position, position(reversed, item.id)));
  assert.deepEqual(position(after, "below"), { x: 0, y: 220 });
  assert.deepEqual(position(after, "right"), { x: 220, y: 0 });
  assert.deepEqual(position(after, "corner"), { x: 120, y: 220 });
});

test("1000-object unchanged-size edits do not traverse group/hierarchy data", () => {
  const before = Array.from({ length: 1000 }, (_, index) => node(String(index), index * 120, 0));
  const after = before.map((n, index) => index === 500 ? { ...n, data: { text: "next letter" } } : n);
  for (const item of before) Object.defineProperty(item.data, "groupId", { get() { throw new Error("eager group traversal"); } });
  const started = performance.now();
  for (let index = 0; index < 1000; index++) assert.equal(makeRoomForNodeGrowth(before, after), after);
  console.log(`1000 unchanged-size edits on 1000 objects: ${(performance.now() - started).toFixed(1)}ms`);
});

test("one growth propagates through 1000 objects with exact gaps", () => {
  const before = Array.from({ length: 1000 }, (_, index) => node(String(index), 0, index * 120));
  const requested = resize(before, "0", 100, 140);
  const started = performance.now();
  const after = makeRoomForNodeGrowth(before, requested);
  const elapsed = performance.now() - started;
  for (let index = 1; index < after.length; index++) assert.equal(after[index].position.y, index * 120 + 40);
  console.log(`One growth through a 1000-object cascade: ${elapsed.toFixed(1)}ms`);
});

test("indexed candidates agree with exhaustive propagation across varied deterministic layouts", () => {
  // Deliberately simple O(n²) reference, independent of the candidate index.
  const exhaustive = (before: Node[], requested: Node[]) => {
    const rect = (n: Node) => ({ left: n.position.x, top: n.position.y,
      right: n.position.x + Number(n.style!.width), bottom: n.position.y + Number(n.style!.height) });
    const units = requested.filter(n => !n.hidden).map(n => {
      const prior = before.find(old => old.id === n.id)!;
      const old = rect(prior), next = rect(n);
      const stable = old.left === next.left && old.top === next.top;
      return { id: n.id, old, next, x: 0, y: 0, movable: !n.data.locked,
        growsX: stable && next.right > old.right + 0.5,
        growsY: stable && next.bottom > old.bottom + 0.5 };
    });
    for (const axis of ["y", "x"] as const) {
      const start = axis === "y" ? "top" : "left", end = axis === "y" ? "bottom" : "right";
      const crossStart = axis === "y" ? "left" : "top", crossEnd = axis === "y" ? "right" : "bottom";
      const cross = axis === "y" ? "x" : "y";
      const sorted = [...units].sort((a, b) => a.old[start] - b.old[start] || a.id.localeCompare(b.id));
      for (const source of sorted) {
        if (!(axis === "y" ? source.growsY : source.growsX) && source[axis] <= 0.5) continue;
        for (const target of sorted) {
          if (source === target || !target.movable || target.old[start] < source.old[end] - 0.5) continue;
          if (source.next[crossStart] + source[cross] >= target.next[crossEnd] + target[cross] - 0.5
            || source.next[crossEnd] + source[cross] <= target.next[crossStart] + target[cross] + 0.5) continue;
          const gap = Math.max(0, target.old[start] - source.old[end]);
          const sourceEnd = source.next[end] + source[axis];
          if (sourceEnd + Math.min(32, gap) > target.next[start] + target[axis] + 0.5) {
            target[axis] = Math.max(target[axis], sourceEnd + gap - target.next[start]);
          }
        }
      }
    }
    return requested.map(n => {
      const shift = units.find(unit => unit.id === n.id);
      return { x: n.position.x + (shift?.x ?? 0), y: n.position.y + (shift?.y ?? 0) };
    });
  };
  let seed = 11939;
  const random = (max: number) => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed % max; };
  for (let sample = 0; sample < 100; sample++) {
    const before = Array.from({ length: 25 }, (_, index) => ({
      ...node(String(index), random(10) * 50, random(15) * 50, 30 + random(120), 30 + random(120), { locked: index > 2 && random(8) === 0 }),
      hidden: index > 2 && random(10) === 0,
    }));
    const requested = before.map((n, index) => index < 3
      ? { ...n, style: { width: Number(n.style!.width) + random(250), height: Number(n.style!.height) + random(250) } }
      : random(3) === 0 ? { ...n, position: { x: n.position.x + random(160) - 80, y: n.position.y + random(160) - 80 } } : n);
    assert.deepEqual(makeRoomForNodeGrowth(before, requested).map(n => n.position), exhaustive(before, requested), `sample ${sample}`);
  }
});
