import type { Node } from "@xyflow/react";
import type { BoardCardTemplate, RadialChartData, SampleCardTemplate } from "../types";
import { radialTemplateFields } from "./radial-template";
import { plainTextToRichText } from "./rich-text-paste";
import { cardSections, cardTemplateNodeData } from "./card-templates";
import { readFieldTemplates } from "./field-templates";
export { readFieldTemplates } from "./field-templates";
import { sampleCardData, sampleTemplateCopyData } from "./sample-templates";
import { TABLE_HEADER, TABLE_LABEL, applyCellTemplate, normalizeTable, tableMinimumWidth, tablePlainText, type CanvasTable, type TableTemplateContent } from "./table";

/** The first field is the default when the object is selected by its frame. */
export function objectTemplateFields(node: Node): string[] {
  switch (node.type) {
    case "shape": {
      const chart = node.data.radialChart as RadialChartData | undefined;
      return chart?.enabled && !node.data.matrixCell ? [...radialTemplateFields(chart).keys()] : [];
    }
    case "frame": return typeof node.data.matrixFrameFor === "string" ? [] : ["title"];
    case "grammar": return ["rule", "topic", "exceptions"];
    case "sanskrit": return [
      ...(node.data.displayMode === "iast" ? [] : ["devanagari"]),
      ...(node.data.displayMode === "devanagari" ? [] : ["iast"]),
      "title", "source", "translation", "grammarNotes",
    ];
    case "shloka": {
      const study = node.data.studySection;
      const parts = ["padaccheda", "anvaya", "padartha", "translation", "grammar", "chandas", "notes", "memorizationNotes"];
      const field = study === "memorization" ? "memorizationNotes" : study;
      if (typeof field === "string" && parts.includes(field)) return [field, "title"];
      return ["devanagari", "iast", "title", "sourceText", ...(study ? [] : parts)];
    }
    default: return [];
  }
}

export function supportsContentTemplate(node: Node, kind: "card" | "sample" = "card"): boolean {
  if (!node.data.matrixCell && (node.data.radialChart as RadialChartData | undefined)?.enabled) return kind === "card" && !!objectTemplateFields(node).length;
  return ["table", "shape", "text", "sticky", "mindmap"].includes(node.type ?? "") || (kind === "card" && objectTemplateFields(node).length > 0);
}

/** Normalize and render the table once for a range, even when it spans all rows. */
export function applyTableContentTemplate(node: Node, template: BoardCardTemplate, cells: { columnId?: string; rowId?: string }[]) {
  if (node.type !== "table" || node.data.locked || !cells.length) return { node, count: 0 };
  let table = normalizeTable(node.data.table);
  let count = 0;
  for (const { columnId, rowId } of cells) {
    const next = applyCellTemplate(table, template, columnId, rowId);
    if (next !== table) { table = next; count++; }
  }
  return { node: count ? { ...node, data: { ...node.data, sampleDesignId: undefined, table, text: tablePlainText(table) } } : node, count };
}

/** Preserve cell coordinates, IDs, extra rows/columns, and nonempty answers. */
export function mergeTableTemplate(current: CanvasTable, design: CanvasTable): CanvasTable {
  current = normalizeTable(current);
  design = normalizeTable(design);
  const columns = Array.from({ length: Math.max(current.columns.length, design.columns.length) }, (_, i) => ({
    ...(design.columns[i] ?? current.columns[i]),
    id: current.columns[i]?.id ?? design.columns[i].id,
    name: design.columns[i]?.name ?? current.columns[i].name,
  }));
  const mergeTemplates = (existing?: Record<string, TableTemplateContent>, saved?: Record<string, TableTemplateContent>) => {
    const result: Record<string, TableTemplateContent> = {};
    const label = existing?.[TABLE_LABEL] ?? saved?.[TABLE_LABEL];
    if (label) result[TABLE_LABEL] = label;
    columns.forEach((column, j) => {
      const content = existing?.[current.columns[j]?.id] ?? saved?.[design.columns[j]?.id];
      if (content) result[column.id] = content;
    });
    return result;
  };
  const rows = Array.from({ length: Math.max(current.rows.length, design.rows.length) }, (_, i) => ({
    id: current.rows[i]?.id ?? design.rows[i].id,
    label: design.rows[i]?.label || current.rows[i]?.label,
    header: design.rows[i]?.header ?? current.rows[i]?.header,
    aboveHeader: design.rows[i]?.aboveHeader ?? current.rows[i]?.aboveHeader,
    templates: mergeTemplates(current.rows[i]?.templates, design.rows[i]?.templates),
    cells: columns.map((_, j) => current.rows[i]?.cells[j] || design.rows[i]?.cells[j] || ""),
  }));
  const source = design.merges?.length ? design : current;
  const merges = source.merges?.map(merge => ({
    rowIds: merge.rowIds.map(id => id === TABLE_HEADER ? id : rows[source.rows.findIndex(row => row.id === id)]?.id).filter((id): id is string => !!id),
    columnIds: merge.columnIds.map(id => id === TABLE_LABEL ? id : columns[source.columns.findIndex(column => column.id === id)]?.id).filter((id): id is string => !!id),
  }));
  return normalizeTable({ columns, rows, merges, headerTemplates: mergeTemplates(current.headerTemplates, design.headerTemplates), labelHeader: design.labelHeader ?? current.labelHeader, showRowLabels: design.showRowLabels || current.showRowLabels });
}

