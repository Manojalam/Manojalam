"use client";

import { useEffect, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { findConnectorLabelOwnerEdge } from "@/lib/canvas/connector-junction";
import { readFieldTemplates } from "@/lib/canvas/field-templates";
import { renderCardSections } from "@/lib/canvas/card-templates";
import type { BoardCardTemplate, CardSection } from "@/lib/types";
import { useCanvasStore } from "@/store/canvas-store";
import { useUIStore } from "@/store/ui-store";
import { Button } from "@/components/ui/button";
import { InlineTemplateEditor } from "../InlineTemplateEditor";
import { RichTextEditor } from "../RichTextEditor";

function changeLabels(ids: string[], template?: BoardCardTemplate, sections?: CardSection[]) {
  const state = useCanvasStore.getState();
  if (state.board?.accessRole === "viewer" || useUIStore.getState().presentationMode) return;
  const targets = new Set(ids.map(id => findConnectorLabelOwnerEdge(state.edges, id)?.id));
  let changed = false;
  const edges = state.edges.map(edge => {
    if (!targets.has(edge.id) || edge.data?.locked || state.layers.some(layer => layer.id === edge.data?.layerId && layer.locked)) return edge;
    const fields = readFieldTemplates(edge.data ?? {});
    const current = fields.label;
    if (sections ? current?.template.id !== template?.id : current?.template.id === template?.id) return edge;
    changed = true;
    const fieldTemplates = { ...fields };
    if (template) fieldTemplates.label = { template, sections: sections ?? current?.sections ?? [{ id: "first", values: {}, extraRows: [] }] };
    else delete fieldTemplates.label;
    return { ...edge, data: { ...edge.data, label: edge.data?.label ?? "", fieldTemplates } };
  });
  if (changed) {
    state.pushHistory();
    useCanvasStore.setState({ edges, saveStatus: "unsaved" });
  }
  if (template && !sections && targets.size === 1) requestAnimationFrame(() =>
    window.dispatchEvent(new CustomEvent("vidya:fill-label", { detail: [...targets][0] })));
}

export function ConnectorTemplateActions({ template }: { template: BoardCardTemplate }) {
  const { ids, applied, current, canApply, canRemove } = useCanvasStore(useShallow(state => {
    const ids = state.selectedEdgeIds;
    let applied = false, current = true, canApply = false, canRemove = false;
    for (const id of ids) {
      const edge = findConnectorLabelOwnerEdge(state.edges, id);
      if (!edge) continue;
      const label = readFieldTemplates(edge.data ?? {}).label;
      const matches = label?.template.id === template.id;
      applied ||= !!label;
      current &&= matches;
      if (state.board?.accessRole === "viewer" || edge.data?.locked || state.layers.some(layer => layer.id === edge.data?.layerId && layer.locked)) continue;
      canApply ||= !matches;
      canRemove ||= !!label;
    }
    return { ids, applied, current, canApply, canRemove };
  }));
  return <>
    {!current && <Button size="sm" disabled={!canApply} onClick={() => changeLabels(ids, template)}>Use on selected connectors</Button>}
    {applied && <Button className="order-last basis-full text-foreground/70 hover:text-destructive" variant="ghost" size="sm" disabled={!canRemove} onClick={() => changeLabels(ids)}>Remove template and contents</Button>}
  </>;
}

export function ConnectorTemplate({ id, selected }: { id: string; selected: boolean }) {
  const edge = useCanvasStore(state => state.edges.find(item => item.id === id));
  const card = readFieldTemplates(edge?.data ?? {}).label;
  const template = useCanvasStore(state => state.settings.cardTemplates?.find(item => item.id === card?.template.id)) ?? card?.template;
  const locked = useCanvasStore(state => state.board?.accessRole === "viewer" || state.layers.some(layer => layer.id === edge?.data?.layerId && layer.locked));
  const presenting = useUIStore(state => state.presentationMode);
  const allowed = !locked && !presenting && !edge?.data?.locked;
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    const open = (event: Event) => { if ((event as CustomEvent).detail === id) setEditing(true); };
    window.addEventListener("vidya:fill-label", open);
    return () => window.removeEventListener("vidya:fill-label", open);
  }, [id]);
  if (!template || !card) return null;
  const active = allowed && selected && editing;
  return <div className="nodrag nopan min-h-5 min-w-12 max-w-[36rem]" onDoubleClick={event => {
    if (allowed) { event.stopPropagation(); setEditing(true); }
  }}>
    <div style={active ? { display: "none" } : undefined} data-export-restore={active || undefined}>
      <RichTextEditor templateText initialContent={renderCardSections(template, card.sections).richText} editable={false} onChange={() => {}} />
    </div>
    {active && <InlineTemplateEditor template={template} sections={card.sections} className="min-w-72"
      onChange={next => changeLabels([id], template, next)} onBlur={() => setEditing(false)} />}
  </div>;
}
