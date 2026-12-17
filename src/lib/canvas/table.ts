import type { BoardCardTemplate, CardSection } from "../types";
import { cardSections, clearTemplateValues, normalizeCardTemplates, renderCardSections, syncCardSectionLinks } from "./card-templates";
import { richTextToPlainText } from "./rich-text-paste";
export interface TableTemplateContent { template: BoardCardTemplate; sections: CardSection[]; independent?: true }
export interface TableColumn { id: string; textAlign?: "left" | "center" | "right" | "justify"; name: string; richText?: string; width?: number; /** Legacy storage, migrated to cells on read. */ card?: TableTemplateContent }
export interface TableRow { id: string; minHeight?: number; cellAlign?: Record<string, "left" | "center" | "right" | "justify">; cells: string[]; richCells?: Record<string, string>; labelRichText?: string; label?: string; header?: boolean; aboveHeader?: boolean; footer?: boolean; cellHeaders?: string[]; templates?: Record<string, TableTemplateContent> }
export interface TableMerge { rowIds: string[]; columnIds: string[] }
export interface TableAddress { rowId: string; columnId: string }
/** Remove one cell's template and all its text, retaining table structure and appearance. */
export function removeCellTemplate(table: CanvasTable, columnId: string, rowId: string): CanvasTable {
  if (!getCellTemplate(table, columnId, rowId)) return table;
  const next = clearTableCells(table, { rowIds: [rowId], columnIds: [columnId] });
  if (rowId === TABLE_HEADER) delete next.headerTemplates![columnId];
  else delete next.rows.find(row => row.id === rowId)!.templates![columnId];
  return next;
}
export function clearTableCells(table: CanvasTable, range: TableMerge): CanvasTable {
  const next = structuredClone(table);
  for (const rowId of range.rowIds) for (const columnId of range.columnIds) {
    const index = next.columns.findIndex(column => column.id === columnId);
    const card = getCellTemplate(next, columnId, rowId);
    if (card) card.sections = clearTemplateValues(card.sections);
    if (rowId === TABLE_HEADER) {
      if (columnId === TABLE_LABEL) { next.labelHeader = ""; delete next.labelHeaderRichText; }
      else if (index >= 0) { next.columns[index].name = ""; delete next.columns[index].richText; }
      continue;
    }
    const row = next.rows.find(row => row.id === rowId);
    if (!row) continue;
    if (columnId === TABLE_LABEL) { row.label = ""; delete row.labelRichText; continue; }
    if (index < 0) continue;
    row.cells[index] = "";
    if (row.richCells) delete row.richCells[columnId];
  }
  return next;
}
export type CellVerticalAlign = "top" | "middle" | "bottom";
export interface CanvasTable { headerTemplates?: Record<string, TableTemplateContent>; headerMinHeight?: number; cellVerticalAlign?: Record<string, Record<string, CellVerticalAlign>>; columns: TableColumn[]; rows: TableRow[]; showHeaderRow?: boolean; showRowLabels?: boolean; labelHeader?: string; labelHeaderRichText?: string; labelWidth?: number; merges?: TableMerge[] }
export const TABLE_HEADER = "$table-header";
export const TABLE_LABEL = "$row-label";
/** Body columns, excluding the optional row labels, use A through Z, AA, etc. */
export function tableColumnLetter(index: number): string {
  return (index >= 26 ? tableColumnLetter(Math.floor(index / 26) - 1) : "") + String.fromCharCode(65 + index % 26);
}
export const MAX_TABLE_COLUMNS = 30;
export const MAX_TABLE_ROWS = 500;
const id = () => crypto.randomUUID();

export function createTable(rowCount = 3, columnCount = 3): CanvasTable {
  const columns = Array.from({ length: Math.max(1, Math.min(MAX_TABLE_COLUMNS, Math.floor(columnCount) || 3)) }, (_, i) => ({ id: id(), name: `Column ${i + 1}` }));
  return { columns, rows: Array.from({ length: Math.max(1, Math.min(MAX_TABLE_ROWS, Math.floor(rowCount) || 3)) }, () => ({ id: id(), cells: columns.map(() => "") })) };
}

/** Old columns had one generated section per table row. Keep authored data, drop empty placeholders once. */
function independentSections(card: TableColumn["card"]): CardSection[] {
  const sections = cardSections({ cardSections: card?.sections });
  if (card?.independent) return sections;
  const hasValues = (values: CardSection["values"]) => Object.values(values).some(value => value.text?.trim() || value.href);
  const filled = sections.filter(section => hasValues(section.values) || section.extraRows.some(row => row.trim())
    || section.rowRepeats?.some(repeat => hasValues(repeat.values))
    // Older in-place edits can contain a whole note outside labelled inputs.
    || richTextToPlainText(section.editedText?.html));
  return filled.length ? filled : [{ id: "first", values: {}, extraRows: [] }];
}

