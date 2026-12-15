import type { Edge, Node } from "@xyflow/react";
import { normalizeTable, tableTemplateDesign, tablePlainText } from "./table";
import { buildHierarchy, getSubtree } from "../layout/hierarchy";
import { includeAttachedExternalNoteIds } from "./node-note";
import { trimRichTextContent, trimTextContentLines } from "./rich-text-paste";
import { additionalTemplateText, readFieldTemplates } from "./field-templates";
import { clearTemplateValues } from "./card-templates";

export const MANOJALAM_NODES_MIME = "application/x-manojalam-nodes";
export const MANOJALAM_CLIPBOARD_VERSION = 1;

export interface ManojalamClipboardPayload {
  version: typeof MANOJALAM_CLIPBOARD_VERSION;
  selectedNodeIds?: string[];
  nodes: Node[];
  edges: Edge[];
}

export interface BoardSelectionIds {
  nodeIds: string[];
  edgeIds: string[];
}

export interface CanvasObjectSelection {
  nodes: Node[];
  edges: Edge[];
}

const NODE_CONTENT_FIELDS = [
  "text",
  "richText",
  "templateExtraText",
  "templateExtraRichText",
  "label",
  "title",
  "topic",
  "devanagari",
  "iast",
  "translation",
  "rule",
  "source",
  "sourceText",
  "padaccheda",
  "anvaya",
  "padartha",
  "chandas",
  "grammarNotes",
  "exceptions",
  "notes",
  "audioDataUrl",
] as const;

const NODE_CONTENT_COLLECTIONS = [
  "examples",
  "tags",
  "mediaAttachments",
] as const;

export interface ClearNodeContentsResult {
  nodes: Node[];
  clearedNodeIds: string[];
}

export interface TrimNodeContentsResult {
  nodes: Node[];
  trimmedNodeIds: string[];
}

const TEXT_EDITING_SELECTOR = [
  "input",
  "textarea",
  "select",
  "[role='dialog']",
  "[contenteditable='true']",
  "[contenteditable='']",
  "[data-rich-text-editor='true']",
].join(", ");

type ClosestTarget = EventTarget & { closest?: (selector: string) => Element | null };

/** Return true for both native fields and any descendant of the TipTap editor. */
export function isTextEditingTarget(target: EventTarget | null): boolean {
  if (!target || typeof (target as ClosestTarget).closest !== "function") return false;
  return Boolean((target as ClosestTarget).closest?.(TEXT_EDITING_SELECTOR));
}

export function shouldHandleCanvasClipboard(
  eventTarget: EventTarget | null,
  activeElement: EventTarget | null
): boolean {
  return !isTextEditingTarget(eventTarget) && !isTextEditingTarget(activeElement);
}

/** Return the visible board objects addressed by the canvas select-all shortcut. */
export function visibleBoardSelection(nodes: readonly Node[], edges: readonly Edge[]): BoardSelectionIds {
  return {
    nodeIds: nodes.filter((node) => !node.hidden).map((node) => node.id),
    edgeIds: edges.filter((edge) => !edge.hidden).map((edge) => edge.id),
  };
}

/**
 * Optionally expand selected hierarchy parents to their descendant branches.
 * Always include external text boxes owned by the copied shapes.
 * Connections are copied only when both endpoints belong to the copied branch,
 * so the duplicate never remains attached to an object outside the selection.
 */
export function selectionWithHierarchyDescendants(
  nodes: Node[],
  edges: Edge[],
  selectedNodeIds: readonly string[],
  includeDescendants = true
): CanvasObjectSelection {
  const existingNodeIds = new Set(nodes.map((node) => node.id));
  const copiedNodeIds = new Set(
    selectedNodeIds.filter((nodeId) => existingNodeIds.has(nodeId))
  );
  if (!copiedNodeIds.size) return { nodes: [], edges: [] };

  const hierarchy = buildHierarchy(nodes, edges);
  for (const selectedNodeId of includeDescendants ? [...copiedNodeIds] : []) {
    for (const descendantId of getSubtree(selectedNodeId, hierarchy)) {
      copiedNodeIds.add(descendantId);
    }
  }
  for (const noteId of includeAttachedExternalNoteIds(nodes, [...copiedNodeIds])) {
    copiedNodeIds.add(noteId);
  }

  return {
    nodes: nodes.filter((node) => copiedNodeIds.has(node.id)),
    edges: edges.filter(
      (edge) => copiedNodeIds.has(edge.source) && copiedNodeIds.has(edge.target)
    ),
  };
}

