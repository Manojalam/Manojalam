import type { Edge, Node } from "@xyflow/react";
import { buildHierarchy } from "../layout/hierarchy";
import { createNodeRect, getNodeDimensions, type NodeRect } from "../layout/geometry";
import { translateTextCalloutAnchor } from "./text-callout";

export interface GrowthSpacingOptions {
  edges?: readonly Edge[];
  lockedLayerIds?: ReadonlySet<string>;
  hiddenLayerIds?: ReadonlySet<string>;
  /** Layout engines may change a branch's bounds without resizing its root. */
  layoutRootIds?: ReadonlySet<string>;
  /** These gestures have an explicit pre-resize baseline, including their origin. */
  manualResizeNodeIds?: ReadonlySet<string>;
}

const EPSILON = 0.5;
const NEARBY_GAP = 32;

function dimension(value: unknown): number | undefined {
  const parsed = typeof value === "number" ? value
    : typeof value === "string" && /^\d+(?:\.\d+)?(?:px)?$/.test(value.trim())
      ? Number.parseFloat(value) : NaN;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

// Table content measurement writes style first; React Flow's measured size can
// still describe the previous frame. Do not change the shared geometry policy.
function localRect(node: Node): NodeRect {
  const fallback = getNodeDimensions(node);
  const width = dimension(node.style?.width) ?? fallback.width;
  const height = dimension(node.style?.height) ?? fallback.height;
  const origin = node.origin ?? [0, 0];
  return createNodeRect(node.id, node.position.x - width * origin[0],
    node.position.y - height * origin[1], width, height);
}

function worldRects(nodes: readonly Node[]): Map<string, NodeRect> {
  const byId = new Map(nodes.map(node => [node.id, node]));
  const result = new Map<string, NodeRect>();
  const visiting = new Set<string>();
  const rectFor = (node: Node): NodeRect => {
    const cached = result.get(node.id);
    if (cached) return cached;
    const rect = localRect(node);
    const parent = node.parentId ? byId.get(node.parentId) : undefined;
    if (parent && !visiting.has(parent.id)) {
      visiting.add(node.id);
      const owner = rectFor(parent);
      visiting.delete(node.id);
      rect.x += owner.x; rect.y += owner.y;
    }
    const world = createNodeRect(node.id, rect.x, rect.y, rect.width, rect.height);
    result.set(node.id, world);
    return world;
  };
  nodes.forEach(rectFor);
  return result;
}

function union(rects: NodeRect[], id: string): NodeRect | undefined {
  if (!rects.length) return undefined;
  const left = Math.min(...rects.map(rect => rect.left));
  const top = Math.min(...rects.map(rect => rect.top));
  const right = Math.max(...rects.map(rect => rect.right));
  const bottom = Math.max(...rects.map(rect => rect.bottom));
  return createNodeRect(id, left, top, right - left, bottom - top);
}

/** Make room for content/resize growth without rearranging an otherwise idle board. */
export function makeRoomForNodeGrowth(
  before: readonly Node[], after: Node[], options: GrowthSpacingOptions = {}
): Node[] {
  if (before === after) return after;
  // The common typing/selection/move path stops before hierarchy or ownership
  // work. Identical nodes need no geometry reads, and ordered arrays need no map.
  let beforeById: Map<string, Node> | undefined;
  const growing = new Set<string>();
  after.forEach((node, index) => {
    const old = before[index]?.id === node.id ? before[index]
      : (beforeById ??= new Map(before.map(item => [item.id, item]))).get(node.id);
    if (!old || old === node || node.hidden || old.hidden) return;
    const previous = localRect(old);
    const next = localRect(node);
    if (!options.manualResizeNodeIds?.has(node.id)
      && (Math.abs(previous.x - next.x) > EPSILON || Math.abs(previous.y - next.y) > EPSILON)) return;
    if (next.width > previous.width + EPSILON || next.height > previous.height + EPSILON) growing.add(node.id);
  });
  if (!growing.size && !options.layoutRootIds?.size) return after;

  const byId = new Map(after.map(node => [node.id, node]));
  const oldRects = worldRects(before);
  const newRects = worldRects(after);
  const owners = new Map(after.map(node => [node.id, node.id]));
  const ownerOf = (id: string): string => {
    const owner = owners.get(id)!;
    if (owner === id) return id;
    const root = ownerOf(owner);
    owners.set(id, root);
    return root;
  };
  const join = (first: string, second: unknown) => {
    if (typeof second !== "string" || !owners.has(second)) return;
    const a = ownerOf(first), b = ownerOf(second);
    if (a !== b) owners.set(b, a);
  };
  const groups = new Map<string, string>();
  for (const node of after) {
    const data = node.data;
    if (typeof data.groupId === "string" && data.groupId) {
      const first = groups.get(data.groupId);
      if (first) join(first, node.id); else groups.set(data.groupId, node.id);
    }
    join(node.id, node.parentId);
    join(node.id, data.matrixRootId);
    join(node.id, data.matrixFrameFor);
    if (data.externalNote === true || typeof data.imageNotesFor === "string") join(node.id, data.noteForNodeId);
  }

  const structured = after.filter(node => typeof node.data.layoutMode === "string"
    && node.data.layoutMode !== "freeForm");
  if (structured.length) {
    const hierarchy = buildHierarchy(after, [...(options.edges ?? [])]);
    const visited = new Set<string>();
    const include = (id: string) => {
      if (visited.has(id)) return;
      visited.add(id);
      for (const child of hierarchy.get(id)?.childIds ?? []) { join(id, child); include(child); }
    };
    structured.forEach(node => include(node.id));
  }

  // Frame membership is determined BEFORE expansion, so newly covered objects
  // are pushed instead of being silently adopted into the growing frame.
  const frames = before.filter(node => node.type === "frame" && !node.hidden
    && !options.hiddenLayerIds?.has(String(node.data.layerId))
    && typeof node.data.matrixFrameFor !== "string" && byId.has(node.id))
    .map(node => oldRects.get(node.id)!).sort((a, b) => a.width * a.height - b.width * b.height || a.id.localeCompare(b.id));
  for (const node of before) {
    if (node.hidden || node.type === "frame" || !byId.has(node.id)) continue;
    const rect = oldRects.get(node.id)!;
    const frame = frames.find(box => rect.centerX >= box.left && rect.centerX <= box.right
      && rect.centerY >= box.top && rect.centerY <= box.bottom);
    if (frame) join(frame.id, node.id);
  }

  const hidden = (node: Node) => !!node.hidden
    || options.hiddenLayerIds?.has(String(node.data.layerId)) === true;
  const members = new Map<string, Node[]>();
  for (const node of after) {
    const id = ownerOf(node.id);
    const list = members.get(id) ?? [];
    list.push(node); members.set(id, list);
  }
  const units = [...members].flatMap(([id, nodes]) => {
    const visible = nodes.filter(node => !hidden(node));
    const old = union(visible.flatMap(node => oldRects.get(node.id) ?? []), id);
    const next = union(visible.map(node => newRects.get(node.id)!), id);
    if (!old || !next) return [];
    const layoutChanged = nodes.some(node => options.layoutRootIds?.has(node.id));
    const manualResize = nodes.some(node => options.manualResizeNodeIds?.has(node.id));
    const stableOrigin = Math.abs(next.left - old.left) <= EPSILON && Math.abs(next.top - old.top) <= EPSILON;
    const changed = layoutChanged || ((stableOrigin || manualResize) && nodes.some(node => growing.has(node.id)));
    return [{ id, nodes, old, next, x: 0, y: 0,
      growsX: changed && next.right > old.right + EPSILON,
      growsY: changed && next.bottom > old.bottom + EPSILON,
      // Generated Matrix artwork is locked to prevent direct editing, not to
      // pin the entire Matrix. Authored root/cell/layer locks still win.
      movable: !nodes.some(node => hidden(node) || (node.data.locked === true
        && !(node.type === "frame" && typeof node.data.matrixFrameFor === "string"))
        || options.lockedLayerIds?.has(String(node.data.layerId))),
    }];
  });

  // Only forward neighbours can be pushed, so a single ordered pass propagates
  // through a chain. Vertical first gives a deterministic choice at corners.
  for (const axis of ["y", "x"] as const) {
    const start = axis === "y" ? "top" : "left";
    const end = axis === "y" ? "bottom" : "right";
    const crossStart = axis === "y" ? "left" : "top";
    const crossEnd = axis === "y" ? "right" : "bottom";
    const cross = axis === "y" ? "x" : "y";
    const ordered = [...units].sort((a, b) => a.old[start] - b.old[start] || a.id.localeCompare(b.id));
    // Index current leading edges in the OLD forward order. A branch minimum
    // prunes distant targets even when a layout has changed their positions.
    // Updating it after each push prevents a long cascade from rescanning every
    // previously displaced object. The index only narrows candidates; the exact
    // overlap/gap checks below still decide every move.
    let capacity = 1;
    while (capacity < ordered.length) capacity *= 2;
    const minimum = Array<number>(capacity * 2).fill(Infinity);
    ordered.forEach((unit, index) => {
      if (unit.movable) minimum[capacity + index] = unit.next[start];
    });
    for (let index = capacity - 1; index > 0; index--) minimum[index] = Math.min(minimum[index * 2], minimum[index * 2 + 1]);
    const update = (index: number, value: number) => {
      let cursor = capacity + index;
      minimum[cursor] = value;
      while (cursor > 1) {
        cursor = Math.floor(cursor / 2);
        minimum[cursor] = Math.min(minimum[cursor * 2], minimum[cursor * 2 + 1]);
      }
    };
    for (const source of ordered) {
      if (!(axis === "y" ? source.growsY : source.growsX) && source[axis] <= EPSILON) continue;
      let low = 0, high = ordered.length;
      while (low < high) {
        const middle = Math.floor((low + high) / 2);
        if (ordered[middle].old[start] < source.old[end] - EPSILON) low = middle + 1;
        else high = middle;
      }
      const firstForward = low;
      const sourceEnd = source.next[end] + source[axis];
      const moveTarget = (index: number) => {
        const target = ordered[index];
        if (target === source) return;
        if (source.next[crossStart] + source[cross] >= target.next[crossEnd] + target[cross] - EPSILON
          || source.next[crossEnd] + source[cross] <= target.next[crossStart] + target[cross] + EPSILON) return;
        const gap = Math.max(0, target.old[start] - source.old[end]);
        if (sourceEnd + Math.min(gap, NEARBY_GAP) <= target.next[start] + target[axis] + EPSILON) return;
        target[axis] = Math.max(target[axis], sourceEnd + gap - target.next[start]);
        update(index, target.next[start] + target[axis]);
      };
      const visit = (cursor: number, left: number, right: number) => {
        if (right <= firstForward || minimum[cursor] >= sourceEnd + NEARBY_GAP - EPSILON) return;
        if (right - left === 1) { moveTarget(left); return; }
        const middle = (left + right) / 2;
        visit(cursor * 2, left, middle);
        visit(cursor * 2 + 1, middle, right);
      };
      visit(1, 0, capacity);
    }
  }

  const shifts = new Map(units.filter(unit => unit.x > EPSILON || unit.y > EPSILON)
    .flatMap(unit => unit.nodes.map(node => [node.id, { x: unit.x, y: unit.y }] as const)));
  if (!shifts.size) return after;
  return after.map(node => {
    const shift = shifts.get(node.id);
    if (!shift) return node;
    // Real React Flow children already inherit their parent's translation.
    const inherited = node.parentId && shifts.has(node.parentId);
    const anchor = translateTextCalloutAnchor(node.data.textCalloutAnchor, shift);
    return { ...node, position: inherited ? node.position
      : { x: node.position.x + shift.x, y: node.position.y + shift.y },
    ...(anchor ? { data: { ...node.data, textCalloutAnchor: anchor } } : {}) };
  });
}