// The store replaces table data on edit. The canvas and its inspectors can
// share one normalized view per snapshot, including unchanged template cells.
// Callers that need a mutable copy must continue to use normalizeTable.
const tableViews = new WeakMap<object, CanvasTable>();
const cellViews = new WeakMap<TableTemplateContent, TableTemplateContent>();

export function readTable(value: unknown): CanvasTable {
  if (!value || typeof value !== "object") return normalizeTable(value);
  const cached = tableViews.get(value);
  if (cached) return cached;
  const table = buildTable(value, true);
  tableViews.set(value, table);
  return table;
}

/** Deterministic repair of persisted/imported data; always return an independent edit copy. */
export function normalizeTable(value: unknown): CanvasTable {
  return buildTable(value, false);
}

function buildTable(value: unknown, shared: boolean): CanvasTable {
  const source = value as Partial<CanvasTable> | null;
  const used = new Set<string>();
  const safeId = (value: unknown, fallback: string) => {
    let result = typeof value === "string" && value ? value : fallback;
    while (used.has(result)) result += "_";
    used.add(result); return result;
  };
  const sourceColumns = (Array.isArray(source?.columns) && source.columns.length ? source.columns : [{ id: "column_0", name: "Column 1" }]).slice(0, MAX_TABLE_COLUMNS);
  const columns = sourceColumns.map((column, index) => ({ id: safeId(column?.id, `column_${index}`), name: typeof column?.name === "string" ? column.name : `Column ${index + 1}`, ...(column?.textAlign && ["left", "center", "right", "justify"].includes(column.textAlign) ? { textAlign: column.textAlign } : {}), ...(typeof column?.richText === "string" ? { richText: column.richText } : {}), ...(typeof column?.width === "number" && Number.isFinite(column.width) ? { width: Math.max(60, Math.min(4000, column.width)) } : {}) }));
  const normalizeTemplates = (input?: Record<string, TableTemplateContent>) => {
    const templates: Record<string, TableTemplateContent> = {};
    if (!input) return templates;
    const read = (id: string, content?: TableTemplateContent) => {
      if (!content) return;
      const cached = shared && cellViews.get(content);
      if (cached) {
        templates[id] = cached;
        return;
      }
      const template = normalizeCardTemplates([content.template])[0];
      if (!template) return;
      const cell: TableTemplateContent = { template, sections: independentSections(content), independent: true };
      templates[id] = cell;
      if (shared) {
        cellViews.set(content, cell);
        // updateCellSections carries these cells into the next snapshot.
        cellViews.set(cell, cell);
      }
    };
    columns.forEach((column, i) => read(column.id, input[sourceColumns[i].id]));
    read(TABLE_LABEL, input[TABLE_LABEL]);
    return templates;
  };
  const rows: TableRow[] = (Array.isArray(source?.rows) && source.rows.length ? source.rows : [{ id: "row_0", cells: [] }]).slice(0, MAX_TABLE_ROWS).map((row, index) => {
    const templates = normalizeTemplates(row?.templates);
    return { id: safeId(row?.id, `row_${index}`), ...(typeof row?.minHeight === "number" && Number.isFinite(row.minHeight) ? { minHeight: Math.max(0, Math.min(10000, row.minHeight)) } : {}), ...(row?.cellAlign ? { cellAlign: Object.fromEntries(columns.flatMap((column, i) => { const align = row.cellAlign?.[sourceColumns[i].id]; return align && ["left", "center", "right", "justify"].includes(align) ? [[column.id, align]] : []; })) } : {}), ...(typeof row?.labelRichText === "string" ? { labelRichText: row.labelRichText } : {}), ...(row?.richCells ? { richCells: Object.fromEntries(columns.flatMap((column, i) => typeof row?.richCells?.[sourceColumns[i].id] === "string" ? [[column.id, row.richCells[sourceColumns[i].id]]] : [])) } : {}), ...(Array.isArray(row?.cellHeaders) && row.cellHeaders.length ? { cellHeaders: columns.filter((column, i) => row.cellHeaders!.includes(sourceColumns[i].id)).map(column => column.id) } : {}), ...(typeof row?.label === "string" ? { label: row.label } : {}), ...(row?.header === true ? { header: true } : {}), ...(row?.aboveHeader === true ? { aboveHeader: true } : {}), ...(row?.footer === true && !row?.aboveHeader ? { footer: true } : {}), cells: columns.map((_, i) => typeof row?.cells?.[i] === "string" ? row.cells[i] : ""), ...(Object.keys(templates).length ? { templates } : {}) };
  });
  // Older template paste wrote a generated mirror into the ordinary cell text.
  // Repair only an exact text AND HTML mirror; preserve separately authored notes.
  for (const row of rows) columns.forEach((column, index) => {
    const card = row.templates?.[column.id];
    if (!card || !row.richCells?.[column.id]) return;
    const rendered = renderCardSections(card.template, card.sections);
    if (row.cells[index] !== rendered.text || row.richCells[column.id] !== rendered.richText) return;
    row.cells[index] = "";
    delete row.richCells[column.id];
  });
  // Recover old column content without changing the table grid or dropping answers.
  sourceColumns.forEach((column, i) => {
    const content = column.card;
    const template = normalizeCardTemplates([content?.template])[0];
    if (!content || !template) return;
    const sections = independentSections(content);
    sections.forEach(section => {
      const row = !content.independent ? rows.find(row => row.id === section.id) ?? rows[0] : rows[0];
      const previous = row.templates?.[columns[i].id];
      row.templates = { ...row.templates, [columns[i].id]: { template, independent: true, sections: [...(previous?.sections ?? []), section] } };
    });
  });
  const table: CanvasTable = { columns, rows, ...(typeof source?.headerMinHeight === "number" && Number.isFinite(source.headerMinHeight) ? { headerMinHeight: Math.max(0, Math.min(10000, source.headerMinHeight)) } : {}), ...(typeof source?.labelHeader === "string" ? { labelHeader: source.labelHeader } : {}), ...(typeof source?.labelHeaderRichText === "string" ? { labelHeaderRichText: source.labelHeaderRichText } : {}), ...(typeof source?.labelWidth === "number" && Number.isFinite(source.labelWidth) ? { labelWidth: Math.max(60, Math.min(4000, source.labelWidth)) } : {}), ...(source?.showRowLabels === true ? { showRowLabels: true } : {}) };
  const headerTemplates = normalizeTemplates(source?.headerTemplates);
  if (Object.keys(headerTemplates).length) table.headerTemplates = headerTemplates;
  // Validate stored geometry before applying visibility. Hidden cells retain
  // their spans and alignment when the board is saved and reopened.
  const rowOrder = tableRowOrder(table);
  const columnOrder = [TABLE_LABEL, ...columns.map(column => column.id)];
  if (source?.showHeaderRow === false) table.showHeaderRow = false;
  const vertical: NonNullable<CanvasTable["cellVerticalAlign"]> = {};
  for (const rowId of rowOrder) for (const columnId of columnOrder) {
    const value = source?.cellVerticalAlign?.[rowId]?.[columnId];
    if (value === "top" || value === "middle" || value === "bottom") (vertical[rowId] ??= {})[columnId] = value;
  }
  if (Object.keys(vertical).length) table.cellVerticalAlign = vertical;
  const merges: TableMerge[] = [];
  for (const merge of Array.isArray(source?.merges) ? source.merges : []) {
    if (!Array.isArray(merge?.rowIds) || !Array.isArray(merge?.columnIds)) continue;
    const rowIds = rowOrder.filter(id => merge.rowIds.includes(id));
    const columnIds = columnOrder.filter(id => merge.columnIds.includes(id));
    if (!rowIds.length || !columnIds.length || rowIds.length * columnIds.length < 2 || crossesTableHeading(table, rowIds)) continue;
    if (rowOrder.indexOf(rowIds.at(-1)!) - rowOrder.indexOf(rowIds[0]) + 1 !== rowIds.length || columnOrder.indexOf(columnIds.at(-1)!) - columnOrder.indexOf(columnIds[0]) + 1 !== columnIds.length) continue;
    if (merges.some(item => item.rowIds.some(id => rowIds.includes(id)) && item.columnIds.some(id => columnIds.includes(id)))) continue;
    merges.push({ rowIds, columnIds });
  }
  return { ...table, ...(merges.length ? { merges } : {}) };
}

