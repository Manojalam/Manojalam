import type { CardFieldValues, CardTemplateField, CardTemplateRow } from "../types";
import { occurrenceIds, valueKey } from "./field-occurrences";
import { sutraDisplayValue } from "./append-sutra-field";
import { fieldSpacePrefix, needsFieldSpace } from "./template-field-spacing";

/** Parts inherit typography only. Their copy rules and punctuation are independent. */
export function templateInputFields(fields: CardTemplateField[]): CardTemplateField[] {
  return fields.flatMap(field => field.kind === "multipart" ? (field.parts ?? []).map(part => ({
    ...part,
    color: part.color || field.color, fontFamily: part.fontFamily || field.fontFamily, fontSize: part.fontSize ?? field.fontSize,
    bold: part.bold ?? field.bold, italic: part.italic ?? field.italic, underline: part.underline ?? field.underline,
    strike: part.strike ?? field.strike, superscript: part.superscript ?? field.superscript, subscript: part.subscript ?? field.subscript,
    highlightColor: part.highlightColor ?? field.highlightColor,
  })) : [field]);
}

export type FieldEntry = { field: CardTemplateField; value?: CardFieldValues[string] };

function filled(field: CardTemplateField, values: CardFieldValues, groupId: string, dependency?: string): boolean {
  if (field.kind === "constant") return false;
  if (field.kind === "multipart") return occurrenceIds(values, field.id).some(group =>
    field.parts?.some(part => filled(part, values, group, dependency === field.id ? undefined : dependency)));
  return (!dependency || field.id === dependency) && occurrenceIds(values, field.id, groupId)
    .some(id => !!values[valueKey(field.id, groupId, id)]?.text?.trim());
}

/** Give punctuation its own stable identity. It stays outside links and answers,
 * including when a legacy rich-text edit is reconciled with the template. */
function literal(field: CardTemplateField, key: string, role: "prefix" | "suffix" | "separator", text: string): FieldEntry {
  return {
    field: { ...field, kind: "constant", id: "@literal:" + JSON.stringify([key, role]) },
    value: { text },
  };
}

function entriesFor(field: CardTemplateField, scope: CardTemplateField[], values: CardFieldValues, groupId: string): FieldEntry[] {
  const base = valueKey(field.id, groupId);
  if (field.kind === "constant") {
    const visible = field.constantAlways || scope.some(part => filled(part, values, groupId, field.constantWhenFieldId));
    return [{ field: groupId ? { ...field, id: base } : field, value: visible ? { text: field.constantText ?? "" } : undefined }];
  }
  const parts = field.kind === "multipart" ? templateInputFields([field]) : undefined;
  const entries: FieldEntry[] = [];
  let populated = false;
  for (const id of occurrenceIds(values, field.id, groupId)) {
    const key = valueKey(field.id, groupId, id);
    const answer = values[key];
    const items = parts
      ? siblingEntries(parts, values, id)
      : [{ field: key === field.id ? field : { ...field, id: key },
          value: field.kind === "sutra" ? sutraDisplayValue(answer, field.separator) : answer }];
    // Keep unfilled inputs addressable while editing, without printing orphan commas.
    if (items.some(item => item.value?.text?.trim())) {
      const separator = field.separator ?? " ";
      if (populated && separator) entries.push(literal(field, key, "separator", separator));
      populated = true;
    }
    entries.push(...items);
  }
  if (populated || field.showWhenEmpty) {
    if (field.prefix) entries.unshift(literal(field, base, "prefix", field.prefix));
    if (field.suffix) entries.push(literal(field, base, "suffix", field.suffix));
  }
  return entries;
}

/** Space whole fields, never the individual tokens of a prefix, list or suffix.
 * Keep empty controls in tab order without creating gaps around them. */
function siblingEntries(fields: CardTemplateField[], values: CardFieldValues, groupId: string): FieldEntry[] {
  const entries: FieldEntry[] = [];
  let previous = "";
  for (const field of fields) {
    const items = entriesFor(field, fields, values, groupId);
    let last = "";
    for (const item of items) {
      const text = item.value?.text;
      if (text && !last && needsFieldSpace(previous, text)) {
        entries.push({
          field: { kind: "constant", id: fieldSpacePrefix + valueKey(field.id, groupId), label: "Space", color: "" },
          value: { text: " " },
        });
      }
      if (text) last = text;
      entries.push(item);
    }
    if (last) previous = field.spaceAfter === false ? "" : last;
  }
  return entries;
}

export function fieldEntries(row: CardTemplateRow, values: CardFieldValues) {
  return siblingEntries(row.fields, values, "");
}
