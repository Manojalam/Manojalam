"use client";

import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { useShallow } from "zustand/react/shallow";
import { ContentCollapseControls } from "./ContentCollapseControls";
import { CellSutraLookup } from "./CellSutraLookup";
import { BoardSutraMeaningSize } from "./BoardSutraMeaningSize";
import {
  X, Lock, Unlock, Trash2, Paintbrush, Type, LayoutTemplate, BookOpen, Shapes, Table2,
  Grid2X2, Network, ChartPie, List, Frame, AlignStartVertical, MousePointer2, FolderHeart,
  Blend, Move, type LucideIcon,
} from "lucide-react";
import { PropertyGroup } from "./PropertyGroup";
import { tableColumnLetter, type CanvasTable } from "@/lib/canvas/table";
import { cn } from "@/lib/utils";
import { useCanvasStore } from "@/store/canvas-store";
import { useUIStore } from "@/store/ui-store";
import { CanvasInspector, type InspectorTab } from "./CanvasInspector";
import { CrossBoardTemplateLibrary } from "./CrossBoardTemplateLibrary";
import { SampleTemplatesPanel } from "./SampleTemplatesPanel";
import { BoardStyleTemplatesPanel } from "./BoardStyleTemplatesPanel";
import { TemplateLauncher } from "./TemplateLauncher";
import { SaveBoxTemplateButton } from "./SaveBoxTemplateButton";
import { LayoutPanel } from "./LayoutPanel";
import { CanvasLayersPanel } from "./CanvasLayersPanel";
import { MatrixFoldPanel } from "./MatrixFoldPanel";
import { MatrixCreationControls } from "./MatrixCreationControls";
import { ChildOrderControls } from "./ChildOrderControls";
import { objectPropertiesLabel, supportsShapePadding } from "@/lib/canvas/property-tabs";
import { objectCapabilities } from "@/lib/canvas/object-capabilities";
import { MediaAttachmentMenu } from "./MediaAttachmentMenu";
import { CopyTextButton } from "./CopyTextButton";

function ObjectToolsSlot({ nodeId, hidden }: { nodeId: string; hidden: boolean }) {
  const attach = useCallback((element: HTMLDivElement | null) => {
    if (element) useUIStore.setState({ objectToolsHost: { nodeId, element } });
    else if (useUIStore.getState().objectToolsHost?.nodeId === nodeId) useUIStore.setState({ objectToolsHost: null });
  }, [nodeId]);
  return <div id="properties-table-tools" ref={attach} hidden={hidden} />;
}

function ObjectPosition({ nodeId }: { nodeId: string }) {
  const node = useCanvasStore(state => state.nodes.find(item => item.id === nodeId));
  const readonly = useCanvasStore(state => state.board?.accessRole === "viewer" || state.layers.some(layer => layer.id === node?.data.layerId && layer.locked));
  if (!node) return null;
  return <PropertyGroup label={node.parentId ? "Position within parent" : "Position on board"} icon={Move}
    defaultOpen rememberKey="object-position" bodyClassName="grid grid-cols-2 gap-2 space-y-0">
    {(["x", "y"] as const).map(axis => <label key={axis} className="text-xs uppercase">{axis}<input
      key={node.position[axis]} type="number" step="any" aria-label={`Object position ${axis}`} disabled={readonly || !!node.data.locked}
      className="mt-1 h-8 w-full rounded border bg-background px-2" defaultValue={Math.round(node.position[axis] * 100) / 100}
      onKeyDown={event => { if (event.key === "Enter") event.currentTarget.blur(); }}
      onBlur={event => { const value = Number(event.currentTarget.value); if (!event.currentTarget.value || !Number.isFinite(value) || value === node.position[axis]) return; const state = useCanvasStore.getState(); state.pushHistory(); state.setNodes(items => items.map(item => item.id === nodeId ? { ...item, position: { ...item.position, [axis]: value } } : item)); }}
    /></label>)}
  </PropertyGroup>;
}

const contextIcons: Record<string, LucideIcon> = {
  Table: Table2, Matrix: Grid2X2, Radial: ChartPie, List, Frame,
};
const objectNames: Record<string, string> = {
  text: "Text box", sticky: "Sticky note", image: "Image", shape: "Shape", mindmap: "Mind map",
};

