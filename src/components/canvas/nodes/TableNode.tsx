"use client";
import { resolveSurfaceStyle } from "@/lib/style-utils";
import { objectTextDefaults, OBJECT_TEXT_DEFAULTS_CLASS } from "@/lib/canvas/object-text-style";

import { memo, useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type ComponentProps, type TextareaHTMLAttributes } from "react";
import { toast } from "sonner";
import { advanceSutraTableCell } from "@/lib/canvas/sutra-next-cell";
import { tableTextTemplate } from "@/lib/canvas/table-text-format";
import { moveTableRow, readTable } from "@/lib/canvas/table";
import { resizeTableGrid } from "@/lib/canvas/table-resize";
import { TableGridResizeHandles } from "./TableGridResizeHandles";
import { TableOrderControls } from "../TableOrderControls";
import { PropertyGroup } from "../PropertyGroup";
import { createPortal } from "react-dom";
import { NodeResizeControl, type NodeProps } from "@xyflow/react";
import { AlignCenter, AlignJustify, AlignLeft, AlignRight, ArrowLeftRight, ChevronDown, GripVertical, PanelTop, Plus, Rows3, Scan, Trash2 } from "lucide-react";
import { useCanvasStore } from "@/store/canvas-store";
import { useUIStore } from "@/store/ui-store";
import { NodeHandles } from "./NodeHandles";
import { NodeQuickActions } from "./NodeQuickActions";
import { plainTextToRichText, richTextToPlainText } from "@/lib/canvas/rich-text-paste";
import { textEntryPoint, type TextEntryTarget } from "@/lib/canvas/text-entry";
import { RichTextEditor } from "../RichTextEditor";
import { renderCardSections } from "@/lib/canvas/card-templates";
import { InlineTemplateEditor } from "../InlineTemplateEditor";
import { convertTableLayout, type TableConversion } from "@/lib/canvas/table-transform";
import { FONT_OPTIONS } from "@/lib/fonts";
import { objectRotationStyle } from "@/lib/canvas/object-rotation";
import { useNodeManualResize } from "./useNodeManualResize";
import { clearTableCells, addTableFooter, moveTableColumn, getCellTemplate, updateCellSections, TABLE_HEADER, TABLE_LABEL, tableRowOrder, tableMergeAt, tableRange, mergeTableCells, splitTableCells, addTableHeading, type TableAddress, tableMinimumWidth, tableTemplateDesign, addTableColumn, addTableRow, MAX_TABLE_COLUMNS, MAX_TABLE_ROWS, normalizeTable, parseTablePaste, pasteTableCells, removeTableColumn, removeTableRow, tablePlainText, type CanvasTable } from "@/lib/canvas/table";

function TableInput(props: TextareaHTMLAttributes<HTMLTextAreaElement> & { "data-row": string; "data-column": string }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const searching = useUIStore(state => state.searchPanelOpen);
  useLayoutEffect(() => {
    const input = ref.current;
    if (!input) return;
    const fit = () => { input.style.height = "0px"; input.style.height = `${Math.max(36, input.scrollHeight)}px`; };
    fit();
    const observer = new ResizeObserver(() => { if (input.clientWidth !== lastWidth) { lastWidth = input.clientWidth; fit(); } });
    let lastWidth = input.clientWidth;
    observer.observe(input);
    return () => observer.disconnect();
  }, [props.value]);
  const style = { font: "inherit", lineHeight: "inherit", textAlign: "inherit", ...props.style } as const;
  return <div className="relative">
    <textarea {...props} ref={ref} data-table-input rows={1} className="peer nodrag nopan nowheel block w-full resize-none overflow-hidden bg-transparent px-2 py-2 outline-none focus:bg-primary/5 focus:ring-2 focus:ring-inset focus:ring-primary" style={style} />
    {/* Native textareas can't paint CSS Highlight ranges. Only the highlight
        colors are visible on this search-only copy of a cell's extra text. */}
    {searching && <div aria-hidden="true" data-table-search-text data-export-ignore
      data-row={props["data-row"]} data-column={props["data-column"]}
      className="pointer-events-none absolute inset-0 overflow-hidden whitespace-pre-wrap break-words px-2 py-2 text-transparent select-none peer-focus:hidden"
      style={{ ...style, backgroundColor: "transparent" }}>{props.value}</div>}
  </div>;
}

// The floating toolbar shares the actions, but does not need sidebar sections.
function TableToolGroup({ docked, ...props }: ComponentProps<typeof PropertyGroup> & { docked: boolean }) {
  return docked ? <PropertyGroup defaultOpen {...props}
    bodyClassName="[&_button]:flex [&_button]:min-h-8 [&_button]:min-w-0 [&_button]:items-center [&_button]:justify-center [&_button]:gap-1 [&_button]:rounded-md [&_button]:border [&_button]:px-2 [&_button]:py-1 [&_button]:font-medium [&_button:enabled:hover]:bg-muted [&_button:disabled]:opacity-40 [&_button[aria-pressed=true]]:border-primary [&_button[aria-pressed=true]]:bg-primary/10 [&_button[aria-pressed=true]]:text-primary" /> : <>{props.children}</>;
}

