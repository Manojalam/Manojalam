"use client";

import { normalizeTable } from "@/lib/canvas/table";
import { toast } from "sonner";
import type { BoardCardTemplate, SampleCardTemplate } from "@/lib/types";
import { supportsContentTemplate } from "@/lib/canvas/apply-content-template";
import { useCanvasStore } from "@/store/canvas-store";
import { useUIStore } from "@/store/ui-store";
import { Button } from "@/components/ui/button";

export function TemplateUseActions({ kind, template, prepare }: { kind: "card" | "sample"; template: BoardCardTemplate | SampleCardTemplate; prepare?: () => void }) {
  const nodes = useCanvasStore(state => state.nodes);
  const ids = useCanvasStore(state => state.selectedNodeIds);
  const layers = useCanvasStore(state => state.layers);
  const cells = useUIStore(state => state.selectedTableCells);
  const node = nodes.find(item => ids.length === 1 && item.id === ids[0]);
  const columnTarget = useUIStore(state => state.selectedTableCell ?? state.fillingTableColumn);
  const table = node?.type === "table" ? normalizeTable(node.data.table) : undefined;
  const targetCell = columnTarget?.nodeId === node?.id && table?.columns.some(column => column.id === columnTarget?.columnId) && table.rows.some(row => row.id === columnTarget?.rowId) ? columnTarget : undefined;
  const columnMode = node?.type === "table" && kind === "card";
  const viewer = useCanvasStore(state => state.board?.accessRole === "viewer");
  const layerLocked = useCanvasStore(state => state.layers.some(layer => layer.id === node?.data.layerId && layer.locked));
  const tableDesign = kind === "sample" && !!(template as SampleCardTemplate).table;
  const applicable = (!columnMode || !!targetCell) && node && supportsContentTemplate(node) && !node.data.locked && !layerLocked && (!tableDesign || node.type === "table") && (node.type !== "table" || kind === "card" || tableDesign);
  const bulkTargets = nodes.filter(item => ids.includes(item.id) && supportsContentTemplate(item) && !item.data.locked && !layers.some(layer => layer.id === item.data.layerId && layer.locked))
    .flatMap(item => item.type === "table" ? kind === "card" ? cells.filter(cell => cell.nodeId === item.id) : tableDesign ? [{ nodeId: item.id }] : [] : tableDesign ? [] : [{ nodeId: item.id }]);
  const bulk = bulkTargets.length > 1 || (ids.length > 1 && bulkTargets.length > 0);
  return <div className="space-y-2">
    <div className="flex flex-wrap gap-1">
      <Button size="sm" disabled={viewer || (!applicable && !bulk)} onClick={() => {
        if (bulk) {
          prepare?.();
          const count = useCanvasStore.getState().applyContentTemplateToCells(kind, template.id, bulkTargets);
          toast.success(`Template applied to ${count} cells`, { description: "Each cell keeps independent values. Undo reverses this application together." });
          return;
        }
        if (!node || !applicable) return;
        prepare?.();
        const state = useCanvasStore.getState();
        const alreadyUsing = kind === "card" ? node.data.cardTemplateId === template.id : node.data.sampleTemplateId === template.id;
        if (!alreadyUsing && !state.applyContentTemplateToNode(kind, template.id, node.id, columnMode ? targetCell?.columnId : undefined, columnMode ? targetCell?.rowId : undefined)) return;
        if (columnMode) {
          useUIStore.setState({ fillingCardNodeId: null, fillingTableColumn: targetCell!, boardPanel: "templates" });
          toast.success("Template ready", { description: "Fill this cell. Other cells and table styling stay unchanged." });
          return;
        }
        const updated = useCanvasStore.getState().nodes.find(item => item.id === node.id);
        useUIStore.getState().setFillingCardNodeId(null);
        if (updated?.data.cardTemplateId && !updated.data.freeCardLayout) useUIStore.getState().setFillingCardNodeId(node.id);
        toast.success("Template applied", { description: node.type === "table" ? "Edit the table cells directly. Existing values were kept." : updated?.data.freeCardLayout ? "Your content was kept. Edit it directly on the box." : "Fill the fields for this object." });
      }}>{bulk ? `Use in ${bulkTargets.length} selected cells` : columnMode ? "Use in selected cell" : `Use in selected ${node?.type === "table" ? "table" : "object"}`}</Button>
      <Button size="sm" variant="outline" disabled={viewer} onClick={() => {
        prepare?.();
        const state = useCanvasStore.getState();
        const id = kind === "card" ? state.createCardFromTemplate(template.id) : state.createSampleCard(template.id);
        if (id) useUIStore.getState().setFillingCardNodeId(kind === "card" ? id : null);
      }}>Create new {tableDesign ? "table" : kind === "card" ? "text" : "object"}</Button>
    </div>
    <p className="text-[10px] text-muted-foreground">{bulk ? "Applies to the selected unlocked cells with independent values. Existing text is kept." : columnMode && !targetCell ? "Click a table cell, or Shift-click to select a range." : !applicable ? `Select unlocked ${tableDesign ? "tables" : "cells or text objects"} to apply here, or create a new one.` : node?.type === "table" ? tableDesign ? "Applies the saved table headings and styling; keeps existing cells." : "Uses the template text in the selected cell. Each cell has independent values and sections." : kind === "card" ? "Uses the template text here. Object styling stays unchanged. Existing text stays editable." : "Applies the saved object design. Existing text stays editable."}</p>
  </div>;
}
