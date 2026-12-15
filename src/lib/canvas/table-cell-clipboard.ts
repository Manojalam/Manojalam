import {
  TABLE_HEADER, TABLE_LABEL, getCellTemplate, hasTableCell, tableMergeAt,
  type CanvasTable, type CellVerticalAlign, type TableAddress, type TableColumn, type TableTemplateContent,
} from "./table";

/** A cell's ordinary text and a filled template can coexist in the same slot. */
export interface CopiedTableCell {
  text: string;
  richText?: string;
  template?: TableTemplateContent;
  align?: TableColumn["textAlign"];
  verticalAlign?: CellVerticalAlign;
  header?: boolean;
}

// A merged cell displays several independent values. Copying only the first
// would silently omit the rest, and pasting over it would leave hidden data.
function isSingleCell(table: CanvasTable, address: TableAddress) {
  return hasTableCell(table, address.columnId, address.rowId) && !tableMergeAt(table, address);
}

export function copyTableCell(table: CanvasTable, address: TableAddress): CopiedTableCell | null {
  if (!isSingleCell(table, address)) return null;
  const { rowId, columnId } = address;
  const index = table.columns.findIndex(column => column.id === columnId);
  const label = columnId === TABLE_LABEL;
  const template = getCellTemplate(table, columnId, rowId);
  const common = {
    template: template && structuredClone(template),
    verticalAlign: table.cellVerticalAlign?.[rowId]?.[columnId],
  };
  if (rowId === TABLE_HEADER) {
    const column = table.columns[index];
    return label
      ? { ...common, text: table.labelHeader ?? "", richText: table.labelHeaderRichText }
      : { ...common, text: column.name, richText: column.richText, align: column.textAlign };
  }
  const row = table.rows.find(item => item.id === rowId)!;
  return {
    ...common,
    text: label ? row.label ?? "" : row.cells[index],
    richText: label ? row.labelRichText : row.richCells?.[columnId],
    align: row.cellAlign?.[columnId],
    header: !label && !!(row.header || row.cellHeaders?.includes(columnId)),
  };
}

/** Absence in the source also replaces a previous target override. */
function replace<T>(map: Record<string, T> | undefined, key: string, value: T | undefined) {
  if (value !== undefined) return { ...map, [key]: value };
  if (!map || !Object.hasOwn(map, key)) return map;
  const next = { ...map };
  delete next[key];
  return Object.keys(next).length ? next : undefined;
}

export function pasteTableCell(table: CanvasTable, address: TableAddress, cell: CopiedTableCell): CanvasTable {
  if (!isSingleCell(table, address)) return table;
  const { rowId, columnId } = address;
  const index = table.columns.findIndex(column => column.id === columnId);
  const next = { ...table };
  const vertical = replace(table.cellVerticalAlign?.[rowId], columnId, cell.verticalAlign);
  next.cellVerticalAlign = replace(table.cellVerticalAlign, rowId, vertical);
  const template = cell.template && structuredClone(cell.template);
  if (rowId === TABLE_HEADER) {
    next.headerTemplates = replace(table.headerTemplates, columnId, template);
    if (columnId === TABLE_LABEL) {
      next.labelHeader = cell.text;
      next.labelHeaderRichText = cell.richText;
    } else {
      next.columns = table.columns.slice();
      next.columns[index] = { ...table.columns[index], name: cell.text, richText: cell.richText, textAlign: cell.align };
    }
    return next;
  }
  const rowIndex = table.rows.findIndex(row => row.id === rowId);
  const row = { ...table.rows[rowIndex] };
  next.rows = table.rows.slice();
  next.rows[rowIndex] = row;
  row.templates = replace(row.templates, columnId, template);
  row.cellAlign = replace(row.cellAlign, columnId, cell.align);
  if (columnId === TABLE_LABEL) {
    row.label = cell.text;
    row.labelRichText = cell.richText;
  } else {
    row.cells = row.cells.slice();
    row.cells[index] = cell.text;
    row.richCells = replace(row.richCells, columnId, cell.richText);
    const headers = row.cellHeaders?.filter(id => id !== columnId) ?? [];
    if (cell.header && !row.header) headers.push(columnId);
    row.cellHeaders = headers.length ? headers : undefined;
  }
  return next;
}
