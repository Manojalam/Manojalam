"use client";
import { objectTextDefaults, OBJECT_TEXT_DEFAULTS_CLASS } from "@/lib/canvas/object-text-style";
import { useState, useRef, useLayoutEffect } from "react";
import { RichTextEditor } from "./RichTextEditor";
import { useCanvasStore } from "@/store/canvas-store";
import { textEntryPoint } from "@/lib/canvas/text-entry";
import { plainTextToRichText, richTextToPlainText } from "@/lib/canvas/rich-text-paste";
import { useUIStore } from "@/store/ui-store";
import { readFieldTemplates } from "@/lib/canvas/apply-content-template";
import { renderCardSections, syncCardSectionLinks } from "@/lib/canvas/card-templates";
import { InlineTemplateEditor } from "./InlineTemplateEditor";
import type { TableTemplateContent } from "@/lib/canvas/table";

export function FieldTemplateEditor({ nodeId, field, card, point, onBlur }: {
  nodeId: string; field: string; card: TableTemplateContent;
  point?: ReturnType<typeof textEntryPoint> | null; onBlur: () => void;
}) {
  const history = useRef(false);
  const { template } = card;
  return <InlineTemplateEditor template={template} sections={card.sections} initialFocusPoint={point} onBlur={onBlur} onChange={sections => {
    const state = useCanvasStore.getState();
    const owner = state.nodes.find(item => item.id === nodeId);
    if (!owner || owner.data.locked || state.board?.accessRole === "viewer" || state.layers.some(layer => layer.id === owner.data.layerId && layer.locked) || useUIStore.getState().presentationMode) return;
    const templates = readFieldTemplates(owner.data);
    if (templates[field]?.template.id !== template.id) return;
    // Row actions get their own undo step between batches of ordinary typing.
    const rowsChanged = sections.some((section, i) => {
      const previous = templates[field].sections[i];
      return (section.rowRepeats?.length ?? 0) !== (previous?.rowRepeats?.length ?? 0)
        || (section.deletedRowIds?.length ?? 0) !== (previous?.deletedRowIds?.length ?? 0)
        || JSON.stringify(section.rowOrder) !== JSON.stringify(previous?.rowOrder);
    });
    if (!history.current || rowsChanged) state.pushHistory();
    history.current = !rowsChanged;
    state.updateNodeData(nodeId, { fieldTemplates: { ...templates, [field]: {
      template, independent: true, sections: sections.map(section => syncCardSectionLinks(template, section, "preserve")),
    } } });
  }} />;
}

/** An independent text surface. Its owner supplies storage, not formatting behavior. */
export function EditableObjectText({ nodeId, field, value, fallback = "" }: { nodeId: string; field: string; value: string; fallback?: string }) {
  const node = useCanvasStore(state => state.nodes.find(item => item.id === nodeId));
  const viewer = useCanvasStore(state => state.board?.accessRole === "viewer");
  const layerLocked = useCanvasStore(state => state.layers.some(layer => layer.id === node?.data.layerId && layer.locked));
  const presenting = useUIStore(state => state.presentationMode);
  const [editing, setEditing] = useState<"text" | "template" | null>(null);
  const [point, setPoint] = useState<ReturnType<typeof textEntryPoint> | null>(null);
  const history = useRef(false);
  const locked = viewer || layerLocked || presenting || !!node?.data.locked;
  const rich = node?.data[`${field}RichText`];
  const content = typeof rich === "string" && richTextToPlainText(rich) === value ? rich : plainTextToRichText(value);
  const card = node && readFieldTemplates(node.data)[field];
  const template = useCanvasStore(state => card && state.settings.cardTemplates?.find(item => item.id === card.template.id)) ?? card?.template;
  useLayoutEffect(() => {
    if (!card || locked) return;
    const fill = (event: Event) => {
      const detail = (event as CustomEvent).detail;
      if (detail?.nodeId !== nodeId || detail.field !== field) return;
      history.current = false;
      setPoint(null);
      setEditing("template");
    };
    window.addEventListener("vidya:fill-template", fill);
    return () => window.removeEventListener("vidya:fill-template", fill);
  }, [nodeId, field, locked, card]);
  const focusField = () => {
    if (!locked) useUIStore.setState({ selectedObjectField: { nodeId, field } });
  };
  return <div style={objectTextDefaults(node?.data ?? {})} className={`nodrag nopan cursor-text [&_p]:m-0 ${OBJECT_TEXT_DEFAULTS_CLASS}`} data-object-text-field={field} onPointerDownCapture={focusField} onDoubleClick={event => {
    event.stopPropagation();
    if (locked || (event.target as HTMLElement).closest("[contenteditable=true], [data-inline-template], input, textarea, button, a")) return;
    focusField();
    useCanvasStore.setState(state => ({
      nodes: state.nodes.map(node => node.selected === (node.id === nodeId) ? node : { ...node, selected: node.id === nodeId }),
      edges: state.edges.map(edge => edge.selected ? { ...edge, selected: false } : edge),
      selectedNodeIds: [nodeId],
      selectedEdgeIds: [],
    }));
    useUIStore.getState().setBoardPanel("selection");
    history.current = false; setPoint(textEntryPoint(event));
    setEditing(card && !(event.target as HTMLElement).closest("[data-field-extra]") ? "template" : "text");
  }}>
    {card && template && <div className="min-h-[1.5em] whitespace-normal" style={{ color: template.style.textColor || undefined, fontSize: template.style.fontSize, fontFamily: template.style.fontFamily || undefined }}>
      <div style={editing === "template" && !locked ? { display: "none" } : undefined} data-export-restore={editing === "template" && !locked || undefined}>
        <RichTextEditor templateText initialContent={renderCardSections(template, card.sections).richText} editable={false} onChange={() => {}} />
      </div>
      {editing === "template" && !locked && <FieldTemplateEditor key={template.id} nodeId={nodeId} field={field} card={{ ...card, template }} point={point} onBlur={() => setEditing(null)} />}
    </div>}
    {(!card || !!value || editing === "text") && <div data-field-extra>
    <RichTextEditor nodeId={editing === "text" ? nodeId : undefined} initialContent={content} placeholder={card ? "" : fallback} initialFocusPoint={point} editable={editing === "text" && !locked} onBlur={() => setEditing(null)} onChange={html => {
      const state = useCanvasStore.getState();
      if (locked) return;
      if (!history.current) { state.pushHistory(); history.current = true; }
      state.updateNodeData(nodeId, { [field]: richTextToPlainText(html), [`${field}RichText`]: html });
    }} />
    </div>}
  </div>;
}
