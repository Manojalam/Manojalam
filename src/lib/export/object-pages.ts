import type { Edge, Node } from "@xyflow/react";
import { buildHierarchy } from "../layout/hierarchy";
import { isStandaloneFrameNode } from "../canvas/frame-collision";
import { measureExportBounds, resolveExportTarget, type TightExportBoundsOptions } from "./bounds";
import { ExportError } from "./errors";
import type { HierarchySectionExport } from "./hierarchy-sections";
import type { ExportBounds, ExportScope } from "./types";

export type ExportPageOrder = "left-to-right" | "top-to-bottom";
export interface ObjectPageExport extends HierarchySectionExport {
  kind: "object";
  rootIds: string[];
}
export interface ObjectPageExportOptions extends TightExportBoundsOptions {
  order?: ExportPageOrder;
  reverse?: boolean;
  onSkipEmptySticky?: () => void;
}

/** Across rows or down columns, with nearby leading edges forming a band. */
export function orderExportPages<T extends { bounds: ExportBounds; index: number }>(
  pages: readonly T[], order: ExportPageOrder = "left-to-right", reverse = false,
): T[] {
  const across = order === "left-to-right";
  const leading = (page: T) => across ? page.bounds.y : page.bounds.x;
  const extent = (page: T) => across ? page.bounds.height : page.bounds.width;
  const secondary = (page: T) => across ? page.bounds.x : page.bounds.y;
  const indexed = pages.map((page, original) => ({ page, original }));
  indexed.sort((a, b) => leading(a.page) - leading(b.page) || secondary(a.page) - secondary(b.page) || a.original - b.original);
  const bands: typeof indexed[] = [];
  for (const item of indexed) {
    const band = bands.find(candidate => Math.abs(leading(item.page) - leading(candidate[0].page))
      <= Math.max(1, Math.min(extent(item.page), extent(candidate[0].page)) / 2));
    if (band) band.push(item); else bands.push([item]);
  }
  const sorted = bands.flatMap(band => band.sort((a, b) => secondary(a.page) - secondary(b.page)
    || leading(a.page) - leading(b.page) || a.original - b.original)).map(item => item.page);
  if (reverse) sorted.reverse();
  return sorted.map((page, index) => ({ ...page, index }));
}

function label(node: Node | undefined, fallback: string): string {
  const text = node?.data.text ?? node?.data.title ?? node?.data.label;
  return typeof text === "string" && text.trim() ? text.trim().replace(/\s+/g, " ").slice(0, 100) : fallback;
}

function isEmptySticky(node: Node): boolean {
  const { data } = node;
  return node.type === "sticky" && data.text === "" && !data.richText
    && !data.label && !data.notes && !data.cardTemplateId && !data.sampleTemplateId
    && !data.cardFieldValues && !data.sampleEntries && !data.mediaAttachments
    && !data.internalFillRegions && !data.externalNote;
}

/**
 * One complete authored object per page. Relationships alone are not ownership:
 * ordinary cross-links never combine independent objects into a single page.
 */
