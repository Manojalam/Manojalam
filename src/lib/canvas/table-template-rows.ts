import type { BoardCardTemplate } from "../types";
import { expandedSectionRows, syncCardSectionLinks } from "./card-templates";
import { removeSectionRows } from "./inline-template";
import { TABLE_LABEL, type CanvasTable, type TableTemplateContent } from "./table";

/** Resolve the editor's row numbers independently in each cell, before any
 * removals. Only expand row identities here, without building field controls. */
export function planTableRowDeletion(table: CanvasTable, numbers: ReadonlySet<number>, library: BoardCardTemplate[] = []) {
  const designs = new Map(library.map(template => [template.id, template]));
  const affectedDesigns = new Set<string>();
  let cellCount = 0, rowCount = 0;
  const update = (cells?: Record<string, TableTemplateContent>) => {
    if (!cells || !numbers.size) return cells;
    let next = cells;
    for (const [column, card] of Object.entries(cells)) {
      if (column === TABLE_LABEL && !table.showRowLabels) continue;
      const template = designs.get(card.template.id) ?? card.template;
      let number = 0;
      const before = rowCount;
      const sections = card.sections.map(section => {
        const selected = expandedSectionRows(template, section).filter(() => numbers.has(++number));
        if (!selected.length) return section;
        rowCount += selected.length;
        return syncCardSectionLinks(template, removeSectionRows(section, selected));
      });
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
    cellCount, rowCount, templateCount: affectedDesigns.size,
  };
}
