"use client";

import { TemplateUseActions } from "./TemplateUseActions";
import { ConnectorTemplateActions } from "./edges/ConnectorTemplate";
import { useUIStore } from "@/store/ui-store";
import { getCellTemplate, readTable } from "@/lib/canvas/table";
import { objectTemplateFields, readFieldTemplates } from "@/lib/canvas/apply-content-template";
import { RemoveAppliedTemplate } from "./RemoveAppliedTemplate";
import { useState } from "react";
import type { BoardCardTemplate, RadialChartData } from "@/lib/types";
import { radialTemplateFields } from "@/lib/canvas/radial-template";
import { generateId } from "@/lib/utils";
import { newHomeworkTemplate } from "@/lib/canvas/card-templates";
import { useCanvasStore } from "@/store/canvas-store";
import { Button } from "@/components/ui/button";
import { CardTemplateDesigner } from "./CardTemplateDesigner";

export function CardTemplatesPanel() {
  const templates = useCanvasStore(state => state.settings.cardTemplates);
  const connectors = useCanvasStore(state => !state.selectedNodeIds.length && state.selectedEdgeIds.length > 0);
  const selected = useCanvasStore(state => state.selectedNodeIds.length === 1 ? state.nodes.find(node => node.id === state.selectedNodeIds[0]) : undefined);
  const cell = useUIStore(state => state.selectedTableCell ?? state.fillingTableColumn);
  const cellTemplate = selected?.type === "table" && cell?.nodeId === selected.id && cell.rowId
    ? getCellTemplate(readTable(selected.data.table), cell.columnId, cell.rowId)?.template : undefined;
  const selectedField = useUIStore(state => state.selectedObjectField);
  const fields = selected ? objectTemplateFields(selected) : [];
  const chart = selected?.data.radialChart as RadialChartData | undefined;
  const labels = chart?.enabled ? radialTemplateFields(chart) : undefined;
  const field = selectedField && selectedField.nodeId === selected?.id && fields.includes(selectedField.field) ? selectedField.field : fields[0];
  const fieldTemplate = selected && field ? readFieldTemplates(selected.data)[field]?.template : undefined;
  const remove = useCanvasStore(state => state.deleteCardTemplate);
  const [chosen, setChosen] = useState("");
  const [design, setDesign] = useState<BoardCardTemplate | null>(null);
  const [deleting, setDeleting] = useState(false);
  const template = templates?.find(item => item.id === (chosen || cellTemplate?.id || fieldTemplate?.id || selected?.data.cardTemplateId)) ?? templates?.[0];
  return <section aria-label="Templates" className="space-y-2 border-b p-3">
    <p className="text-[10px] text-muted-foreground">Use a template in selected objects or cells. Shift-click table cells to select a range. Each cell keeps independent values.</p>
    <div className="flex flex-wrap gap-1">
      <Button size="sm" className="h-8 text-xs" onClick={() => {
        const blank = newHomeworkTemplate(generateId());
        setDesign({ ...blank, starter: undefined, name: "My template", rows: [{ id: generateId(), indent: 0, fields: [{ id: generateId(), label: "My label", color: "#334155", kind: "text" }] }] });
      }}>Create template</Button>
    </div>
    {selected && fields.length > 1 && <label className="block text-xs">Apply to
      <select value={field} className="mt-1 h-8 w-full rounded border bg-background px-2 text-xs" onChange={event => {
        useUIStore.setState({ selectedObjectField: { nodeId: selected.id, field: event.target.value } });
      }}>
        {fields.map(name => <option key={name} value={name}>{labels?.get(name) ?? (name === "iast" ? "IAST" : name[0].toUpperCase() + name.slice(1).replace(/[A-Z]/g, letter => " " + letter.toLowerCase()))}</option>)}
      </select>
    </label>}
    {selected && fieldTemplate && <RemoveAppliedTemplate nodeId={selected.id} field={field} onRemoved={() => setChosen("")} />}
    {template && <>
      <p className="text-[10px] font-medium">Choose template</p>
      <select aria-label="Template" className="h-8 w-full rounded border bg-background px-2 text-xs" value={template.id} onChange={event => { setChosen(event.target.value); setDeleting(false); }}>
        {templates?.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
      <div className="flex flex-wrap gap-1">
        {connectors ? <ConnectorTemplateActions template={template} /> : <TemplateUseActions kind="card" template={template} />}
        <Button size="sm" variant="outline" onClick={() => setDesign(structuredClone(template))}>Update template</Button>
        <Button size="sm" variant="ghost" onClick={() => setDesign({ ...structuredClone(template), id: generateId(), name: `${template.name} copy` })}>Duplicate template</Button>
      </div>
      {deleting ? <div className="space-y-1 text-xs"><p>Delete the template? Existing objects keep their displayed content.</p><Button size="sm" variant="destructive" onClick={() => { remove(template.id); setDeleting(false); setChosen(""); }}>Delete template</Button><Button size="sm" variant="ghost" onClick={() => setDeleting(false)}>Cancel</Button></div>
        : <button className="text-[10px] text-muted-foreground underline" onClick={() => setDeleting(true)}>Delete template…</button>}
    </>}
    {design && <CardTemplateDesigner key={design.id} initial={design} onClose={() => setDesign(null)} onSaved={id => { setChosen(id); setDesign(null); }} />}
  </section>;
}