export function addTableRow(table: CanvasTable, after = table.rows.length - 1): CanvasTable {
  if (table.rows.length >= MAX_TABLE_ROWS) return table;
  const rows = [...table.rows];
  rows.splice(Math.max(0, Math.min(rows.length, after + 1)), 0, { id: id(), cells: table.columns.map(() => "") });
  return normalizeTable({ ...table, rows });
}
/** Inserting inside a span extends it. A full-width title or footer also
 * extends at either outside edge, including when enabling the label column. */
function extendColumnSpans(table: CanvasTable, index: number, columnId: string): TableMerge[] {
  const sides = new Set(table.rows.filter(row => row.aboveHeader || row.footer).map(row => row.id));
  // A hidden label may already belong to a separate vertical merge.
  if (columnId === TABLE_LABEL) {
    for (const span of table.merges ?? []) {
      if (span.columnIds.includes(TABLE_LABEL)) for (const rowId of span.rowIds) sides.delete(rowId);
    }
  }
  const rightId = table.columns[index]?.id;
  const merges = (table.merges ?? []).map(merge => {
    const at = rightId ? merge.columnIds.indexOf(rightId) : -1;
    const fullWidth = merge.rowIds.every(rowId => sides.has(rowId))
      && table.columns.every(column => merge.columnIds.includes(column.id));
    if (merge.columnIds.includes(columnId) || (at <= 0 && !fullWidth)) return merge;
    const columnIds = [...merge.columnIds];
    columnIds.splice(at < 0 ? columnIds.length : at, 0, columnId);
    return { ...merge, columnIds };
  });
  // A one-column table needs no stored merge until it gets a second column.
  if (table.columns.length === 1 && !table.showRowLabels) {
    for (const merge of merges) for (const rowId of merge.rowIds) sides.delete(rowId);
    const first = table.columns[0].id;
    for (const rowId of sides) merges.push({ rowIds: [rowId], columnIds: index === 0 ? [columnId, first] : [first, columnId] });
  }
  return merges;
}