export function createManojalamClipboardPayload(
  nodes: Node[],
  edges: Edge[],
  selectedNodeIds?: string[]
): ManojalamClipboardPayload {
  return {
    version: MANOJALAM_CLIPBOARD_VERSION,
    ...(selectedNodeIds ? { selectedNodeIds: [...selectedNodeIds] } : {}),
    nodes: structuredClone(nodes),
    edges: structuredClone(edges),
  };
}

/**
 * Clone a node's complete data for duplication while remapping its selected
 * hierarchy and owned annotations.
 */
export function prepareDuplicatedNodeData(
  data: Record<string, unknown>,
  originalId: string,
  idMap: ReadonlyMap<string, string>
): Record<string, unknown> {
  const next = structuredClone(data);
  // Matrix empty slots are generated from live row geometry and must be
  // recomputed for the duplicated hierarchy.
  delete next.matrixEmptySlots;

  const parentId = typeof next.parentId === "string" ? next.parentId : null;
  next.parentId = parentId && idMap.has(parentId) ? idMap.get(parentId)! : null;
  const childOrder = Array.isArray(next.childOrder) ? next.childOrder : [];
  const mappedChildOrder = childOrder
    .filter((childId): childId is string => typeof childId === "string" && idMap.has(childId))
    .map((childId) => idMap.get(childId)!);
  next.childOrder = mappedChildOrder;
  if (Array.isArray(next.layoutFoldBreakAfter)) {
    const mappedBreaks = next.layoutFoldBreakAfter
      .filter((childId): childId is string => typeof childId === "string" && idMap.has(childId))
      .map((childId) => idMap.get(childId)!);
    if (mappedBreaks.length) next.layoutFoldBreakAfter = mappedBreaks;
    else delete next.layoutFoldBreakAfter;
  }
  for (const field of [
    "matrixRootId",
    "matrixFrameFor",
    "rootId",
    "sunburstFor",
    "sunburstHiddenFor",
  ]) {
    const referencedId = next[field];
    if (typeof referencedId !== "string") continue;
    const duplicatedId = idMap.get(referencedId);
    if (duplicatedId) next[field] = duplicatedId;
    else if (referencedId !== "__board__") delete next[field];
  }
  const layoutVisualStyle = next.layoutVisualStyle;
  if (
    layoutVisualStyle
    && typeof layoutVisualStyle === "object"
    && !Array.isArray(layoutVisualStyle)
  ) {
    const visualStyle = layoutVisualStyle as Record<string, unknown>;
    const visualRootId = typeof visualStyle.rootId === "string" ? visualStyle.rootId : null;
    const duplicatedRootId = visualRootId ? idMap.get(visualRootId) : undefined;
    if (duplicatedRootId) {
      next.layoutVisualStyle = { ...visualStyle, rootId: duplicatedRootId };
    }
  }
  if (typeof next.imageNotesBatchId === "string") next.imageNotesBatchId = `${next.imageNotesBatchId}:copy:${idMap.values().next().value}`;
  if (typeof next.imageNotesFor === "string" && (typeof next.noteForNodeId !== "string" || !idMap.has(next.noteForNodeId))) {
    delete next.noteForNodeId;
    delete next.imageNotesFor;
  }
  if (typeof next.noteForNodeId === "string" && idMap.has(next.noteForNodeId)) {
    next.noteForNodeId = idMap.get(next.noteForNodeId)!;
  }
  if (originalId === parentId || mappedChildOrder.length === 0) delete next.layoutMode;

  return next;
}

export function hasNodeContent(data: Record<string, unknown>): boolean {
  if (data.fieldTemplates && additionalTemplateText(data)) return true;
  return !!(data.ink as { strokes?: unknown[] } | undefined)?.strokes?.length || NODE_CONTENT_FIELDS.some((field) =>
    typeof data[field] === "string" && data[field].length > 0
  ) || NODE_CONTENT_COLLECTIONS.some((field) =>
    Array.isArray(data[field]) && data[field].length > 0
  );
}

/** Clear authored content while retaining every style, geometry, and hierarchy field. */
export function clearNodeContent(data: Record<string, unknown>): Record<string, unknown> {
  const next = structuredClone(data);
  if (next.ink && typeof next.ink === "object") next.ink = { ...next.ink, strokes: [] };
  for (const field of NODE_CONTENT_FIELDS) {
    if (field in next) next[field] = "";
  }
  for (const field of NODE_CONTENT_COLLECTIONS) {
    if (Array.isArray(next[field])) next[field] = [];
  }
  if (next.fieldTemplates) {
    next.fieldTemplates = Object.fromEntries(Object.entries(readFieldTemplates(data)).map(([name, card]) =>
      [name, { ...card, sections: clearTemplateValues(card.sections) }]));
  }
  if (data.table) {
    const table = normalizeTable(data.table);
    const empty = tableTemplateDesign(table);
    next.table = empty;
    next.text = tablePlainText(empty);
  }
  return next;
}

