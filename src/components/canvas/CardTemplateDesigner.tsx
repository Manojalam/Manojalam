"use client";

import { templateInputFields } from "@/lib/canvas/card-templates";
import { normalizeTemplateFieldLinks } from "@/lib/canvas/template-field-links";
import { templateInstanceCount } from "@/lib/canvas/refresh-template-content";
import { FONT_OPTIONS } from "@/lib/fonts";
import { TemplateNumberInput } from "./TemplateNumberInput";
import { ColorPicker } from "./ColorPicker";
import { TemplateRowPanel } from "./TemplateRowPanel";
import { useId, useState } from "react";
import type { BoardCardTemplate, CardTemplateField, CardTemplateRow } from "@/lib/types";
import { generateId } from "@/lib/utils";
import { CardTemplatePreview } from "./CardTemplatePreview";
import { CardTemplateFieldLinks } from "./CardTemplateFieldLinks";
import { FieldRepeatControls, hasBracketConstants } from "./FieldRepeatControls";
import { useCanvasStore } from "@/store/canvas-store";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { placeTemplateField } from "@/lib/canvas/template-field-order";
import { boardColorCssValue } from "@/lib/canvas/board-colors";
import { resolveFillColor, resolveLayoutFillGradient, resolveSurfaceEffectData } from "@/lib/style-utils";
import { surfaceEffectStyle } from "@/lib/canvas/surface-effects";

