import { detachCardTemplateData } from "./card-templates";
import { readTable, removeCellTemplate, tablePlainText, TABLE_LABEL, type CanvasTable, type TableAddress } from "./table";
import { readFieldTemplates } from "./apply-content-template";

export type TemplateRemovalTarget = TableAddress | { entireTable: CanvasTable } | { field: string };

/** Count applied cells, including empty templates and cells inside merged ranges. */
export function templatedCellCount(table: CanvasTable): number {
  return table.rows.reduce((count, row) => count + Object.keys(row.templates ?? {}).length, Object.keys(table.headerTemplates ?? {}).length);
}

/** Empty all template cells in one pass. Keep the ordinary cells in each row. */
function removeTableTemplates(table: CanvasTable): CanvasTable {
  if (!templatedCellCount(table)) return table;
  const nextTable = { ...table };
  if (table.headerTemplates) {
    nextTable.columns = table.columns.map(column => {
      if (!table.headerTemplates?.[column.id]) return column;
      const result = { ...column, name: "" };
      delete result.richText;
      return result;
    });
    if (table.headerTemplates[TABLE_LABEL]) {
      nextTable.labelHeader = "";
      delete nextTable.labelHeaderRichText;
    }
    delete nextTable.headerTemplates;
  }
  const rows = table.rows.map(row => {
    const templates = row.templates;
    if (!templates) return row;
    const next = { ...row, cells: [...row.cells] };
    if (templates[TABLE_LABEL]) {
      next.label = "";
      delete next.labelRichText;
    }
    if (row.richCells) next.richCells = { ...row.richCells };
    table.columns.forEach((column, index) => {
      if (!Object.hasOwn(templates, column.id)) return;
      next.cells[index] = "";
      if (next.richCells) delete next.richCells[column.id];
    });
    delete next.templates;
    return next;
  });
  return { ...nextTable, rows };
}

/** Remove an applied template, preserving the container and the saved definition. */
export function removeAppliedTemplateData(data: Record<string, unknown>, target?: TemplateRemovalTarget): Record<string, unknown> {
  if (target && "field" in target) {
    const templates = { ...readFieldTemplates(data) };
    if (!Object.hasOwn(templates, target.field)) return data;
    delete templates[target.field];
    const next = { ...data };
    if (Object.keys(templates).length) next.fieldTemplates = templates;
    else delete next.fieldTemplates;
    return next;
  }
  if (target && !("field" in target)) {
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
  delete next.templateExtraText;
  delete next.templateExtraRichText;
  return { ...next, text: "", richText: "" };
}
