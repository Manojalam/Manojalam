import type { CanvasTable } from "./table";

/** Resize the grid's authored dimensions, rather than leaving old column/row
 * minimums behind to force the outer node back to its previous size. */
export function resizeTableGrid(table: CanvasTable, width: number, heightScale: number): CanvasTable {
  const weights = [...(table.showRowLabels ? [table.labelWidth ?? 120] : []), ...table.columns.map(column => column.width ?? 120)];
  const widths = weights.map(() => 60);
  let remaining = Math.max(width, weights.length * 60);
  let pending = weights.map((_, index) => index);
  while (pending.length) {
    const total = pending.reduce((sum, index) => sum + weights[index], 0);
    const clamped = pending.filter(index => remaining * weights[index] / total < 60);
    if (!clamped.length) {
      for (const index of pending) widths[index] = remaining * weights[index] / total;
      break;
    }
    remaining -= clamped.length * 60;
    pending = pending.filter(index => !clamped.includes(index));
  }
  const offset = table.showRowLabels ? 1 : 0;
  return { ...table,
    ...(table.headerMinHeight ? { headerMinHeight: table.headerMinHeight * heightScale } : {}),
    ...(table.showRowLabels ? { labelWidth: widths[0] } : {}),
    columns: table.columns.map((column, index) => ({ ...column, width: widths[index + offset] })),
    rows: table.rows.map(row => row.minHeight ? { ...row, minHeight: Math.max(0, row.minHeight * heightScale) } : row),
  };
}