function insertColumnAt(table: CanvasTable, index: number): CanvasTable {
  if (table.columns.length >= MAX_TABLE_COLUMNS) return table;
  const columnId = id();
  const merges = extendColumnSpans(table, index, columnId);
  const mergedHeader = merges.some(merge => merge.rowIds.includes(TABLE_HEADER) && merge.columnIds.includes(columnId));
  const columns = [...table.columns];
  columns.splice(index, 0, { id: columnId, name: mergedHeader ? "" : `Column ${columns.length + 1}` });
  const rows = table.rows.map(row => {
    const cells = [...row.cells];
    cells.splice(index, 0, "");
    return { ...row, cells };
  });
  return { ...table, columns, rows, ...(merges.length ? { merges } : {}) };
}

export function addTableColumn(table: CanvasTable): CanvasTable {
  return insertColumnAt(table, table.columns.length);
}

export function insertTableColumn(table: CanvasTable, columnId: string, side: "left" | "right"): CanvasTable {
  if (columnId === TABLE_LABEL) return table.showRowLabels && side === "right" ? insertColumnAt(table, 0) : table;
  const index = table.columns.findIndex(column => column.id === columnId);
  if (index < 0) return table;
  return insertColumnAt(table, side === "left" ? index : index + 1);
}

export function setTableRowLabels(table: CanvasTable, show: boolean): CanvasTable {
  if (show === !!table.showRowLabels) return table;
  if (show) {
    const merges = extendColumnSpans(table, 0, TABLE_LABEL);
    return { ...table, showRowLabels: true, ...(merges.length ? { merges } : {}) };
  }
  // A full-width heading or footer originally edited with labels visible
  // stores its title in the label. Keep that title in view without replacing
  // any separately authored cell.
  const first = table.columns[0].id;
  const rows = table.rows.map(row => {
    if ((!row.aboveHeader && !row.footer) || row.cells[0] || row.richCells?.[first] || row.templates?.[first]) return row;
    if (!row.label && !row.labelRichText && !row.templates?.[TABLE_LABEL]) return row;
    const span = tableMergeAt(table, { rowId: row.id, columnId: TABLE_LABEL });
    if (span?.columnIds.length !== table.columns.length + 1) return row;
    const next = { ...row, cells: [row.label ?? "", ...row.cells.slice(1)] };
    if (row.labelRichText) next.richCells = { ...row.richCells, [first]: row.labelRichText };
    if (row.templates?.[TABLE_LABEL]) {
      next.templates = { ...row.templates, [first]: row.templates[TABLE_LABEL] };
      delete next.templates[TABLE_LABEL];
    }
    delete next.label;
    delete next.labelRichText;
    return next;
  });
  return { ...table, rows, showRowLabels: false };
}
export function removeTableRow(table: CanvasTable, rowId: string): CanvasTable {
  return table.rows.length <= 1 ? table : normalizeTable({ ...table, rows: table.rows.filter(row => row.id !== rowId) });
}
export function removeTableColumn(table: CanvasTable, columnId: string): CanvasTable {
  const index = table.columns.findIndex(column => column.id === columnId);
  if (index < 0 || table.columns.length <= 1) return table;
  return normalizeTable({ ...table, columns: table.columns.filter(column => column.id !== columnId), rows: table.rows.map(row => ({ ...row, templates: Object.fromEntries(Object.entries(row.templates ?? {}).filter(([key]) => key !== columnId)), cells: row.cells.filter((_, i) => i !== index) })) });
}