/** Clear content from every selected content-bearing node in one immutable update. */
export function clearSelectedNodeContents(
  nodes: readonly Node[],
  selectedNodeIds: ReadonlySet<string>
): ClearNodeContentsResult {
  const clearedNodeIds: string[] = [];
  const nextNodes = nodes.map((node) => {
    if (!selectedNodeIds.has(node.id)) return node;
    const data = (node.data ?? {}) as Record<string, unknown>;
    if (!hasNodeContent(data)) return node;
    clearedNodeIds.push(node.id);
    return { ...node, data: clearNodeContent(data) };
  });
  return { nodes: nextNodes, clearedNodeIds };
}

/** Trim authored text boundaries while preserving inline rich-text formatting. */
export function trimNodeContent(
  data: Record<string, unknown>
): Record<string, unknown> {
  let next = data;
  const setField = (field: string, value: unknown) => {
    if (next === data) next = structuredClone(data);
    next[field] = value;
  };

  for (const field of NODE_CONTENT_FIELDS) {
    const value = data[field];
    if (typeof value !== "string") continue;
      const trimmed = field === "richText" || field === "templateExtraRichText"
      ? trimRichTextContent(value)
      : trimTextContentLines(value);
    if (trimmed !== value) setField(field, trimmed);
  }
  for (const field of NODE_CONTENT_COLLECTIONS) {
    const value = data[field];
    if (!Array.isArray(value)) continue;
    const trimmed = value.map((item) =>
      typeof item === "string" ? trimTextContentLines(item) : item
    );
    if (trimmed.some((item, index) => item !== value[index])) {
      setField(field, trimmed);
    }
  }
  return next;
}

/** Trim text inside every selected object in one immutable update. */
export function trimSelectedNodeContents(
  nodes: readonly Node[],
  selectedNodeIds: ReadonlySet<string>
): TrimNodeContentsResult {
  const trimmedNodeIds: string[] = [];
  const nextNodes = nodes.map((node) => {
    if (!selectedNodeIds.has(node.id)) return node;
    const data = (node.data ?? {}) as Record<string, unknown>;
    const trimmedData = trimNodeContent(data);
    if (trimmedData === data) return node;
    trimmedNodeIds.push(node.id);
    return { ...node, data: trimmedData };
  });
  return { nodes: nextNodes, trimmedNodeIds };
}

export function serializeManojalamClipboard(payload: ManojalamClipboardPayload): string {
  return JSON.stringify(payload);
}

export function parseManojalamClipboard(value: string): ManojalamClipboardPayload | null {
  if (!value.trim()) return null;
  try {
    const parsed = JSON.parse(value) as Partial<ManojalamClipboardPayload>;
    if (
      parsed.version !== MANOJALAM_CLIPBOARD_VERSION
      || !Array.isArray(parsed.nodes)
      || !Array.isArray(parsed.edges)
      || (parsed.selectedNodeIds !== undefined && (!Array.isArray(parsed.selectedNodeIds) || parsed.selectedNodeIds.some((id) => typeof id !== "string")))
      || parsed.nodes.some((node) => !node || typeof node.id !== "string" || !node.position)
      || parsed.edges.some((edge) => !edge || typeof edge.id !== "string")
    ) return null;
    return parsed as ManojalamClipboardPayload;
  } catch {
    return null;
  }
}

/** Choose the original objects without silently copying their descendants. */
export function clipboardSelection(
  source: Pick<ManojalamClipboardPayload, "nodes" | "edges" | "selectedNodeIds">,
  includeDescendants = true
): CanvasObjectSelection {
  if (includeDescendants) return { nodes: source.nodes, edges: source.edges };
  const hierarchy = buildHierarchy(source.nodes, source.edges);
  const ids = source.selectedNodeIds ?? source.nodes.filter((node) => !hierarchy.get(node.id)?.parentId).map((node) => node.id);
  return selectionWithHierarchyDescendants(source.nodes, source.edges, ids, false);
}

/** A single editable hierarchy object is the default paste destination. */
export function objectPasteParent(nodes: readonly Node[], selectedNodeIds: readonly string[]): Node | undefined {
  if (selectedNodeIds.length !== 1) return undefined;
  return nodes.find((node) => node.id === selectedNodeIds[0]
    && !node.hidden && !node.data.locked && !node.data.externalNote
    && !["frame", "sunburst", "relationshipDiagram", "junction"].includes(node.type ?? ""));
}
