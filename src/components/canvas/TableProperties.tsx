"use client";

import { useState, type ReactNode } from "react";
import {
  AlignCenter, AlignJustify, AlignLeft, AlignRight, ClipboardPaste, Columns3, Copy,
  Merge, PanelBottom, PanelTop, Plus, Rows3, Scan, SquareSplitHorizontal, Table2,
  Trash2, type LucideIcon,
} from "lucide-react";
import {
  MAX_TABLE_COLUMNS, MAX_TABLE_ROWS, TABLE_HEADER, TABLE_LABEL, tableMergeAt,
  tableRange, tableColumnLetter, type CanvasTable, type TableAddress,
} from "@/lib/canvas/table";
import { copyTableCell, pasteTableCell } from "@/lib/canvas/table-cell-clipboard";
import { pendingTemplateEdits } from "@/lib/canvas/text-editing-session";
import { getNodeDimensions } from "@/lib/layout/geometry";
import { useCanvasStore } from "@/store/canvas-store";
import { useUIStore } from "@/store/ui-store";
import { ExactNumberField } from "./ExactNumberField";
import { PropertyGroup } from "./PropertyGroup";
import { RemoveTableTemplates } from "./RemoveTableTemplates";
import { TableOrderControls } from "./TableOrderControls";

export type TableGroup = "cell" | "row" | "column" | "whole" | "danger";
export type TableSelection = { start: TableAddress; end: TableAddress };
type Removal = "text" | "cells" | "table" | "row" | "column";

function Group({ group, panel, label, description, summary, icon, children }: {
  group: TableGroup;
  panel: TablePropertiesProps["panel"];
  label: string;
  description?: string;
  summary?: string;
  icon: LucideIcon;
  children: ReactNode;
}) {
  if (!panel) return <>{children}</>;
  return <div data-table-group={group}>
    <PropertyGroup label={label} icon={icon} description={description} summary={summary}
      open={panel.active === group} onOpenChange={open => panel.change(open ? group : null)}
      bodyClassName="table-group-body space-y-2">
      {children}
    </PropertyGroup>
  </div>;
}

function TableDimensions({ nodeId }: { nodeId: string }) {
  const node = useCanvasStore(state => state.nodes.find(item => item.id === nodeId));
  if (!node) return null;
  const dimensions = getNodeDimensions(node);
  return <div className="grid grid-cols-2 gap-2">
    {(["width", "height"] as const).map(axis => <label key={axis} className="space-y-1">
      <span>{axis === "width" ? "Table width (px)" : "Table height (px)"}</span>
      <ExactNumberField label={`Selected item ${axis}`} value={dimensions[axis]} allowClear={false}
        min={axis === "width" ? 60 : 40} max={axis === "width" ? 4096 : 6000}
        onCommit={value => {
          if (value === undefined) return;
          const state = useCanvasStore.getState();
          state.setNodeSize(nodeId, { ...dimensions, [axis]: value });
          if (axis === "height") state.updateNodeData(nodeId, { tableMinHeight: value });
        }} />
    </label>)}
  </div>;
}

// The copy is local to this board. An editor may still hold uncommitted field
// values when a sidebar action starts, so read the source after flushing.
function CellCopy({ address, current, write, label }: {
  address: TableAddress; label: string;
  current: () => CanvasTable; write: (table: CanvasTable) => void;
}) {
  const copied = useUIStore(state => state.copiedTableCell);
  const cancel = () => useUIStore.setState({ copiedTableCell: null });
  if (!copied) return <button type="button" onClick={() => {
    pendingTemplateEdits.flush();
    useUIStore.setState({ copiedTableCell: copyTableCell(current(), address) });
  }}><Copy size={14} />Copy cell</button>;
  return <div className="col-span-2 grid grid-cols-2 gap-1.5">
    <p role="status" className="col-span-2 text-foreground/70">Choose a destination cell. Pasting replaces its contents.</p>
    <button type="button" onClick={cancel}>Cancel copy</button>
    <button type="button" aria-label="Paste here" title={`Paste into ${label}`} className="text-primary" onClick={() => {
      pendingTemplateEdits.flush();
      const source = current();
      const next = pasteTableCell(source, address, copied);
      if (next !== source) { write(next); cancel(); }
    }}><ClipboardPaste size={14} />Paste here</button>
  </div>;
}