/** Excel/Sheets TSV, including quoted newlines and escaped quotes. */
export function parseTablePaste(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = []; let cell = ""; let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '"' && (quoted || !cell)) {
      if (quoted && text[i + 1] === '"') { cell += '"'; i++; } else quoted = !quoted;
    } else if (!quoted && (char === "\t" || char === "\n" || char === "\r")) {
      row.push(cell); cell = "";
      if (char !== "\t") { rows.push(row); row = []; if (char === "\r" && text[i + 1] === "\n") i++; }
    } else cell += char;
  }
  row.push(cell);
  if (row.length > 1 || cell || !rows.length) rows.push(row);
  return rows;
}
export function pasteTableCells(table: CanvasTable, rowIndex: number, columnIndex: number, values: string[][]): CanvasTable {
  let next = table;
  const neededRows = Math.min(MAX_TABLE_ROWS, rowIndex + values.length);
  const neededColumns = Math.min(MAX_TABLE_COLUMNS, columnIndex + values.reduce((width, row) => Math.max(width, row.length), 0));
  while (next.columns.length < neededColumns) next = addTableColumn(next);
  while (next.rows.length < neededRows) next = addTableRow(next);
  return { ...next, rows: next.rows.map((row, i) => {
    const input = values[i - rowIndex];
    return input ? { ...row, cells: row.cells.map((cell, j) => input[j - columnIndex] ?? cell) } : row;
  }) };
}
// Plain text is regenerated on every write for search and export. A shared
// cell already has independent sections and its text survives edits elsewhere.
const cellText = new WeakMap<TableTemplateContent, { parser: typeof DOMParser | null; text: string }>();
function templateCellText(card: TableTemplateContent): string {
  if (cellViews.get(card) !== card) return renderCardSections(card.template, independentSections(card)).text;
  const parser = typeof DOMParser === "undefined" ? null : DOMParser;
  const cached = cellText.get(card);
  if (cached?.parser === parser) return cached.text;
  const { text } = renderCardSections(card.template, card.sections);
  cellText.set(card, { parser, text });
  return text;
}

export function tableCellText(table: CanvasTable, rowIndex: number, columnIndex: number): string {
  const row = table.rows[rowIndex];
  const card = row?.templates?.[table.columns[columnIndex]?.id];
  return [row?.cells[columnIndex] ?? "", card ? templateCellText(card) : ""].filter(Boolean).join("\n");
}

/** An authored heading sits above the column names and can start in the row-label column. */
export function tableHeadingText(table: CanvasTable): string {
  for (const [index, row] of table.rows.entries()) {
    if (!row.aboveHeader) continue;
    if (table.showRowLabels) {
      const card = row.templates?.[TABLE_LABEL];
      const label = row.label?.trim() || (card && templateCellText(card).trim());
      if (label) return label;
    }
    for (let column = 0; column < table.columns.length; column++) {
      const text = tableCellText(table, index, column).trim();
      if (text) return text;
    }
  }
  return "";
}

export function tablePlainText(table: CanvasTable): string {
  return tableDisplayRows(table).map(row => row.map(cell => cell.text).join("\t")).join("\n");
}

/** The same spans and text order used by the screen, for structured exports. */
export function tableDisplayRows(table: CanvasTable): { text: string; header: boolean; rowspan: number; colspan: number }[][] {
  const columns = [...(table.showRowLabels ? [TABLE_LABEL] : []), ...table.columns.map(column => column.id)];
  const textAt = (rowId: string, columnId: string) => {
    const columnIndex = table.columns.findIndex(column => column.id === columnId);
    if (rowId === TABLE_HEADER) {
      const card = table.headerTemplates?.[columnId];
      const text = columnId === TABLE_LABEL ? table.labelHeader ?? (card ? "" : "Row label") : table.columns[columnIndex].name;
      return [text, card && templateCellText(card)].filter(Boolean).join("\n");
    }
    const rowIndex = table.rows.findIndex(row => row.id === rowId);
    if (columnId !== TABLE_LABEL) return tableCellText(table, rowIndex, columnIndex);
    const card = table.rows[rowIndex].templates?.[TABLE_LABEL];
    return [table.rows[rowIndex].label, card && templateCellText(card)].filter(Boolean).join("\n");
  };
  return tableRowOrder(table).map(rowId => columns.flatMap(columnId => {
    const merge = tableMergeAt(table, { rowId, columnId });
    if (merge && (merge.rowIds[0] !== rowId || merge.columnIds[0] !== columnId)) return [];
    const text = merge ? merge.rowIds.flatMap(r => merge.columnIds.map(c => textAt(r,c))).filter(Boolean).join("\n") : textAt(rowId,columnId);
    return [{ text, header: rowId === TABLE_HEADER || columnId === TABLE_LABEL || !!table.rows.find(row => row.id === rowId)?.header || !!table.rows.find(row => row.id === rowId)?.cellHeaders?.includes(columnId), rowspan: merge?.rowIds.length ?? 1, colspan: merge?.columnIds.length ?? 1 }];
  }));
}