function TableNodeComponent({ id, data, selected, width: nodeWidth }: NodeProps) {
  const resizeControls = useNodeManualResize(id);
  const resizeStart = useRef<{ table: CanvasTable; height: number } | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const tableElement = useRef<HTMLTableElement>(null);
  const toolbar = useRef<HTMLDivElement>(null);
  const toolsHost = useUIStore(state => state.objectToolsHost);
  const dockedTools = toolsHost?.nodeId === id ? toolsHost.element : null;
  const [toolbarBelow, setToolbarBelow] = useState(false);
  useLayoutEffect(() => {
    if (!selected || dockedTools) return;
    const update = () => setToolbarBelow((root.current?.getBoundingClientRect().top ?? 0) < 100 + (toolbar.current?.getBoundingClientRect().height ?? 100));
    update();
    const observer = new ResizeObserver(update);
    if (toolbar.current) observer.observe(toolbar.current);
    window.addEventListener("resize", update);
    return () => { observer.disconnect(); window.removeEventListener("resize", update); };
  }, [selected, dockedTools]);
  const table = readTable(data.table);
  const [reshapeColumns, setReshapeColumns] = useState("1");
  const [reshapeOrder, setReshapeOrder] = useState<"rows" | "columns">("rows");
  const [conversionError, setConversionError] = useState("");
  const [selection, setSelection] = useState<{ start: TableAddress; end: TableAddress } | null>(null);
  const [toolbarOffset, setToolbarOffset] = useState({ x: 0, y: 0 });
  const [editingCell, setEditingCell] = useState<string | null>(null);
  const [editFocusPoint, setEditFocusPoint] = useState<TextEntryTarget | null>(null);
  const range = selection ? tableRange(table, selection.start, selection.end, "select") : undefined;
  const multipleCells = !!range && range.rowIds.length * range.columnIds.length > 1;
  const selectedAddresses = selected && range ? range.rowIds.flatMap(rowId => range.columnIds.map(columnId => {
    const merge = tableMergeAt(table, { rowId, columnId });
    return { nodeId: id, rowId: merge?.rowIds[0] ?? rowId, columnId: merge?.columnIds[0] ?? columnId };
  })) : [];
  const uniqueCells = [...new Map(selectedAddresses.map(cell => [`${cell.rowId}:${cell.columnId}`, cell])).values()];
  const selectionKey = JSON.stringify(uniqueCells);
  useEffect(() => {
    const cells = JSON.parse(selectionKey) as { nodeId: string; rowId: string; columnId: string }[];
    if (cells.length || useUIStore.getState().selectedTableCells[0]?.nodeId === id) useUIStore.setState({ selectedTableCells: cells });
    return () => { if (useUIStore.getState().selectedTableCells[0]?.nodeId === id) useUIStore.setState({ selectedTableCells: [] }); };
  }, [id, selectionKey]);
  const activeRow = table.rows.find(row => row.id === selection?.start.rowId);
  const settings = useCanvasStore(state => state.settings);
  const zoom = useCanvasStore(state => selected ? state.viewport.zoom : 1);
  const viewer = useCanvasStore(state => state.board?.accessRole === "viewer");
  const layerLocked = useCanvasStore(state => state.layers.some(layer => layer.id === data.layerId && layer.locked));
  const presentation = useUIStore(state => state.presentationMode);
  const propertiesTab = useUIStore(state => state.propertiesTab);
  const wholeTable = useUIStore(state => state.wholeTableNodeId === id);
  useEffect(() => {
    if (!selected && useUIStore.getState().wholeTableNodeId === id) useUIStore.setState({ wholeTableNodeId: null });
  }, [selected, id]);
  const editable = !viewer && !layerLocked && !data.locked && !presentation;
  const tableBorderWidth = typeof data.borderWidth === "number" ? Math.max(0, data.borderWidth) : 1;
  const selectedRow = selection?.start.rowId;
  const selectedColumn = selection?.start.columnId;
  const enterTextCell = useEffectEvent((row: string, column: string) => {
    const source = tableMergeAt(table, { rowId: row, columnId: column });
    const rowId = source?.rowIds[0] ?? row;
    const columnId = source?.columnIds[0] ?? column;
    if (getCellTemplate(table, columnId, rowId)) return;
    setEditFocusPoint(null);
    setEditingCell(`${rowId}:${columnId}`);
  });
  useEffect(() => {
    if (selected && editable && !wholeTable && !multipleCells && propertiesTab === "text" && selectedRow && selectedColumn) {
      const frame = requestAnimationFrame(() => enterTextCell(selectedRow, selectedColumn));
      return () => cancelAnimationFrame(frame);
    }
  }, [selected, editable, wholeTable, multipleCells, propertiesTab, selectedRow, selectedColumn]);
  const editingHistory = useRef(false);
  const focus = (rowId: string, columnId: string) => requestAnimationFrame(() => {
    const target = Array.from(root.current?.querySelectorAll<HTMLElement>("[data-row][data-column]") ?? []).find(input => input.dataset.row === rowId && input.dataset.column === columnId);
    target?.focus();
  });
  const openCell = (columnId: string, rowId: string) => {
    if (!editable || !getCellTemplate(table, columnId, rowId)) return;
    useUIStore.setState({ fillingCardNodeId: null, fillingTableColumn: { nodeId: id, columnId, rowId } });
  };
  const current = () => normalizeTable(useCanvasStore.getState().nodes.find(node => node.id === id)?.data.table);
  const write = (next: CanvasTable, history = true) => {
    const state = useCanvasStore.getState();
    const node = state.nodes.find(node => node.id === id);
    if (!editable || !node || node.data.locked || state.board?.accessRole === "viewer" || state.layers.some(layer => layer.id === node.data.layerId && layer.locked) || useUIStore.getState().presentationMode) return;
    if (history) state.pushHistory();
    state.updateNodeData(id, { table: next, text: tablePlainText(next) });
    if (typeof node.data.sampleDesignId === "string") state.updateSampleTemplate(node.data.sampleDesignId, { table: tableTemplateDesign(next) }, false);
    const minWidth = tableMinimumWidth(next, Number(node.data.fontSize) || settings.defaultFontSize);
    if (Number(node.style?.width) < minWidth) {
      state.setNodes(nodes => nodes.map(item => item.id === id ? { ...item, style: { ...item.style, width: Math.max(Number(item.style?.width) || 600, minWidth) } } : item));
    }
  };
  const convert = (operation: TableConversion) => {
    if (!editable) return;
    const result = convertTableLayout(current(), operation);
    setConversionError(result.error || "");
    if (!result.table) return;
    const next = result.table;
    write(next);
    setSelection(null); setEditingCell(null); useUIStore.setState({ selectedTableCell: null });
    if (useUIStore.getState().fillingTableColumn?.nodeId === id) useUIStore.setState({ fillingTableColumn: null });
    const state = useCanvasStore.getState();
    state.setNodes(nodes => nodes.map(node => node.id === id ? { ...node, data: { ...node.data, tableMinHeight: 0 }, style: { ...node.style, width: Math.max(240, tableMinimumWidth(next, Number(data.fontSize) || settings.defaultFontSize)), height: 80 } } : node));
  };
  const columnWidth = (columnId: string) => {
    const col = Array.from(tableElement.current?.querySelectorAll<HTMLElement>('col[data-grid-column]') ?? []).find(col => col.dataset.gridColumn === columnId);
    return col?.offsetWidth || (columnId === TABLE_LABEL ? table.labelWidth : table.columns.find(column => column.id === columnId)?.width) || 120;
  };
  const renderedRowHeights = () => Object.fromEntries(Array.from(tableElement.current?.querySelectorAll<HTMLTableRowElement>('tr[data-grid-row]') ?? []).map(row => [row.dataset.gridRow!, row.getBoundingClientRect().height / useCanvasStore.getState().viewport.zoom]));
  const resizeRow = (rowId: string, height: number | undefined, heights: Record<string, number>, history = true) => {
    const next = current();
    const clamped = height === undefined ? undefined : Math.max(0, Math.min(10000, height));
    // Freeze other rendered rows before removing the outer minimum, so resizing
    // one row does not redistribute spare height throughout the whole table.
    next.headerMinHeight = rowId === TABLE_HEADER ? clamped : heights[TABLE_HEADER];
    next.rows = next.rows.map(row => ({ ...row, minHeight: row.id === rowId ? clamped : heights[row.id] ?? row.minHeight }));
    write(next, history);
    useCanvasStore.getState().updateNodeData(id, { tableMinHeight: 0 });
  };
  const fitRow = (rowId: string) => resizeRow(rowId, undefined, renderedRowHeights());
  const resizeColumn = (columnId: string, width: number, history = true) => {
    if (!Number.isFinite(width)) return;
    const next = current();
    next.columns = next.columns.map(column => ({ ...column, width: column.id === columnId ? Math.max(60, Math.min(4000, width)) : columnWidth(column.id) }));
    if (next.showRowLabels) next.labelWidth = columnId === TABLE_LABEL ? Math.max(60, Math.min(4000, width)) : columnWidth(TABLE_LABEL);
    write(next, history);
    const total = next.columns.reduce((sum, column) => sum + column.width!, next.showRowLabels ? next.labelWidth! : 0);
    useCanvasStore.getState().setNodes(nodes => nodes.map(node => node.id === id ? { ...node, style: { ...node.style, width: total + tableBorderWidth * 2 } } : node));
  };
  const fitColumn = (columnId: string, history = true) => {
    const measurement = document.createElement("div");
    Object.assign(measurement.style, { position: "fixed", left: "-10000px", width: "max-content", whiteSpace: "pre" });
    document.body.append(measurement);
    let width = 60;
    for (const cell of Array.from(tableElement.current?.querySelectorAll<HTMLElement>("[data-cell-column]") ?? [])) {
      if (cell.dataset.cellColumn !== columnId || Number(cell.getAttribute("colspan")) > 1) continue;
      measurement.style.font = getComputedStyle(cell).font;
      const input = cell.querySelector("textarea");
      measurement.replaceChildren();
      if (input) measurement.textContent = input.value;
      else {
        const content = cell.querySelector(".tiptap");
        if (content) {
          const clone = content.cloneNode(true) as HTMLElement;
          clone.querySelectorAll<HTMLElement>("*").forEach(element => Object.assign(element.style, { whiteSpace: "pre", width: "auto", maxWidth: "none" }));
          Object.assign(clone.style, { width: "max-content", maxWidth: "none", whiteSpace: "pre" });
          measurement.append(clone);
        } else measurement.textContent = cell.textContent;
      }
      width = Math.max(width, measurement.getBoundingClientRect().width + 24);
    }
    measurement.remove(); resizeColumn(columnId, Math.min(1600, Math.ceil(width)), history);
  };
  const fitToggledColumn = useEffectEvent((columnId: string) => {
    useCanvasStore.getState().updateNodeData(id, { tableMinHeight: 0 });
    fitColumn(columnId, false);
  });
  useLayoutEffect(() => {
    const element = tableElement.current;
    if (!element) return;
    let frame = 0;
    const resize = (event: Event) => {
      const cell = (event.target as HTMLElement).closest<HTMLElement>("[data-cell-column]");
      if (!cell) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        fitToggledColumn(cell.dataset.cellColumn!);
      });
    };
    element.addEventListener("template-row-toggled", resize);
    return () => { element.removeEventListener("template-row-toggled", resize); cancelAnimationFrame(frame); };
  }, [id]);
  const beginTyping = () => { if (!editingHistory.current && editable) { useCanvasStore.getState().pushHistory(); editingHistory.current = true; } };
  const addRow = (after?: number) => { const before = current(); const next = addTableRow(before, after); if (after !== undefined && before.rows[after]?.aboveHeader) { next.rows[after + 1].aboveHeader = true; next.rows[after + 1].header = true; } write(next); focus(next.rows[Math.min((after ?? next.rows.length - 2) + 1, next.rows.length - 1)].id, next.showRowLabels ? TABLE_LABEL : next.columns[0].id); };
  const insertRow = (rowId: string, direction: "above" | "below") => {
    const before = current();
    if (before.rows.length >= MAX_TABLE_ROWS) return;
    const index = before.rows.findIndex(row => row.id === rowId);
    if (index < 0) return;
    const source = before.rows[index];
    const after = index - (direction === "above" ? 1 : 0);
    const next = addTableRow(before, after);
    const inserted = next.rows[after + 1];
    if (source.aboveHeader) { inserted.aboveHeader = true; inserted.header = true; }
    if (source.footer) inserted.footer = true;
    write(next);
    selectCell({ rowId: inserted.id, columnId: selection?.start.columnId ?? next.columns[0].id });
  };
  const color = typeof data.borderColor === "string" ? data.borderColor : "#94a3b8";
  const defaultFont = FONT_OPTIONS.find(font => font.label === settings.defaultFont)?.value ?? `${settings.defaultFont}, system-ui, sans-serif`;
  const minimumWidth = tableMinimumWidth(table, Number(data.fontSize) || settings.defaultFontSize);
  useLayoutEffect(() => {
    const element = tableElement.current;
    if (!element) return;
    let frame = 0;
    const fit = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const state = useCanvasStore.getState();
        const node = state.nodes.find(item => item.id === id);
        if (!node || node.resizing) return;
        // Editor tools live outside the table and do not affect its content bounds.
        const width = Math.max(Number(node.style?.width) || node.width || 0, minimumWidth);
        // A saved outer height is a measurement, not an explicit minimum. In
        // particular, loading an already-collapsed template must shrink too.
        const collapsed = element.querySelector('[data-template-collapsed="true"]');
        const minimumHeight = !collapsed && typeof node.data.tableMinHeight === "number" ? node.data.tableMinHeight : 0;
        // Apply the authored height to the cell grid as well as the outer node.
        // An explicit height distributes spare space among rows; "auto" lets
        // collapsed content shrink without feeding the measured height back in.
        element.style.height = minimumHeight > 0 ? `${Math.max(0, minimumHeight - tableBorderWidth * 2)}px` : "";
        const height = Math.ceil(element.offsetHeight + tableBorderWidth * 2);
        const nextHeight = Math.max(minimumHeight, height);
        if (width === Number(node.style?.width) && nextHeight === Number(node.style?.height)) return;
        const fitNodes = (nodes: typeof state.nodes) => nodes.map(item => item.id === id ? { ...item, data: { ...item.data, tableMinHeight: minimumHeight }, style: { ...item.style, width, height: nextHeight } } : item);
        // Measurements of a saved board are local rendering work, just like
        // React Flow's dimension callbacks, including after an earlier save.
        const passiveMeasurement = state.board?.accessRole === "viewer"
          || (state.hasHydratedBoard && state.saveStatus === "saved");
        if (passiveMeasurement) useCanvasStore.setState({ nodes: fitNodes(state.nodes) });
        else state.setNodes(fitNodes);
      });
    };
    const observer = new ResizeObserver(fit);
    observer.observe(element);
    fit();
    return () => { cancelAnimationFrame(frame); observer.disconnect(); };
  }, [id, minimumWidth, nodeWidth, data.tableMinHeight, tableBorderWidth]);
  const selectCell = (address: TableAddress, extend = false, openTemplate = true) => {
    if (extend) { setEditingCell(null); setEditFocusPoint(null); }
    useUIStore.setState({ wholeTableNodeId: null });
    setSelection(previous => ({ start: extend && previous ? previous.start : address, end: address }));
    const target = !extend ? { nodeId: id, ...address } : null;
    // Keep the form's target in step even when navigating in Text mode or
    // focusing a cell's extra text without opening its template form.
    const hasTemplate = target && getCellTemplate(table, target.columnId, target.rowId);
    useUIStore.setState({ tableTextCell: { nodeId: id, ...address }, selectedTableCell: target, fillingTableColumn: hasTemplate ? target : null });
    if (openTemplate && !extend) openCell(address.columnId, address.rowId);
  };
  const selectWholeTable = () => {
    (document.activeElement as HTMLElement | null)?.blur();
    const rows = tableRowOrder(current());
    const columns = [...(current().showRowLabels ? [TABLE_LABEL] : []), ...current().columns.map(column => column.id)];
    setSelection({ start: { rowId: rows[0], columnId: columns[0] }, end: { rowId: rows.at(-1)!, columnId: columns.at(-1)! } });
    setEditingCell(null);
    setEditFocusPoint(null);
    useUIStore.setState({ wholeTableNodeId: id, activeTextSelection: null, tableTextCell: null, selectedTableCell: null, fillingTableColumn: null });
  };
  const selectColumn = () => {
    if (!selection) return;
    const rows = current().rows.filter(row => !row.aboveHeader && !row.footer);
    if (!rows.length) return;
    (document.activeElement as HTMLElement | null)?.blur();
    const columnId = selection.start.columnId;
    setSelection({ start: { rowId: rows[0].id, columnId }, end: { rowId: rows.at(-1)!.id, columnId } });
    setEditingCell(null);
    setEditFocusPoint(null);
    useUIStore.setState({ wholeTableNodeId: null, activeTextSelection: null, tableTextCell: null, selectedTableCell: null, fillingTableColumn: null });
  };
  const deleteRow = (rowId: string) => {
    if (!editable) return;
    (document.activeElement as HTMLElement | null)?.blur();
    const before = current();
    if (before.rows.length <= 1 || !before.rows.some(row => row.id === rowId)) return;
    const order = tableRowOrder(before).filter(id => id !== TABLE_HEADER);
    const remaining = order.filter(id => id !== rowId);
    const nextRowId = remaining[Math.min(order.indexOf(rowId), remaining.length - 1)];
    const next = removeTableRow(before, rowId);
    write(next);
    setEditingCell(null);
    setEditFocusPoint(null);
    selectCell({ rowId: nextRowId, columnId: next.showRowLabels ? TABLE_LABEL : next.columns[0].id }, false, false);
  };
  const deleteColumn = (columnId: string) => {
    if (!editable) return;
    (document.activeElement as HTMLElement | null)?.blur();
    const before = current();
    const index = before.columns.findIndex(column => column.id === columnId);
    if (index < 0 || before.columns.length <= 1) return;
    const next = removeTableColumn(before, columnId);
    write(next);
    setEditingCell(null);
    setEditFocusPoint(null);
    selectCell({ rowId: selection?.start.rowId ?? tableRowOrder(next)[0], columnId: next.columns[Math.min(index, next.columns.length - 1)].id }, false, false);
  };
  const updateText = (address: TableAddress, text: string) => {
    beginTyping();
    const next = current();
    if (address.rowId === TABLE_HEADER) {
      if (address.columnId === TABLE_LABEL) write({ ...next, labelHeader: text, labelHeaderRichText: undefined }, false);
      else write({ ...next, columns: next.columns.map(column => column.id === address.columnId ? { ...column, name: text, richText: undefined } : column) }, false);
    } else write({ ...next, rows: next.rows.map(row => {
      if (row.id !== address.rowId) return row;
      if (address.columnId === TABLE_LABEL) return { ...row, label: text, labelRichText: undefined };
      const richCells = { ...row.richCells };
      delete richCells[address.columnId];
      return { ...row, richCells, cells: row.cells.map((value, index) => next.columns[index].id === address.columnId ? text : value) };
    }) }, false);
  };
  const columns = [...(table.showRowLabels ? [TABLE_LABEL] : []), ...table.columns.map(column => column.id)];
  const rowOrder = tableRowOrder(table);
  const columnWeights = columns.map(id => id === TABLE_LABEL ? table.labelWidth ?? 120 : table.columns.find(column => column.id === id)?.width ?? 120);
  const selectedWidth = selection ? Math.round((nodeWidth || minimumWidth) * columnWeights[columns.indexOf(selection.start.columnId)] / columnWeights.reduce((sum, width) => sum + width, 0)) : 120;
  const handleCellCommand = useEffectEvent((event: Event) => {
    const detail = (event as CustomEvent).detail;
    if (event.type === "vidya:fill-template") {
      if (!editable || detail?.nodeId !== id || !getCellTemplate(table, detail.columnId, detail.rowId)) return;
      selectCell({ columnId: detail.columnId, rowId: detail.rowId });
      setEditFocusPoint(detail.fieldInstance ? { fieldInstance: detail.fieldInstance } : null);
      setEditingCell(`${detail.rowId}:${detail.columnId}`);
      return;
    }
    if (!selected || !detail?.nodeIds?.includes(id)) return;
    if (!editable) return;
    event.preventDefault();
    if (event.type === "vidya:select-whole-table") { selectWholeTable(); return; }
    if (event.type === "vidya:move-table-axis") {
      if ((detail.direction !== -1 && detail.direction !== 1) || !detail.cell || (detail.axis !== "row" && detail.axis !== "column")) return;
      (document.activeElement as HTMLElement | null)?.blur();
      const table = current();
      const next = detail.axis === "row" ? moveTableRow(table, detail.cell.rowId, detail.direction, detail.cell.columnId) : moveTableColumn(table, detail.cell.columnId, detail.direction);
      if (next !== table) { write(next); selectCell(detail.cell, false, false); }
      return;
    }
    if (event.type === "vidya:select-sutra-table-cell") {
      if (detail.direction !== "across" && detail.direction !== "down") return;
      const table = current();
      if (!detail.from || !table.columns.some(column => column.id === detail.from.columnId) || !tableRowOrder(table).includes(detail.from.rowId)) return;
      const result = advanceSutraTableCell(table, detail.from, detail.direction);
      const address = result.address;
      if (!address) { toast.info("The table has reached its row limit. Staying here."); return; }
      if (result.table !== table) write(result.table);
      selectCell(address, false, false);
      setEditingCell(null);
      return;
    }
    const next = current();
    const selectedRange = wholeTable || !selection
      ? { rowIds: tableRowOrder(next), columnIds: [...(next.showRowLabels ? [TABLE_LABEL] : []), ...next.columns.map(column => column.id)] }
      : tableRange(next, selection.start, selection.end, "select");
    if (!selectedRange) return;
    if (event.type === "vidya:clear-table-cells") write(clearTableCells(next, selectedRange));
    else if (event.type === "vidya:vertical-align-table-cells" && ["top", "middle", "bottom"].includes(detail.value)) {
      const cellVerticalAlign = { ...next.cellVerticalAlign };
      for (const rowId of selectedRange.rowIds) cellVerticalAlign[rowId] = { ...cellVerticalAlign[rowId], ...Object.fromEntries(selectedRange.columnIds.map(columnId => [columnId, detail.value])) };
      write({ ...next, cellVerticalAlign });
      if (wholeTable || !selection) useCanvasStore.getState().updateNodeData(id, { textVerticalAlign: detail.value });
    }
    else if (["left", "center", "right", "justify"].includes(detail.value)) {
      write({ ...next, columns: selectedRange.rowIds.includes(TABLE_HEADER) ? next.columns.map(column => selectedRange.columnIds.includes(column.id) ? { ...column, textAlign: detail.value } : column) : next.columns, rows: next.rows.map(row => !selectedRange.rowIds.includes(row.id) ? row : { ...row, cellAlign: { ...row.cellAlign, ...Object.fromEntries(selectedRange.columnIds.map(columnId => [columnId, detail.value])) } }) });
    }
  });
  useEffect(() => {
    const handle = (event: Event) => handleCellCommand(event);
    window.addEventListener("vidya:fill-template", handle);
    window.addEventListener("vidya:clear-table-cells", handle);
    window.addEventListener("vidya:select-whole-table", handle);
    window.addEventListener("vidya:move-table-axis", handle);
    window.addEventListener("vidya:select-sutra-table-cell", handle);
    window.addEventListener("vidya:align-table-cells", handle);
    window.addEventListener("vidya:vertical-align-table-cells", handle);
    return () => { window.removeEventListener("vidya:fill-template", handle); window.removeEventListener("vidya:move-table-axis", handle); window.removeEventListener("vidya:select-whole-table", handle); window.removeEventListener("vidya:select-sutra-table-cell", handle); window.removeEventListener("vidya:vertical-align-table-cells", handle); window.removeEventListener("vidya:clear-table-cells", handle); window.removeEventListener("vidya:align-table-cells", handle); };
  }, []);
  const renderCell = (rowId: string, columnId: string) => {
    const address = { rowId, columnId };
    const merge = tableMergeAt(table, address);
    if (merge && (merge.rowIds[0] !== rowId || merge.columnIds[0] !== columnId)) return null;
    const row = table.rows.find(row => row.id === rowId);
    const header = rowId === TABLE_HEADER || row?.header || columnId === TABLE_LABEL || !!row?.cellHeaders?.includes(columnId);
    const Cell = header ? "th" : "td";
    const addresses = (merge?.rowIds ?? [rowId]).flatMap(r => (merge?.columnIds ?? [columnId]).map(c => ({ rowId: r, columnId: c })));
    const highlighted = selected && range && range.rowIds.includes(rowId) && range.columnIds.includes(columnId);
    // The outer rounded frame owns the bottom edge, including cells spanning
    // the final row. Only interior row boundaries need a cell border.
    const reachesBottom = (merge?.rowIds.at(-1) ?? rowId) === rowOrder.at(-1);
    return <Cell key={columnId} data-cell-row={rowId} data-cell-column={columnId} data-cell-selected={highlighted ? "true" : undefined} scope={header ? rowId === TABLE_HEADER ? "col" : "row" : undefined} rowSpan={merge?.rowIds.length} colSpan={merge?.columnIds.length}
      className={`nodrag nopan relative ${reachesBottom ? "" : "border-b"} border-r align-top text-left last:border-r-0 ${header ? "bg-muted/50 font-semibold" : ""} ${highlighted ? "ring-2 ring-inset ring-primary" : ""}`}
      style={{ borderColor: color, fontWeight: data.fontWeight === "bold" ? 700 : data.fontWeight === "normal" ? 400 : undefined, textAlign: (data.textAlign as React.CSSProperties["textAlign"]) || "left", verticalAlign: table.cellVerticalAlign?.[rowId]?.[columnId] ?? (data.textVerticalAlign === "middle" ? "middle" : data.textVerticalAlign === "bottom" ? "bottom" : "top") }}
      onPointerDownCapture={event => { if (editable && event.shiftKey && !(event.target as HTMLElement).closest("[contenteditable=true], [data-inline-template], [data-inline-template-popup]")) { event.preventDefault(); event.stopPropagation(); selectCell(address, true); } }}
      onClickCapture={event => { if (editable && event.shiftKey && !(event.target as HTMLElement).closest("[contenteditable=true], [data-inline-template], [data-inline-template-popup]")) { event.preventDefault(); event.stopPropagation(); selectCell(address, true); } }}
      onClick={event => {
        // Selection can reveal controls and move the cell between pointerdown
        // and click. Keep the textarea that received focus active in that case.
        if (document.activeElement instanceof HTMLTextAreaElement && event.currentTarget.contains(document.activeElement)) return;
        if (event.shiftKey || !editable || (event.target as HTMLElement).closest("button, a, input, textarea, select, [data-universal-text-tools]")) return;
        selectCell(address);
        if ((event.target as HTMLElement).closest("[contenteditable=true]")) return;
        const editor = event.currentTarget.querySelector<HTMLElement>('[role="group"][data-row]');
        if (editor) { setEditFocusPoint(null); setEditingCell(`${editor.dataset.row}:${editor.dataset.column}`); }
      }}>
      {addresses.map((source, index) => {
        const sourceRow = table.rows.find(row => row.id === source.rowId);
        const columnIndex = table.columns.findIndex(column => column.id === source.columnId);
        const sourceColumn = table.columns[columnIndex];
        const card = getCellTemplate(table, source.columnId, source.rowId);
        const text = source.rowId === TABLE_HEADER ? source.columnId === TABLE_LABEL ? table.labelHeader ?? (card ? "" : "Row label") : sourceColumn.name : source.columnId === TABLE_LABEL ? sourceRow?.label ?? "" : sourceRow?.cells[columnIndex] ?? "";
        const rich = source.rowId === TABLE_HEADER ? source.columnId === TABLE_LABEL ? table.labelHeaderRichText : sourceColumn?.richText : source.columnId === TABLE_LABEL ? sourceRow?.labelRichText : sourceRow?.richCells?.[source.columnId];
        const activeTextCell = selected && !multipleCells && propertiesTab === "text" && selection?.start.rowId === source.rowId && selection?.start.columnId === source.columnId;
        const cellEditing = !wholeTable && ((!card && activeTextCell) || editingCell === `${source.rowId}:${source.columnId}`);
        if (index && !text && !card) return null;
        const label = source.rowId === TABLE_HEADER ? source.columnId === TABLE_LABEL ? "Row label heading" : `Column ${columnIndex + 1} name` : sourceRow?.footer ? `Footer ${table.rows.filter(row => row.footer).findIndex(row => row.id === source.rowId) + 1}` : sourceRow?.aboveHeader ? `Heading ${table.rows.filter(row => row.aboveHeader).findIndex(row => row.id === source.rowId) + 1}${index ? ` part ${index + 1}` : ""}` : source.columnId === TABLE_LABEL ? `Row ${table.rows.filter(row => !row.aboveHeader).findIndex(row => row.id === source.rowId) + 1} label` : `Row ${table.rows.filter(row => !row.aboveHeader).findIndex(row => row.id === source.rowId) + 1}, ${sourceColumn.name || `column ${columnIndex + 1}`}`;
        return <div key={`${source.rowId}:${source.columnId}`}>
          {card && (() => {
            const template = tableTextTemplate(settings.cardTemplates?.find(item => item.id === card.template.id) ?? card.template, data.tableTextStyle);
            return <div className="min-h-9 p-2 outline-none focus:ring-2 focus:ring-inset focus:ring-primary" tabIndex={editable ? 0 : undefined} role="group" aria-label={`Template text, ${label}`} data-row={source.rowId} data-column={source.columnId}
              onPointerDownCapture={event => {
                if (!editable || event.shiftKey || event.button !== 0 || (event.target as HTMLElement).closest("a, button, [data-inline-template], [data-inline-template-popup], [data-template-toggle]")) return;
                event.preventDefault();
                selectCell(address);
                setEditFocusPoint(textEntryPoint(event));
                setEditingCell(`${source.rowId}:${source.columnId}`);
              }}
              onFocus={event => {
                if (event.target !== event.currentTarget || !editable) return;
                selectCell(address);
                setEditFocusPoint(null);
                setEditingCell(`${source.rowId}:${source.columnId}`);
              }}
              style={{ fontWeight: "normal", fontStyle: "normal", color: template.style.textColor || undefined, fontSize: template.style.fontSize, fontFamily: template.style.fontFamily || undefined }}>
              <div style={editable && cellEditing ? { display: "none" } : undefined} data-export-restore={editable && cellEditing || undefined}>
                <RichTextEditor tableCellText blockAlign={source.rowId === TABLE_HEADER ? sourceColumn?.textAlign : sourceRow?.cellAlign?.[source.columnId]}
                  templateText initialContent={renderCardSections(template, card.sections).richText} editable={false}
                  className="[&_p]:m-0 [&_a]:underline [&_a]:decoration-current" onChange={() => {}} />
              </div>
              {editable && cellEditing && <InlineTemplateEditor key={template.id} template={template} sections={card.sections} initialFocusPoint={editFocusPoint}
                onChange={sections => {
                  const latest = readTable(useCanvasStore.getState().nodes.find(node => node.id === id)?.data.table);
                  const content = getCellTemplate(latest, source.columnId, source.rowId);
                  if (content?.template.id !== template.id) return;
                  write(updateCellSections(latest, source.columnId, source.rowId, sections));
                }}
                onBlur={() => setEditingCell(active => active === `${source.rowId}:${source.columnId}` ? null : active)} />}
            </div>;
          })()}
          {!card ? <div role="group" tabIndex={editable ? 0 : undefined} data-row={source.rowId} data-column={source.columnId} aria-label={label} style={objectTextDefaults(data)} className={`nodrag nopan min-h-10 px-2 py-2 outline-none [&_p]:m-0 ${OBJECT_TEXT_DEFAULTS_CLASS}`}
            onFocus={event => { if (event.target === event.currentTarget && editable) { selectCell(address); setEditingCell(`${source.rowId}:${source.columnId}`); } }}
            onPointerDownCapture={event => { if (!editable || (event.target as HTMLElement).closest("a[href], [contenteditable=true], [data-universal-text-tools]")) return; selectCell(address); setEditFocusPoint({ clientX: event.clientX, clientY: event.clientY }); setEditingCell(`${source.rowId}:${source.columnId}`); }}
            onDoubleClick={event => { if (!editable || (event.target as HTMLElement).closest("[data-universal-text-tools]")) return; event.stopPropagation(); setEditFocusPoint(textEntryPoint(event)); setEditingCell(`${source.rowId}:${source.columnId}`); }}>
            <RichTextEditor tableCellText blockAlign={source.rowId === TABLE_HEADER ? sourceColumn?.textAlign : sourceRow?.cellAlign?.[source.columnId]} nodeId={cellEditing ? id : undefined} initialFocusPoint={editFocusPoint} editable={editable && cellEditing} initialContent={rich && richTextToPlainText(rich) === text ? rich : plainTextToRichText(text)} onBlur={() => { setEditingCell(active => active === `${source.rowId}:${source.columnId}` ? null : active); editingHistory.current = false; }} onChange={html => {
              const next = current(); const target = next.rows.find(row => row.id === source.rowId);
              const index = next.columns.findIndex(column => column.id === source.columnId);
              if (source.rowId === TABLE_HEADER && source.columnId === TABLE_LABEL) { next.labelHeader = richTextToPlainText(html); next.labelHeaderRichText = html; }
              else if (source.rowId === TABLE_HEADER && index >= 0) next.columns[index] = { ...next.columns[index], name: richTextToPlainText(html), richText: html };
              else if (target && source.columnId === TABLE_LABEL) { target.label = richTextToPlainText(html); target.labelRichText = html; }
              else if (target && index >= 0) { target.cells[index] = richTextToPlainText(html); target.richCells = { ...target.richCells, [source.columnId]: html }; }
              else return;
              write(next, !editingHistory.current); editingHistory.current = true;
            }} />
          </div> : !!text && <div>
            {editable && selected && cellEditing && <button type="button" data-export-ignore className="nodrag nopan mx-2 rounded px-2 py-1 text-xs text-muted-foreground hover:text-destructive" onPointerDown={event => event.preventDefault()} onClick={() => { editingHistory.current = false; updateText(source, ""); editingHistory.current = false; }}>Remove extra text</button>}
            <TableInput style={{ textIndent: `${Number(data.firstLineIndent) || 0}em`, paddingLeft: `calc(0.5rem + ${Number(data.paragraphIndent) || 0}em)`, backgroundColor: typeof data.textHighlightColor === "string" ? data.textHighlightColor : undefined }} aria-label={label} data-row={source.rowId} data-column={source.columnId} value={text} readOnly={!editable}
            onFocus={() => { setEditingCell(null); selectCell(address, false, false); }} onBlur={() => { editingHistory.current = false; }} onChange={event => updateText(source, event.target.value)}
            onPaste={event => { if (!editable || source.rowId === TABLE_HEADER || source.columnId === TABLE_LABEL) return; const text = event.clipboardData.getData("text/plain"); if (!text.includes("\t")) return; event.preventDefault(); write(pasteTableCells(current(), table.rows.findIndex(row => row.id === source.rowId), columnIndex, parseTablePaste(text))); }} />
          </div>}
        </div>;
      })}
      {rowId === TABLE_HEADER && columnId !== TABLE_LABEL && selected && editable && <button data-export-ignore type="button" title="Delete column" aria-label={`Delete column ${table.columns.findIndex(column => column.id === columnId) + 1}`} disabled={table.columns.length <= 1} className="absolute -top-5 right-1 rounded bg-background p-1 text-muted-foreground hover:text-destructive disabled:opacity-30" onClick={() => deleteColumn(columnId)}><Trash2 size={12} /></button>}
    </Cell>;
  };
  const renderRow = (rowId: string) => <tr key={rowId} data-grid-row={rowId} className="relative" style={{ height: (rowId === TABLE_HEADER ? table.headerMinHeight : table.rows.find(row => row.id === rowId)?.minHeight) || undefined }}>
    {columns.map(columnId => renderCell(rowId, columnId))}
    {rowId !== TABLE_HEADER && selected && editable && <td data-export-ignore className="absolute -left-8 top-0 flex h-full w-7 items-center justify-center border-0 p-0">
      <button data-delete-row-id={rowId} type="button" title="Delete row" aria-label={`Delete row ${tableRowOrder(table).filter(id => id !== TABLE_HEADER).indexOf(rowId) + 1}`}
        disabled={table.rows.length <= 1} className="nodrag nopan rounded border bg-background p-1 text-muted-foreground hover:text-destructive focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-30"
        onPointerDown={event => event.stopPropagation()} onClick={event => { event.stopPropagation(); deleteRow(rowId); }}><Trash2 size={14} /></button>
    </td>}
  </tr>;
  const docked = !!dockedTools;
  const pair = docked ? "grid grid-cols-2 gap-1.5" : "contents";
  const sizeLine = docked ? "grid grid-cols-[minmax(0,1fr)_minmax(5.5rem,0.65fr)] items-center gap-2" : "contents";
  const tableTools = selected && editable ? <div ref={toolbar} data-universal-text-tools data-export-ignore role="toolbar" aria-label="Table tools"
    className={docked
      ? "nodrag nopan nowheel w-full min-w-0 text-xs"
      : `nodrag nopan nowheel absolute ${toolbarBelow ? "top-full mt-3" : "bottom-full mb-3"} left-0 z-30 flex w-max max-w-[900px] flex-wrap items-center gap-3 rounded-lg border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-xl`}
    style={docked ? undefined : { transform: `translate(${toolbarOffset.x}px, ${toolbarOffset.y}px)` }}
    onPointerDown={event => event.stopPropagation()}>
    <button hidden={docked} type="button" aria-label="Move table toolbar" title="Drag toolbar" className="cursor-grab" onPointerDown={event => {
      event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId);
      const start = { x: event.clientX, y: event.clientY }, origin = toolbarOffset, target = event.currentTarget, zoom = useCanvasStore.getState().viewport.zoom;
      const move = (e: PointerEvent) => setToolbarOffset({ x: origin.x + (e.clientX - start.x) / zoom, y: origin.y + (e.clientY - start.y) / zoom });
      const end = () => { target.removeEventListener("pointermove", move); target.removeEventListener("pointerup", end); target.removeEventListener("pointercancel", end); };
      target.addEventListener("pointermove", move); target.addEventListener("pointerup", end); target.addEventListener("pointercancel", end);
    }}><GripVertical size={16} /></button>
    <TableToolGroup docked={docked} label="Cells" icon={Scan} description="Select, merge, split and align" rememberKey="table-cells">
      {docked && <div className="space-y-1">
        <p className="font-medium">{wholeTable ? "Whole table selected" : uniqueCells.length === 1 ? "1 cell selected" : uniqueCells.length ? `${uniqueCells.length} cells selected` : "Click a cell to select it"}</p>
        <p className="text-muted-foreground">Shift-click another cell to select a range.</p>
      </div>}
      <div className={pair}>
        <button type="button" aria-pressed={wholeTable} onClick={selectWholeTable}>Select whole table</button>
        <button type="button" disabled={!selection} title="Select this column across all body rows, including merged cells" onClick={selectColumn}>Select column</button>
        <button type="button" disabled={!multipleCells} className="hover:text-foreground disabled:opacity-30" onClick={() => { if (selection) write(mergeTableCells(current(), selection.start, selection.end)); }}>Merge cells</button>
        <button type="button" disabled={!selection || !tableMergeAt(table, selection.start)} className="hover:text-foreground disabled:opacity-30" onClick={() => { if (selection) write(splitTableCells(current(), selection.start)); }}>Split cells</button>
      </div>
      {selection && <div className={docked ? "flex flex-wrap items-center justify-between gap-2" : "flex flex-wrap items-center gap-1"} role="group" aria-label="Align selected cells">
        <span>{docked ? "Text alignment" : "Selected cells"}</span>
        <div className={docked ? "grid grid-cols-4 gap-1" : "contents"}>
          {([["left", AlignLeft], ["center", AlignCenter], ["right", AlignRight], ["justify", AlignJustify]] as const).map(([align, Icon]) =>
            <button key={align} type="button" aria-label={"Align selected cells " + align} title={align === "justify" ? "Justify" : "Align " + align}
              onClick={() => window.dispatchEvent(new CustomEvent("vidya:align-table-cells", { detail: { nodeIds: [id], value: align } }))}>
              {docked ? <Icon size={15} aria-hidden="true" /> : align}
            </button>)}
        </div>
      </div>}
    </TableToolGroup>
    <TableToolGroup docked={docked} label="Rows & columns" icon={Rows3} description="Add, resize and move" rememberKey="table-dimensions">
      <div className={pair}>
        <button type="button" disabled={table.rows.length >= MAX_TABLE_ROWS} className="flex items-center gap-1 hover:text-foreground disabled:opacity-30" onClick={() => addRow()}><Plus size={14} />Add row</button>
        <button type="button" disabled={table.columns.length >= MAX_TABLE_COLUMNS} className="flex items-center gap-1 hover:text-foreground disabled:opacity-30" onClick={() => write(addTableColumn(current()))}><Plus size={14} />Add column</button>
      </div>
      {docked && !selection && <p className="text-muted-foreground">Select a cell to resize or move its row and column.</p>}
      {activeRow && <div className={docked ? "space-y-1.5 border-t pt-2" : "contents"} role="group" aria-label="Row sizing and order">
        <div className={sizeLine}>
          <label className="flex items-center justify-between gap-1">{docked ? "Min. height (px)" : "Row minimum height"}
            <input aria-label="Row minimum height" type="number" min={0} max={10000}
              className={docked ? "h-8 w-16 min-w-0 rounded-md border bg-background px-1.5" : "w-20 rounded border bg-background p-1"}
              value={activeRow.minHeight ?? 0} onChange={event => write({ ...current(), rows: current().rows.map(row => row.id === activeRow.id ? { ...row, minHeight: Math.max(0, Math.min(10000, Number(event.target.value))) } : row) })} />
          </label>
          <button type="button" onClick={() => fitRow(activeRow.id)}>Auto-fit row</button>
        </div>
        <div className={pair}>
          <button type="button" disabled={table.rows.length >= MAX_TABLE_ROWS} onClick={() => insertRow(activeRow.id, "above")}>Insert row above</button>
          <button type="button" disabled={table.rows.length >= MAX_TABLE_ROWS} onClick={() => insertRow(activeRow.id, "below")}>Insert row below</button>
        </div>
        <TableOrderControls nodeId={id} axis="row" docked={docked} />
      </div>}
      {selection && <div className={docked ? "space-y-1.5 border-t pt-2" : "flex flex-wrap items-center gap-2"} role="group" aria-label="Column sizing and order">
        <div className={sizeLine}>
          <label className="flex items-center justify-between gap-1">{docked ? "Width (px)" : "Width"}
            <input key={`${selection.start.columnId}:${selectedWidth}`} aria-label="Column width" type="number" min={60} max={4000}
              className={docked ? "h-8 w-16 min-w-0 rounded-md border bg-background px-1.5" : "w-16 rounded border bg-background px-1"} defaultValue={selectedWidth}
              onBlur={event => { if (event.target.value) resizeColumn(selection.start.columnId, Number(event.target.value)); }}
              onKeyDown={event => { event.stopPropagation(); if (event.key === "Enter") event.currentTarget.blur(); }} />
          </label>
          <button type="button" onClick={() => fitColumn(selection.start.columnId)}>Fit content</button>
        </div>
        <TableOrderControls nodeId={id} axis="column" docked={docked} />
      </div>}
    </TableToolGroup>
    <TableToolGroup docked={docked} label="Table structure" icon={PanelTop} description="Headings, labels, footer and layout" rememberKey="table-structure">
      <div className={pair}>
        <button type="button" disabled={table.rows.length >= MAX_TABLE_ROWS} className="hover:text-foreground disabled:opacity-30" onClick={() => { const next = addTableHeading(current()); write(next); const heading = next.rows.filter(row => row.aboveHeader).at(-1)!; focus(heading.id, next.showRowLabels ? TABLE_LABEL : next.columns[0].id); }}>Add heading</button>
        <button type="button" disabled={table.rows.length >= MAX_TABLE_ROWS} onClick={() => { const next = addTableFooter(current()); write(next); const footer = next.rows.at(-1)!; focus(footer.id, next.showRowLabels ? TABLE_LABEL : next.columns[0].id); }}>Add footer</button>
      </div>
      <div className={pair}>
        <label className="flex items-center gap-2"><input type="checkbox" aria-label="Row labels" checked={!!table.showRowLabels} onChange={event => write({ ...current(), showRowLabels: event.target.checked })} />Row labels</label>
        {activeRow && <label className="flex items-center gap-2"><input type="checkbox" aria-label="Header row" checked={!!activeRow.header} onChange={event => write({ ...current(), rows: current().rows.map(row => row.id === activeRow.id ? { ...row, header: event.target.checked, cellHeaders: undefined } : row) })} />Header row</label>}
      </div>
      <details className="group/convert relative">
        <summary className={docked ? "flex cursor-pointer items-center gap-2 border-t pt-2 font-medium hover:text-primary" : "cursor-pointer font-medium"}>
          {docked && <ArrowLeftRight size={14} aria-hidden="true" />}Convert layout
          {docked && <ChevronDown size={14} className="ml-auto group-open/convert:rotate-180" aria-hidden="true" />}
        </summary>
        <div className={docked ? "mt-2 space-y-2 [&>button]:w-full" : "absolute left-0 top-full z-40 mt-2 w-80 space-y-3 rounded-lg border bg-popover p-3 shadow-xl"} onKeyDown={event => event.stopPropagation()}>
          <button type="button" className="rounded border px-2 py-1" onClick={() => convert({ kind: "transpose" })}>Transpose rows / columns</button>
          <p className="text-muted-foreground">Transpose swaps row labels and column headings.</p>
          <label className="block border-t pt-2">Reading order<select aria-label="Reshape reading order" className="mt-1 h-8 w-full min-w-0 rounded border bg-background p-1" value={reshapeOrder} onChange={event => setReshapeOrder(event.target.value as "rows" | "columns")}><option value="rows">Across each row, then next row</option><option value="columns">Down each column, then next column</option></select></label>
          <div className="flex flex-wrap items-center justify-between gap-2"><label>Columns <input aria-label="Reshape column count" className="w-14 rounded border bg-background p-1" type="number" min={1} max={MAX_TABLE_COLUMNS} value={reshapeColumns} onChange={event => setReshapeColumns(event.target.value)} /></label><button type="button" className="rounded border px-2 py-1" onClick={() => convert({ kind: "reshape", columns: Number(reshapeColumns), order: reshapeOrder })}>Reshape</button></div>
          <button type="button" className="rounded border px-2 py-1" onClick={() => { setReshapeColumns("1"); convert({ kind: "reshape", columns: 1, order: reshapeOrder }); }}>Stack into one column</button>
          <p className="text-muted-foreground">Reshaping combines headings and keeps empty cells. Merged cells split, while headings and footers stay separate. Values and templates are kept. Undo restores the layout.</p>
          {conversionError && <p role="alert" className="text-destructive">{conversionError}</p>}
        </div>
      </details>
    </TableToolGroup>
    <TableToolGroup docked={docked} label="Clear or delete" icon={Trash2} description="Clear contents or remove a row or column" rememberKey="table-clear">
      <div className={docked ? "grid grid-cols-2 gap-1.5 [&_button:hover]:text-destructive" : "contents"}>
        {selection && <button type="button" onClick={() => useCanvasStore.getState().clearSelectedContent()}>Clear selected content</button>}
        <button type="button" className={!selection ? "col-span-2" : undefined} onClick={() => {
          selectWholeTable();
          const next = current();
          write(clearTableCells(next, { rowIds: tableRowOrder(next), columnIds: [...(next.showRowLabels ? [TABLE_LABEL] : []), ...next.columns.map(column => column.id)] }));
        }}>Clear table contents</button>
        {activeRow && <button type="button" disabled={table.rows.length <= 1} className="hover:text-destructive disabled:opacity-30" onClick={() => deleteRow(activeRow.id)}>Delete row</button>}
        <button type="button" disabled={!selection || selection.start.columnId === TABLE_LABEL || table.columns.length <= 1} title={!selection ? "Select a cell in the column to delete" : table.columns.length <= 1 ? "Keep at least one column" : "Delete the selected cell's column"} className={activeRow ? "hover:text-destructive disabled:opacity-30" : "col-span-2 hover:text-destructive disabled:opacity-30"} onClick={() => { if (selection) deleteColumn(selection.start.columnId); }}>Delete column</button>
      </div>
    </TableToolGroup>
    {!docked && <span>Shift-click cells to select a range · Tab / arrows → navigate · Enter → new line</span>}
  </div> : null;
  // Modified clicks select whole objects before cell editors can take focus.
  // Shift within an already selected table still extends its cell range.
  const selectsWholeTable = (event: React.MouseEvent | React.PointerEvent) => !(event.target as HTMLElement).closest("a[href]") && (event.ctrlKey || event.metaKey || (event.shiftKey && (!selected || !!(event.target as HTMLElement).closest('[aria-label="Move table"]'))));
  return <div ref={root} className="relative h-full w-full"
    onPointerDownCapture={event => {
      if (!selectsWholeTable(event)) return;
      event.preventDefault(); event.stopPropagation();
    }}
    onClickCapture={event => {
      if (!selectsWholeTable(event)) return;
      event.preventDefault(); event.stopPropagation();
      const state = useCanvasStore.getState();
      const ids = new Set(state.selectedNodeIds);
      if (ids.has(id)) ids.delete(id); else ids.add(id);
      useCanvasStore.setState({ nodes: state.nodes.map(node => ({ ...node, selected: ids.has(node.id) })), selectedNodeIds: [...ids] });
    }} onFocus={() => {
    if (!editable) return;
    const state = useCanvasStore.getState();
    if (!state.selectedNodeIds.includes(id)) useCanvasStore.setState({ nodes: state.nodes.map(node => ({ ...node, selected: node.id === id })), selectedNodeIds: [id], selectedEdgeIds: [] });
  }} style={{ ...objectRotationStyle("table", data), fontFamily: String(data.fontFamily || defaultFont), fontSize: Number(data.fontSize) || settings.defaultFontSize, fontWeight: data.fontWeight === "bold" ? 700 : undefined, fontStyle: data.fontStyle === "italic" ? "italic" : undefined, color: typeof data.textColor === "string" ? data.textColor : undefined, lineHeight: Number(data.lineSpacing) || 1.5, textAlign: (data.textAlign as React.CSSProperties["textAlign"]) || "left", tabSize: Number(data.tabSize) || 4 }}>
    {editable && <button
      type="button"
      data-export-ignore
      aria-label="Move table"
      title="Drag to move the whole table"
      className="nopan absolute bottom-full left-0 z-20 mb-2 flex h-7 touch-none select-none items-center gap-1 rounded-md border border-border bg-popover px-2 text-xs font-medium text-popover-foreground shadow-sm cursor-grab active:cursor-grabbing"
      onPointerDown={() => {
        (document.activeElement as HTMLElement | null)?.blur();
        setEditingCell(null);
      }}
    ><GripVertical className="h-4 w-4" />Move table</button>}
    {selected && editable && <NodeResizeControl minWidth={columns.length * 60 + tableBorderWidth * 2} minHeight={40} position="bottom-right" onResizeStart={() => {
      resizeControls.onResizeStart();
      const node = useCanvasStore.getState().nodes.find(node => node.id === id);
      const source = current();
      // Start from the rendered widths, since columns can already be stretched.
      resizeStart.current = { table: resizeTableGrid(source, Math.max(columns.length * 60, (Number(node?.style?.width) || minimumWidth) - tableBorderWidth * 2), 1), height: Number(node?.style?.height) || 1 };
    }} onResize={(_event, params) => {
      const start = resizeStart.current;
      if (!start) return;
      useCanvasStore.getState().updateNodeData(id, { table: resizeTableGrid(start.table, params.width - tableBorderWidth * 2, params.height / start.height), tableMinHeight: params.height });
      if (tableElement.current) tableElement.current.style.height = `${Math.max(0, params.height - tableBorderWidth * 2)}px`;
    }} onResizeEnd={(event, params) => { resizeStart.current = null; useCanvasStore.getState().updateNodeData(id, { tableMinHeight: params.height }); resizeControls.onResizeEnd(event, params); }} />}
    <NodeHandles nodeId={id} color={color} selected={selected} />
    {editable && <NodeQuickActions nodeId={id} color={color} selected={selected} />}
    {selected && editable && <TableGridResizeHandles tableRef={tableElement} revision={table} zoom={zoom}
      onFit={(axis, trackId) => axis === "column" ? fitColumn(trackId) : fitRow(trackId)}
      onStart={(axis, trackId) => {
        (document.activeElement as HTMLElement | null)?.blur();
        setEditingCell(null);
        const width = columnWidth(trackId);
        const heights = renderedRowHeights();
        return (delta, history) => axis === "column" ? resizeColumn(trackId, width + delta, history) : resizeRow(trackId, (heights[trackId] ?? 0) + delta, heights, history);
      }} />}
    <div className={`flex h-full flex-col rounded-lg border bg-background shadow-sm ${selected ? "ring-2 ring-primary" : ""}`} style={{ borderColor: color, borderWidth: typeof data.borderWidth === "number" ? data.borderWidth : undefined, borderStyle: (data.borderStyle as React.CSSProperties["borderStyle"]) || "solid", ...resolveSurfaceStyle(data) }}>
      <table ref={tableElement} className="w-full shrink-0 border-collapse" style={{ tableLayout: "fixed", height: typeof data.tableMinHeight === "number" && data.tableMinHeight > 0 ? Math.max(0, data.tableMinHeight - tableBorderWidth * 2) : undefined }} aria-label="Editable table" onPasteCapture={event => {
        if ((event.target as Element).closest("[data-inline-template], [data-inline-template-popup]")) return;
        const text = event.clipboardData.getData("text/plain");
        const cell = (event.target as HTMLElement).closest<HTMLElement>("[data-cell-row]");
        if (!editable || !text.includes("\t") || !cell || cell.dataset.cellRow === TABLE_HEADER || cell.dataset.cellColumn === TABLE_LABEL) return;
        event.preventDefault(); event.stopPropagation();
        write(pasteTableCells(current(), table.rows.findIndex(row => row.id === cell.dataset.cellRow), table.columns.findIndex(column => column.id === cell.dataset.cellColumn), parseTablePaste(text)));
      }} onKeyDownCapture={event => {
        if (!editable || event.nativeEvent.isComposing || (event.target as Element).closest("[data-inline-template], [data-inline-template-popup]")) return;
        if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) {
          if (event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return;
          const rawTarget = event.target as HTMLElement;
          const target = rawTarget.closest<HTMLElement>('[data-table-input], [role="group"][data-row]') ?? rawTarget;
          const editor = rawTarget.closest<HTMLElement>('[contenteditable=true]');
          if (editor) {
            const selection = window.getSelection();
            if (!selection?.isCollapsed || !selection.rangeCount) return;
            const before = selection.getRangeAt(0).cloneRange(); before.selectNodeContents(editor); before.setEnd(selection.anchorNode!, selection.anchorOffset);
            const backwards = event.key === "ArrowLeft" || event.key === "ArrowUp";
            if (backwards ? before.toString().length !== 0 : before.toString().length !== (editor.textContent?.length ?? 0)) return;
          }
          if (!target.matches('[data-table-input], [role="group"][data-row]')) return;
          const backwards = event.key === "ArrowLeft" || event.key === "ArrowUp";
          if (target instanceof HTMLTextAreaElement && (target.selectionStart !== target.selectionEnd || target.selectionStart !== (backwards ? 0 : target.value.length))) return;
          const cell = target.closest<HTMLElement>("[data-cell-row]");
          if (!cell) return;
          const vertical = event.key === "ArrowUp" || event.key === "ArrowDown";
          let r = rowOrder.indexOf(cell.dataset.cellRow!), c = columns.indexOf(cell.dataset.cellColumn!);
          while (r >= 0 && c >= 0 && r < rowOrder.length && c < columns.length) {
            if (vertical) r += backwards ? -1 : 1; else c += backwards ? -1 : 1;
            if (r < 0 || c < 0 || r >= rowOrder.length || c >= columns.length) break;
            const merge = tableMergeAt(table, { rowId: rowOrder[r], columnId: columns[c] });
            const targetRow = merge?.rowIds[0] ?? rowOrder[r], targetColumn = merge?.columnIds[0] ?? columns[c];
            const nextCell = Array.from(tableElement.current?.querySelectorAll<HTMLElement>("[data-cell-row]") ?? []).find(item => item.dataset.cellRow === targetRow && item.dataset.cellColumn === targetColumn);
            if (nextCell === cell) continue;
            const next = nextCell?.querySelector<HTMLElement>('[data-table-input], [role="group"][data-row]');
            if (next) { event.preventDefault(); event.stopPropagation(); next.focus(); }
            break;
          }
          return;
        }
        if (event.key !== "Tab") return;
        const targets = Array.from(tableElement.current?.querySelectorAll<HTMLElement>('[data-table-input], [role="group"][data-row]') ?? []);
        const index = targets.indexOf((event.target as HTMLElement).closest<HTMLElement>('[data-table-input], [role="group"][data-row]') ?? event.target as HTMLElement);
        if (index < 0) return;
        const next = targets[index + (event.shiftKey ? -1 : 1)];
        if (next) { event.preventDefault(); event.stopPropagation(); next.focus(); }
        else if (!event.shiftKey && table.rows.length < MAX_TABLE_ROWS) { event.preventDefault(); addRow(); }
      }}>
        <colgroup>{columns.map(columnId => {
          const widths = columns.map(id => id === TABLE_LABEL ? table.labelWidth ?? 120 : table.columns.find(column => column.id === id)?.width ?? 120);
          return <col key={columnId} data-grid-column={columnId} style={{ width: `${widths[columns.indexOf(columnId)] / widths.reduce((sum, width) => sum + width, 0) * 100}%` }} />;
        })}</colgroup>
        <thead>{table.rows.filter(row => row.aboveHeader).map(row => renderRow(row.id))}{renderRow(TABLE_HEADER)}</thead>
        <tbody>{table.rows.filter(row => !row.aboveHeader && !row.footer).map(row => renderRow(row.id))}</tbody>
        {!!table.rows.some(row => row.footer) && <tfoot>{table.rows.filter(row => row.footer).map(row => renderRow(row.id))}</tfoot>}
      </table>
      {dockedTools ? createPortal(tableTools, dockedTools) : tableTools}
    </div>
  </div>;
}

export const TableNode = memo(TableNodeComponent);