function RemovalActions({ nodeId, actions, onRemove, docked, children }: {
  nodeId: string;
  actions: { id: Removal; title: string; label: string; disabled?: boolean }[];
  onRemove: (key: Removal) => void;
  docked: boolean;
  children?: ReactNode;
}) {
  const [pending, setPending] = useState<Removal | null>(null);
  const selectedText = useUIStore(state => state.activeTextSelection?.nodeId === nodeId && state.activeTextSelection.hasSelection);
  const target = actions.find(item => item.id === (pending === "text" ? "cells" : pending));
  if (target) return <div className="space-y-2">
    <p role="alert" className="font-medium">{pending === "text" ? "Clear selected text" : target.title}?</p>
    <p className="text-foreground/70">{target.id === "table" ? "All visible cells, headings and footers will be emptied. The table and its templates stay in place." :
      target.id === "cells" ? pending === "text" ? "Only the highlighted text will be removed." : "The selected values will be cleared. Templates stay in place." : "The contents will be removed too."} Undo restores this change.</p>
    <div className="grid grid-cols-2 gap-2">
      <button type="button" onClick={() => setPending(null)}>Cancel</button>
      <button type="button" data-table-confirm disabled={target.disabled || (pending === "text" && !selectedText)} className="text-destructive"
        onMouseDown={event => { if (target.id === "cells") event.preventDefault(); }} onClick={() => {
        setPending(null);
        if (pending) onRemove(pending);
      }}>{target.id === "row" || target.id === "column" ? "Delete" : "Clear"}</button>
    </div>
  </div>;
  return <>
    <div className={docked ? "grid grid-cols-2 gap-2" : "contents"}>
      {actions.map(({ id, title, label, disabled }) =>
        <button key={id} type="button" aria-label={label} disabled={disabled}
          className={id === "cells" || id === "table" ? "col-span-2" : actions.length === 1 ? "col-span-2 text-destructive" : undefined}
          onMouseDown={event => { if (id === "cells") event.preventDefault(); }}
          onClick={() => {
            const action = id === "cells" && selectedText ? "text" : id;
            if (docked) setPending(action);
            else onRemove(action);
          }}>{id === "cells" && selectedText ? "Clear selected text" : title}</button>)}
    </div>
    {children}
  </>;
}

interface TablePropertiesProps {
  nodeId: string;
  table: CanvasTable;
  current: () => CanvasTable;
  write: (table: CanvasTable) => void;
  panel?: { active: TableGroup | null; change: (next: TableGroup | null) => void };
  selection: TableSelection | null;
  wholeTable: boolean;
  selectedCount: number;
  pickingRange: boolean;
  setPickingRange: (value: boolean) => void;
  selectSingle: () => void;
  selectAxis: (axis: "row" | "column") => void;
  selectWholeTable: () => void;
  merge: (split: boolean) => void;
  addRow: () => void;
  addColumn: (side?: "left" | "right") => void;
  insertRow: (rowId: string, direction: "above" | "below") => void;
  setHeight: (rowId: string, height?: number) => void;
  selectedWidth: number;
  fitAllRows: () => void;
  fitAllColumns: () => void;
  setWidth: (columnId: string, width?: number) => void;
  addBand: (band: "heading" | "footer") => void;
  setVisibility: (axis: "header" | "labels", visible: boolean) => void;
  remove: (action: Removal) => void;
  children: ReactNode;
}