export function applyContentTemplate(node: Node, template: BoardCardTemplate | SampleCardTemplate, kind: "card" | "sample", columnId?: string, rowId?: string, field?: string): Node {
  const card = kind === "card" ? template as BoardCardTemplate : undefined;
  const sample = kind === "sample" ? template as SampleCardTemplate : undefined;
  if (node.data.locked || !supportsContentTemplate(node, kind)) return node;
  // A table design belongs to a table, not a rich-text shape.
  if (sample?.table && node.type !== "table") return node;
  if (node.type === "table") {
    if (card) return applyTableContentTemplate(node, card, [{ columnId, rowId }]).node;
    if (!sample?.table) return node;
    const current = normalizeTable(node.data.table);
    const table = mergeTableTemplate(current, sample.table);
    return { ...node, style: { ...node.style, width: Math.max(Number(node.style?.width) || node.width || 0, tableMinimumWidth(table, Number(node.data.fontSize))) }, data: { ...node.data, ...template.style, sampleDesignId: undefined, table, text: tablePlainText(table) } };
  }
  const fields = objectTemplateFields(node);
  if (card && fields.length) {
    const target = field ?? fields[0];
    if (!fields.includes(target)) return node;
    const templates = readFieldTemplates(node.data);
    if (templates[target]?.template.id === card.id) return node;
    const content: TableTemplateContent = { template: structuredClone(card), sections: cardSections({ cardSections: templates[target]?.sections }), independent: true };
    return { ...node, data: { ...node.data, fieldTemplates: { ...templates, [target]: content } } };
  }
  if (card ? node.data.cardTemplateId === template.id && !node.data.freeCardLayout : node.data.sampleTemplateId === template.id) return node;
  const oldRichText = typeof node.data.richText === "string" ? node.data.richText : "";
  const hasContent = !!String(node.data.text ?? "").trim() || !!oldRichText.replace(/<[^>]+>/g, "").trim() || /<(img|video|audio|iframe)\b/i.test(oldRichText);
  const patch = card ? cardTemplateNodeData(card) : sample!.labels.length
    ? sampleCardData(sample!, [{ id: "first", values: {} }]) : sampleTemplateCopyData(sample!);
  // Keep authored content editable alongside a structured template. A sample
  // design still uses the original free layout with its existing text.
  const kept = hasContent ? oldRichText || plainTextToRichText(String(node.data.text ?? "")) : "";
  const extraRich = [kept, node.data.templateExtraRichText].filter(Boolean).join("");
  const extraText = [hasContent && node.data.text, node.data.templateExtraText].filter(Boolean).join("\n");
  return { ...node, data: { ...node.data, cardTemplateId: undefined, cardTemplateSnapshot: undefined, cardSections: undefined, cardExtraRows: undefined, cardFieldValues: undefined, sampleTemplateId: undefined, sampleTemplateSnapshot: undefined, sampleEntries: undefined, sampleDesignId: undefined, ...patch,
    templateExtraRichText: card && extraRich ? extraRich : undefined,
    templateExtraText: card && extraText ? extraText : undefined,
    ...(!card && extraRich ? { text: extraText, richText: extraRich, freeCardLayout: true } : { freeCardLayout: false }),
  } };
}