function move<T>(items: T[], index: number, delta: number): T[] {
  const next = [...items];
  const target = index + delta;
  if (target < 0 || target >= items.length) return items;
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

export function CardTemplateDesigner({ initial, onClose, onSaved }: { initial: BoardCardTemplate; onClose: () => void; onSaved: (id: string) => void }) {
  const rowGroupName = useId();
  const [focusRow, setFocusRow] = useState<string | null>(null);
  const [draft, setDraft] = useState(() => structuredClone(initial));
  const fieldLinks = normalizeTemplateFieldLinks(draft.rows, draft.fieldLinks);
  const destinations = new Set(fieldLinks.map(link => link.to));
  const mirrors = new Set(fieldLinks.filter(link => link.mode === "live").map(link => link.to));
  const [draggedField, setDraggedField] = useState<string | null>(null);
  const save = useCanvasStore(state => state.saveCardTemplate);
  const saved = useCanvasStore(state => !!state.settings.cardTemplates?.some(template => template.id === initial.id));
  const linked = useCanvasStore(state => state.nodes.reduce((count, node) => count + templateInstanceCount(node, initial.id), 0));
  const selected = useCanvasStore(state => state.nodes.find(node => state.selectedNodeIds.includes(node.id)));
  const settings = useCanvasStore(state => state.settings);
  const [previewBackground, setPreviewBackground] = useState(selected ? "object" : "board");
  const boardBackground = boardColorCssValue(settings.canvasBackgroundColor, "canvas", settings.canvasBackgroundMode);
  const objectFill = selected ? resolveFillColor(selected.data) : undefined;
  const previewFill = previewBackground === "white" ? "#ffffff" : previewBackground === "dark" ? "#18181d"
    : previewBackground === "template" ? draft.style.fillColor : previewBackground === "object" ? objectFill : "transparent";
  const previewEffects = previewBackground === "object" && selected
    ? surfaceEffectStyle(resolveSurfaceEffectData(selected.data), undefined, resolveLayoutFillGradient(selected.data)) : {};
  const patchRow = (id: string, patch: Partial<CardTemplateRow>) => setDraft(current => ({ ...current, rows: current.rows.map(row => row.id === id ? { ...row, ...patch } : row) }));
  const patchField = (row: CardTemplateRow, id: string, patch: Partial<CardTemplateField>) => patchRow(row.id, { fields: row.fields.map(field => field.id === id ? { ...field, ...patch } : field) });
  const changeType = (row: CardTemplateRow, field: CardTemplateField, kind: CardTemplateField["kind"]) => {
    if (kind !== "multipart" || field.parts?.length) return patchField(row, field.id, { kind });
    // The original answer, repeat rules and punctuation belong to the first part.
    // A new group starts with independent settings, so brackets appear only once.
    patchField(row, field.id, {
      kind, id: generateId(), parts: [{ ...field, parts: undefined, spaceAfter: undefined }],
      repeatable: undefined, maxOccurrences: undefined, copyOnFieldRepeat: undefined,
      rowRepeatMode: undefined, copyOnRepeat: undefined, prefix: undefined,
      suffix: undefined, separator: undefined, showWhenEmpty: undefined,
    });
  };
  const newField = (): CardTemplateField => ({ id: generateId(), label: "New field", kind: "text", color: "" });
  const placeField = (fieldId: string, rowId: string, beforeId?: string) => setDraft(current => ({ ...current, rows: placeTemplateField(current.rows, fieldId, rowId, beforeId) }));
  const moveToNewRow = (fieldId: string, sourceRowId: string, side: "above" | "below") => setDraft(current => {
    const index = current.rows.findIndex(row => row.id === sourceRowId);
    if (index < 0) return current;
    const id = generateId();
    const rows = [...current.rows];
    rows.splice(index + (side === "below" ? 1 : 0), 0, { id, indent: current.rows[index].indent, fields: [] });
    return { ...current, rows: placeTemplateField(rows, fieldId, id) };
  });
  const valid = draft.name.trim() && draft.rows.length && draft.rows.every(row => row.fields.length);
  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent className="h-[94vh] max-w-6xl grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden" onPointerDown={event => event.stopPropagation()} onKeyDown={event => event.stopPropagation()}>
      <DialogHeader><DialogTitle>Design template</DialogTitle><DialogDescription>Each row becomes a line of text. Open Repetition and separators on a field to format a list or repeat a group of parts together.</DialogDescription></DialogHeader>
      <div className="grid gap-6 overflow-y-auto lg:grid-cols-2 lg:overflow-hidden">
        <div className="space-y-4 lg:overflow-y-auto lg:pr-2">
          <p className="text-xs text-muted-foreground">{saved ? "Editing your saved template. Save template updates this design." : "Creating a new template. Save template adds it to your template library."}</p>
          <label className="block text-sm">Template name<Input aria-label="Template name" value={draft.name} onChange={event => setDraft({ ...draft, name: event.target.value })} /></label>
          <CardTemplateFieldLinks rows={draft.rows} links={fieldLinks} onChange={fieldLinks => setDraft(current => ({ ...current, fieldLinks }))} />
          <div className="flex flex-wrap gap-3">
            {([['textColor', 'Default text']] as const).map(([key, label]) => <ColorPicker key={key} label={label} value={draft.style[key] || undefined} onChange={color => setDraft(current => ({ ...current, style: { ...current.style, [key]: color } }))} />)}
          </div>
          <p className="text-xs text-muted-foreground">Clear color to use the default. Fields without a color inherit the template text color.</p>
          <label className="block text-xs">Default font<select aria-label="Template default font" className="mt-1 h-9 w-full rounded-md border bg-background px-2" value={draft.style.fontFamily ?? ""} onChange={event => setDraft(current => ({ ...current, style: { ...current.style, fontFamily: event.target.value } }))}><option value="">Object default font</option>{FONT_OPTIONS.map(font => <option key={font.value} value={font.value}>{font.label}</option>)}</select></label>
          <div className="grid grid-cols-2 gap-2">
            {([['fontSize', 'Font size', 8, 100], ['lineSpacing', 'Line spacing', 1, 4]] as const).map(([key, label, min, max]) => <label key={key} className="text-xs">{label}<TemplateNumberInput aria-label={label} min={min} max={max} value={draft.style[key]} onValueChange={value => setDraft(current => ({ ...current, style: { ...current.style, [key]: value! } }))} /></label>)}
          </div>
          <p className="text-xs text-muted-foreground">Labels guide filling and are never printed. Choose Multi-part field to group related inputs.</p>
          <p className="text-xs text-muted-foreground">Drag a field by its handle to place it before another field or at the end of a row. Use Move field for precise placement with a keyboard or touch.</p>
          {draft.rows.map((row, index) => <TemplateRowPanel groupName={rowGroupName} key={row.id} rowKey={row.id} focusRow={focusRow} label={`Template row ${index + 1}`}>
            <div className="flex flex-wrap items-center gap-1">
              <strong className="mr-auto text-xs">Row {index + 1}</strong>
              <Button type="button" size="sm" variant="ghost" aria-label={`Move row ${index + 1} up`} disabled={index === 0} onClick={() => setDraft({ ...draft, rows: move(draft.rows, index, -1) })}>↑</Button>
              <Button type="button" size="sm" variant="ghost" aria-label={`Move row ${index + 1} down`} disabled={index === draft.rows.length - 1} onClick={() => setDraft({ ...draft, rows: move(draft.rows, index, 1) })}>↓</Button>
              <Button type="button" size="sm" variant="ghost" disabled={draft.rows.length === 1} onClick={() => setDraft({ ...draft, rows: draft.rows.filter(item => item.id !== row.id) })}>Remove row</Button>
              <label className="flex items-center gap-1 text-xs">Indent (em)<TemplateNumberInput aria-label={`Row ${index + 1} indent`} className="h-8 w-20" min={0} max={10} value={row.indent} onValueChange={indent => patchRow(row.id, { indent: indent! })} /></label>
            </div>
            <div className="flex flex-wrap items-center gap-1" role="group" aria-label={`Row ${index + 1} alignment`}>
              <span className="mr-1 text-xs">Align row</span>
              {(["left", "center", "right", "justify"] as const).map(alignment => <Button key={alignment} type="button" size="sm" variant={(row.textAlign ?? "left") === alignment ? "default" : "outline"} aria-label={`Row ${index + 1} align ${alignment}`} aria-pressed={(row.textAlign ?? "left") === alignment} onClick={() => patchRow(row.id, { textAlign: alignment })}>{alignment[0].toUpperCase() + alignment.slice(1)}</Button>)}
            </div>
            <details className="rounded border p-2">
              <summary className="cursor-pointer text-xs">Collapse / expand</summary>
              <div className="mt-2 space-y-2 text-xs">
                <label className="flex items-center gap-2"><input type="checkbox" aria-label={`Row ${index + 1} expandable heading`} checked={!!row.collapsible} onChange={event => patchRow(row.id, { collapsible: event.target.checked, collapsedByDefault: false })} />Use this row as an expandable heading</label>
                {row.collapsible && <label className="flex items-center gap-2"><input type="checkbox" aria-label={`Row ${index + 1} start collapsed`} checked={!!row.collapsedByDefault} onChange={event => patchRow(row.id, { collapsedByDefault: event.target.checked })} />Start collapsed in new instances</label>}
                <label className="block">Show inside<select aria-label={`Row ${index + 1} expandable parent`} className="mt-1 h-9 w-full rounded border bg-background px-2" value={row.collapseParentId || ""} onChange={event => patchRow(row.id, { collapseParentId: event.target.value || undefined })}>
                  <option value="">Always visible</option>
                  {draft.rows.slice(0, index).filter(parent => parent.collapsible).map(parent => <option key={parent.id} value={parent.id}>Row {draft.rows.indexOf(parent) + 1} — {parent.fields[0]?.label || "Heading"}</option>)}
                </select></label>
                <p className="text-muted-foreground">For example, make the भवति row an expandable heading, then show the prakriyā rows inside it. Each filled object or cell expands independently.</p>
              </div>
            </details>
            <details className="rounded border p-2">
              <summary className="cursor-pointer text-xs">Row styling</summary>
              <div className="mt-2 grid grid-cols-2 gap-2">

                <label className="text-xs">Line spacing<TemplateNumberInput aria-label={`Row ${index + 1} line spacing`} min={1} max={4} optional placeholder="Template default" value={row.lineSpacing} onValueChange={lineSpacing => patchRow(row.id, { lineSpacing })} /></label>
              </div>
              <Button type="button" size="sm" variant="ghost" onClick={() => patchRow(row.id, { textAlign: undefined, lineSpacing: undefined, indent: 0 })}>Reset row styling</Button>
            </details>
            {row.fields.map((field, fieldIndex) => <div key={field.id} data-template-field={field.id} className="space-y-1 rounded border bg-muted/20 p-2"
              onDragOver={event => { if (draggedField) { event.preventDefault(); event.dataTransfer.dropEffect = "move"; } }}
              onDrop={event => { if (draggedField) { event.preventDefault(); event.stopPropagation(); placeField(draggedField, row.id, field.id); setDraggedField(null); } }}>
              <div className="flex flex-wrap items-center justify-between gap-1">
                <button type="button" draggable aria-label={`Drag ${field.label || "field"} to move`} className="cursor-grab text-xs text-muted-foreground active:cursor-grabbing"
                  onDragStart={event => { setDraggedField(field.id); event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", field.id); }} onDragEnd={() => setDraggedField(null)}>⠿ Drag field</button>
                <select aria-label={`${field.label || 'Field'} field type`} className="h-8 rounded border bg-background px-1 text-xs" value={field.kind} onChange={event => changeType(row, field, event.target.value as CardTemplateField["kind"])}>
                  <option value="text">Text</option><option value="multiline">Long text</option><option value="link">Link</option><option value="sutra">Sūtra lookup</option><option value="constant">Constant</option><option value="multipart">Multi-part field</option>
                </select>
              </div>
              <div className="flex gap-1">
                <Input data-template-first-field={fieldIndex === 0 ? "" : undefined} aria-label={`Row ${index + 1} field ${fieldIndex + 1} label`} placeholder="Label (optional)" value={field.label} onChange={event => patchField(row, field.id, { label: event.target.value })} />
                <ColorPicker label={(field.label || "Field") + " value color"} value={field.color || undefined} onChange={color => patchField(row, field.id, { color })} />
              </div>
              <FieldRepeatControls field={field} name={field.label || "Field"} linked={mirrors.has(field.id)}
                wrapped={hasBracketConstants(row.fields, fieldIndex)} onChange={patch => patchField(row, field.id, patch)} />
              <details className="rounded border p-2">
                <summary className="cursor-pointer text-xs">Field styling</summary>
                <div className="mt-2 space-y-2">
                  <label className="block text-xs">Font<select aria-label={`${field.label || "Field"} font`} className="mt-1 h-9 w-full rounded border bg-background px-2" value={field.fontFamily ?? ""} onChange={event => patchField(row, field.id, { fontFamily: event.target.value || undefined })}>
                    <option value="">Template default</option>{FONT_OPTIONS.map(font => <option key={font.value} value={font.value}>{font.label}</option>)}
                  </select></label>
                  <label className="block text-xs">Font size<TemplateNumberInput aria-label={`${field.label || "Field"} font size`} min={8} max={100} optional placeholder="Template default" value={field.fontSize} onValueChange={fontSize => patchField(row, field.id, { fontSize })} /></label>
                  <div className="flex flex-wrap gap-2">{(["bold", "italic", "underline", "strike", "superscript", "subscript"] as const).map(key => <Button key={key} type="button" size="sm" variant={field[key] ? "default" : "outline"} aria-label={`${field.label || "Field"} ${key}`} aria-pressed={!!field[key]} onClick={() => patchField(row, field.id, { [key]: !field[key], ...(key === "superscript" ? { subscript: false } : key === "subscript" ? { superscript: false } : {}) })}>{key[0].toUpperCase() + key.slice(1)}</Button>)}</div>
                  <ColorPicker label={`${field.label || "Field"} highlight`} value={field.highlightColor || undefined} onChange={highlightColor => patchField(row, field.id, { highlightColor })} />
                  <p className="text-xs text-muted-foreground">Alignment and spacing apply to the whole row. Use the row controls above.</p>
                  <Button type="button" size="sm" variant="ghost" onClick={() => patchField(row, field.id, { fontFamily: undefined, fontSize: undefined, bold: undefined, italic: undefined, underline: undefined, strike: undefined, superscript: undefined, subscript: undefined, highlightColor: undefined, color: "" })}>Reset field styling</Button>
                </div>
              </details>
              {field.kind === "multipart" && <div className="space-y-2 rounded border p-2">
                <p className="text-xs">Set repetition for each part below. Group settings apply to the full set of parts.</p>
                {!field.parts?.some(part => part.kind !== "constant") && <p className="text-xs text-muted-foreground">Add a text, link, or sūtra part. A group containing only constants stays hidden.</p>}
                {(field.parts ?? []).map((part, partIndex) => {
                  const patchPart = (patch: Partial<CardTemplateField>) => patchField(row, field.id, { parts: field.parts!.map(item => item.id === part.id ? { ...item, ...patch } : item) });
                  return <div key={part.id} className="space-y-2 rounded border p-2" aria-label={`Part ${partIndex + 1} of ${field.label}`}>
                    <span className="block text-xs font-semibold">Part {partIndex + 1}</span>
                    {part.kind !== "constant" && <label className="block text-xs">Input name (shown when filling)<Input aria-label={`Part ${partIndex + 1} label`} value={part.label} onChange={event => patchPart({ label: event.target.value })} /></label>}
                    <label className="block text-xs">Part type<select aria-label={`Part ${partIndex + 1} type`} className="h-8 rounded border bg-background px-2 text-xs" value={part.kind} onChange={event => patchPart({ kind: event.target.value as CardTemplateField['kind'] })}>
                      <option value="text">Text</option><option value="multiline">Long text</option><option value="constant">Constant</option><option value="sutra">Sūtra lookup</option><option value="link">Link</option>
                    </select></label>
                    <FieldRepeatControls field={part} name={`Part ${partIndex + 1}`} linked={mirrors.has(part.id)}
                      wrapped={hasBracketConstants(field.parts!, partIndex)} onChange={patchPart} />
                    {part.kind === "constant" && <label className="block text-xs">Constant text (printed as written)<textarea aria-label={`Part ${partIndex + 1} constant text`} className="w-full rounded border bg-background p-2" rows={1} value={part.constantText ?? ""} onChange={event => patchPart({ constantText: event.target.value })} /></label>}
                    {part.kind === "constant" && <label className="block text-xs">Show only when<select aria-label={`Part ${partIndex + 1} show when`} className="mt-1 w-full rounded border bg-background p-1 text-xs" value={part.constantWhenFieldId ?? ""} onChange={event => patchPart({ constantWhenFieldId: event.target.value || undefined })}>
                      <option value="">Any input in this multi-part field is filled</option>
                      {part.constantWhenFieldId && !field.parts?.some(input => input.kind !== "constant" && input.id === part.constantWhenFieldId) && <option value={part.constantWhenFieldId}>Input missing — choose another</option>}
                      {field.parts?.filter(input => input.kind !== "constant").map(input => <option key={input.id} value={input.id}>{input.label || "Unnamed input"} is filled</option>)}
                    </select></label>}
                    <div className="flex flex-wrap gap-1">
                      <Button type="button" size="sm" variant="outline" onClick={() => patchField(row, field.id, { parts: [...field.parts!.slice(0, partIndex), { ...newField(), label: "New part" }, ...field.parts!.slice(partIndex)] })}>Add part before</Button>
                      <Button type="button" size="sm" variant="outline" onClick={() => patchField(row, field.id, { parts: [...field.parts!.slice(0, partIndex + 1), { ...newField(), label: "New part" }, ...field.parts!.slice(partIndex + 1)] })}>Add part after</Button>
                      {part.kind !== "constant" && !part.prefix && !part.suffix && !hasBracketConstants(field.parts!, partIndex) && <Button type="button" size="sm" variant="outline" aria-label={`Wrap part ${partIndex + 1} in brackets`} onClick={() => patchField(row, field.id, { parts: [...field.parts!.slice(0, partIndex), { ...newField(), label: "Opening bracket", kind: "constant", constantText: "[", constantWhenFieldId: part.id }, part, { ...newField(), label: "Closing bracket", kind: "constant", constantText: "]", constantWhenFieldId: part.id }, ...field.parts!.slice(partIndex + 1)] })}>Wrap in [ ]</Button>}
                    </div>
                    <details className="space-y-2 rounded border p-2" aria-label={`Part ${partIndex + 1} styling`}>
                      <summary className="cursor-pointer text-xs">Part styling</summary>
                      <ColorPicker label={`Part ${partIndex + 1} highlight`} value={part.highlightColor || undefined} onChange={highlightColor => patchPart({ highlightColor })} />
                      <ColorPicker label={`Part ${partIndex + 1} text color`} value={part.color || undefined} onChange={color => patchPart({ color })} />
                      <label className="block text-xs">Font<select className="mt-1 h-9 w-full rounded border bg-background px-2" aria-label={`Part ${partIndex + 1} font`} value={part.fontFamily ?? ""} onChange={event => patchPart({ fontFamily: event.target.value || undefined })}><option value="">Field default</option>{FONT_OPTIONS.map(font => <option key={font.value} value={font.value}>{font.label}</option>)}</select></label>
                      <label className="block text-xs">Font size<TemplateNumberInput aria-label={`Part ${partIndex + 1} font size`} min={8} max={100} optional placeholder="Field default" value={part.fontSize} onValueChange={fontSize => patchPart({ fontSize })} /></label>
                      <div className="flex flex-wrap gap-1">{(["bold", "italic", "underline", "strike", "superscript", "subscript"] as const).map(key => <Button key={key} type="button" aria-label={`Part ${partIndex + 1} ${key}`} aria-pressed={!!(part[key] ?? field[key])} variant={(part[key] ?? field[key]) ? "default" : "outline"} size="sm" onClick={() => patchPart({ [key]: !(part[key] ?? field[key]), ...(key === "superscript" ? { subscript: false } : key === "subscript" ? { superscript: false } : {}) })}>{key[0].toUpperCase() + key.slice(1)}</Button>)}</div>
                      <Button type="button" size="sm" variant="ghost" onClick={() => patchPart({ fontFamily: undefined, fontSize: undefined, bold: undefined, italic: undefined, underline: undefined, strike: undefined, superscript: undefined, subscript: undefined, highlightColor: undefined, color: "" })}>Reset part styling</Button>
                    </details>
                    <Button type="button" size="sm" variant="ghost" disabled={partIndex === 0} onClick={() => patchField(row, field.id, { parts: move(field.parts!, partIndex, -1) })}>Move part left</Button>
                    <Button type="button" size="sm" variant="ghost" disabled={partIndex === field.parts!.length - 1} onClick={() => patchField(row, field.id, { parts: move(field.parts!, partIndex, 1) })}>Move part right</Button>
                    <Button type="button" size="sm" variant="ghost" onClick={() => patchField(row, field.id, { parts: field.parts!.filter(item => item.id !== part.id) })}>Remove part</Button>
                  </div>;
                })}
                <Button type="button" size="sm" variant="outline" onClick={() => patchField(row, field.id, { parts: [...(field.parts ?? []), { ...newField(), label: 'New part' }] })}>Add part</Button>
              </div>}
              {field.kind === "constant" && <div className="space-y-2">
                <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={field.constantAlways === true} onChange={event => patchField(row, field.id, { constantAlways: event.target.checked })} />Always show this constant, even in an empty row</label>
                <label className="block text-xs">Constant text<textarea aria-label={`${field.label || "Field"} constant text`} className="mt-1 w-full rounded border bg-background p-2" rows={1} placeholder=" + , [ , ] , → …" value={field.constantText ?? ""} onChange={event => patchField(row, field.id, { constantText: event.target.value })} /></label>
                <label className="block text-xs">Show only when<select disabled={field.constantAlways === true} aria-label={`${field.label || "Field"} show when`} className="mt-1 h-9 w-full rounded border bg-background px-2" value={field.constantWhenFieldId ?? ""} onChange={event => patchField(row, field.id, { constantWhenFieldId: event.target.value || undefined })}>
                  <option value="">Any input in this row is filled</option>
                  {field.constantWhenFieldId && !row.fields.some(input => input.kind !== "constant" && input.id === field.constantWhenFieldId) && <option value={field.constantWhenFieldId}>Field missing — choose another</option>}
                  {row.fields.filter(input => input.kind !== "constant").map(input => <option key={input.id} value={input.id}>{input.label || "Unlabelled field"} is filled</option>)}
                </select></label>
                <p className="text-xs text-muted-foreground">Include your own spaces. To put one pair of brackets around a list, use Bracketed list under Repetition and separators on the input field.</p>
              </div>}
              <div className="flex flex-wrap items-center gap-1">
                <Button type="button" size="sm" variant="ghost" aria-label={`Move ${field.label} left`} disabled={fieldIndex === 0} onClick={() => patchRow(row.id, { fields: move(row.fields, fieldIndex, -1) })}>←</Button>
                <Button type="button" size="sm" variant="ghost" aria-label={`Move ${field.label} right`} disabled={fieldIndex === row.fields.length - 1} onClick={() => patchRow(row.id, { fields: move(row.fields, fieldIndex, 1) })}>→</Button>
                <select aria-label={`Move ${field.label || "field"}`} className="h-8 max-w-full rounded border bg-background px-1 text-xs" value="" onChange={event => {
                  if (event.target.value === "above" || event.target.value === "below") moveToNewRow(field.id, row.id, event.target.value);
                  else { const [targetRow, before] = JSON.parse(event.target.value) as [string, string?]; placeField(field.id, targetRow, before); }
                }}>
                  <option value="" disabled>Move field...</option>
                  {draft.rows.map((item, i) => <optgroup key={item.id} label={`Row ${i + 1}`}>
                    {item.fields.filter(target => target.id !== field.id).map(target => <option key={target.id} value={JSON.stringify([item.id, target.id])}>Before {target.label || "unlabelled field"}</option>)}
                    <option value={JSON.stringify([item.id])}>End of row {i + 1}</option>
                  </optgroup>)}
                  <option value="above">New row above</option><option value="below">New row below</option>
                </select>
                <Button type="button" size="sm" variant="ghost" disabled={row.fields.length === 1} onClick={() => patchRow(row.id, { fields: row.fields.filter(item => item.id !== field.id) })}>Remove field</Button>
              </div>
            </div>)}
            {draggedField && <div className="rounded border border-dashed p-3 text-center text-xs text-muted-foreground"
              onDragOver={event => { event.preventDefault(); event.dataTransfer.dropEffect = "move"; }}
              onDrop={event => { event.preventDefault(); placeField(draggedField, row.id); setDraggedField(null); }}>Drop at end of row {index + 1}</div>}
            <Button type="button" size="sm" variant="outline" onClick={() => patchRow(row.id, { fields: [...row.fields, newField()] })}>Add field to row {index + 1}</Button>
            <Button type="button" size="sm" variant="outline" onClick={() => patchRow(row.id, { fields: [...row.fields, { ...newField(), label: "Constant", kind: "constant", constantText: "", constantAlways: true }] })}>Add constant to row {index + 1}</Button>
          </TemplateRowPanel>)}
          <Button type="button" variant="outline" onClick={() => { const id = generateId(); setDraft({ ...draft, rows: [...draft.rows, { id, indent: 0, fields: [newField()] }] }); setFocusRow(id); }}>Add row</Button>
        </div>
        <div className="min-w-0 space-y-3 lg:overflow-y-auto">
          <h3 className="font-medium">Text preview</h3>
          <label className="flex flex-wrap items-center gap-2 text-sm">Preview background
            <select aria-label="Preview background" className="h-9 rounded-md border bg-background px-2" value={previewBackground} onChange={event => setPreviewBackground(event.target.value)}>
              <option value="object" disabled={!selected}>Selected object</option><option value="board">Board background</option><option value="template">Template fill</option><option value="white">White</option><option value="dark">Dark</option>
            </select>
          </label>
          <p className="text-xs text-muted-foreground">Field names below are sample text for previewing the design. Objects show only your filled values.</p>
          <div className="rounded-md border p-2" style={{ background: boardBackground }}>
            <div data-template-preview-surface style={{ backgroundColor: previewFill || "transparent", ...previewEffects }}>
            <CardTemplatePreview template={draft} values={Object.fromEntries(draft.rows.flatMap(row => templateInputFields(row.fields).filter(field => !destinations.has(field.id)).map(field => [field.id, { text: field.label || "Sample text" }])))}/>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">Preview background does not change the template or your object colors.</p>
          {!!linked && <p className="text-xs text-muted-foreground">Saving updates {linked} {linked === 1 ? "use" : "uses"} of this template. {mirrors.size ? "Linked destinations use their source values. Undo restores the previous design and answers." : "Existing answers are kept."}</p>}
        </div>
      </div>
      <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Cancel</Button><Button type="button" disabled={!valid} onClick={() => { save(draft); onSaved(draft.id); }}>Save template</Button></div>
    </DialogContent>
  </Dialog>;
}
