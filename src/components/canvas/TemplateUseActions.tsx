"use client";

import { hasTableCell, readTable } from "@/lib/canvas/table";
import { toast } from "sonner";
import type { BoardCardTemplate, SampleCardTemplate } from "@/lib/types";
import { objectTemplateFields, supportsContentTemplate } from "@/lib/canvas/apply-content-template";
import { useCanvasStore } from "@/store/canvas-store";
import { useUIStore } from "@/store/ui-store";
import { Button } from "@/components/ui/button";

export function createTemplateText(templateId: string) {
  const state = useCanvasStore.getState();
  if (state.board?.accessRole === "viewer" || useUIStore.getState().presentationMode) return;
  const id = state.createCardFromTemplate(templateId);
  if (id) useUIStore.getState().setFillingCardNodeId(id);
}

export function TemplateUseActions({ kind, template, prepare, applyOnly }: { kind: "card" | "sample"; template: BoardCardTemplate | SampleCardTemplate; prepare?: () => void; applyOnly?: boolean }) {
  const nodes = useCanvasStore(state => state.nodes);
  const ids = useCanvasStore(state => state.selectedNodeIds);
  const layers = useCanvasStore(state => state.layers);
  const cells = useUIStore(state => state.selectedTableCells);
  const node = nodes.find(item => ids.length === 1 && item.id === ids[0]);
  const columnTarget = useUIStore(state => state.selectedTableCell ?? state.fillingTableColumn);
  const table = node?.type === "table" ? readTable(node.data.table) : undefined;
  const targetCell = columnTarget?.rowId && columnTarget.nodeId === node?.id && table && hasTableCell(table, columnTarget.columnId, columnTarget.rowId) ? columnTarget : undefined;
  const selectedField = useUIStore(state => state.selectedObjectField);
  const fields = kind === "card" && node ? objectTemplateFields(node) : [];
  const field = selectedField && selectedField.nodeId === node?.id && fields.includes(selectedField.field) ? selectedField.field : fields[0];
  const columnMode = node?.type === "table" && kind === "card";
  const viewer = useCanvasStore(state => state.board?.accessRole === "viewer");
  const layerLocked = useCanvasStore(state => state.layers.some(layer => layer.id === node?.data.layerId && layer.locked));
  const tableDesign = kind === "sample" && !!(template as SampleCardTemplate).table;
  const applicable = (!columnMode || !!targetCell) && node && supportsContentTemplate(node, kind) && !node.data.locked && !layerLocked && (!tableDesign || node.type === "table") && (node.type !== "table" || kind === "card" || tableDesign);
  const bulkTargets = nodes.filter(item => ids.includes(item.id) && supportsContentTemplate(item, kind) && !item.data.locked && !layers.some(layer => layer.id === item.data.layerId && layer.locked))
    .flatMap(item => item.type === "table" ? kind === "card" ? cells.filter(cell => cell.nodeId === item.id) : tableDesign ? [{ nodeId: item.id }] : [] : tableDesign ? [] : [{ nodeId: item.id }]);
  const bulk = bulkTargets.length > 1 || (ids.length > 1 && bulkTargets.length > 0);
  const plural = columnMode ? "cells" : "objects";
  const applyLabel = bulk
    ? applyOnly ? `Apply to ${bulkTargets.length} ${bulkTargets.length === 1 ? "object" : plural}` : `Use in ${bulkTargets.length} selected ${plural}`
    : columnMode ? "Use in selected cell" : `Use in selected ${node?.type === "table" ? "table" : field ? "field" : "object"}`;
  const apply = (
    <Button size="sm" disabled={viewer || (!applicable && !bulk)} onClick={() => {
      if (bulk) {
        prepare?.();
        const count = useCanvasStore.getState().applyContentTemplateToCells(kind, template.id, bulkTargets);
        toast.success(`Template applied to ${count} ${plural}`, { description: "Fill each one independently. Undo removes this change from the whole selection." });
        return;
      }
      if (!node || !applicable) return;
      prepare?.();
      const state = useCanvasStore.getState();
      const alreadyUsing = kind === "card" ? !field && !node.data.freeCardLayout && node.data.cardTemplateId === template.id : node.data.sampleTemplateId === template.id;
      if (!alreadyUsing && !state.applyContentTemplateToNode(kind, template.id, node.id, columnMode ? targetCell?.columnId : undefined, columnMode ? targetCell?.rowId : undefined, field)) return;
      if (columnMode || field) requestAnimationFrame(() => {
        window.dispatchEvent(new CustomEvent("vidya:fill-template", { detail: {
          nodeId: node.id, field, columnId: targetCell?.columnId, rowId: targetCell?.rowId,
        } }));
      });
      if (columnMode) {
        useUIStore.setState({ fillingCardNodeId: null, fillingTableColumn: targetCell!, boardPanel: "templates" });
        toast.success("Template ready", { description: "Type in the cell. Tab moves through fields and repeats the row at the end." });
        return;
      }
      const updated = useCanvasStore.getState().nodes.find(item => item.id === node.id);
      useUIStore.getState().setFillingCardNodeId(null);
      if (!field && updated?.data.cardTemplateId && !updated.data.freeCardLayout) useUIStore.getState().setFillingCardNodeId(node.id);
      toast.success("Template applied", { description: node.type === "table" ? "Edit the table cells directly. Existing values were kept." : updated?.data.freeCardLayout ? "Your content was kept. Edit it directly on the box." : "Fill the fields in the object. Alt+Enter repeats a field." });
    }}>{applyLabel}</Button>
  );
  if (applyOnly) return apply;
  return <div className="space-y-2">
    <div className="flex flex-wrap gap-1">
      {apply}
      <Button size="sm" variant="outline" disabled={viewer} onClick={() => {
        prepare?.();
        if (kind === "card") createTemplateText(template.id);
        else if (useCanvasStore.getState().createSampleCard(template.id)) useUIStore.getState().setFillingCardNodeId(null);
      }}>Create new {tableDesign ? "table" : kind === "card" ? "text" : "object"}</Button>
    </div>
    <p className="text-[10px] text-muted-foreground">{bulk ? `Each of the selected unlocked ${plural} keeps independent values and existing text.` : columnMode && !targetCell ? "Click a table cell, or Shift-click to select a range." : !applicable ? `Select unlocked ${tableDesign ? "tables" : "cells or text objects"} to apply here, or create a new one.` : node?.type === "table" ? tableDesign ? "Applies the saved table headings and styling. Keeps existing cells." : "Uses the template text in the selected cell. Each cell has independent values and sections." : kind === "card" ? "Uses the template text here. Object styling stays unchanged. Existing text stays editable." : "Applies the saved object design. Existing text stays editable."}</p>
  </div>;
}
