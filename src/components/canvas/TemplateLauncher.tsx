"use client";

import { useId, useMemo, useState, type ReactNode } from "react";
import { ChevronDown, Keyboard, Layers, Library, type LucideIcon } from "lucide-react";
import { useCanvasStore } from "@/store/canvas-store";
import { useUIStore } from "@/store/ui-store";
import { objectTemplateFields, readFieldTemplates, supportsContentTemplate } from "@/lib/canvas/apply-content-template";
import { normalizeCardTemplates } from "@/lib/canvas/card-templates";
import { findConnectorLabelOwnerEdge } from "@/lib/canvas/connector-junction";
import { radialTemplateFields } from "@/lib/canvas/radial-template";
import { getCellTemplate, hasTableCell, readTable, TABLE_HEADER, TABLE_LABEL, type CanvasTable, type TableAddress } from "@/lib/canvas/table";
import type { RadialChartData } from "@/lib/types";
import { CardTemplatesPanel } from "./CardTemplatesPanel";
import { ContentCollapseControls } from "./ContentCollapseControls";
import { CrossBoardTemplateLibrary } from "./CrossBoardTemplateLibrary";
import { LiveTemplateSyncSwitch } from "./LiveTemplateSyncSwitch";
import { RemoveAppliedTemplate } from "./RemoveAppliedTemplate";
import { RemoveTableTemplates } from "./RemoveTableTemplates";
import { TemplateContentActions } from "./TemplateContentActions";