/** Save structure and headings, never another card's answers. */
export function tableTemplateDesign(value: unknown): CanvasTable {
  const table = normalizeTable(value);
  for (const templates of [table.headerTemplates, ...table.rows.map(row => row.templates)]) {
    for (const card of Object.values(templates ?? {})) card.sections = [{ id: "first", values: {}, extraRows: [] }];
  }
  for (const row of table.rows) if (!row.header) row.cells.fill("");
  return table;
}


/** Include the optional label column and scale readable cells with the chosen font. */
export function tableMinimumWidth(table: CanvasTable, fontSize = 16): number {
  const size = Number.isFinite(fontSize) && fontSize > 0 ? fontSize : 16;
  return Math.ceil(table.columns.reduce((sum, column) => sum + (column.width ?? Math.max(120, size * 6 + 16)), table.showRowLabels ? table.labelWidth ?? Math.max(120, size * 6 + 16) : 0));
}


export function hasTableCell(table: CanvasTable, columnId: string, rowId: string): boolean {
  return (columnId === TABLE_LABEL ? !!table.showRowLabels : table.columns.some(column => column.id === columnId))
    && (rowId === TABLE_HEADER ? table.showHeaderRow !== false : table.rows.some(row => row.id === rowId));
}

export function getCellTemplate(table: CanvasTable, columnId: string, rowId: string): TableTemplateContent | undefined {
  return rowId === TABLE_HEADER ? table.headerTemplates?.[columnId] : table.rows.find(row => row.id === rowId)?.templates?.[columnId];
}

function setCellTemplate(table: CanvasTable, columnId: string, rowId: string, content: TableTemplateContent): CanvasTable {
  if (rowId === TABLE_HEADER) return { ...table, headerTemplates: { ...table.headerTemplates, [columnId]: content } };
  return { ...table, rows: table.rows.map(row => row.id !== rowId ? row : { ...row, templates: { ...row.templates, [columnId]: content } }) };
}

/** Text templates occupy only the selected cell; structure and object styling are untouched. */
export function applyCellTemplate(table: CanvasTable, template: BoardCardTemplate, columnId?: string, rowId?: string): CanvasTable {
  if (!columnId || !rowId || !hasTableCell(table, columnId, rowId)) return table;
  const content = getCellTemplate(table, columnId, rowId);
  return setCellTemplate(table, columnId, rowId, { template: structuredClone(template), independent: true, sections: independentSections(content) });
}

export function cellSections(table: CanvasTable, columnId: string, rowId: string): CardSection[] {
  return independentSections(getCellTemplate(table, columnId, rowId));
}

export function updateCellSections(table: CanvasTable, columnId: string, rowId: string, sections: CardSection[], template?: BoardCardTemplate): CanvasTable {
  const content = getCellTemplate(table, columnId, rowId);
  if (!content || !sections.length) return table;
  const design = template ?? content.template;
  return setCellTemplate(table, columnId, rowId, { template: structuredClone(design), independent: true, sections: structuredClone(sections.map(section => syncCardSectionLinks(design, section, "preserve"))) });
}


// Search uses span identity to visit each merged cell once. Cache a visible
// projection without changing the original span in the board or undo history.
const visibleSpans = new WeakMap<TableMerge, Map<number, TableMerge | undefined>>();
function visibleSpan(table: CanvasTable, span: TableMerge): TableMerge | undefined {
  const hideHeader = table.showHeaderRow === false && span.rowIds.includes(TABLE_HEADER);
  const hideLabels = !table.showRowLabels && span.columnIds.includes(TABLE_LABEL);
  if (!hideHeader && !hideLabels) return span;
  const key = (hideHeader ? 1 : 0) + (hideLabels ? 2 : 0);
  const views = visibleSpans.get(span) ?? new Map<number, TableMerge | undefined>();
  if (!views.has(key)) {
    const rowIds = hideHeader ? span.rowIds.filter(id => id !== TABLE_HEADER) : span.rowIds;
    const columnIds = hideLabels ? span.columnIds.filter(id => id !== TABLE_LABEL) : span.columnIds;
    views.set(key, rowIds.length * columnIds.length > 1 ? { rowIds, columnIds } : undefined);
    visibleSpans.set(span, views);
  }
  return views.get(key);
}

