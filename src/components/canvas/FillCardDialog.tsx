"use client";
import { RemoveAppliedTemplate } from "./RemoveAppliedTemplate";
import { TemplateRowPanel } from "./TemplateRowPanel";
import { appendSutra } from "@/lib/canvas/append-sutra";

import { useId, useCallback, useLayoutEffect, useRef, useState, type ChangeEvent } from "react";
import { pendingTemplateEdits } from "@/lib/canvas/text-editing-session";
import { toast } from "sonner";
import { useUIStore } from "@/store/ui-store";
import { useCanvasStore } from "@/store/canvas-store";
import type { BoardCardTemplate, CardFieldValues, CardSection } from "@/lib/types";
import { clearTemplateValues, templateInputFields, cardSections, expandedSectionRows, repeatCardSectionRow, normalizeCardTemplates, safeCardLink, recoverCardSections } from "@/lib/canvas/card-templates";
import { cellSections, readTable, tablePlainText, updateCellSections } from "@/lib/canvas/table";
import { CardTemplatePreview } from "./CardTemplatePreview";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TemplateValueEditor } from "./TemplateValueEditor";
import { SutraLookup } from "./SutraLookup";
import { TEMPLATE_FIELD_ASSIGN_EVENT, type TemplateFieldAssignDetail } from "@/lib/canvas/template-field-command";

/** Native link and extra-row inputs share the rich editor's save and IME boundaries. */
function TemplatePlainInput({ label, value, multiline, onCommit }: {
  label: string; value: string; multiline?: boolean; onCommit: (text: string) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const composing = useRef(false);
  const [owner] = useState(() => ({}));
  useLayoutEffect(() => () => pendingTemplateEdits.flush(owner), [owner]);
  const props = {
    "aria-label": label,
    value: draft ?? value,
    onCompositionStart: () => { composing.current = true; },
    onCompositionEnd: () => { composing.current = false; },
    onBlur: () => { composing.current = false; pendingTemplateEdits.flush(owner); },
    onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      const text = event.currentTarget.value;
      setDraft(text);
      const state = useCanvasStore.getState();
      const boardId = state.board?.id;
      pendingTemplateEdits.schedule(owner, () => {
        setDraft(null);
        const current = useCanvasStore.getState();
        if (current.hasHydratedBoard && current.board?.id === boardId) onCommit(text);
      }, () => composing.current);
      if (state.saveStatus !== "unsaved" || !state.hasUserChangedBoard) state.setSaveStatus("unsaved");
    },
  };
  return multiline
    ? <textarea {...props} className="min-h-20 w-full rounded-md border bg-background p-2" />
    : <Input {...props} placeholder="Optional link (https://…)" />;
}

export function FillCardDialog({ nodeId, onClose, embedded = false }: { nodeId: string; onClose: () => void; embedded?: boolean }) {
  const [dialogNodeId, setCurrentId] = useState(nodeId);
  const currentId = embedded ? nodeId : dialogNodeId;
  const node = useCanvasStore(state => state.nodes.find(item => item.id === currentId));
  const savedTemplate = useCanvasStore(state => state.settings.cardTemplates?.find(item => item.id === node?.data.cardTemplateId));
  const template = savedTemplate ?? normalizeCardTemplates([node?.data.cardTemplateSnapshot])[0];
  if (!node || !template) return null;
  if (node.data.freeCardLayout && embedded) return <div className="space-y-2 p-3"><RemoveAppliedTemplate nodeId={currentId} onRemoved={onClose} /><p className="text-sm">This object uses a free layout. Edit its text directly on the board.</p><Button disabled={!!node.data.locked} onClick={() => { onClose(); useCanvasStore.getState().arrangeCard(currentId); }}>Edit text on object</Button></div>;
  if (node.data.freeCardLayout) return <Dialog open modal={false} onOpenChange={open => { if (!open) onClose(); }}><DialogContent onCloseAutoFocus={event => event.preventDefault()}><DialogHeader><DialogTitle>Edit this object directly</DialogTitle><DialogDescription>This object has its own layout. Cut and paste its text on the board; labels and styling stay attached.</DialogDescription></DialogHeader><RemoveAppliedTemplate nodeId={currentId} onRemoved={onClose} /><Button disabled={!!node.data.locked} onClick={() => { onClose(); useCanvasStore.getState().arrangeCard(currentId); }}>Edit text on object</Button></DialogContent></Dialog>;
  return <CardForm embedded={embedded} key={currentId} nodeId={currentId} template={template} sections={cardSections(node.data)} locked={!!node.data.locked} onClose={onClose} onNext={id => { setCurrentId(id); if (useUIStore.getState().fillingCardNodeId) useUIStore.getState().setFillingCardNodeId(id); }} />;
}

