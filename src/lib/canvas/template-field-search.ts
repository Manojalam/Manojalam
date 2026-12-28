import type { Node } from "@xyflow/react";
import { countSearchMatches, type SearchOptions } from "./board-search";
import type { BoardCardTemplate, CardSection } from "../types";
import { objectTemplateFields, readFieldTemplates } from "./apply-content-template";
import { cardSections, cardTemplateNodeData, normalizeCardTemplates, syncCardSectionLinks, templateInputFields } from "./card-templates";
import type { SearchField, SearchFieldFilter } from "./search-highlight";
import { replaceSearchText, tableSearchOrder } from "./search-replace";
import { getCellTemplate, readTable, tablePlainText, updateCellSections, type TableAddress } from "./table";
import { templateValueText } from "./template-value-html";
import { decodeValueKey } from "./field-occurrences";
import { inlineRows } from "./inline-template";

/** Traverse the same cell order for Find, Replace and Replace all. Never mutate a shared table view. */
function visitTemplates(node: Node, definitions: BoardCardTemplate[], cells: readonly TableAddress[] | undefined,
  visit: (template: BoardCardTemplate, sections: CardSection[]) => CardSection[] | undefined) {
  const data = node.data;
  const patch: Record<string, unknown> = {};
  if (!cells && data.cardTemplateId && !data.freeCardLayout) {
    const template = definitions.find(item => item.id === data.cardTemplateId) ?? normalizeCardTemplates([data.cardTemplateSnapshot])[0];
    if (template) {
      const next = visit(template, cardSections(data));
      if (next) Object.assign(patch, cardTemplateNodeData(template, {}, [], next));
    }
  }
  if (data.table) {
    const table = readTable(data.table);
    let next = table;
    for (const { rowId, columnId } of tableSearchOrder(table, cells)) {
      const item = getCellTemplate(table, columnId, rowId);
      if (!item) continue;
      const sections = visit(item.template, item.sections);
      if (sections) next = updateCellSections(next, columnId, rowId, sections);
    }
    if (next !== table) Object.assign(patch, { table: next, text: tablePlainText(next) });
  }
  if (!cells && data.fieldTemplates) {
    const fields = readFieldTemplates(data);
    let next = fields;
    for (const name of objectTemplateFields(node)) {
      const item = fields[name];
      if (!item) continue;
      const sections = visit(item.template, item.sections);
      if (sections) next = { ...next, [name]: { ...item, sections } };
    }
    if (next !== fields) patch.fieldTemplates = next;
  }
  return patch;
}

/** Use IDs for matching, names only for display. Mirrored fields are changed through their source. */
export function templateSearchOptions(nodes: Node[], definitions: BoardCardTemplate[], cells?: readonly TableAddress[]) {
  const applied = new Map<string, BoardCardTemplate>();
  for (const node of nodes) visitTemplates(node, definitions, cells, template => {
    applied.set(template.id, template);
    return undefined;
  });
  return Array.from(applied.values()).flatMap(template => {
    const mirrors = new Set(template.fieldLinks?.filter(link => link.mode === "live").map(link => link.to));
    return template.rows.flatMap((row, index) => templateInputFields(row.fields)
      .filter(field => field.kind !== "constant" && !mirrors.has(field.id))
      .map((field, position) => ({
        templateId: template.id, fieldId: field.id,
        templateName: template.name, rowNumber: index + 1, label: field.label.trim() || "Field " + (position + 1),
      })));
  });
}

export type FieldOption = ReturnType<typeof templateSearchOptions>[number];
export type FieldSelection = { mode: "include" | "exclude"; fields: FieldOption[] };
export const fieldKey = (field: SearchField) => JSON.stringify([field.templateId, field.fieldId]);

/** Resolve both modes to a list of editable IDs. A missing choice after a scope
 * change must not turn a limited replacement into a search of all text. */
export function selectedTemplateFields(available: FieldOption[], selection?: FieldSelection): SearchField[] | undefined {
  if (!selection) return;
  const keys = new Set(selection.fields.map(fieldKey));
  if (!available.some(item => keys.has(fieldKey(item)))) return [];
  return available.filter(item => keys.has(fieldKey(item)) === (selection.mode === "include"))
    .map(({ templateId, fieldId }) => ({ templateId, fieldId }));
}

/** Count and edit in displayed order, independent of the order fields were checked. */
export function searchTemplateField(node: Node, definitions: BoardCardTemplate[], field: SearchFieldFilter, query: string, replacement?: string, occurrence?: number, cells?: readonly TableAddress[], options?: SearchOptions) {
  let count = 0;
  const fields = "fieldId" in field ? [field] : field;
  const patch = visitTemplates(node, definitions, cells, (template, sections) => {
    if (occurrence !== undefined && occurrence < 0) return;
    const ids = new Set(fields.filter(item => item.templateId === template.id).map(item => item.fieldId));
    if (!ids.size) return;
    const before = count;
    const result = replacement === undefined ? sections : structuredClone(sections);
    for (const section of result) {
      for (const row of inlineRows(template, [section])) {
        for (const { id: key } of row.inputs) {
          if (occurrence !== undefined && occurrence < 0) break;
          if (!ids.has(decodeValueKey(key).fieldId)) continue;
          const value = row.values[key];
          if (!value?.text) continue;
          if (replacement === undefined) {
            count += countSearchMatches(value.text, query, options);
            continue;
          }
          const edit = replaceSearchText(value.richText ?? value.text, query, replacement, occurrence, value.richText !== undefined, options);
          if (occurrence !== undefined) occurrence -= edit.total;
          if (!edit.count) continue;
          count += edit.count;
          const values = row.repeatId ? section.rowRepeats!.find(copy => copy.id === row.repeatId)!.values : section.values;
          values[key] = { ...value, pendingCopyFrom: undefined, ...(value.richText !== undefined
            ? { text: templateValueText(edit.value), richText: edit.value } : { text: edit.value }) };
        }
      }
    }
    if (replacement !== undefined && count > before) return result.map(section => syncCardSectionLinks(template, section, "preserve"));
  });
  return { patch, count };
}