export function tableMergeAt(table: CanvasTable, address: TableAddress): TableMerge | undefined {
  if ((address.rowId === TABLE_HEADER && table.showHeaderRow === false) || (address.columnId === TABLE_LABEL && !table.showRowLabels)) return;
  const merge = table.merges?.find(merge => merge.rowIds.includes(address.rowId) && merge.columnIds.includes(address.columnId));
  return merge && visibleSpan(table, merge);
}

/** Expand selections around existing spans so merging never leaves overlapping cells. */
export function tableRange(table: CanvasTable, start: TableAddress, end: TableAddress, purpose: "merge" | "select" = "merge"): TableMerge | undefined {
  const rows = tableRowOrder(table);
  const columns = [...(table.showRowLabels ? [TABLE_LABEL] : []), ...table.columns.map(column => column.id)];
  const r = [rows.indexOf(start.rowId), rows.indexOf(end.rowId)], c = [columns.indexOf(start.columnId), columns.indexOf(end.columnId)];
  if ([...r, ...c].some(index => index < 0)) return;
  let top = Math.min(...r), bottom = Math.max(...r), left = Math.min(...c), right = Math.max(...c);
  let expanded = true;
  while (expanded) {
    expanded = false;
    for (const span of table.merges ?? []) {
      const merge = visibleSpan(table, span);
      if (!merge) continue;
      const t = rows.indexOf(merge.rowIds[0]), b = rows.indexOf(merge.rowIds.at(-1)!);
      const l = columns.indexOf(merge.columnIds[0]), rr = columns.indexOf(merge.columnIds.at(-1)!);
      if (t > bottom || b < top || l > right || rr < left) continue;
      if (t < top || b > bottom || l < left || rr > right) { top = Math.min(top,t); bottom = Math.max(bottom,b); left = Math.min(left,l); right = Math.max(right,rr); expanded = true; }
    }
  }
  if (purpose === "merge" && crossesTableHeading(table, rows.slice(top, bottom + 1))) return;
  return { rowIds: rows.slice(top, bottom + 1), columnIds: columns.slice(left, right + 1) };
}

export function mergeTableCells(table: CanvasTable, start: TableAddress, end: TableAddress): CanvasTable {
  const range = tableRange(table, start, end);
  if (!range || range.rowIds.length * range.columnIds.length < 2) return table;
  return { ...table, merges: [...(table.merges ?? []).filter(merge => !merge.rowIds.some(id => range.rowIds.includes(id)) || !merge.columnIds.some(id => range.columnIds.includes(id))), range] };
}

export function splitTableCells(table: CanvasTable, address: TableAddress): CanvasTable {
  const merge = tableMergeAt(table, address);
  if (!merge) return table;
  return { ...table, merges: table.merges!.filter(item => visibleSpan(table, item) !== merge) };
}

export function tableRowOrder(table: CanvasTable): string[] {
  return [...table.rows.filter(row => row.aboveHeader).map(row => row.id), ...(table.showHeaderRow === false ? [] : [TABLE_HEADER]), ...table.rows.filter(row => !row.aboveHeader && !row.footer).map(row => row.id), ...table.rows.filter(row => row.footer).map(row => row.id)];
}
function crossesTableHeading(table: CanvasTable, rowIds: string[]): boolean {
  const headings = new Set([TABLE_HEADER, ...table.rows.filter(row => row.aboveHeader).map(row => row.id)]);
  const footers = new Set(table.rows.filter(row => row.footer).map(row => row.id));
  return (rowIds.some(id => headings.has(id)) && rowIds.some(id => !headings.has(id))) || (rowIds.some(id => footers.has(id)) && rowIds.some(id => !footers.has(id)));
}
export function addTableHeading(table: CanvasTable): CanvasTable {
  if (table.rows.length >= MAX_TABLE_ROWS) return table;
  const row: TableRow = { id: id(), cells: table.columns.map(() => ""), header: true, aboveHeader: true };
  const next = { ...table, rows: [...table.rows.filter(item => item.aboveHeader), row, ...table.rows.filter(item => !item.aboveHeader)] };
  return mergeTableCells(next, { rowId: row.id, columnId: table.showRowLabels ? TABLE_LABEL : table.columns[0].id }, { rowId: row.id, columnId: table.columns.at(-1)!.id });
}

