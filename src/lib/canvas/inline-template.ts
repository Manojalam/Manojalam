import type { BoardCardTemplate, CardFieldValues, CardSection, CardTemplateField } from "../types";
import { expandedCardRows, repeatCardSectionRow, syncCardSectionLinks, templateInputFields } from "./card-templates";

export function inlineRows(template: BoardCardTemplate, sections: CardSection[]) {
  const destinations = new Set(template.fieldLinks?.filter(link => link.mode === "live").map(link => link.to));
  let number = 0;
  return sections.flatMap(section => expandedCardRows(template, section.values, section.rowRepeats, section.deletedRowIds).map(entry => {
    const fields = templateInputFields(entry.row.fields);
    return {
      ...entry, fields, sectionId: section.id, number: ++number,
      key: JSON.stringify([section.id, entry.row.id, entry.repeatId]),
      inputs: fields.filter(field => field.kind !== "constant" && !destinations.has(field.id)),
    };
  }));
}

export type InlineRow = ReturnType<typeof inlineRows>[number];
export type RowFocus = { key: string; fieldId?: string };

export function rowFocus(row: InlineRow, field?: CardTemplateField): RowFocus {
  return { key: row.key, fieldId: field?.id ?? row.inputs[0]?.id };
}

export function entryFocus(rows: InlineRow[], instance?: string): RowFocus {
  if (instance) {
    try {
      const [section, repeat, field] = JSON.parse(instance);
      const row = rows.find(item => item.sectionId === section && item.repeatId === repeat && item.fields.some(f => f.id === field));
      if (row) return rowFocus(row, row.inputs.find(f => f.id === field));
    } catch { /* A legacy text run has no field identity. */ }
  }
  const first = rows.find(row => row.inputs.length) ?? rows[0];
  return first ? rowFocus(first) : { key: "" };
}

export function moveField(rows: InlineRow[], current: InlineRow, fieldId: string, move: "next" | "back" | "up" | "down" | "nextDefined"): RowFocus | "repeat" | undefined {
  const index = rows.indexOf(current);
  const field = current.inputs.findIndex(input => input.id === fieldId);
  if (move === "next") {
    return current.inputs[field + 1] ? rowFocus(current, current.inputs[field + 1]) : "repeat";
  }
  if (move === "back" && field > 0) return rowFocus(current, current.inputs[field - 1]);
  const backward = move === "back" || move === "up";
  for (let i = index + (backward ? -1 : 1); rows[i]; i += backward ? -1 : 1) {
    const target = rows[i];
    if (!target.inputs.length) continue;
    if (move === "nextDefined" && (target.repeatId || (target.sectionId === current.sectionId && target.rowNumber <= current.rowNumber))) continue;
    if (move === "back") return rowFocus(target, target.inputs.at(-1));
    return rowFocus(target, move === "nextDefined" ? undefined : target.inputs.find(input => input.id === fieldId));
  }
}

export function changeField(section: CardSection, row: InlineRow, id: string, value: CardFieldValues[string]) {
  if (!row.repeatId) return { ...section, values: { ...section.values, [id]: value } };
  return { ...section, rowRepeats: section.rowRepeats?.map(copy => copy.id === row.repeatId
    ? { ...copy, values: { ...copy.values, [id]: value } } : copy) };
}

export function copyInlineRow(template: BoardCardTemplate, section: CardSection, row: InlineRow, id: string, copyValues = true) {
  return syncCardSectionLinks(template, repeatCardSectionRow(template, section, row.row.id, row.repeatId, "after", id, copyValues));
}

export function removeInlineRow(section: CardSection, row: InlineRow): CardSection {
  if (row.repeatId) return { ...section, rowRepeats: section.rowRepeats?.filter(copy => copy.id !== row.repeatId) };
  return { ...section, deletedRowIds: [...(section.deletedRowIds ?? []), row.row.id] };
}
