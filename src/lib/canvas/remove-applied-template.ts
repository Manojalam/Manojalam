import type { Node } from "@xyflow/react";
import { detachCardTemplateData } from "./card-templates";
import { normalizeTable, removeCellTemplate, tablePlainText, type TableAddress } from "./table";

/** Remove an applied template, preserving the container and the saved definition. */
export function removeAppliedTemplateData(data: Record<string, unknown>, cell?: TableAddress): Record<string, unknown> {
  if (cell) {
    const current = normalizeTable(data.table);
    const table = removeCellTemplate(current, cell.columnId, cell.rowId);
    return table === current ? data : { ...data, table, text: tablePlainText(table) };
  }
  if (!data.cardTemplateId && !data.cardTemplateSnapshot) return data;
  const next = detachCardTemplateData(data);
  delete next.freeCardLayout;
  return { ...next, text: "", richText: "" };
}

export type CellTarget = TableAddress & { nodeId: string };

/** A missing range means all applied templates in the selected objects, including tables. */
export function removeSelectedTemplates(
  nodes: Node[], ids: string[], layers: { id: string; locked: boolean }[], cells?: CellTarget[],
) {
  const selected = new Set(ids);
  const locked = new Set(layers.filter(layer => layer.locked).map(layer => layer.id));
  const range = cells && new Set(cells.map(cell => JSON.stringify([cell.nodeId, cell.rowId, cell.columnId])));
  let count = 0;
  const next = nodes.map(node => {
    if (!selected.has(node.id) || node.data.locked || locked.has(String(node.data.layerId))) return node;
    if (node.type !== "table") {
      if (range) return node;
      const data = removeAppliedTemplateData(node.data);
      if (data === node.data) return node;
      count++;
      return { ...node, data };
    }

    // normalizeTable returns a fresh grid. Clear it in one pass even for large selections.
    const table = normalizeTable(node.data.table);
    const before = count;
    for (const row of table.rows) {
      if (!row.templates) continue;
      for (const [index, column] of table.columns.entries()) {
        if (!row.templates[column.id]) continue;
        if (range && !range.has(JSON.stringify([node.id, row.id, column.id]))) continue;
        delete row.templates[column.id];
        if (row.richCells) delete row.richCells[column.id];
        row.cells[index] = "";
        count++;
      }
    }
    if (before === count) return node;
    return { ...node, data: { ...node.data, table, text: tablePlainText(table) } };
  });
  return { nodes: count ? next : nodes, count };
}
