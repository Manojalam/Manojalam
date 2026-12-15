import type { Edge, Node } from "@xyflow/react";
import { normalizeTable, TABLE_HEADER, TABLE_LABEL, tableRowOrder, type TableTemplateContent } from "./table";
import { plainTextToRichText } from "./rich-text-paste";
import { cardTemplateNodeData } from "./card-templates";
import { tableTextTemplate } from "./table-text-format";

/** Expand table contents before layout. Keep the original ID as the branch root so
 * incoming links, external children, and selection continue to refer to it. */
export function expandTablesForMatrix(nodes: Node[], edges: Edge[], scope: Set<string>, id: () => string) {
  const result: Node[] = [];
  const addedEdges: Edge[] = [];
  for (const node of nodes) {
    if (node.type !== "table" || !scope.has(node.id)) { result.push(node); continue; }
    const table = normalizeTable(node.data.table);
    const columns = [...(table.showRowLabels ? [{ id: TABLE_LABEL, name: table.labelHeader ?? "", richText: table.labelHeaderRichText, width: table.labelWidth }] : []), ...table.columns];
    const style = Object.fromEntries(Object.entries(node.data).filter(([key]) =>
      !/^(table|matrix|layout|card|sample)/.test(key) && !["text", "label", "richText", "parentId", "childOrder", "shape", "userSize", "intrinsicContentSize"].includes(key)));
    const converted: Node[] = [];
    const add = (nodeId: string, parentId: string | null, text: string, richText: string | undefined, extra: Record<string, unknown> = {}) => {
      const cell: Node = { id: nodeId, type: "shape", position: { ...node.position },
        data: { ...style, shapeType: "rectangle", cornerRadiusPercent: 0, borderWidth: 0, borderLayers: [], text, richText: richText ?? plainTextToRichText(text),
          fillColor: node.data.fillColor ?? node.data.color ?? "transparent",
          parentId, childOrder: [], layoutAutoText: false, layoutAutoFill: false, layoutAutoBorder: false,
          borderColor: node.data.borderColor ?? "#94a3b8",
          matrixOrientation: "vertical", matrixChildFlow: "column", ...extra } };
      if (nodeId === node.id) {
        cell.selected = node.selected;
        cell.data.childOrder = Array.isArray(node.data.childOrder) ? [...node.data.childOrder] : [];
      } else {
        addedEdges.push({ id: id(), source: parentId!, target: nodeId, type: "default" });
        const parent = converted.find(item => item.id === parentId);
        if (parent) (parent.data.childOrder as string[]).push(nodeId);
      }
      converted.push(cell);
      return cell;
    };
    const parentId = typeof node.data.parentId === "string" ? node.data.parentId : null;
    const templateData = (card: TableTemplateContent | undefined, text: string, richText?: string) => {
      if (!card) return {};
      const template = tableTextTemplate(card.template, node.data.tableTextStyle);
      return {
        ...cardTemplateNodeData(template, {}, [], card.sections),
        ...(text || richText ? { templateExtraText: text, templateExtraRichText: richText ?? plainTextToRichText(text) } : {}),
      };
    };
    if (columns.length > 1) add(node.id, parentId, typeof node.data.label === "string" ? node.data.label : "", undefined,
      { matrixChildFlow: "row" });
    for (const column of columns) {
      const columnId = columns.length === 1 ? node.id : id();
      add(columnId, columns.length === 1 ? parentId : node.id, column.name, column.richText,
        { fontWeight: node.data.fontWeight ?? "bold", matrixColumnWidth: column.width,
          ...templateData(table.headerTemplates?.[column.id], column.name, column.richText) });
      for (const rowId of tableRowOrder(table).filter(value => value !== TABLE_HEADER)) {
        const row = table.rows.find(item => item.id === rowId)!;
        const index = table.columns.findIndex(item => item.id === column.id);
        const text = column.id === TABLE_LABEL ? row.label ?? "" : row.cells[index] ?? "";
        const richText = column.id === TABLE_LABEL ? row.labelRichText : row.richCells?.[column.id];
        add(id(), columnId, text, richText, {
          textAlign: row.cellAlign?.[column.id] ?? table.columns[index]?.textAlign ?? node.data.textAlign,
          textVerticalAlign: table.cellVerticalAlign?.[rowId]?.[column.id] ?? node.data.textVerticalAlign,
          ...templateData(row.templates?.[column.id], text, richText),
        });
      }
    }
    result.push(...converted);
  }
  return { nodes: result, edges: [...edges, ...addedEdges] };
}