function movedColumnOrder(table: CanvasTable, columnId: string, direction: -1 | 1): number[] | undefined {
  const from = table.columns.findIndex(column => column.id === columnId), to = from + direction;
  if (from < 0 || to < 0 || to >= table.columns.length) return;
  const order = table.columns.map((_, index) => index);
  [order[from], order[to]] = [order[to], order[from]];
  if (!keepsMergedCellsTogether(table, order.map(index => table.columns[index].id), "columnIds")) return;
  return order;
}

/** Reorder by identity: cell answers, template instances, and widths travel together. */
export function moveTableColumn(table: CanvasTable, columnId: string, direction: -1 | 1): CanvasTable {
  const order = movedColumnOrder(table, columnId, direction);
  if (!order) return table;
  return normalizeTable({ ...table, columns: order.map(index => table.columns[index]), rows: table.rows.map(row => ({ ...row, cells: order.map(index => row.cells[index]) })) });
}

function keepsMergedCellsTogether(table: CanvasTable, order: string[], axis: "rowIds" | "columnIds"): boolean {
  return (table.merges ?? []).every(merge => {
    const positions = merge[axis].map(id => order.indexOf(id)).filter(index => index >= 0).sort((a, b) => a - b);
    return positions.every((position, index) => index === 0 || position === positions[index - 1] + 1);
  });
}

/** Move rows together when a selected or crossed merge requires a complete group. */
function movedRowOrder(table: CanvasTable, rowId: string, direction: -1 | 1, columnId?: string): TableRow[] | undefined {
  const row = table.rows.find(row => row.id === rowId);
  if (!row) return;
  const section = table.rows.filter(item => !!item.aboveHeader === !!row.aboveHeader && !!item.footer === !!row.footer);
  const ids = section.map(item => item.id);
  const members = new Set(ids);
  const selectedMerge = columnId ? tableMergeAt(table, { rowId, columnId }) : undefined;
  const selected = selectedMerge?.rowIds ?? [rowId];
  let first = Math.min(...selected.map(id => ids.indexOf(id))), last = Math.max(...selected.map(id => ids.indexOf(id)));
  let neighborSize = 1;
  for (let attempt = 0; attempt < section.length * 2; attempt++) {
    const before = direction === -1 ? first - neighborSize : first;
    const after = direction === 1 ? last + neighborSize : last;
    if (before < 0 || after >= section.length) return;
    const moving = section.slice(first, last + 1);
    const neighbor = direction === -1 ? section.slice(before, first) : section.slice(last + 1, after + 1);
    const reordered = [...section.slice(0, before), ...(direction === -1 ? [...moving, ...neighbor] : [...neighbor, ...moving]), ...section.slice(after + 1)];
    let index = 0;
    const rows = table.rows.map(item => members.has(item.id) ? reordered[index++] : item);
    const order = tableRowOrder({ ...table, rows, showHeaderRow: true });
    const broken = (table.merges ?? []).filter(merge => !keepsMergedCellsTogether({ ...table, merges: [merge] }, order, "rowIds"));
    if (!broken.length) return rows;
    let expanded = false;
    for (const merge of broken) {
      const positions = merge.rowIds.map(id => ids.indexOf(id));
      if (positions.some(position => position < 0)) return;
      if (positions.some(position => position >= first && position <= last)) {
        first = Math.min(first, ...positions); last = Math.max(last, ...positions); expanded = true;
      } else {
        neighborSize = Math.max(neighborSize, direction === -1 ? first - Math.min(...positions) : Math.max(...positions) - last);
      }
    }
    if (expanded) neighborSize = 1;
  }
}

export function moveTableRow(table: CanvasTable, rowId: string, direction: -1 | 1, columnId?: string): CanvasTable {
  const rows = movedRowOrder(table, rowId, direction, columnId);
  return rows ? normalizeTable({ ...table, rows }) : table;
}

/** The toolbar only needs the proposed order, never a copy of all cell answers. */
export function canMoveTableAxis(table: CanvasTable, axis: "row" | "column", cell: TableAddress, direction: -1 | 1): boolean {
  return axis === "row"
    ? !!movedRowOrder(table, cell.rowId, direction, cell.columnId)
    : !!movedColumnOrder(table, cell.columnId, direction);
}

export function addTableFooter(table: CanvasTable): CanvasTable {
  if (table.rows.length >= MAX_TABLE_ROWS) return table;
  const row: TableRow = { id: id(), cells: table.columns.map(() => ""), footer: true };
  const next = { ...table, rows: [...table.rows, row] };
  return mergeTableCells(next, { rowId: row.id, columnId: table.showRowLabels ? TABLE_LABEL : table.columns[0].id }, { rowId: row.id, columnId: table.columns.at(-1)!.id });
}
