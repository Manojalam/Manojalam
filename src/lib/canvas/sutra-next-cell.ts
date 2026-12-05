import type { Node } from "@xyflow/react";
import { tableMergeAt, tableRowOrder, type CanvasTable, type TableAddress } from "./table";

export type SutraAdvance = "stay" | "across" | "down";

/** Visit visible merge anchors once, without creating cells or wrapping to the beginning. */
export function nextSutraTableCell(table: CanvasTable, current: TableAddress, direction: SutraAdvance): TableAddress | undefined {
  if (direction === "stay") return;
  const rows = tableRowOrder(table);
  const columns = table.columns.map(column => column.id);
  const addresses = direction === "down"
    ? columns.flatMap(columnId => rows.map(rowId => ({ rowId, columnId })))
    : rows.flatMap(rowId => columns.map(columnId => ({ rowId, columnId })));
  const seen = new Set<string>();
  const cells = addresses.map(address => {
    const merge = tableMergeAt(table, address);
    return merge ? { rowId: merge.rowIds[0], columnId: merge.columnIds[0] } : address;
  }).filter(address => {
    const key = JSON.stringify(address);
    if (seen.has(key)) return false;
    seen.add(key); return true;
  });
  const merge = tableMergeAt(table, current);
  const anchor = merge ? { rowId: merge.rowIds[0], columnId: merge.columnIds[0] } : current;
  const index = cells.findIndex(cell => cell.rowId === anchor.rowId && cell.columnId === anchor.columnId);
  return index < 0 ? undefined : cells[index + 1];
}

/** Matrix navigation stays within the current sibling group and follows its visible layout. */
export function nextSutraMatrixCell(nodes: Node[], current: Node, direction: SutraAdvance): Node | undefined {
  if (direction === "stay" || !current.data.matrixCell || !current.data.parentId) return;
  const siblings = nodes.filter(node => node.data.matrixCell && !node.hidden && node.data.parentId === current.data.parentId && node.data.matrixRootId === current.data.matrixRootId)
    .sort((a, b) => direction === "down"
      ? a.position.x - b.position.x || a.position.y - b.position.y || a.id.localeCompare(b.id)
      : a.position.y - b.position.y || a.position.x - b.position.x || a.id.localeCompare(b.id));
  const index = siblings.findIndex(node => node.id === current.id);
  return index < 0 ? undefined : siblings[index + 1];
}
