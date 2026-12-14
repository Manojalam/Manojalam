import { detachCardTemplateData } from "./card-templates";
import { readTable, removeCellTemplate, tablePlainText, type CanvasTable, type TableAddress } from "./table";

export type TemplateRemovalTarget = TableAddress | { entireTable: CanvasTable };

/** Count applied cells, including empty templates and cells inside merged ranges. */
export function templatedCellCount(table: CanvasTable): number {
  return table.rows.reduce((count, row) => count + Object.keys(row.templates ?? {}).length, 0);
}

/** Empty all template cells in one pass. Keep the ordinary cells in each row. */
function removeTableTemplates(table: CanvasTable): CanvasTable {
  let changed = false;
  const rows = table.rows.map(row => {
    const templates = row.templates;
    if (!templates) return row;
    const next = { ...row, cells: [...row.cells] };
    if (row.richCells) next.richCells = { ...row.richCells };
    table.columns.forEach((column, index) => {
      if (!Object.hasOwn(templates, column.id)) return;
      next.cells[index] = "";
      if (next.richCells) delete next.richCells[column.id];
      changed = true;
    });
    delete next.templates;
    return next;
  });
  return changed ? { ...table, rows } : table;
}

/** Remove an applied template, preserving the container and the saved definition. */
export function removeAppliedTemplateData(data: Record<string, unknown>, target?: TemplateRemovalTarget): Record<string, unknown> {
  if (target) {
    const current = readTable(data.table);
    // Only remove from the exact table snapshot that the user confirmed.
    if ("entireTable" in target && target.entireTable !== current) return data;
    const table = "entireTable" in target
      ? removeTableTemplates(current)
      : removeCellTemplate(current, target.columnId, target.rowId);
    return table === current ? data : { ...data, table, text: tablePlainText(table) };
  }
  if (!data.cardTemplateId && !data.cardTemplateSnapshot) return data;
  const next = detachCardTemplateData(data);
  delete next.freeCardLayout;
  return { ...next, text: "", richText: "" };
}
