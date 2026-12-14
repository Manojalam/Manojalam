"use client";

import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { CanvasTable } from "@/lib/canvas/table";

type Axis = "column" | "row";
type Handle = { key: string; axis: Axis; id: string; left: number; top: number; width: number; height: number; edge?: boolean };

/** Measure real grid tracks, independently of merged header/body cells. */
export function TableGridResizeHandles({ tableRef, revision, zoom, onStart, onFit }: {
  tableRef: RefObject<HTMLTableElement | null>; revision: CanvasTable; zoom: number;
  onStart: (axis: Axis, id: string) => (delta: number, history: boolean) => void;
  onFit: (axis: Axis, id: string) => void;
}) {
  const [handles, setHandles] = useState<Handle[]>([]);
  const cleanup = useRef<(() => void) | null>(null);
  useLayoutEffect(() => () => cleanup.current?.(), []);
  useLayoutEffect(() => {
    const table = tableRef.current;
    const root = table?.closest<HTMLElement>('[data-id]');
    if (!table || !root) return;
    const measure = () => {
      const origin = root.getBoundingClientRect();
      const scale = origin.width / root.offsetWidth || 1;
      const rect = table.getBoundingClientRect();
      const cols = Array.from(table.querySelectorAll<HTMLTableColElement>('col[data-grid-column]'));
      const rows = Array.from(table.querySelectorAll<HTMLTableRowElement>('tr[data-grid-row]'));
      const next: Handle[] = [];
      cols.forEach(col => {
        const box = col.getBoundingClientRect();
        // Outside the bottom edge: still available if every row spans this boundary.
        next.push({ key: `column-${col.dataset.gridColumn}`, axis: 'column', id: col.dataset.gridColumn!, edge: true, left: (box.right - origin.left) / scale - 4, top: (rect.bottom - origin.top) / scale + 6, width: 8, height: 12 });
      });
      rows.forEach(row => {
        const box = row.getBoundingClientRect();
        next.push({ key: `row-${row.dataset.gridRow}`, axis: 'row', id: row.dataset.gridRow!, edge: true, left: (rect.right - origin.left) / scale + 6, top: (box.bottom - origin.top) / scale - 4, width: 12, height: 8 });
      });
      table.querySelectorAll<HTMLTableCellElement>('[data-cell-row][data-cell-column]').forEach(cell => {
        const box = cell.getBoundingClientRect();
        const col = cols[cols.findIndex(col => col.dataset.gridColumn === cell.dataset.cellColumn) + cell.colSpan - 1];
        const row = rows[rows.findIndex(row => row.dataset.gridRow === cell.dataset.cellRow) + cell.rowSpan - 1];
        const key = `${cell.dataset.cellRow}-${cell.dataset.cellColumn}`;
        if (col) next.push({ key: `${key}-column`, axis: 'column', id: col.dataset.gridColumn!, left: (box.right - origin.left) / scale - 4, top: (box.top - origin.top) / scale + 4, width: 8, height: Math.max(0, box.height / scale - 8) });
        if (row) next.push({ key: `${key}-row`, axis: 'row', id: row.dataset.gridRow!, left: (box.left - origin.left) / scale + 4, top: (box.bottom - origin.top) / scale - 4, width: Math.max(0, box.width / scale - 8), height: 8 });
      });
      setHandles(previous => JSON.stringify(previous) === JSON.stringify(next) ? previous : next);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(table);
    table.querySelectorAll('tr, col').forEach(element => observer.observe(element));
    return () => observer.disconnect();
  }, [tableRef, revision, zoom]);
  return <div data-export-ignore className="pointer-events-none absolute inset-0 z-30">
    {handles.map(handle => <div key={handle.key} data-grid-resize={handle.axis} data-track-id={handle.id} data-grid-edge={handle.edge || undefined}
      role="separator" aria-label={`Resize ${handle.axis} ${handle.id}`} aria-orientation={handle.axis === 'column' ? 'vertical' : 'horizontal'}
      title={`Drag to resize ${handle.axis}; double-click to fit content`}
      className={`nodrag nopan pointer-events-auto absolute touch-none select-none hover:bg-primary/50 ${handle.axis === 'column' ? 'cursor-col-resize' : 'cursor-row-resize'} ${handle.edge ? 'rounded bg-primary/20' : ''}`}
      style={{ left: handle.left, top: handle.top, width: handle.width, height: handle.height }}
      onClick={event => event.stopPropagation()}
      onDoubleClick={event => { event.preventDefault(); event.stopPropagation(); onFit(handle.axis, handle.id); }}
      onPointerDown={event => {
        if (event.button !== 0) return;
        event.stopPropagation();
        cleanup.current?.();
        const start = handle.axis === 'column' ? event.clientX : event.clientY;
        const resize = onStart(handle.axis, handle.id);
        let history = true;
        const move = (e: PointerEvent) => {
          if (e.pointerId !== event.pointerId) return;
          const delta = ((handle.axis === 'column' ? e.clientX : e.clientY) - start) / zoom;
          if (history && Math.abs(delta) < 1) return;
          resize(delta, history); history = false;
        };
        const end = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', end); window.removeEventListener('pointercancel', end); cleanup.current = null; };
        cleanup.current = end;
        window.addEventListener('pointermove', move); window.addEventListener('pointerup', end); window.addEventListener('pointercancel', end);
      }} />)}
  </div>;
}
