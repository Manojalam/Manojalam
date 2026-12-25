import type { BoardCardTemplate } from "../types";
import { readSutraItems } from "./append-sutra-field";
import { expandedSectionRows, fieldEntries, syncCardSectionLinks } from "./card-templates";
import { removeSectionRows, type InlineRow } from "./inline-template";
import { TABLE_LABEL, type CanvasTable, type TableTemplateContent } from "./table";

export type SutraChoice = { key: string; label: string };
export type SutraMatch = { key: string; delimiter: string; occurrence?: number | "all" };

/** Match individual references as shown by the editor. Never search through
 * explanations, meanings or unrelated text for a number to delete. */
export function rowSutraChoices(rows: readonly Pick<InlineRow, "row" | "values">[], delimiter: string): SutraChoice[] {
  const choices = new Map<string, SutraChoice>();
  for (const { row, values } of rows) {
    for (const { field, value } of fieldEntries(row, values)) {
      if (field.kind !== "sutra") continue;
      for (const item of readSutraItems(value, field.separator ?? delimiter)) {
        const label = item.text.trim();
        if (!label) continue;
        const key = item.number ? "number:" + item.number : "text:" + label.normalize("NFC");
        if (!choices.has(key)) choices.set(key, { key, label });
      }
    }
  }
  return [...choices.values()];
}

/** Resolve either the displayed row numbers or a chosen sūtra independently
 * in each cell before any removals. Numbered deletion never parses fields. */
export function planTableRowDeletion(table: CanvasTable, numbers: ReadonlySet<number>, library: BoardCardTemplate[] = [],
  bySutra?: SutraMatch) {
  const designs = new Map(library.map(template => [template.id, template]));
  const affectedDesigns = new Set<string>();
  const occurrence = bySutra?.occurrence ?? "all";
  let cellCount = 0, rowCount = 0, maxOccurrences = 0;
  const update = (cells?: Record<string, TableTemplateContent>) => {
    if (!cells || (!bySutra && !numbers.size)) return cells;
    let next = cells;
    for (const [column, card] of Object.entries(cells)) {
      if (column === TABLE_LABEL && !table.showRowLabels) continue;
      const template = designs.get(card.template.id) ?? card.template;
      let number = 0, matches = 0;
      const before = rowCount;
      const sections = card.sections.map(section => {
        const selected = expandedSectionRows(template, section).filter(entry => {
          if (!bySutra) return numbers.has(++number);
          if (!rowSutraChoices([entry], bySutra.delimiter).some(choice => choice.key === bySutra.key)) return false;
          // Count matching rows once across all sections in this cell's display order.
          matches++;
          return occurrence === "all" || matches === occurrence;
        });
        if (!selected.length) return section;
        rowCount += selected.length;
        return syncCardSectionLinks(template, removeSectionRows(section, selected));
      });
      maxOccurrences = Math.max(maxOccurrences, matches);
      if (rowCount === before) continue;
      cellCount++;
      affectedDesigns.add(template.id);
      if (next === cells) next = { ...cells };
      next[column] = { ...card, template, independent: true, sections };
    }
    return next;
  };
  // Merged ranges render each source cell's template separately. Visit each
  // source exactly once, leaving hidden headings and labels untouched.
  const headerTemplates = table.showHeaderRow === false ? table.headerTemplates : update(table.headerTemplates);
  const rows = table.rows.map(row => {
    const templates = update(row.templates);
    return templates === row.templates ? row : { ...row, templates };
  });
  return {
    table: cellCount ? { ...table, rows, headerTemplates } : table,
    cellCount, rowCount, templateCount: affectedDesigns.size, maxOccurrences,
  };
}
