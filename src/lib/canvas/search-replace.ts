import { normalizeBoardSearch, searchMatchStarts, type SearchOptions } from "./board-search";
import { searchTextOffsets, searchTextRuns } from "./search-highlight";
import { NODE_TEXT_FIELDS, nodeRichTextPlainText } from "./node-text";
import { getCellTemplate, normalizeTable, readTable, tableRowOrder, tableMergeAt, tablePlainText, TABLE_HEADER, TABLE_LABEL, type CanvasTable, type TableAddress, type TableMerge, type TableTemplateContent } from "./table";
import { tableSearchScope } from "./table-search-scope";
import { cardSections, cardSectionsFromText, cardTemplateNodeData, normalizeCardTemplates, renderCardSections } from "./card-templates";
import { readFieldTemplates } from "./field-templates";

/** Edit only text nodes: never interpret replacement text as HTML or change link URLs. */
export function replaceSearchText(value: string, query: string, replacement: string, occurrence?: number, rich = false, options?: SearchOptions) {
  const root = rich ? new DOMParser().parseFromString(value, "text/html").body : null;
  const runs = root ? searchTextRuns(root) : [{ text: value, parts: [] }];
  let count = 0, total = 0;
  for (const { text, parts } of runs) {
    const matches = searchTextOffsets(text, query, options);
    const index = occurrence === undefined ? undefined : occurrence - total;
    total += matches.length;
    const selected = index === undefined ? matches : index < 0 ? [] : matches.slice(index, index + 1);
    count += selected.length;
    for (const [start, end] of selected.reverse()) {
      if (!root) { value = value.slice(0, start) + replacement + value.slice(end); continue; }
      const affected = parts.filter(part => part.end > start && part.start < end);
      affected.forEach((part, index) => {
        const from = Math.max(0, start - part.start), to = Math.min(part.node.length, end - part.start);
        part.node.replaceData(from, to - from, index === 0 ? replacement : "");
      });
    }
  }
  return { value: root ? root.innerHTML : value, count, total };
}

/** Traverse physical cells in the same order in which TableNode renders spans.
 * A selection can be made backwards, and may contain duplicate addresses. */
export function* tableSearchOrder(table: CanvasTable, cells?: readonly TableAddress[]): Generator<TableAddress> {
  const scope = cells && tableSearchScope(cells);
  const seen = new Set<TableMerge>();
  const columns = [...(table.showRowLabels ? [TABLE_LABEL] : []), ...table.columns.map(column => column.id)];
  for (const rowId of tableRowOrder(table)) {
    if (scope && !scope.has(rowId)) continue;
    for (const columnId of columns) {
      if (scope && !scope.get(rowId)?.has(columnId)) continue;
      const address = { rowId, columnId };
      const merge = tableMergeAt(table, address);
      if (!merge) { yield address; continue; }
      if (seen.has(merge)) continue;
      seen.add(merge);
      for (const row of merge.rowIds) for (const column of merge.columnIds) {
        if (!scope || scope.get(row)?.has(column)) yield { rowId: row, columnId: column };
      }
    }
  }
}

type TableText = { plain: string; rich?: string };
export function visitTableText(table: CanvasTable, cells: readonly TableAddress[] | undefined,
  visit: (plain: string, rich: string | undefined, update: (value: TableText) => void) => void,
  visitCard?: (card: TableTemplateContent) => void) {
  for (const { rowId, columnId } of tableSearchOrder(table, cells)) {
    const card = getCellTemplate(table, columnId, rowId);
    const index = table.columns.findIndex(column => column.id === columnId);
    const column = table.columns[index];
    const row = table.rows.find(row => row.id === rowId);
    // In a filled cell the rendered template precedes any separate notes.
    if (card && visitCard) visitCard(card);
    else if (card) {
      const rendered = renderCardSections(card.template, card.sections);
      visit(rendered.text, rendered.richText, ({ rich }) => {
        card.sections = cardSectionsFromText(card.template, card.sections, rich!);
      });
    }
    if (rowId === TABLE_HEADER) {
      if (columnId === TABLE_LABEL) {
        visit(table.labelHeader ?? (card ? "" : "Row label"), table.labelHeaderRichText, ({ plain, rich }) => {
          table.labelHeader = plain;
          table.labelHeaderRichText = rich;
        });
      } else {
        visit(column.name, column.richText, ({ plain, rich }) => { column.name = plain; column.richText = rich; });
      }
    } else if (row) {
      if (columnId === TABLE_LABEL) {
        visit(row.label ?? "", row.labelRichText, ({ plain, rich }) => { row.label = plain; row.labelRichText = rich; });
      } else {
        visit(row.cells[index], row.richCells?.[columnId], ({ plain, rich }) => {
          row.cells[index] = plain;
          if (rich !== undefined) row.richCells = { ...row.richCells, [columnId]: rich };
        });
      }
    }
  }
}

