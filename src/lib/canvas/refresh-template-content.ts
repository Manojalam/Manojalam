import type { Edge, Node } from "@xyflow/react";
import type { BoardCardTemplate, BoardSettings } from "../types";
import { readFieldTemplates } from "./apply-content-template";
import { cardSections, cardTemplateNodeData, syncCardSectionLinks } from "./card-templates";
import { flexibleCardContent } from "./flexible-card";
import { readTable, tablePlainText, type TableTemplateContent } from "./table";

type Contents = Record<string, TableTemplateContent>;

export function refreshConnectorTemplate(edge: Edge, template: BoardCardTemplate): Edge {
  if (!edge.data?.fieldTemplates) return edge;
  const fields = readFieldTemplates(edge.data);
  const label = fields.label;
  if (label?.template.id !== template.id) return edge;
  const sections = label.sections.map(section => syncCardSectionLinks(template, section));
  return { ...edge, data: { ...edge.data, fieldTemplates: { ...fields, label: { ...label, template, sections } } } };
}

/** Count each applied instance, including headings, labels and multiple editable areas on a card. */
export function templateInstanceCount(node: Node, id: string) {
  const count = (items?: Contents) => Object.values(items ?? {}).filter(item => item.template.id === id).length;
  let total = node.data.cardTemplateId === id ? 1 : 0;
  if (node.data.fieldTemplates) total += count(readFieldTemplates(node.data));
  if (node.type === "table") {
    const table = readTable(node.data.table);
    total += count(table.headerTemplates);
    for (const row of table.rows) total += count(row.templates);
  }
  return total;
}

/** Update design snapshots and materialize linked answers before a subsequent unlink. */
export function refreshTemplateContent(node: Node, template: BoardCardTemplate, settings: Pick<BoardSettings, "cardTemplates" | "sampleTemplates">): Node {
  const refresh = (items?: Contents) => {
    if (!items) return items;
    let result = items;
    for (const [key, content] of Object.entries(items)) {
      if (content.template.id !== template.id) continue;
      if (result === items) result = { ...items };
      result[key] = { ...content, template: structuredClone(template), sections: content.sections.map(section => syncCardSectionLinks(template, section)) };
    }
    return result;
  };
  let data = node.data;
  if (node.type === "table") {
    const table = readTable(data.table);
    const headerTemplates = refresh(table.headerTemplates);
    const rows = table.rows.map(row => {
      const templates = refresh(row.templates);
      return templates === row.templates ? row : { ...row, templates };
    });
    if (headerTemplates !== table.headerTemplates || rows.some((row, i) => row !== table.rows[i])) {
      const updated = { ...table, headerTemplates, rows };
      data = { ...data, table: updated, text: tablePlainText(updated) };
    }
  }
  if (data.fieldTemplates) {
    const before = readFieldTemplates(data);
    const fieldTemplates = refresh(before);
    if (fieldTemplates !== before) data = { ...data, fieldTemplates };
  }
  if (data.cardTemplateId === template.id) {
    data = { ...data, ...cardTemplateNodeData(template, undefined, undefined, cardSections(data)),
      ...(data.freeCardLayout ? flexibleCardContent(data, settings) : {}) };
  } else if (typeof data.richText === "string" && data.richText.includes("data-field-label")) {
    data = { ...data, ...flexibleCardContent(data, settings) };
  }
  return data === node.data ? node : { ...node, data };
}