export function resolveObjectPageExportPlan(
  scope: ExportScope, nodes: readonly Node[], edges: readonly Edge[], options: ObjectPageExportOptions = {},
): ObjectPageExport[] {
  const board = resolveExportTarget({ kind: "board" }, nodes, edges);
  const visible = board.nodes;
  const byId = new Map(visible.map(node => [node.id, node]));
  const children = new Map<string, Set<string>>();
  const owners = new Map<string, Set<string>>();
  const own = (owner: unknown, child: string) => {
    if (typeof owner !== "string" || owner === child || !byId.has(owner) || !byId.has(child)) return;
    if (!children.has(owner)) children.set(owner, new Set());
    if (!owners.has(child)) owners.set(child, new Set());
    children.get(owner)!.add(child);
    owners.get(child)!.add(owner);
  };
  const groups = new Map<string, string[]>();
  const peers = new Map<string, string[]>();
  for (const node of visible) {
    own(node.parentId, node.id);
    own(node.data.parentId, node.id);
    own(node.data.matrixRootId, node.id);
    own(node.data.matrixFrameFor, node.id);
    if (node.data.externalNote === true) own(node.data.noteForNodeId, node.id);
    const group = node.data.groupId;
    if (typeof group === "string" && group) groups.set(group, [...(groups.get(group) ?? []), node.id]);
  }
  for (const members of groups.values()) for (const id of members) peers.set(id, members);

  // Legacy layouts can describe their children with connectors only. Follow
  // those connectors below explicit layout roots, never across a free board.
  const hierarchy = buildHierarchy([...nodes], [...edges]);
  const structured = new Set<string>();
  const includeLayout = (id: string, requestedSubtree = false) => {
    if (structured.has(id)) return;
    structured.add(id);
    for (const child of hierarchy.get(id)?.childIds ?? []) {
      const childNode = byId.get(child);
      // An explicit standalone root is not a legacy child merely because a
      // cross-link points to it. Explicit subtree export retains its existing
      // connector-based meaning when the user deliberately requests it.
      if (!requestedSubtree && childNode && childNode.data.parentId !== id && childNode.parentId !== id
        && (childNode.data.parentId === null || typeof childNode.data.layoutMode === "string")) continue;
      own(id, child);
      includeLayout(child, requestedSubtree);
    }
  };
  for (const node of visible) if (typeof node.data.layoutMode === "string" && node.data.layoutMode !== "freeForm") includeLayout(node.id);
  if (scope.kind === "subtree") {
    structured.clear();
    for (const id of [scope.rootId, ...(scope.rootIds ?? [])]) includeLayout(id, true);
  }

  const frames = visible.filter(isStandaloneFrameNode);
  for (const node of visible) {
    // The top-level object determines its frame. A child extending into an
    // adjacent frame must not merge both frames, or appear on two pages.
    if (owners.has(node.id) || typeof node.data.matrixFrameFor === "string") continue;
    const rect = board.modelNodeRects.get(node.id)!;
    const candidates = frames.filter(frame => {
      if (frame.id === node.id) return false;
      const box = board.modelNodeRects.get(frame.id)!;
      if (node.type === "frame") return box.width * box.height > rect.width * rect.height
        && rect.x >= box.x && rect.y >= box.y
        && rect.x + rect.width <= box.x + box.width && rect.y + rect.height <= box.y + box.height;
      return rect.x + rect.width / 2 >= box.x && rect.x + rect.width / 2 <= box.x + box.width
        && rect.y + rect.height / 2 >= box.y && rect.y + rect.height / 2 <= box.y + box.height;
    }).sort((a, b) => {
      const first = board.modelNodeRects.get(a.id)!, second = board.modelNodeRects.get(b.id)!;
      return first.width * first.height - second.width * second.height || a.id.localeCompare(b.id);
    });
    own(candidates[0]?.id, node.id);
  }

  const requested = resolveExportTarget(scope, nodes, edges);
  const included = new Set<string>();
  const include = (id: string) => {
    if (included.has(id) || !byId.has(id)) return;
    included.add(id);
    for (const child of children.get(id) ?? []) include(child);
    for (const peer of peers.get(id) ?? []) include(peer);
  };
  const includeRequested = (id: string) => {
    const artworkOwner = byId.get(id)?.data.matrixFrameFor;
    include(typeof artworkOwner === "string" ? artworkOwner : id);
  };
  // Endpoints brought in by a selected connector are not deliberate object
  // selections. Only explicitly selected complete objects imply their edges.
  if (scope.kind === "selection") for (const id of scope.nodeIds) includeRequested(id);
  const selectedObjectIds = new Set(included);
  if (scope.kind === "frame") include(scope.frameId);
  else for (const id of requested.nodeIds) includeRequested(id);
  const selectedEdgeIds = new Set(scope.kind === "selection" ? scope.edgeIds ?? [] : []);

  const components = new Map([...included].map(id => [id, id]));
  const representative = (id: string): string => {
    const next = components.get(id)!;
    if (next === id) return id;
    const root = representative(next);
    components.set(id, root);
    return root;
  };
  const join = (a: string, b: string) => {
    if (included.has(a) && included.has(b)) components.set(representative(b), representative(a));
  };
  for (const id of included) {
    for (const owner of owners.get(id) ?? []) join(owner, id);
    for (const peer of peers.get(id) ?? []) join(peer, id);
  }
  // An explicitly selected connector and its endpoints form one requested
  // item; otherwise cross-page connections are intentionally omitted.
  if (scope.kind === "selection") for (const edge of edges) if (scope.edgeIds?.includes(edge.id) && !edge.hidden) join(edge.source, edge.target);
  const grouped = new Map<string, string[]>();
  for (const node of visible) if (included.has(node.id)) {
    const root = representative(node.id);
    grouped.set(root, [...(grouped.get(root) ?? []), node.id]);
  }
  const pages: ObjectPageExport[] = [];
  for (const ids of grouped.values()) {
    const authored = ids.filter(id => typeof byId.get(id)!.data.matrixFrameFor !== "string");
    if (!authored.length) continue;
    const idsSet = new Set(ids);
    const roots = authored.filter(id => ![...(owners.get(id) ?? [])].some(owner => idsSet.has(owner)));
    const rootIds = roots.length ? roots : [authored[0]];
    const target = resolveExportTarget({ kind: "selection", nodeIds: ids }, nodes, edges);
    if (scope.kind === "selection") {
      target.edges = target.edges.filter(edge => selectedEdgeIds.has(edge.id)
        || (selectedObjectIds.has(edge.source) && selectedObjectIds.has(edge.target)));
      target.edgeIds = target.edges.map(edge => edge.id);
    }
    const bounds = measureExportBounds(target, options);
    if (!bounds) {
      const root = byId.get(rootIds[0])!;
      // Older boards can contain a blank sticky with only a width. React Flow
      // keeps it invisible. Never discard a sized note or any filled object.
      if (scope.kind === "board" && target.nodes.length === 1 && isEmptySticky(root)) {
        options.onSkipEmptySticky?.();
        continue;
      }
      const position = `(${Math.round(root.position.x)}, ${Math.round(root.position.y)})`;
      throw new ExportError({
        stage: "resolve-bounds",
        code: "INVALID_BOUNDS",
        userMessage: `Could not measure the ${root.type ?? "object"} at ${position}. Try measuring again or resize that object on the board.`,
        diagnostics: { scopeKind: scope.kind },
      });
    }
    pages.push({
      id: `object-page:${[...rootIds].sort().map(encodeURIComponent).join(":")}`,
      index: pages.length,
      kind: "object",
      label: label(byId.get(rootIds[0]), `Object ${pages.length + 1}`),
      rootIds,
      childIds: authored.filter(id => !rootIds.includes(id)),
      nodeIds: target.renderNodeIds,
      edgeIds: target.edgeIds,
      bounds,
    });
  }
  if (!pages.length) {
    throw new ExportError({ stage: "resolve-scope", code: "EMPTY_SCOPE" });
  }
  return orderExportPages(pages, options.order, options.reverse);
}