/** Closed sections have no subscriptions, value clones or cross-board requests. */
function PanelSection({ name, icon: Icon, label, children }: {
  name: string; icon: LucideIcon; label: string; children: ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  return <details name={name} onToggle={event => setExpanded(event.currentTarget.open)} className="group/pane">
    <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2.5 rounded-md px-2 py-2 text-[13px] font-medium outline-offset-[-2px] hover:bg-foreground/5 group-open/pane:text-primary [&::-webkit-details-marker]:hidden">
      <Icon size={16} className="opacity-75" aria-hidden />{label}
      <ChevronDown size={15} aria-hidden className="ml-auto opacity-60 transition-transform group-open/pane:rotate-180" />
    </summary>
    {expanded && <div className="px-2 pb-3 pt-1">{children}</div>}
  </details>;
}

const shortcuts = [
  ["Next field or repeat row", "Tab"],
  ["Previous field", "Shift+Tab"],
  ["Next template row", "Ctrl+Enter"],
  ["Repeat field", "Alt+Enter"],
  ["Repeat group", "Alt+Shift+Enter"],
  ["Cycle sūtra results", "Tab"],
  ["Choose sūtra", "Enter"],
  ["Finish editing", "Esc"],
];

function tableScope(table: CanvasTable, cell: TableAddress | undefined, count: number) {
  if (count > 1) return count + " cells selected";
  if (!cell) return "Table";
  if (cell.rowId === TABLE_HEADER) return "Column heading";
  const row = table.rows.find(item => item.id === cell.rowId);
  if (row?.aboveHeader) return "Table heading";
  if (row?.footer) return "Table footer";
  const index = table.rows.filter(item => !item.aboveHeader).findIndex(item => item.id === cell.rowId) + 1;
  if (cell.columnId === TABLE_LABEL) return "Row " + index + " label";
  const column = table.columns.findIndex(item => item.id === cell.columnId) + 1;
  return "Row " + index + " · Column " + column;
}

export function TemplateLauncher() {
  const group = useId();
  const ids = useCanvasStore(state => state.selectedNodeIds);
  const edgeIds = useCanvasStore(state => state.selectedEdgeIds);
  const selected = useCanvasStore(state => ids.length === 1 ? state.nodes.find(node => node.id === ids[0]) : undefined);
  const connectors = !ids.length && edgeIds.length > 0;
  const edge = useCanvasStore(state => connectors && edgeIds.length === 1 ? findConnectorLabelOwnerEdge(state.edges, edgeIds[0]) : undefined);
  const data = selected?.data ?? edge?.data;
  const viewer = useCanvasStore(state => state.board?.accessRole === "viewer");
  const layerLocked = useCanvasStore(state => state.layers.some(layer => layer.id === data?.layerId && layer.locked));
  const presenting = useUIStore(state => state.presentationMode);
  const locked = viewer || presenting || layerLocked || !!data?.locked;
  const target = useUIStore(state => state.selectedTableCell ?? state.fillingTableColumn);
  const range = useUIStore(state => state.selectedTableCells);
  const table = selected?.type === "table" ? readTable(selected.data.table) : undefined;
  const count = table ? range.filter(item => item.nodeId === selected?.id).length : 0;
  const cell = table && count <= 1 && target?.rowId && target.nodeId === selected?.id && hasTableCell(table, target.columnId, target.rowId)
    ? { rowId: target.rowId, columnId: target.columnId } : undefined;
  const selectedField = useUIStore(state => state.selectedObjectField);
  const fields = selected ? objectTemplateFields(selected) : [];
  const field = selectedField && selectedField.nodeId === selected?.id && fields.includes(selectedField.field) ? selectedField.field : fields[0];
  const chart = selected?.data.radialChart as RadialChartData | undefined;
  const labels = chart?.enabled ? radialTemplateFields(chart) : undefined;
  const cardId = !table && !field && typeof selected?.data.cardTemplateId === "string" ? selected.data.cardTemplateId : undefined;
  const saved = useCanvasStore(state => state.settings.cardTemplates?.find(template => template.id === cardId));
  const snapshot = selected?.data.cardTemplateSnapshot;
  const fallback = useMemo(() => cardId && !saved ? normalizeCardTemplates([snapshot])[0] : undefined, [cardId, saved, snapshot]);
  const applied = table ? cell && getCellTemplate(table, cell.columnId, cell.rowId)?.template
    : edge ? readFieldTemplates(edge.data ?? {}).label?.template
    : field && selected ? readFieldTemplates(selected.data)[field]?.template : saved ?? fallback;
  const scope = table ? tableScope(table, cell, count)
    : connectors ? edgeIds.length === 1 ? "Connector" : edgeIds.length + " connectors"
    : !ids.length ? "This board" : ids.length > 1 ? ids.length + " objects selected"
    : data?.matrixCell || data?.matrixRootId || data?.layoutMode === "matrix" ? "Matrix cell" : field ? "Object field" : "Selected object";
  const contextKey = JSON.stringify([ids, edgeIds, cell?.rowId, cell?.columnId, field, applied?.id]);
  const canApply = connectors || ids.length > 1 || !!(selected && supportsContentTemplate(selected) && (!table || cell || count > 1));
  const inPlace = applied && !data?.freeCardLayout;
  const edit = () => {
    if (locked || !inPlace) return;
    if (edge) window.dispatchEvent(new CustomEvent("vidya:fill-label", { detail: edge.id }));
    else if (selected && (cell || field)) window.dispatchEvent(new CustomEvent("vidya:fill-template", { detail: { nodeId: selected.id, ...cell, field } }));
    else if (selected) useUIStore.getState().setFillingCardNodeId(selected.id);
  };
  return <div className="min-w-0 text-xs" onKeyDown={event => {
    // Let controls handle Tab, Enter and Space without invoking board shortcuts.
    if (!event.ctrlKey && !event.metaKey && event.key !== "Escape") event.stopPropagation();
  }}>
    <CardTemplatesPanel key={applied ? contextKey : "unassigned"} scope={scope} applied={applied} connectors={connectors}
      canApply={canApply} edit={inPlace ? edit : undefined} locked={locked} readOnly={viewer || presenting}
      hint={table && !cell && count <= 1 ? "Click a cell or Shift-click a range to apply a template."
        : data?.freeCardLayout ? "This object uses a free layout. Edit its text on the board."
        : locked && selected ? "Unlock the selection to edit it." : undefined}>
      {selected && fields.length > 1 && <label className="flex min-w-0 items-center gap-3 font-medium">
        <span className="shrink-0">Apply to</span>
        <select value={field} className="h-8 min-w-0 flex-1 truncate rounded-md border border-border bg-card px-2" onChange={event => {
          useUIStore.setState({ selectedObjectField: { nodeId: selected.id, field: event.target.value } });
        }}>
          {fields.map(name => <option key={name} value={name}>{labels?.get(name) ?? (name === "iast" ? "IAST" : name[0].toUpperCase() + name.slice(1).replace(/[A-Z]/g, letter => " " + letter.toLowerCase()))}</option>)}
        </select>
      </label>}
    </CardTemplatesPanel>
    {selected && <ContentCollapseControls key={selected.id} nodeId={selected.id} compact />}
    <div className="mx-3 divide-y divide-foreground/10 border-y border-foreground/10">
      {selected && inPlace && !field && !locked && <PanelSection key={contextKey} name={group} icon={Layers} label="Sections and values">
        <TemplateContentActions nodeId={selected.id} cell={cell} />
      </PanelSection>}
      <PanelSection name={group} icon={Library} label="From other boards">
        <CrossBoardTemplateLibrary />
      </PanelSection>
      <PanelSection name={group} icon={Keyboard} label="Keyboard shortcuts">
        <dl className="space-y-2">
          {shortcuts.map(([description, keys]) => <div key={description} className="flex items-center justify-between gap-2">
            <dt className="text-foreground/80">{description}</dt>
            <dd><kbd className="whitespace-nowrap rounded border border-foreground/15 bg-card px-1.5 py-0.5 font-sans text-[11px]">{keys}</kbd></dd>
          </div>)}
        </dl>
      </PanelSection>
      <LiveTemplateSyncSwitch compact />
    </div>
    {selected && (applied || table || cardId) && <div className="space-y-1 p-3">
      {(applied || cardId) && <RemoveAppliedTemplate key={contextKey} nodeId={selected.id} cell={cell} field={field} compact
        onRemoved={() => useUIStore.setState({ fillingTableColumn: null })} />}
      {table && <RemoveTableTemplates key={selected.id} nodeId={selected.id} compact />}
    </div>}
  </div>;
}