export function TableProperties({
  nodeId, table, current, write, panel, selection, selectedCount, wholeTable, pickingRange,
  setPickingRange, selectSingle, selectAxis, selectWholeTable, merge, addRow, addColumn, insertRow,
  setHeight, selectedWidth, setWidth, fitAllRows, fitAllColumns, addBand, setVisibility, remove, children,
}: TablePropertiesProps) {
  const docked = !!panel;
  const pair = docked ? "grid grid-cols-2 gap-2" : "contents";
  const sizeLine = docked ? "grid grid-cols-[1fr_auto] items-center gap-2" : "contents";
  const cell = selection?.start;
  const row = table.rows.find(item => item.id === cell?.rowId);
  const body = table.rows.filter(item => !item.aboveHeader && !item.footer);
  const bodyRow = row ? body.indexOf(row) : -1;
  const colIndex = table.columns.findIndex(item => item.id === cell?.columnId);
  const col = table.columns[colIndex];
  const labelColumn = cell?.columnId === TABLE_LABEL;
  const header = cell?.rowId === TABLE_HEADER;
  const rowName = row?.aboveHeader ? "Heading " + (table.rows.filter(r => r.aboveHeader).indexOf(row) + 1)
    : row?.footer ? "Footer " + (table.rows.filter(r => r.footer).indexOf(row) + 1)
    : bodyRow >= 0 ? "Row " + (bodyRow + 1) : header ? "Column headers" : "Row";
  const column = labelColumn ? "Row labels" : col ? "Column " + tableColumnLetter(colIndex) : "Column";
  const merged = cell && tableMergeAt(table, cell);
  const single = cell && !wholeTable && selectedCount === 1 && !merged;
  const name = wholeTable ? "All cells" : selectedCount > 1 ? `${selectedCount} cells`
    : merged ? "Merged cell" : header ? labelColumn ? "Corner cell" : column + " header"
    : labelColumn ? rowName + " label" : col && bodyRow >= 0 ? "Cell " + tableColumnLetter(colIndex) + (bodyRow + 1)
    : row ? rowName + " cell" : "Cells";
  const canMerge = !!selection && selectedCount > 1 && !!tableRange(table, selection.start, selection.end);
  const rowLimit = table.rows.length >= MAX_TABLE_ROWS;
  const columnLimit = table.columns.length >= MAX_TABLE_COLUMNS;
  const minHeight = header ? table.headerMinHeight : row?.minHeight;
  const source = [table.showRowLabels && row?.label, table.showHeaderRow !== false && col?.name].filter(Boolean).join(" · ");
  const selectedAlign = cell && single ? (header ? col?.textAlign : row?.cellAlign?.[cell.columnId]) : undefined;
  const rowTarget = !wholeTable && (row || header) && cell;
  const band = row?.aboveHeader || row?.footer;
  const deleteTitle = "Delete " + rowName.toLowerCase();
  const rowRemoval = rowTarget && row ? {
    id: "row" as const, title: deleteTitle, label: band ? deleteTitle : "Delete row", disabled: table.rows.length <= 1,
  } : undefined;
  const columnTarget = !wholeTable && cell && (col || labelColumn) ? cell : undefined;
  const available = selectedCount > 1 || merged;
  return <>
    <Group panel={panel} group="cell" label={name} icon={Scan} description="Align, copy, merge or split">
      {docked && !cell && <p className="text-foreground/70">Choose a cell in the table to edit it.</p>}
      {docked && single && source && <p className="break-words text-[13px] text-foreground/75">{source}</p>}
      {cell && <div className={docked ? "flex flex-wrap items-center justify-between gap-2" : "flex items-center gap-1"} role="group" aria-label="Align selected cells">
        <span>{docked ? "Text alignment" : "Selected cells"}</span>
        <div className={docked ? "grid grid-cols-4 gap-1" : "contents"}>
          {([["left", AlignLeft], ["center", AlignCenter], ["right", AlignRight], ["justify", AlignJustify]] as const).map(([align, Icon]) =>
            <button key={align} type="button" aria-label={"Align selected cells " + align} title={align === "justify" ? "Justify" : "Align " + align}
              aria-pressed={selectedAlign === align}
              onClick={() => window.dispatchEvent(new CustomEvent("vidya:align-table-cells", { detail: { nodeIds: [nodeId], value: align } }))}>
              {docked ? <Icon size={15} aria-hidden /> : align}
            </button>)}
        </div>
      </div>}
      <div className={pair}>
        {docked && cell && <button type="button" aria-pressed={pickingRange} onClick={() => selectedCount > 1 || wholeTable ? selectSingle() : setPickingRange(!pickingRange)}>
          <Scan size={14} />{pickingRange ? "Cancel" : selectedCount > 1 || wholeTable ? "One cell" : "Select range"}
        </button>}
        {docked && single && !pickingRange && <CellCopy address={cell} current={current} write={write} label={name} />}
        {(canMerge || !docked) && <button type="button" disabled={!canMerge} onClick={() => merge(false)}><Merge size={14} />Merge cells</button>}
        {(merged || !docked) && <button type="button" disabled={!merged} onClick={() => merge(true)}><SquareSplitHorizontal size={14} />Split cells</button>}
      </div>
      {docked && pickingRange && <p role="status" className="text-primary">Select the last cell of the range.</p>}
      {docked && !pickingRange && available && !merged && !canMerge && <p className="text-foreground/70">Choose cells within the same table section to merge them.</p>}
    </Group>
    <Group panel={panel} group="row" label={rowTarget ? rowName : "Row"} icon={Rows3}
      description={header ? "Fit height or select column names" : band && rowTarget ? "Move, fit height or delete" : "Insert, move or fit height"} summary={rowTarget ? minHeight ? `Min. ${Math.round(minHeight)} px` : "Auto" : undefined}>
      {docked && rowTarget && table.showRowLabels && row?.label && <p className="break-words text-[13px] text-foreground/75">{row.label}</p>}
      {rowTarget && <div className={docked ? "space-y-2" : "contents"} role="group" aria-label="Row sizing and order">
        {row && <div className={pair}>
          {(["above","below"] as const).map(side => <button key={side} type="button" aria-label={`Insert row ${side}`} disabled={rowLimit} onClick={() => insertRow(row.id, side)}>
            <Plus size={14} />Insert {side}
          </button>)}
        </div>}
        {row && <TableOrderControls nodeId={nodeId} target={rowTarget} axis="row" docked={docked} />}
        <div className={sizeLine}>
          <label className="grid grid-cols-[1fr_4.5rem] items-center gap-1">Min. height (px)
            <ExactNumberField key={rowTarget.rowId} label="Row minimum height" min={0} max={10000} value={minHeight}
              onCommit={value => setHeight(rowTarget.rowId, value)} />
          </label>
          <button type="button" onClick={() => setHeight(rowTarget.rowId)}>Auto-fit row</button>
        </div>
      </div>}
      <div className={pair}>
        <button type="button" disabled={rowLimit} title="Append a row" onClick={addRow}><Plus size={14} />Add row</button>
        {docked && rowTarget && <button type="button" onClick={() => selectAxis("row")}>Select row</button>}
      </div>
      {rowTarget && row && <label className="flex items-center gap-2">
        <input type="checkbox" checked={!!row.header} onChange={event => {
          const source = current();
          write({ ...source, rows: source.rows.map(item => item.id === row.id ? { ...item, header: event.target.checked, cellHeaders: undefined } : item) });
        }} />Style this row as a header
      </label>}
      {docked && band && rowRemoval && selection?.start.rowId === selection?.end.rowId &&
        <RemovalActions key={row.id} nodeId={nodeId} actions={[rowRemoval]} onRemove={remove} docked />}
    </Group>
    <Group panel={panel} group="column" label={columnTarget ? column : "Column"} icon={Columns3}
      description={labelColumn ? "Fit width or select the labels" : "Insert, move or fit width"} summary={columnTarget ? `${selectedWidth} px` : undefined}>
      {docked && columnTarget && table.showHeaderRow !== false && col?.name && <p className="break-words text-[13px] text-foreground/75">{col.name}</p>}
      {columnTarget && <div className={docked ? "space-y-2" : "contents"} role="group" aria-label="Column sizing and order">
        {docked && col && <div className={pair}>
          {(["left","right"] as const).map(side => <button key={side} type="button" aria-label={`Insert column ${side}`} disabled={columnLimit} onClick={() => addColumn(side)}>
            <Plus size={14} />Insert {side}
          </button>)}
        </div>}
        {col && <TableOrderControls nodeId={nodeId} target={columnTarget} axis="column" docked={docked} />}
        <div className={sizeLine}>
          <label className="grid grid-cols-[1fr_4.5rem] items-center gap-1">Width (px)
            <ExactNumberField key={columnTarget.columnId} label="Column width" min={60} max={4000} allowClear={false}
              value={selectedWidth} onCommit={value => setWidth(columnTarget.columnId, value)} />
          </label>
          <button type="button" onClick={() => setWidth(columnTarget.columnId)}>Fit content</button>
        </div>
      </div>}
      <div className={pair}>
        <button type="button" disabled={columnLimit} title="Append a column" onClick={() => addColumn()}><Plus size={14} />Add column</button>
        {columnTarget && <button type="button" disabled={!body.length} onClick={() => selectAxis("column")}>Select column</button>}
      </div>
    </Group>
    <Group panel={panel} group="whole" label="Whole table" icon={Table2} description="Headings, labels, sizing and layout">
      <div className={pair}>
        <button type="button" disabled={rowLimit} onClick={() => addBand("heading")}><PanelTop size={14} />Add heading</button>
        <button type="button" disabled={rowLimit} onClick={() => addBand("footer")}><PanelBottom size={14} />Add footer</button>
      </div>
      <div className={pair}>
        <label className="flex items-center gap-2" title="Show or hide column names without changing the table heading"><input type="checkbox" aria-label="Column headers" checked={table.showHeaderRow !== false} onChange={event => setVisibility("header", event.target.checked)} />Column headers</label>
        <label className="flex items-center gap-2"><input type="checkbox" aria-label="Row labels" checked={!!table.showRowLabels} onChange={event => setVisibility("labels", event.target.checked)} />Row labels</label>
      </div>
      <div className={pair}>
        {docked && <button type="button" onClick={fitAllRows} title="Reset the table height and fit every visible row to its content">Fit all rows</button>}
        {docked && <button type="button" onClick={fitAllColumns}>Fit all columns</button>}
        <button type="button" className="col-span-2" aria-pressed={wholeTable} onClick={selectWholeTable}>Select whole table</button>
      </div>
      {children}
      {docked && <TableDimensions nodeId={nodeId} />}
    </Group>
    <Group panel={panel} group="danger" label="Clear or delete" icon={Trash2} description="Contents, rows, columns and templates">
      <RemovalActions nodeId={nodeId} key={JSON.stringify(selection)} onRemove={remove} docked={docked} actions={[
        ...cell && !wholeTable ? [{ id: "cells" as const, title: "Clear " + name[0].toLowerCase() + name.slice(1), label: "Clear selected content" }] : [],
        ...rowRemoval ? [rowRemoval] : [],
        ...columnTarget && col ? [{ id: "column" as const, title: "Delete column " + tableColumnLetter(colIndex), label: "Delete column", disabled: table.columns.length <= 1 }] : [],
        { id: "table", title: "Clear table contents", label: "Clear table contents" },
      ]}>
        {docked && <RemoveTableTemplates nodeId={nodeId} compact />}
      </RemovalActions>
    </Group>
  </>;
}
