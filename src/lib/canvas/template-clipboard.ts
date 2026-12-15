import type { Node } from "@xyflow/react";
import type { BoardCardTemplate, CardSection } from "../types";
import { cardSections, cardTemplateNodeData, normalizeCardTemplates } from "./card-templates";
import { applyCellTemplate, clearTableCells, getCellTemplate, hasTableCell, normalizeTable, tablePlainText, updateCellSections, type TableAddress } from "./table";
import { objectTemplateFields, readFieldTemplates, supportsContentTemplate } from "./apply-content-template";

export const TEMPLATE_CLIPBOARD_MIME = "application/x-manojalam-template-values";
export interface TemplateClipboard { template: BoardCardTemplate; sections: CardSection[] }
export function copyTemplateContent(node: Node, templates: BoardCardTemplate[], cell?: TableAddress, field?: string): TemplateClipboard | undefined {
  if (node.type === "table") {
    if (!cell) return;
    const content = getCellTemplate(normalizeTable(node.data.table), cell.columnId, cell.rowId);
    return content ? structuredClone({ template: content.template, sections: content.sections }) : undefined;
  }
  const target = field ?? objectTemplateFields(node)[0];
  if (target) {
    const content = readFieldTemplates(node.data)[target];
    return content ? structuredClone({ template: content.template, sections: content.sections }) : undefined;
  }
  const template = templates.find(item => item.id === node.data.cardTemplateId) ?? normalizeCardTemplates([node.data.cardTemplateSnapshot])[0];
  if (!template || !node.data.cardTemplateId || node.data.freeCardLayout) return;
  return structuredClone({ template, sections: cardSections(node.data) });
}
export function parseTemplateClipboard(value: string): TemplateClipboard | undefined {
  try {
    const parsed = JSON.parse(value);
    const template = normalizeCardTemplates([parsed.template])[0];
    if (!template || !Array.isArray(parsed.sections) || !parsed.sections.length) return;
    return { template, sections: cardSections({ cardSections: parsed.sections }) };
  } catch { return; }
}
export function pasteTemplateContent(node: Node, content: TemplateClipboard, cell?: TableAddress, field?: string): Node {
  if (node.data.locked || !supportsContentTemplate(node)) return node;
  const { template, sections } = structuredClone(content);
  if (node.type === "table") {
    const source = normalizeTable(node.data.table);
    if (!cell || !hasTableCell(source, cell.columnId, cell.rowId)) return node;
    const cleared = clearTableCells(source, { rowIds: [cell.rowId], columnIds: [cell.columnId] });
    const applied = applyCellTemplate(cleared, template, cell.columnId, cell.rowId);
    const table = updateCellSections(applied, cell.columnId, cell.rowId, sections);
    return { ...node, data: { ...node.data, table, text: tablePlainText(table) } };
  }
  const fields = objectTemplateFields(node);
  if (fields.length) {
    const target = field ?? fields[0];
    if (!fields.includes(target)) return node;
    return { ...node, data: { ...node.data, fieldTemplates: { ...readFieldTemplates(node.data), [target]: { template, sections, independent: true } } } };
  }
  return { ...node, data: { ...node.data, ...cardTemplateNodeData(template, undefined, undefined, sections), freeCardLayout: false } };
}
