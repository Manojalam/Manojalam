import type { TableAddress } from "./table";

/** The same physical addresses delimit search, highlighting and replacements.
 * An empty selection must stay empty if a row or column is removed. */
export function tableSearchScope(cells: readonly TableAddress[]): Map<string, Set<string>> {
  const rows = new Map<string, Set<string>>();
  for (const { rowId, columnId } of cells) {
    let columns = rows.get(rowId);
    if (!columns) rows.set(rowId, columns = new Set());
    columns.add(columnId);
  }
  return rows;
}
