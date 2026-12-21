import type { CardFieldValues, CardTemplateField } from "../types";
import { emptySutraStructure } from "./append-sutra-field";

/** The original answer keeps its historic key. Extra answers need both a group
 * and a leaf identity, independent of the row repeat that contains them. */
export function valueKey(fieldId: string, groupId = "", occurrenceId = "") {
  return groupId || occurrenceId ? "@occ:" + JSON.stringify([fieldId, groupId, occurrenceId]) : fieldId;
}

export function decodeValueKey(key: string) {
  if (key.startsWith("@occ:")) {
    try {
      const parts: unknown = JSON.parse(key.slice(5));
      if (Array.isArray(parts) && parts.length === 3 && parts.every(part => typeof part === "string")) {
        return { fieldId: parts[0] as string, groupId: parts[1] as string, occurrenceId: parts[2] as string };
      }
    } catch { /* A pre-existing field ID may contain arbitrary characters. */ }
  }
  return { fieldId: key, groupId: "", occurrenceId: "" };
}

/** Object key order is not durable across JSON database round trips. */
export function occurrenceIds(values: CardFieldValues, fieldId: string, groupId = ""): string[] {
  const entry = values[valueKey(fieldId, groupId)];
  if (!Array.isArray(entry?.occurrenceIds)) return [""];
  const ids = [...new Set(entry.occurrenceIds.filter(id => typeof id === "string" && !!id))];
  const index = entry.primaryGroupIndex ?? 0;
  ids.splice(Number.isSafeInteger(index) && index > 0 && index <= ids.length ? index : 0, 0, "");
  return ids;
}

export function valueKeys(values: CardFieldValues, fieldId: string, parentId?: string): string[] {
  const groups = parentId ? occurrenceIds(values, parentId) : [""];
  return groups.flatMap(group => occurrenceIds(values, fieldId, group).map(id => valueKey(fieldId, group, id)));
}

export function rowRepeatMode(field: CardTemplateField) {
  return field.rowRepeatMode ?? (field.copyOnRepeat === false ? "fresh" : "copy");
}

export function canRepeatField(field: CardTemplateField, count: number) {
  return field.kind !== "constant" && field.repeatable !== false && (field.maxOccurrences === undefined || count < field.maxOccurrences);
}

/** The empty ID identifies the original, even when new groups precede it. */
function setOrder(out: CardFieldValues, key: string, order: string[]) {
  if (order.length <= 1 && !out[key]?.occurrenceIds) return;
  const next = { ...(out[key] ?? { text: "" }) };
  const primary = order.indexOf("");
  if (primary > 0) next.primaryGroupIndex = primary;
  else delete next.primaryGroupIndex;
  if (order.length > 1) next.occurrenceIds = order.filter(Boolean);
  else delete next.occurrenceIds;
  out[key] = next;
}

type Mode = "copy" | "structure" | "fresh";

function copyLeaf(source: CardFieldValues, out: CardFieldValues, field: CardTemplateField, from: string, to: string, mode: Mode) {
  if (mode === "fresh" || field.kind === "constant") return;
  for (const id of occurrenceIds(source, field.id, from)) {
    const input = source[valueKey(field.id, from, id)];
    if (!input) continue;
    const target = valueKey(field.id, to, id);
    if (mode === "copy") out[target] = structuredClone(input);
    else if (field.kind === "sutra") out[target] = emptySutraStructure(input);
    else if (!id && input.occurrenceIds?.length) setOrder(out, target, ["", ...input.occurrenceIds]);
  }
}

/** The group decides which sets survive. Its children can further restrict
 * what gets carried forward, including clearing just one repeated part. */
export function repeatRowValues(fields: CardTemplateField[], source: CardFieldValues) {
  const values: CardFieldValues = {};
  for (const field of fields) {
    const mode = rowRepeatMode(field);
    if (mode === "fresh") continue;
    if (field.kind !== "multipart") {
      copyLeaf(source, values, field, "", "", mode);
      continue;
    }
    const groups = occurrenceIds(source, field.id);
    setOrder(values, field.id, groups);
    for (const group of groups) for (const part of field.parts ?? []) {
      const partMode = rowRepeatMode(part);
      copyLeaf(source, values, part, group, group, mode === "structure" && partMode === "copy" ? "structure" : partMode);
    }
  }
  return values;
}

export interface OccurrenceTarget {
  /** Base definition, never the generated storage key. */
  field: CardTemplateField;
  groupId: string;
  occurrenceId: string;
}

export function targetCount(values: CardFieldValues, target: OccurrenceTarget) {
  return occurrenceIds(values, target.field.id, target.groupId).length;
}

/** Copy from the selected group on either side, even when inserting before the original. */
export function insertOccurrence(values: CardFieldValues, target: OccurrenceTarget, newId: string, groupSide: "before" | "after" = "after") {
  const { field, groupId, occurrenceId } = target;
  const order = occurrenceIds(values, field.id, groupId);
  const index = order.indexOf(occurrenceId);
  if (index < 0 || !newId || order.includes(newId) || !canRepeatField(field, order.length)) return values;
  const out = { ...values };
  if (field.kind === "multipart") {
    for (const part of field.parts ?? []) {
      copyLeaf(values, out, part, occurrenceId, newId, field.copyOnFieldRepeat ? "copy" : "structure");
    }
  } else if (field.copyOnFieldRepeat) {
    const source = values[valueKey(field.id, groupId, occurrenceId)];
    if (source) {
      const copy = structuredClone(source);
      delete copy.occurrenceIds;
      delete copy.pendingCopyFrom;
      out[valueKey(field.id, groupId, newId)] = copy;
    }
  }
  order.splice(field.kind === "multipart" && groupSide === "before" ? index : index + 1, 0, newId);
  setOrder(out, valueKey(field.id, groupId), order);
  return out;
}

export function removeOccurrence(values: CardFieldValues, target: OccurrenceTarget) {
  const { field, groupId, occurrenceId } = target;
  const order = occurrenceIds(values, field.id, groupId);
  const index = order.indexOf(occurrenceId);
  if (order.length === 1 || index < 0) return values;
  const out = { ...values };
  // Only removing the original promotes a neighbour to its linked identity.
  const removed = occurrenceId || (order[index + 1] ?? order[index - 1]);
  if (field.kind === "multipart") {
    for (const part of field.parts ?? []) {
      for (const id of occurrenceIds(values, part.id, removed)) delete out[valueKey(part.id, removed, id)];
      if (!occurrenceId) {
        for (const id of occurrenceIds(values, part.id)) delete out[valueKey(part.id, "", id)];
        copyLeaf(values, out, part, removed, "", "copy");
      }
    }
  } else {
    const key = valueKey(field.id, groupId, removed);
    if (!occurrenceId) out[valueKey(field.id, groupId)] = { ...(values[key] ?? { text: "" }) };
    delete out[key];
  }
  setOrder(out, valueKey(field.id, groupId), order.filter(id => id !== removed));
  return out;
}