function TableScope({ nodeId, table }: { nodeId: string; table?: CanvasTable }) {
  const cell = useUIStore(state => state.selectedTableCell);
  const count = useUIStore(state => state.selectedTableCells[0]?.nodeId === nodeId ? state.selectedTableCells.length : 0);
  if (count > 1) return <>{count} cells</>;
  if (!table || cell?.nodeId !== nodeId) return <>Table</>;
  const row = table.rows?.filter(item => !item.aboveHeader && !item.footer).findIndex(item => item.id === cell.rowId);
  const column = table.columns?.findIndex(item => item.id === cell.columnId);
  return row >= 0 && column >= 0 ? <>Cell {tableColumnLetter(column)}{row + 1}</> : <>Table</>;
}

/** One fixed navigation header. Each tool uses the available panel height. */
export function BoardEditingPanel({ setToolbarHost }: { setToolbarHost: (host: HTMLDivElement | null) => void }) {
  const ui = useUIStore(useShallow(state => ({
    boardPanel: state.boardPanel,
    propertiesTab: state.propertiesTab,
    layoutPanelOpen: state.layoutPanelOpen,
    layersPanelOpen: state.layersPanelOpen,
    setBoardPanel: state.setBoardPanel,
    setLayoutPanelOpen: state.setLayoutPanelOpen,
    setLayersPanelOpen: state.setLayersPanelOpen,
    setFillingCardNodeId: state.setFillingCardNodeId,
  })));
  const nodes = useCanvasStore(state => state.nodes);
  const edges = useCanvasStore(state => state.edges);
  const ids = useCanvasStore(state => state.selectedNodeIds);
  const edgeIds = useCanvasStore(state => state.selectedEdgeIds);
  const selected = nodes.filter(node => ids.includes(node.id));
  const viewer = useCanvasStore(state => state.board?.accessRole === "viewer");
  const anyLocked = selected.some(node => node.data.locked === true);
  const candidate = selected.length === 1 ? selected[0] : undefined;
  const noteImageId = candidate?.type === "image" ? candidate.id : typeof candidate?.data.imageNotesFor === "string" || typeof candidate?.data.noteForAttachmentId === "string" ? String(candidate.data.noteForNodeId) : undefined;
  const noteAttachmentId = typeof candidate?.data.noteForAttachmentId === "string" ? candidate.data.noteForAttachmentId : undefined;
  const auxiliary = ui.layoutPanelOpen || ui.layersPanelOpen;
  const editing = !!ui.boardPanel && !auxiliary && ui.boardPanel !== "board";
  const specific = candidate ? objectPropertiesLabel(candidate, nodes, edges)
    : selected.length > 1 && selected.every(node => objectPropertiesLabel(node, nodes, edges) === "Matrix") ? "Matrix" : null;
  const supportsText = !!edgeIds.length || !selected.length || selected.some(node => objectCapabilities(node.type).text);
  const supportsStyle = !!edgeIds.length || !selected.length || selected.some(node => objectCapabilities(node.type).surface);

  const supportsShape = !edgeIds.length && selected.some(supportsShapePadding);
  // Shape controls stay available even when a layout supplies its own tab.
  const requestedTab = ui.propertiesTab === "specific" && specific === "Shape" ? "shape"
    : ui.propertiesTab === "shape" && !supportsShape ? (specific ? "specific" : "layout")
    : ui.propertiesTab === "specific" && !specific ? "layout" : ui.propertiesTab;
  const changeInspectorTab = useCallback((tab: InspectorTab) => useUIStore.setState({ propertiesTab: tab }), []);
  useEffect(() => {
    const selection = useCanvasStore.subscribe((next, previous) => {
      if (next.selectedNodeIds.join() === previous.selectedNodeIds.join() && next.selectedEdgeIds.join() === previous.selectedEdgeIds.join()) return;
      const state = useUIStore.getState();
      if (!state.layoutPanelOpen && !state.layersPanelOpen && (next.selectedNodeIds.length || next.selectedEdgeIds.length)) {
        state.setBoardPanel("selection");
        const selectedNodes = next.nodes.filter(item => next.selectedNodeIds.includes(item.id));
        const keepMatrixTab = state.propertiesTab === "specific" && !next.selectedEdgeIds.length
          && selectedNodes.length > 0
          && selectedNodes.every(item => objectPropertiesLabel(item, next.nodes, next.edges) === "Matrix");
        const keepTableTab = state.propertiesTab === "specific" && !next.selectedEdgeIds.length
          && selectedNodes.length === 1 && selectedNodes[0].type === "table";
        if (!keepMatrixTab && !keepTableTab && state.propertiesTab !== "sutra" && state.propertiesTab !== "template") useUIStore.setState({ propertiesTab: "style" });
      }
      if (state.fillingCardNodeId && !next.selectedNodeIds.includes(state.fillingCardNodeId)) useUIStore.setState({ fillingCardNodeId: null });
      if (state.tableTextCell && !next.selectedNodeIds.includes(state.tableTextCell.nodeId)) useUIStore.setState({ tableTextCell: null });
      if (state.selectedTableCell && !next.selectedNodeIds.includes(state.selectedTableCell.nodeId)) useUIStore.setState({ selectedTableCell: null });
      if (state.fillingTableColumn && !next.selectedNodeIds.includes(state.fillingTableColumn.nodeId)) useUIStore.setState({ fillingTableColumn: null });
    });
    const filling = useUIStore.subscribe((next, previous) => {
      const nodeId = next.fillingCardNodeId;
      if (!nodeId || nodeId === previous.fillingCardNodeId) return;
      requestAnimationFrame(() => {
        if (!useCanvasStore.getState().selectedNodeIds.includes(nodeId)) return;
        useUIStore.getState().setFillingCardNodeId(null);
        window.dispatchEvent(new CustomEvent("vidya:edit-node", { detail: { nodeId } }));
      });
    });
    return () => { selection(); filling(); useUIStore.setState({ fillingTableColumn: null, selectedTableCell: null, tableTextCell: null, copiedTableCell: null, fillingCardNodeId: null, pinnedCardNodeId: null, objectToolsHost: null }); };
  }, []);
  const close = () => { ui.setBoardPanel(null); ui.setLayoutPanelOpen(false); ui.setLayersPanelOpen(false); ui.setFillingCardNodeId(null); useUIStore.setState({ fillingTableColumn: null }); };
  const tabs: { id: typeof ui.propertiesTab; label: string; icon: LucideIcon; hint: string }[] = [];
  if (supportsStyle) tabs.push({ id: "style", label: "Style", icon: Paintbrush, hint: "Fill, borders, effects and saved styles" });
  if (supportsText) {
    if (selected.length || edgeIds.length) tabs.push({ id: "text", label: "Text", icon: Type, hint: "Font, alignment and spacing" });
    tabs.push({ id: "template", label: "Template", icon: LayoutTemplate, hint: "Apply and manage templates" });
    if (!edgeIds.length) tabs.push({ id: "sutra", label: "Sūtra lookup", icon: BookOpen, hint: "Find sūtras and add meanings" });
  }
  if (supportsShape) tabs.push({ id: "shape", label: "Shape", icon: Shapes, hint: "Shape and inner spacing" });
  if (specific && specific !== "Shape") tabs.push({ id: "specific", label: specific, icon: contextIcons[specific] ?? Network, hint: specific + " controls" });
  if (selected.length || edgeIds.length) tabs.push({ id: "layout", label: "Arrange", icon: AlignStartVertical,
    hint: edgeIds.length && !selected.length ? "Connection path and direction" : "Position, rotation and layer order" });
  if (selected.length) tabs.push({ id: "data", label: "Actions", icon: MousePointer2, hint: "Duplicate, export, notes and tags" });
  const activeTab = tabs.some(tab => tab.id === requestedTab) ? requestedTab : tabs[0]?.id ?? "data";
  // Portalled action groups read the store tab too. Keep it aligned with the
  // visible tab when a previous selection's contextual tab no longer exists.
  useEffect(() => {
    if (ui.propertiesTab !== activeTab) useUIStore.setState({ propertiesTab: activeTab });
  }, [activeTab, ui.propertiesTab]);
  const body = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (body.current) body.current.scrollTop = 0;
  }, [activeTab, candidate?.id, ui.boardPanel]);
  const scope = selected.length + edgeIds.length > 1 ? `${selected.length + edgeIds.length} selected`
    : edgeIds.length ? "Connection"
    : candidate?.type === "table" ? <TableScope nodeId={candidate.id} table={candidate.data.table as CanvasTable | undefined} />
    : candidate ? specific ?? objectNames[candidate.type ?? ""] ?? "Object" : null;
  const structureTab = specific && !["Table", "Shape"].includes(specific) ? "specific" : "data";
  const showStructure = candidate && activeTab === structureTab && !["relationshipDiagram", "sunburst", "frame", "junction"].includes(candidate.type ?? "");
  const inspector = editing && activeTab !== "template" && activeTab !== "sutra";
  const selectTab = (tab: typeof ui.propertiesTab) => {
    ui.setBoardPanel("selection");
    useUIStore.setState({ propertiesTab: tab });
  };
  return <>
    <header className="shrink-0 border-b border-foreground/10 bg-background" data-properties-header>
      <div className="flex h-11 items-center justify-between gap-1 pl-3 pr-2">
        <h2 className="flex min-w-0 items-center gap-2 text-sm font-semibold">
          {ui.layoutPanelOpen ? "Layout" : ui.layersPanelOpen ? "Layers" : ui.boardPanel === "board" ? "Board settings" : "Properties"}
          {editing && scope && <span className="truncate rounded-md bg-foreground/5 px-1.5 py-0.5 text-[11px] font-medium text-foreground/70">{scope}</span>}
        </h2>
        <div className="flex shrink-0 items-center gap-0.5 text-foreground/75">
          {editing && candidate && supportsText && <CopyTextButton nodeId={candidate.id} />}
          {editing && candidate && <MediaAttachmentMenu key={candidate.id} node={candidate} />}
          {editing && !!selected.length && <button type="button" disabled={viewer} title={anyLocked ? "Unlock selected objects" : "Lock selected objects"} aria-label={anyLocked ? "Unlock selected objects" : "Lock selected objects"} className="rounded-md p-2 hover:bg-accent disabled:opacity-50" onClick={() => {
            const state = useCanvasStore.getState();
            if (state.board?.accessRole === "viewer") return;
            state.pushHistory();
            state.setNodes(items => items.map(node => ids.includes(node.id) ? { ...node, draggable: anyLocked, selectable: true, data: { ...node.data, locked: !anyLocked } } : node));
          }}>{anyLocked ? <Unlock size={15} className="text-primary" /> : <Lock size={15} />}</button>}
          {editing && candidate && <button type="button" disabled={viewer} title="Delete selected object" aria-label="Delete selected object" className="rounded-md p-2 hover:bg-destructive/10 hover:text-destructive" onClick={() => useCanvasStore.getState().deleteSelected()}><Trash2 size={15} /></button>}
          <button type="button" title="Close panel" aria-label="Close editing panel" onClick={close} className="ml-1 rounded-md p-2 hover:bg-accent"><X size={16} /></button>
        </div>
      </div>
      {editing && <div role="tablist" aria-label="Properties tabs" className="property-tabs flex flex-wrap gap-0.5 px-2 pb-2">
        {tabs.map(({ id, label, icon: Icon, hint }, index) => <button key={id} type="button" role="tab"
          id={`properties-tab-${id}`} aria-selected={activeTab === id} tabIndex={activeTab === id ? 0 : -1}
          aria-controls={`properties-${id}`} title={hint} onMouseDown={event => event.preventDefault()}
          onClick={() => selectTab(id)}
          onKeyDown={event => {
            const next = event.key === "ArrowLeft" ? (index + tabs.length - 1) % tabs.length
              : event.key === "ArrowRight" ? (index + 1) % tabs.length
              : event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : -1;
            if (next < 0) return;
            event.preventDefault();
            event.stopPropagation();
            selectTab(tabs[next].id);
            document.getElementById(`properties-tab-${tabs[next].id}`)?.focus();
          }}
          className={cn("flex grow flex-col items-center justify-center gap-0.5 rounded-lg py-1 text-xs font-medium text-foreground/75 transition-colors hover:bg-foreground/5 hover:text-foreground aria-selected:bg-primary/10 aria-selected:font-semibold aria-selected:text-primary",
            tabs.length > 6 || tabs.length === 4 ? "basis-[23%]" : tabs.length === 2 ? "basis-[48%]" : "basis-[31%]")}>
          <Icon size={16} aria-hidden />
          <span>{id === "sutra" ? <>Sūtra<span className="sr-only"> lookup</span></> : label}</span>
        </button>)}
      </div>}
    </header>
    {auxiliary && <div className="min-h-0 flex-1 overflow-y-auto"><LayoutPanel /><CanvasLayersPanel /></div>}
    {ui.boardPanel === "board" && !auxiliary && <div className="min-h-0 flex-1 overflow-y-auto"><CanvasInspector boardOnly /></div>}
    <div ref={body} role="tabpanel" id={`properties-${activeTab}`} aria-labelledby={`properties-tab-${activeTab}`}
      hidden={!editing} className="property-body min-h-0 flex-1 overflow-y-auto overscroll-contain">
      {editing && activeTab === "sutra" && <><CellSutraLookup /><BoardSutraMeaningSize /></>}
      {editing && activeTab === "template" && <TemplateLauncher />}
      {inspector && <>
      {candidate?.type === "image" && editing && activeTab === "data" && <button type="button" disabled={viewer || anyLocked} className="mx-3 mb-2 rounded border px-3 py-1.5 text-sm hover:bg-accent disabled:opacity-50" onClick={() => useCanvasStore.getState().createNodeNote(candidate.id)}>{nodes.some(node => node.data.noteForNodeId === candidate.id && typeof node.data.imageNotesFor === "string") ? "Edit linked note" : "Add linked note"}</button>}
      {noteImageId && editing && activeTab === "data" && <button type="button" disabled={viewer || anyLocked} className="mx-3 mb-2 rounded border px-3 py-1.5 text-sm hover:bg-accent disabled:opacity-50" onClick={() => useCanvasStore.getState().createNodeNote(noteImageId, undefined, noteAttachmentId, true)}>Add note column</button>}
        {showStructure && <MatrixCreationControls nodeId={candidate.id} />}
        {candidate && activeTab === "specific" && <div className="text-xs [&:not(:empty)]:pt-2"><ContentCollapseControls key={candidate.id} nodeId={candidate.id} compact /></div>}
        {(activeTab === "specific" || (activeTab === "data" && specific === "Shape") || (!specific && activeTab === "layout")) && <ChildOrderControls />}
        {activeTab === "layout" && candidate && <ObjectPosition nodeId={candidate.id} />}
      </>}
      {candidate?.type === "table" && <ObjectToolsSlot nodeId={candidate.id} hidden={activeTab !== "specific"} />}
      {inspector && <>
        {activeTab === "specific" && candidate?.type === "table"
          ? <p className="p-3 text-xs text-muted-foreground" data-table-locked>Unlock the table and its layer to edit the table.</p>
          : selected.length || edgeIds.length ? <CanvasInspector embedded tab={activeTab} onTabChange={changeInspectorTab} showTemplates={false} />
          : <p className="p-4 text-sm text-muted-foreground">Select an object to edit it.</p>}
        {activeTab === "specific" && specific === "Matrix" && <MatrixFoldPanel />}
        {activeTab === "style" && <>
          <PropertyGroup label="Saved appearances" icon={FolderHeart} description="Save or reuse an object design" bodyClassName="px-0">
            {candidate && <SaveBoxTemplateButton node={candidate} />}
            <SampleTemplatesPanel /><CrossBoardTemplateLibrary kind="sample" />
          </PropertyGroup>
          <PropertyGroup label="Shared styles" icon={Blend} description="Manage styles used across objects" bodyClassName="px-0">
            <BoardStyleTemplatesPanel /><CrossBoardTemplateLibrary kind="style" />
          </PropertyGroup>
        </>}
      </>}
      <div hidden={!inspector} ref={setToolbarHost} className="board-selection-dock" />
    </div>
  </>;
}
