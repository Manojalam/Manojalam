"use client";

import { useMemo, useRef, useState, type ComponentProps, type PointerEvent } from "react";
import { useCanvasStore } from "@/store/canvas-store";
import { useUIStore } from "@/store/ui-store";
import { cardSections, normalizeCardTemplates, renderCardSections } from "@/lib/canvas/card-templates";
import { plainTextToRichText, richTextToPlainText } from "@/lib/canvas/rich-text-paste";
import { RichTextEditor } from "./RichTextEditor";
import { InlineTemplateEditor } from "./InlineTemplateEditor";
import { textEntryPoint } from "@/lib/canvas/text-entry";

export function startInlineTemplate(event: PointerEvent, id: string, editing: boolean, begin: (point: ReturnType<typeof textEntryPoint>) => void) {
  if (editing || event.button !== 0 || event.shiftKey || event.ctrlKey || event.metaKey ||
      (event.target as Element).closest("a[href],button,input,textarea,[data-template-toggle],[data-template-extra]")) return;
  const state = useCanvasStore.getState();
  const data = state.nodes.find(node => node.id === id)?.data;
  if (!data?.cardTemplateId || data.locked || state.board?.accessRole === "viewer" ||
      state.layers.some(layer => layer.id === data.layerId && layer.locked) || useUIStore.getState().presentationMode) return;
  event.stopPropagation();
  event.preventDefault();
  if (state.selectedNodeIds.length !== 1 || state.selectedNodeIds[0] !== id) {
    useCanvasStore.setState({
      nodes: state.nodes.map(node => !!node.selected === (node.id === id) ? node : { ...node, selected: node.id === id }),
      edges: state.edges.map(edge => edge.selected ? { ...edge, selected: false } : edge),
      selectedNodeIds: [id], selectedEdgeIds: [],
    });
  }
  begin(textEntryPoint(event));
}

type Props = ComponentProps<typeof RichTextEditor> & { nodeId: string; data: Record<string, unknown> };

/** All ordinary text surfaces, including the nodes used for matrix cells. */
export function ObjectTextEditor({ data, ...props }: Props) {
  return data.cardTemplateId && !data.freeCardLayout
    ? <AppliedText {...props} data={data} />
    : <RichTextEditor {...props} />;
}

function AppliedText({ data, ...props }: Props) {
  const { nodeId, editable, initialFocusPoint, onBlur } = props;
  const saved = useCanvasStore(state => state.settings.cardTemplates?.find(item => item.id === data.cardTemplateId));
  const locked = useCanvasStore(state => state.board?.accessRole === "viewer" || state.layers.some(layer => layer.id === data.layerId && layer.locked));
  const presentation = useUIStore(state => state.presentationMode);
  const [extraEditing, setExtraEditing] = useState(false);
  const extraHistory = useRef(false);
  const sections = useMemo(() => cardSections(data), [data]);
  const template = saved ?? normalizeCardTemplates([data.cardTemplateSnapshot])[0];
  if (!template) return <RichTextEditor {...props} />;
  const allowed = !locked && !data.locked && !presentation;
  const editing = editable && allowed && !extraEditing;
  const extra = typeof data.templateExtraRichText === "string" ? data.templateExtraRichText : plainTextToRichText(String(data.templateExtraText || ""));
  const read = <RichTextEditor {...props} editable={false} templateText placeholder=""
    initialContent={renderCardSections(template, sections).richText} />;
  return <>
    {editing ? <>
      <div style={{ display: "none" }} data-export-restore>{read}</div>
      <InlineTemplateEditor template={template} sections={sections} className="max-h-full overflow-auto"
        initialFocusPoint={initialFocusPoint} onBlur={onBlur}
        onChange={next => {
          const store = useCanvasStore.getState();
          const node = store.nodes.find(item => item.id === nodeId);
          if (node?.data.cardTemplateId === template.id && !node.data.locked && store.board?.accessRole !== "viewer" &&
              !store.layers.some(layer => layer.id === node.data.layerId && layer.locked) && !useUIStore.getState().presentationMode) {
            store.updateCardSections(nodeId, next);
          }
        }} />
    </> : read}
    {(data.templateExtraRichText || data.templateExtraText || extraEditing) ? <div className="nodrag nopan" data-template-extra
      onPointerDown={event => {
        if (!allowed || (event.target as Element).closest("a,button")) return;
        event.stopPropagation();
        setExtraEditing(true);
      }} onDoubleClick={event => event.stopPropagation()}>
      <RichTextEditor editable={allowed && extraEditing} initialContent={extra}
        onBlur={() => { extraHistory.current = false; setExtraEditing(false); }} onChange={html => {
          const state = useCanvasStore.getState();
          if (!extraHistory.current) {
            state.pushHistory();
            extraHistory.current = true;
          }
          state.updateNodeData(nodeId, { templateExtraRichText: html, templateExtraText: richTextToPlainText(html) });
        }} />
    </div> : null}
  </>;
}