// The search panel freezes its selection. Cache only the last scope for an
// immutable table snapshot so typing does not render and parse each cell again.
const searchRuns = new WeakMap<CanvasTable, {
  cells?: readonly TableAddress[]; parser: typeof DOMParser | null; runs: string[]; folded?: string[];
}>();

/** Undefined searches the whole table. An empty selection searches nothing.
 * Keep separate runs so a match can never cross between cells or notes. */
export function searchTableCells(data: Record<string, unknown>, cells: readonly TableAddress[] | undefined, query: string, options?: SearchOptions): number {
  const needle = normalizeBoardSearch(query, options);
  if (!data.table || cells?.length === 0 || !needle) return 0;
  const table = readTable(data.table);
  const parser = typeof DOMParser === "undefined" ? null : DOMParser;
  let cached = searchRuns.get(table);
  if (!cached || cached.cells !== cells || cached.parser !== parser) {
    const runs: string[] = [];
    const add = (text: string) => { if (text) runs.push(normalizeBoardSearch(text, { matchCase: true })); };
    visitTableText(table, cells, (plain, rich) => {
      if (rich === undefined || !parser) return add(plain);
      for (const run of searchTextRuns(new parser().parseFromString(rich, "text/html").body)) add(run.text);
    });
    cached = { cells, parser, runs };
    searchRuns.set(table, cached);
  }
  let count = 0;
  const runs = options?.matchCase ? cached.runs : (cached.folded ??= cached.runs.map(text => text.toLocaleLowerCase()));
  for (const text of runs) {
    const starts = searchMatchStarts(text, needle, options);
    while (!starts.next().done) count++;
  }
  return count;
}

/** Build a data patch in rendered reading order, keeping plain-text caches synchronized. */
export function replaceNodeSearch(data: Record<string, unknown>, query: string, replacement: string, occurrence?: number, cells?: readonly TableAddress[], options?: SearchOptions) {
  if (cells && (!data.table || !cells.length)) return { patch: {} as Record<string, unknown>, count: 0 };
  let remaining = occurrence, count = 0;
  const edit = (plain: string, rich?: string) => {
    if (remaining !== undefined && remaining < 0) return { plain, rich };
    const result = replaceSearchText(rich ?? plain, query, replacement, remaining, rich !== undefined, options);
    if (remaining !== undefined) remaining -= result.total;
    if (!result.count) return { plain, rich };
    count += result.count;
    return rich !== undefined ? { plain: nodeRichTextPlainText(result.value), rich: result.value } : { plain: result.value, rich };
  };
  const editTemplate = (card: TableTemplateContent) => {
    const rendered = renderCardSections(card.template, card.sections);
    const result = edit(rendered.text, rendered.richText);
    if (result.rich !== rendered.richText) card.sections = cardSectionsFromText(card.template, card.sections, result.rich!);
  };
  if (data.table) {
    const table = normalizeTable(data.table);
    visitTableText(table, cells, (plain, rich, update) => {
      const result = edit(plain, rich);
      if (result.plain !== plain || result.rich !== rich) update(result);
    });
    return { patch: { table, text: tablePlainText(table) } as Record<string, unknown>, count };
  }
  const patch: Record<string, unknown> = {};
  if (typeof data.richText === "string" && data.richText) {
    const result = edit(String(data.text ?? ""), data.richText);
    Object.assign(patch, { richText: result.rich, text: result.plain });
    if (data.cardTemplateId && !data.freeCardLayout && result.rich !== data.richText) {
      const template = normalizeCardTemplates([data.cardTemplateSnapshot])[0];
      if (template) {
        const sections = cardSectionsFromText(template, cardSections(data), result.rich!);
        Object.assign(patch, cardTemplateNodeData(template, undefined, undefined, sections));
      }
    }
    for (const field of NODE_TEXT_FIELDS) {
      // A regenerated template can also remove separators or refresh a
      // mirrored field. Its final text is authoritative for every alias.
      if (typeof data[field] === "string" && data[field] === data.text) patch[field] = patch.text;
    }
  } else {
    const seen = new Map<string, string>();
    for (const field of NODE_TEXT_FIELDS) {
      if (typeof data[field] !== "string") continue;
      const value = data[field] as string;
      const key = value.normalize("NFC").replace(/\s+/gu, " ").trim();
      if (seen.has(key)) { patch[field] = seen.get(key); continue; }
      const result = edit(value);
      patch[field] = result.plain;
      seen.set(key, result.plain);
    }
  }
  if (data.templateExtraText || data.templateExtraRichText) {
    const extra = edit(String(data.templateExtraText ?? ""), typeof data.templateExtraRichText === "string" ? data.templateExtraRichText : undefined);
    patch.templateExtraText = extra.plain;
    patch.templateExtraRichText = extra.rich;
  }
  if (data.fieldTemplates) {
    const templates = structuredClone(readFieldTemplates(data));
    Object.values(templates).forEach(editTemplate);
    patch.fieldTemplates = templates;
  }
  return { patch, count };
}