export function CardForm({ columnId, cellRowId, initialSectionId, nodeId, template, sections, locked, onClose, onNext, embedded = false }: { columnId?: string; cellRowId?: string; initialSectionId?: string; embedded?: boolean; nodeId: string; template: BoardCardTemplate; sections: CardSection[]; locked: boolean; onClose: () => void; onNext: (id: string) => void }) {
  const lastEdit = useRef<{ key: string; at: number; sections: unknown } | null>(null);
  const rowGroupName = useId();
  const [focusRow, setFocusRow] = useState<string | null>(null);
  const [copyRepeatContents, setCopyRepeatContents] = useState(true);
  const [previewOpen, setPreviewOpen] = useState(false);
  const setSections = useCallback((change: (current: CardSection[]) => CardSection[], editKey?: string) => {
    const state = useCanvasStore.getState();
    const node = state.nodes.find(item => item.id === nodeId);
    if (!node || node.data.locked || node.data.freeCardLayout || state.board?.accessRole === "viewer" || state.layers.some(layer => layer.id === node.data.layerId && layer.locked)) return;
    const source = columnId ? readTable(node.data.table) : undefined;
    const current = source && columnId ? cellSections(source, columnId, cellRowId!) : cardSections(node.data);
    const next = change(current);
    if (JSON.stringify(next) === JSON.stringify(current)) return;
    const now = Date.now();
    const previous = lastEdit.current;
    const history = !editKey || previous?.key !== editKey || now - previous.at > 750 || previous.sections !== (columnId ? node.data.table : node.data.cardSections);
    if (source && columnId) {
      const table = updateCellSections(source, columnId, cellRowId!, next, template);
      if (history) state.pushHistory();
      state.updateNodeData(nodeId, { table, text: tablePlainText(table) });
    } else state.updateCardSections(nodeId, next, history);
    lastEdit.current = editKey ? { key: editKey, at: now, sections: useCanvasStore.getState().nodes.find(item => item.id === nodeId)?.data[columnId ? "table" : "cardSections"] } : null;
  }, [nodeId, columnId, cellRowId, template]);
  const reveal = useUIStore(state => {
    const target = state.templateTextTarget;
    return target?.nodeId === nodeId && target.columnId === columnId && target.rowId === cellRowId ? target : null;
  });
  const activeTextSelection = useUIStore(state => state.activeTextSelection);
  const [activeId, setActiveId] = useState(reveal?.sectionId ?? initialSectionId ?? sections[0].id);
  const [lastReveal, setLastReveal] = useState(reveal);
  // Switch before mounting the previous section's editors. Once focus returns
  // to the form, keep the section the canvas revealed.
  if (reveal !== lastReveal) {
    setLastReveal(reveal);
    if (reveal) { setActiveId(reveal.sectionId); setFocusRow(null); }
  }
  const section = sections.find(item => item.id === activeId) ?? sections[0];
  const sectionIndex = sections.findIndex(item => item.id === section.id);
  const assignObjectText = (fieldId: string, fieldName: string, repeatId: string) => {
    if (!activeTextSelection?.editorId || activeTextSelection.nodeId !== nodeId || locked || savingNext) return;
    const mode = activeTextSelection.hasSelection ? "selection" : "caret";
    const detail: TemplateFieldAssignDetail = {
      nodeId, editorId: activeTextSelection.editorId, templateId: template.id,
      sectionId: section.id, repeatId, fieldId, fieldName, columnId, rowId: cellRowId, mode,
      onResult: error => {
        if (error) toast.error(error);
        else toast.success(mode === "selection" ? `Selected text assigned to ${fieldName}.` : `Type on the object to fill ${fieldName}.`);
      },
    };
    window.dispatchEvent(new CustomEvent(TEMPLATE_FIELD_ASSIGN_EVENT, { detail }));
  };
  const moveSection = (direction: -1 | 1) => {
    if (locked || savingNext) return;
    setSections(current => {
      const index = current.findIndex(item => item.id === section.id);
      const target = index + direction;
      if (index < 0 || target < 0 || target >= current.length) return current;
      const reordered = [...current];
      [reordered[index], reordered[target]] = [reordered[target], reordered[index]];
      return reordered;
    });
  };
  const extraRows = section.extraRows;
  const setExtraRows = (change: (rows: string[]) => string[], editKey?: string) => setSections(current => current.map(item => item.id === section.id ? { ...item, extraRows: change(item.extraRows) } : item), editKey);
  const addSection = () => {
    const id = crypto.randomUUID();
    setSections(current => [...current, { id, values: {}, extraRows: [] }]);
    setActiveId(id);
  };

  const [savingNext, setSavingNext] = useState(false);
  const create = useCanvasStore(state => state.createCardFromTemplate);
  const available = useCanvasStore(state => !!state.settings.cardTemplates?.some(item => item.id === template.id));
  const patch = (id: string, value: Partial<CardFieldValues[string]> | ((current: CardFieldValues[string] | undefined) => Partial<CardFieldValues[string]>), repeatId: string) => setSections(current => current.map(item => {
    if (item.id !== section.id) return item;
    const patchValues = (values: CardFieldValues) => {
      const next = typeof value === "function" ? value(values[id]) : value;
      return { ...values, [id]: { ...(values[id] ?? { text: "" }), ...(next.text !== undefined && next.richText === undefined ? { richText: undefined } : {}), ...next } };
    };
    return repeatId
      ? { ...item, rowRepeats: item.rowRepeats?.map(repeat => repeat.id === repeatId ? { ...repeat, values: patchValues(repeat.values) } : repeat) }
      : { ...item, values: patchValues(item.values) };
  }), section.id + ":" + repeatId + ":" + id);
  const repeatRow = (rowId: string, anchorId: string, side: "before" | "after") => {
    const id = crypto.randomUUID();
    setSections(current => current.map(item => {
    if (item.id !== section.id) return item;
    return repeatCardSectionRow(template, item, rowId, anchorId, side, id, copyRepeatContents);
  }));
    setFocusRow(id);
  };
  const removeRepeat = (id: string) => setSections(current => current.map(item => item.id === section.id
    ? { ...item, rowRepeats: item.rowRepeats?.filter(repeat => repeat.id !== id), rowOrder: item.rowOrder?.filter(key => key !== id) } : item));
  const clearRow = (rowId: string, repeatId: string) => setSections(current => current.map(item => {
    if (item.id !== section.id) return item;
    if (repeatId) return { ...item, rowRepeats: item.rowRepeats?.map(repeat => repeat.id === repeatId ? { ...repeat, values: {} } : repeat) };
    const row = template.rows.find(row => row.id === rowId);
    if (!row) return item;
    const values = { ...item.values };
    for (const field of templateInputFields(row.fields)) delete values[field.id];
    return { ...item, values };
  }));
  const content = <>
    <header className="space-y-1"><h3 className="text-sm font-semibold">{template.name}</h3><p className="text-xs text-muted-foreground">Changes save automatically. Enter adds a line; Tab moves between fields.</p></header>
      <div className="space-y-2 rounded-md border p-3">
        <Button type="button" size="sm" variant="outline" disabled={locked || savingNext} onClick={() => {
          setSections(current => {
            const result = recoverCardSections(template, current);
            if (result.ambiguities.length) toast.info(`${result.recoveredCount ? `${result.recoveredCount} field(s) recognized. ` : ""}Some text could belong to more than one field. Select that text on the object, then choose Use selected text beside its field.`);
            else if (result.recoveredCount) toast.success(`${result.recoveredCount} field(s) recognized from the object.`);
            else toast.info("No additional fields could be recognized. To assign text, select it on the object and choose Use selected text beside an empty field.");
            return result.sections;
          });
        }}>Recognize object text</Button>
        <p className="text-xs text-muted-foreground">Recover values from text already entered on the object. For an empty field, select its text on the object and choose Use selected text, or place the cursor and choose Type here.</p>
      </div>
      <div className="space-y-1">
        <Button type="button" size="sm" variant="outline" disabled={locked || savingNext} onClick={() => setSections(clearTemplateValues)}>Clear template values</Button>
        <p className="text-xs text-muted-foreground">Clears all sections in this {columnId ? "cell" : "object"}. Keeps the template and repeated rows. Undo restores the values.</p>
        <RemoveAppliedTemplate nodeId={nodeId} cell={columnId && cellRowId ? { columnId, rowId: cellRowId } : undefined} disabled={locked || savingNext} onRemoved={onClose} />
      </div>
      <form className={embedded ? "space-y-4" : "grid min-h-0 grid-rows-[minmax(0,1fr)_auto] gap-4"} onSubmit={event => event.preventDefault()}
        onFocusCapture={event => {
          // The form now owns the caret. Returning to the same canvas field
          // must reveal its row again, even after editing a different row.
          if (reveal && event.target.matches('input, textarea, [contenteditable="true"]')) {
            useUIStore.setState({ templateTextTarget: null });
          }
        }}>
        <div className={embedded ? "space-y-4" : "space-y-4 overflow-y-auto pr-1"}>
        <div className="space-y-2 rounded-md border p-3">
          <label className="block text-sm font-medium">Section to fill<select aria-label="Section to fill" className="mt-1 h-9 w-full rounded-md border bg-background px-2" value={section.id} onChange={event => setActiveId(event.target.value)}>{sections.map((item, index) => <option key={item.id} value={item.id}>Section {index + 1} of {sections.length}</option>)}</select></label>
          <details><summary className="cursor-pointer text-xs font-medium">Reorder or move sections</summary><div className="mt-2 flex gap-2">
            <Button type="button" size="sm" variant="outline" disabled={locked || savingNext || sectionIndex === 0} onClick={() => moveSection(-1)}>Move up</Button>
            <Button type="button" size="sm" variant="outline" disabled={locked || savingNext || sectionIndex === sections.length - 1} onClick={() => moveSection(1)}>Move down</Button>
          </div>
          <p role="status" className="text-xs text-muted-foreground">Section {sectionIndex + 1} of {sections.length}. Move this section with all its values and extra rows. Changes save automatically.</p>
          {!columnId && <><Button type="button" size="sm" variant="outline" disabled={locked || savingNext} onClick={() => {
            const id = useCanvasStore.getState().moveCardSectionsToNewBox(nodeId, section.id);
            if (id) onNext(id);
          }}>Move from this section to new box</Button>
          <p className="text-xs text-muted-foreground">Moves section {sectionIndex + 1} and all following sections into a new box. Earlier sections stay here.{sectionIndex === 0 ? " This box will be left empty." : ""}</p></>}</details>
        </div>
        <details className="text-xs text-muted-foreground"><summary className="cursor-pointer">How repeated fields work</summary>Repeated rows start on a new line automatically. Press Enter inside a field for additional lines.</details>
        <fieldset disabled={locked || savingNext} className="space-y-4">
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={copyRepeatContents} onChange={event => setCopyRepeatContents(event.target.checked)} />Copy enabled fields when repeating rows</label>
          <p className="text-xs text-muted-foreground">Choose which values repeat in the template definition. Unchecked fields and parts start blank; constants follow their display rules.</p>
          <p className="text-xs text-muted-foreground">When checked, Repeat before/after copies the values, formatting, and links in this row. Otherwise, the new inputs start empty. Both options keep the same design and fixed text rules.</p>
          {expandedSectionRows(template, section).map(({ row, rowNumber, values, repeatId, copyNumber }) => <TemplateRowPanel groupName={rowGroupName} key={section.id + (repeatId || row.id)} rowKey={repeatId || row.id} focusRow={focusRow} revealField={reveal?.sectionId === section.id && reveal.repeatId === repeatId && templateInputFields(row.fields).some(field => field.id === reveal.fieldId) ? reveal.fieldId : undefined} label={`Row ${rowNumber}${repeatId ? ` repeat ${copyNumber}` : ""}`}>
            {() => <>
              <div className="space-y-2"><span className="text-sm font-medium">Row {rowNumber}{repeatId ? ` - Repeat ${copyNumber}` : ""}</span>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" size="sm" variant="outline" onClick={() => repeatRow(row.id, repeatId, "before")}>Repeat before</Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => clearRow(row.id, repeatId)}>Clear row contents</Button>
                  {repeatId && <Button type="button" size="sm" variant="ghost" onClick={() => removeRepeat(repeatId)}>Remove repeat</Button>}
                </div>
              </div>
              {templateInputFields(row.fields).filter(field => field.kind !== "constant").map(field => <div key={field.id} data-template-input-field={field.id} className={`space-y-1 ${reveal?.sectionId === section.id && reveal.repeatId === repeatId && reveal.fieldId === field.id ? "rounded ring-2 ring-primary ring-offset-2 ring-offset-background" : ""}`}>
                <label htmlFor={`card-field-${field.id}${repeatId ? `-${repeatId}` : ""}`} className="text-sm font-medium">{field.label || "Unlabelled field"}</label>
                {!values[field.id]?.text.trim() && activeTextSelection?.nodeId === nodeId && (!reveal || (reveal.sectionId === section.id && reveal.repeatId === repeatId && templateInputFields(row.fields).some(input => input.id === reveal.fieldId))) && <Button
                  type="button" size="sm" variant="outline" className="ml-2 h-7 text-xs"
                  aria-label={`${activeTextSelection.hasSelection ? "Use selected text for" : "Type on object in"} ${field.label || "Unlabelled field"}`}
                  onMouseDown={event => event.preventDefault()}
                  onClick={() => assignObjectText(field.id, field.label || "Unlabelled field", repeatId)}
                >{activeTextSelection.hasSelection ? "Use selected text" : "Type here"}</Button>}
                {field.kind === "sutra" && <SutraLookup label={field.label || "Unlabelled field"} nextInputId={`card-field-${field.id}${repeatId ? `-${repeatId}` : ""}`} onChoose={value => patch(field.id, current => appendSutra(current, value), repeatId)} />}
                <TemplateValueEditor id={`card-field-${field.id}${repeatId ? `-${repeatId}` : ""}`} label={field.label || "Unlabelled field"} value={values[field.id]} disabled={locked || savingNext} onChange={value => patch(field.id, value, repeatId)} />
                {(field.kind === "link" || field.kind === "sutra") && <>
                  <TemplatePlainInput label={`${field.label} link`} value={values[field.id]?.href ?? ""} onCommit={href => patch(field.id, { href }, repeatId)} />
                  {!!values[field.id]?.href && !safeCardLink(values[field.id].href) && <p className="text-xs text-destructive">Use a full https://, http:// or mailto: link. This value will display as plain text until corrected.</p>}
                </>}
              </div>)}
              <div className="border-t pt-3"><Button type="button" size="sm" variant="outline" onClick={() => repeatRow(row.id, repeatId, "after")}>Repeat after</Button></div>
            </>}
          </TemplateRowPanel>)}
          {extraRows.map((row, index) => <TemplateRowPanel groupName={rowGroupName} key={section.id + ":extra:" + index} rowKey={section.id + ":extra:" + index} focusRow={focusRow} label={`My row ${index + 1}`}>
            <label className="block text-sm">My row {index + 1}<TemplatePlainInput label={"My row " + (index + 1)} multiline value={row} onCommit={text => setExtraRows(current => current.map((value, i) => i === index ? text : value), section.id + ":extra:" + index)} /></label>
            <Button type="button" size="sm" variant="ghost" onClick={() => setExtraRows(current => current.filter((_, i) => i !== index))}>Remove my row {index + 1}</Button>
          </TemplateRowPanel>)}
          <Button type="button" variant="outline" onClick={() => { setExtraRows(current => [...current, ""]); setFocusRow(section.id + ":extra:" + extraRows.length); }}>Add my own row</Button>
          <p className="text-xs text-muted-foreground">Your extra rows belong to this object only. {!columnId && "Use Arrange / edit text to move text anywhere and assign labels."}</p>
        </fieldset>
        <details className="rounded border p-3" onToggle={event => setPreviewOpen(event.currentTarget.open)}>
          <summary className="cursor-pointer text-sm">Preview text</summary>
          {previewOpen && <div className="mt-2">
            <CardTemplatePreview template={template} sections={sections} />
          </div>}
        </details>
        {!columnId && <details className="rounded border p-3">
          <summary className="cursor-pointer text-sm">Advanced: switch to free text</summary>
          <p className="my-2 text-xs text-muted-foreground">This switches this object from filling fields in this panel to editing text directly on the board. Close this panel to continue using fields and sections later.</p>
          <Button type="button" variant="outline" disabled={locked || savingNext} onClick={() => { onClose(); useCanvasStore.getState().arrangeCard(nodeId); }}>Arrange / edit text</Button>
          <Button type="button" variant="ghost" disabled={locked || savingNext} onClick={() => { useCanvasStore.getState().detachCardTemplate(nodeId); onClose(); }}>Detach template, keep text</Button>
        </details>}
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" disabled={savingNext} onClick={onClose}>Close</Button>
          <Button type="button" variant="outline" disabled={locked || savingNext} onClick={addSection}>Add another section</Button>
          {!columnId && <Button type="button" disabled={locked || !available || savingNext} onClick={async () => {
            setSavingNext(true);
            // Content sync, size reporting and React Flow measurement each run
            // on a frame. Place the next card after the current card has expanded.
            for (let frame = 0; frame < 4; frame++) await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
            const id = create(template.id);
            if (id) onNext(id);
            else setSavingNext(false);
          }}>{savingNext ? "Creating..." : "New text object"}</Button>}
        </div>
      </form>
  </>;
  if (embedded) return <section data-card-fill-panel aria-label="Fill template" className="space-y-3 p-3" onKeyDown={event => event.stopPropagation()}>{content}</section>;
  return <Dialog open modal={false} onOpenChange={open => { if (!open && !savingNext) onClose(); }}>
    <DialogContent data-card-fill-panel onCloseAutoFocus={event => event.preventDefault()} className="top-4 bottom-4 right-4 left-auto w-[calc(100vw-2rem)] max-w-md translate-x-0 translate-y-0 grid-rows-[auto_minmax(0,1fr)] overflow-hidden" onInteractOutside={event => event.preventDefault()}>
      <DialogTitle className="sr-only">Fill template</DialogTitle><DialogDescription className="sr-only">Edit template fields. Changes save automatically.</DialogDescription>{content}
    </DialogContent>
  </Dialog>;
}
