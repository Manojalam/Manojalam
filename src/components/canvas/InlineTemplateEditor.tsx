"use client";

import { useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { useStoreApi } from "@xyflow/react";
import { CopyPlus, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { create } from "zustand";
import type { BoardCardTemplate, CardFieldValues, CardSection, CardTemplateField } from "@/lib/types";
import { syncCardSectionLinks } from "@/lib/canvas/card-templates";
import { rowSutraChoices, type SutraMatch } from "@/lib/canvas/table-template-rows";
import { inlineValueHtml } from "@/lib/canvas/template-value-html";
import { changeField, changeInlineRows, copyInlineRow, editOccurrence, entryFocus, InlineRepeatHistory, inlineRows, moveField, moveInlineRows, occurrenceFocus, occurrenceTarget, rowFocus, rowMoveOptions, type InlineRow, type RowFocus } from "@/lib/canvas/inline-template";
import { canRepeatField, targetCount, type OccurrenceTarget } from "@/lib/canvas/field-occurrences";
import { pendingTemplateEdits, textEditingSessions } from "@/lib/canvas/text-editing-session";
import type { TextEntryTarget } from "@/lib/canvas/text-entry";
import { useCanvasStore } from "@/store/canvas-store";
import { useUIStore } from "@/store/ui-store";
import { InlineSutraField } from "./InlineSutraField";
import { TemplateRowActions } from "./TemplateRowActions";
import { selectedRowText, textClipboardFormats } from "@/lib/canvas/copy-object-text";
import { copyText, writeTextClipboard } from "./CopyTextButton";
import { copyTemplateRows, parseTemplateRows, pasteTemplateRows, TEMPLATE_ROWS_MIME, type TemplateRowClipboard } from "@/lib/canvas/template-row-clipboard";

type RowSelection = { anchor: string; cursor: string; keys: Set<string> };
const rowControls = "[data-select-template-row], [data-template-row-actions]";

// Keep one copy across editors in this board, even when a browser filters
// custom clipboard formats. Never include it in board history or persistence.
const useRowClipboard = create<{ boardId?: string; payload?: TemplateRowClipboard; text?: string }>(() => ({}));

type Props = {
  template: BoardCardTemplate;
  sections: CardSection[];
  onChange: (sections: CardSection[], structureChanged: boolean) => void;
  prepareTableDeletion?: (numbers: ReadonlySet<number>, bySutra?: SutraMatch) => {
    cellCount: number;
    rowCount: number;
    templateCount: number;
    maxOccurrences: number;
    apply: () => CardSection[] | undefined;
  } | undefined;
  onBlur?: () => void;
  className?: string;
  initialFocusPoint?: TextEntryTarget | null;
};

function fieldStyle(field: CardTemplateField): CSSProperties {
  return {
    color: field.color || undefined, fontFamily: field.fontFamily, fontSize: field.fontSize,
    fontWeight: field.bold ? 700 : undefined, fontStyle: field.italic ? "italic" : undefined,
    verticalAlign: field.superscript ? "super" : field.subscript ? "sub" : undefined,
    backgroundColor: field.highlightColor,
    textDecoration: [field.underline && "underline", field.strike && "line-through"].filter(Boolean).join(" ") || undefined,
  };
}

const inputStyle = "mx-0.5 inline-block max-w-full min-w-[2.25em] resize-none rounded border border-foreground/25 bg-background px-1.5 align-middle text-foreground outline-none placeholder:text-muted-foreground focus:border-primary focus:ring-1 focus:ring-primary [field-sizing:content]";

// React Flow resets native scrolling on its wrapper. Scroll a fixed-size
// object's own editor first, then pan just enough to clear the canvas edges.
function revealControl(target: HTMLElement, editor: HTMLElement, flow: ReturnType<typeof useStoreApi>) {
  const canvas = editor.closest(".react-flow");
  if (!canvas) return target.scrollIntoView({ block: "nearest", inline: "nearest" });
  const shift = (start: number, end: number, min: number, max: number) =>
    start < min || end - start > max - min ? min - start : Math.min(0, max - end);
  const { transform, panBy } = flow.getState();
  if (editor.scrollHeight > editor.clientHeight || editor.scrollWidth > editor.clientWidth) {
    const box = editor.getBoundingClientRect();
    const rect = target.getBoundingClientRect();
    editor.scrollBy({
      left: -shift(rect.left, rect.right, box.left, box.right) / transform[2],
      top: -shift(rect.top, rect.bottom, box.top, box.bottom) / transform[2],
    });
  }
  const rect = target.getBoundingClientRect();
  const view = canvas.getBoundingClientRect();
  const x = shift(rect.left, rect.right, view.left + 16, view.right - 16);
  const y = shift(rect.top, rect.bottom, view.top + 16, view.bottom - 16);
  if (x || y) void panBy({ x, y });
}

type PartAction = "before" | "after" | "remove";

function RepeatButtons({ row, target, onEdit }: {
  row: InlineRow;
  target?: OccurrenceTarget;
  onEdit: (target: OccurrenceTarget, action: PartAction) => void;
}) {
  if (!target) return null;
  const { field } = target;
  const count = targetCount(row.values, target);
  const canAdd = canRepeatField(field, count);
  if (!canAdd && count < 2) return null;
  const group = field.kind === "multipart";
  const name = (group ? "group " : "field ") + field.label;
  return <span className="ml-0.5 hidden items-center gap-px rounded border border-border bg-background align-middle font-sans text-[0.72em] font-normal text-foreground group-focus-within/part:inline-flex">
    {group && <span className="px-1 text-[0.85em] text-muted-foreground">Group</span>}
    {canAdd && (group ? (["before", "after"] as const).map(side => {
      const label = "Add group " + side + " " + field.label;
      return <button key={side} type="button" tabIndex={-1} aria-label={label}
        title={label + (side === "after" ? " (Alt+Shift+Enter)" : "")}
        aria-keyshortcuts={side === "after" ? "Alt+Shift+Enter" : undefined}
        className="inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[0.85em] hover:bg-primary/15"
        onPointerDown={event => event.preventDefault()} onClick={() => onEdit(target, side)}>
        <Plus size="1em" />{side === "before" ? "Before" : "After"}
      </button>;
    }) : <button type="button" tabIndex={-1} title={"Repeat " + name + " (Alt+Enter)"}
      aria-label={"Repeat " + name} aria-keyshortcuts="Alt+Enter" className="rounded p-1 hover:bg-primary/20"
      onPointerDown={event => event.preventDefault()} onClick={() => onEdit(target, "after")}><Plus size="1em" /></button>)}
    {count > 1 && <button type="button" tabIndex={-1} title={"Remove this " + name}
      aria-label={"Remove " + name} className="rounded p-1 hover:bg-destructive/15 hover:text-destructive"
      onPointerDown={event => event.preventDefault()} onClick={() => onEdit(target, "remove")}><X size="1em" /></button>}
  </span>;
}

export function InlineTemplateEditor({ template, sections, onChange, prepareTableDeletion, onBlur, className = "", initialFocusPoint }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const flow = useStoreApi();
  const [owner] = useState(() => ({}));
  const [boardId] = useState(() => useCanvasStore.getState().board?.id);
  const composing = useRef(false);
  const pending = useRef(false);
  const draft = useRef(sections);
  const rows = useMemo(() => inlineRows(template, sections), [template, sections]);
  const [selection, setSelection] = useState<RowSelection | null>(null);
  const copiedCount = useRowClipboard(state => selection && state.boardId === boardId ? state.payload?.rows.length ?? 0 : 0);
  const numberButton = useRef<HTMLButtonElement>(null);
  const actionBarId = useId();
  const deletingRows = useRef(false);
  const [focus, setFocus] = useState(() => entryFocus(rows, initialFocusPoint?.fieldInstance));
  const [lastEntry, setLastEntry] = useState(initialFocusPoint);
  // Selecting another section can retarget an editor that is still mounted.
  if (lastEntry !== initialFocusPoint) {
    setLastEntry(initialFocusPoint);
    setSelection(null);
    if (initialFocusPoint?.fieldInstance) setFocus(entryFocus(rows, initialFocusPoint.fieldInstance));
  } else if (selection && !rows.some(row => row.key === selection.cursor)) {
    setSelection(null);
  } else if (focus.sectionId && focus.extraIndex === undefined && rows.some(row => row.sectionId === focus.sectionId)) {
    // React Flow may show the editor a render before it supplies the appended
    // section. Resolve its first enabled field only once that section arrives.
    setFocus(entryFocus(rows, JSON.stringify([focus.sectionId, "", ""])));
  }
  const active = selection || focus.sectionId ? undefined : rows.find(row => row.key === focus.key) ?? rows[0];
  // After a removal a neighbour can take over the base ID. Remount native
  // inputs with the new structure, never with the previous store snapshot.
  const inputKeys = JSON.stringify(active?.inputs.map(input => input.id));
  const focusAvailable = focus.sectionId
    ? sections.some(section => section.id === focus.sectionId && (focus.extraIndex === undefined || focus.extraIndex < section.extraRows.length))
    : (!active || active.key === focus.key) && (!focus.fieldId || active?.inputs.some(input => input.id === focus.fieldId));

  // A draft is local to this object. Delay serialization, history and board layout
  // until a pause or departure. Never write an unmounted editor into another board.
  const save = (final: boolean, structureChanged = false) => {
    if (!pending.current && !template.fieldLinks?.some(link => link.mode === "once")) return;
    const store = useCanvasStore.getState();
    if (store.board?.id !== boardId || !store.hasHydratedBoard) return;
    const next = draft.current.map(section => syncCardSectionLinks(template, section, final));
    if (!pending.current && next.every((section, i) => section === draft.current[i])) return;
    draft.current = next;
    pending.current = false;
    onChange(next, structureChanged);
  };
  const flush = (structureChanged = false) => {
    save(true, structureChanged);
    pendingTemplateEdits.flush(owner);
  };
  const edit = (sectionId: string, change: (section: CardSection) => CardSection, immediate: boolean | "structure" = false) => {
    draft.current = draft.current.map(section => section.id === sectionId ? change(section) : section);
    pending.current = true;
    if (immediate) return flush(immediate === "structure");
    // The native input already displays each keystroke. Rebuild the surrounding
    // rows, links and separators only at a save boundary.
    pendingTemplateEdits.schedule(owner, () => { if (pending.current) save(false); }, () => composing.current);
    const state = useCanvasStore.getState();
    if (state.saveStatus !== "unsaved" || !state.hasUserChangedBoard) state.setSaveStatus("unsaved");
  };

  useLayoutEffect(() => {
    if (!pending.current) draft.current = sections;
  }, [sections]);
  useLayoutEffect(() => {
    const element = root.current!;
    const nodeId = element.closest<HTMLElement>(".react-flow__node")?.dataset.id;
    const end = nodeId ? textEditingSessions.begin(nodeId) : undefined;
    return () => { pendingTemplateEdits.flush(owner); end?.(); };
  }, [owner]);
  useLayoutEffect(() => {
    if (selection) {
      numberButton.current?.focus({ preventScroll: true });
      numberButton.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
      return;
    }
    // Store notifications and React's local focus update can commit separately.
    // Wait for the new control instead of selecting the first field in the row.
    if (!focusAvailable) return;
    const container = focus.sectionId
      ? Array.from(root.current?.querySelectorAll<HTMLElement>("[data-inline-section]") ?? []).find(el => el.dataset.inlineSection === focus.sectionId)
      : root.current;
    const controls = Array.from(container?.querySelectorAll<HTMLElement>("[data-template-control]") ?? []);
    const target = focus.sectionId
      ? container?.querySelector<HTMLElement>(focus.extraIndex === undefined ? "button" : `textarea[data-extra-row="${focus.extraIndex}"]`)
      : controls.find(item => item.dataset.templateControl === focus.fieldId) ?? controls[0];
    if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
      target.focus({ preventScroll: true });
      target.select();
    } else if (target instanceof HTMLButtonElement) target.focus({ preventScroll: true });
    else if (target) target.dispatchEvent(new CustomEvent("template-focus"));
    else root.current?.focus({ preventScroll: true });
    if (target && root.current) revealControl(target, root.current, flow);
  }, [selection, focus, focusAvailable, active?.key, inputKeys, flow]);

  const navigate = (to: RowFocus) => { flush(); setSelection(null); setFocus(to); };
  const [repeats] = useState(() => new InlineRepeatHistory());
  const selectRow = (row: InlineRow, extend: boolean, toggle: boolean) => {
    flush();
    const keys = new Set(toggle ? selection?.keys : undefined);
    const anchor = extend && selection && rows.find(item => item.key === selection.anchor);
    if (anchor) {
      const start = Math.min(anchor.number, row.number) - 1;
      const end = Math.max(anchor.number, row.number);
      for (const item of rows.slice(start, end)) keys.add(item.key);
    } else if (keys.has(row.key)) keys.delete(row.key);
    else keys.add(row.key);
    setSelection(keys.size ? { anchor: anchor ? anchor.key : row.key, cursor: row.key, keys } : null);
  };
  const copyRows = (keys: ReadonlySet<string>, clipboard?: DataTransfer) => {
    const payload = copyTemplateRows(template, rows, keys);
    if (!payload.rows.length) return;
    const copy = selectedRowText(template, rows, keys);
    useRowClipboard.setState({ boardId, payload, text: copy.text });
    if (!clipboard) {
      if (copy.text) void writeTextClipboard(copy).catch(() => {
        toast.info("Rows copied in Manojalam. Select a row and choose Paste above or Paste below.");
      });
      return;
    }
    const formats = textClipboardFormats(copy);
    for (const [type, value] of Object.entries(formats)) clipboard.setData(type, value);
    try { clipboard.setData(TEMPLATE_ROWS_MIME, JSON.stringify(payload)); }
    catch { /* The in-app copy and standard text formats are still available. */ }
  };
  const finishRows = (before: ReturnType<typeof useCanvasStore.getState>, first: number, firstCopy?: string) => {
    const updated = inlineRows(template, draft.current);
    const target = firstCopy ? updated.find(row => row.repeatId === firstCopy) : updated[first] ?? updated.at(-1);
    const to = target ? rowFocus(target) : { key: "" };
    repeats.record(before, useCanvasStore.getState(), focus, to);
    setSelection(null);
    setFocus(to);
  };
  const changeRows = (action: "duplicate" | "delete" | "before" | "after" | "earlier" | "later", keys: ReadonlySet<string>, clipboard?: DataTransfer) => {
    flush();
    const before = useCanvasStore.getState();
    if (!before.hasHydratedBoard || before.board?.id !== boardId || before.board?.accessRole === "viewer") return;
    const first = rows.findIndex(row => keys.has(row.key));
    if (first < 0) return;
    let firstCopy: string | undefined;
    let next: CardSection[];
    if (action === "earlier" || action === "later") {
      next = moveInlineRows(template, draft.current, keys, action);
    } else if (action === "before" || action === "after") {
      const memory = useRowClipboard.getState();
      const raw = clipboard?.getData(TEMPLATE_ROWS_MIME);
      // If another app has replaced the clipboard, never paste stale rows.
      const matches = !clipboard || clipboard.getData("text/plain").replace(/\r\n?/g, "\n") === memory.text;
      const payload = raw ? parseTemplateRows(raw) : boardId === memory.boardId && matches ? memory.payload : undefined;
      if (!payload) { toast.info("Select row numbers and choose Copy rows first."); return; }
      const anchor = action === "before" ? rows[first] : rows.filter(row => keys.has(row.key)).at(-1)!;
      const result = pasteTemplateRows(template, draft.current, anchor, action, payload, () => crypto.randomUUID());
      if (!result) { toast.error("Some copied rows don’t match this template. Nothing was inserted."); return; }
      next = result.sections;
      firstCopy = result.ids[0];
    } else {
      next = changeInlineRows(template, draft.current, keys, action, () => {
        const id = crypto.randomUUID();
        firstCopy ??= id;
        return id;
      });
    }
    if (next === draft.current) return;
    // Publish the whole selection once, including selections across sections.
    draft.current = next;
    pending.current = true;
    flush(true);
    if (selection && (action === "earlier" || action === "later")) {
      const moved = rowFocus(rows.find(row => row.key === selection.cursor) ?? rows[first]);
      repeats.record(before, useCanvasStore.getState(), moved, moved);
      // Keep the same rows selected for consecutive moves and undo.
      setSelection({ ...selection });
      setFocus(moved);
      return;
    }
    finishRows(before, first, firstCopy);
  };
  const editPart = (target: OccurrenceTarget, action: PartAction) => {
    if (!active) return;
    const count = targetCount(active.values, target);
    if (action === "remove" ? count < 2 : !canRepeatField(target.field, count)) return;
    flush();
    const before = useCanvasStore.getState();
    const from = document.activeElement?.closest<HTMLElement>("[data-template-control]")?.dataset.templateControl;
    const id = action === "remove" ? undefined : crypto.randomUUID();
    const to = occurrenceFocus(active, target, id);
    edit(active.sectionId, section => editOccurrence(section, active, target, id, action === "before" ? "before" : "after"), "structure");
    repeats.record(before, useCanvasStore.getState(), { key: active.key, fieldId: from }, to);
    setFocus(to);
  };
  const repeat = (copy = true) => {
    if (!active) return;
    // Commit the last typed answer before the repeat gets its own undo entry.
    flush();
    const before = useCanvasStore.getState();
    const id = crypto.randomUUID();
    edit(active.sectionId, section => copyInlineRow(template, section, active, id, copy), "structure");
    const next = inlineRows(template, draft.current).find(row => row.repeatId === id);
    if (!next) return;
    const to = rowFocus(next);
    repeats.record(before, useCanvasStore.getState(), rowFocus(active, active.inputs.at(-1)), to);
    setFocus(to);
  };
  const move = (id: string, direction: Parameters<typeof moveField>[3], repeatAtEnd = true) => {
    if (!active) return;
    let next = moveField(rows, active, id, direction);
    if (next === "repeat" && !repeatAtEnd) next = moveField(rows, active, id, "down");
    if (next === "repeat") repeat();
    else if (next) navigate(next);
    // Enter can finish the editor. Vertical navigation stops at either edge.
    else if (direction === "next" || direction === "nextDefined") { flush(); onBlur?.(); }
  };
  const keyDownCapture = (event: KeyboardEvent<HTMLDivElement>) => {
    if ((event.target as Element).closest("[data-table-row-delete]")) return;
    if (event.defaultPrevented || composing.current || event.nativeEvent.isComposing || event.keyCode === 229) return;
    // Catch this before the sūtra popup handles arrows. Selected row numbers
    // have their own shortcuts for moving the rows themselves.
    if (active && event.altKey !== event.ctrlKey && !event.metaKey && !event.shiftKey
      && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
      const id = (event.target as HTMLElement).closest<HTMLElement>("[data-template-control]")?.dataset.templateControl;
      if (id) {
        event.preventDefault();
        event.stopPropagation();
        const up = event.key === "ArrowUp";
        if (event.ctrlKey) move(id, up ? "previousMatch" : "nextMatch");
        else move(id, up ? "up" : "down");
        return;
      }
    }
    // Holding Delete must not erase the answer focused just after a row removal.
    if (deletingRows.current && event.key === "Delete" && event.repeat) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    deletingRows.current = false;
    // Only intercept history until the first input in the row or its popup.
    if (!(event.ctrlKey || event.metaKey) || event.altKey || (event.target as Element).closest("[data-extra-row]")
      || pending.current || pendingTemplateEdits.hasPending) return;
    const key = event.key.toLowerCase();
    const command = key === "z" ? event.shiftKey ? "redo" : "undo" : key === "y" && !event.shiftKey ? "redo" : undefined;
    if (!command) return;
    const state = useCanvasStore.getState();
    if (!state.hasHydratedBoard || state.board?.id !== boardId || state.board?.accessRole === "viewer") return;
    const to = repeats.restore(command, selection?.cursor ?? active?.key ?? "", useCanvasStore.getState);
    if (!to) return;
    event.preventDefault();
    event.stopPropagation();
    if (selection) setSelection(to.key === selection.cursor ? { ...selection } : null);
    setFocus(to);
  };
  const keyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    event.stopPropagation();
    if (event.defaultPrevented || composing.current || event.nativeEvent.isComposing) return;
    const element = event.target as HTMLElement;
    if (selection && element.closest(rowControls)) {
      if (event.key === "Escape") {
        event.preventDefault();
        setSelection(null);
      } else if (event.key === "Delete") {
        event.preventDefault();
        deletingRows.current = true;
        changeRows("delete", selection.keys);
      } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
        event.preventDefault();
        if (event.altKey) {
          changeRows(event.key === "ArrowUp" ? "earlier" : "later", selection.keys);
          return;
        }
        const index = rows.findIndex(row => row.key === selection.cursor);
        const next = rows[index + (event.key === "ArrowUp" ? -1 : 1)];
        if (next) selectRow(next, event.shiftKey, false);
      } else if (event.key === "Tab" && element.closest("[data-select-template-row]")) {
        event.preventDefault();
        const buttons = document.getElementById(actionBarId)?.querySelectorAll("button");
        if (buttons?.length) buttons[event.shiftKey ? buttons.length - 1 : 0].focus();
      }
      return;
    }
    const fieldId = element.closest<HTMLElement>("[data-template-control]")?.dataset.templateControl ?? "";
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault(); move(fieldId, "nextDefined"); return;
    }
    if (event.key === "Enter" && event.altKey && fieldId && active) {
      event.preventDefault();
      const target = occurrenceTarget(active, fieldId, event.shiftKey);
      if (target && !event.repeat) editPart(target, "after");
      return;
    }
    if (element.closest("[data-inline-template-popup]")) return;
    if (event.key === "Escape") { event.preventDefault(); flush(); onBlur?.(); return; }
    if (!fieldId || (element.closest("button") && !element.closest("[data-add-sutra], [data-edit-sutra]"))) return;
    if (event.key === "Tab") {
      const nextInLink = event.shiftKey ? element.previousElementSibling : element.nextElementSibling;
      if (nextInLink instanceof HTMLInputElement || nextInLink instanceof HTMLTextAreaElement) {
        event.preventDefault(); nextInLink.focus(); nextInLink.select(); return;
      }
      event.preventDefault(); move(fieldId, event.shiftKey ? "back" : "next");
    } else if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault(); move(fieldId, "next", false);
    }
  };

  const renderField = (row: InlineRow, field: CardTemplateField, value: CardFieldValues[string] | undefined) => {
    const isInput = row === active && row.inputs.some(input => input.id === field.id);
    const change = (next: CardFieldValues[string], immediate = false) =>
      edit(row.sectionId, section => changeField(section, row, field.id, next), immediate);
    const style = fieldStyle(field);
    if (!isInput) return <span key={field.id} style={style} data-row-field={field.id}>
      {value?.richText ? <span dangerouslySetInnerHTML={{ __html: inlineValueHtml(value.richText) }} /> : value?.text}
    </span>;
    const group = occurrenceTarget(row, field.id, true);
    const groupControls = <RepeatButtons row={row} target={group} onEdit={editPart} />;
    if (field.kind === "sutra") return <span key={field.id} style={style} className="group/part">
      <InlineSutraField field={field} value={value} onChange={next => change(next, true)}
        onAdvance={() => { if (row.inputs.at(-1)?.id !== field.id) move(field.id, "next", false); }} onPrevious={() => move(field.id, "back")} />
      {groupControls}
    </span>;
    return <span key={field.id} style={style} className="group/part">
      <textarea rows={1} data-template-control={field.id} aria-label={field.label} placeholder={field.label}
        defaultValue={value?.text ?? ""} className={inputStyle}
        onChange={event => change({ ...value, text: event.target.value, richText: undefined, pendingCopyFrom: undefined })} />
      {field.kind === "link" && <input type="url" data-template-control={field.id} aria-label={field.label + " URL"} placeholder="https://…"
        defaultValue={value?.href} className={inputStyle + " text-sm"} onChange={event => {
          const href = event.target.value;
          edit(row.sectionId, section => {
            const values = row.repeatId ? section.rowRepeats?.find(item => item.id === row.repeatId)?.values : section.values;
            return changeField(section, row, field.id, { text: "", ...values?.[field.id], href });
          });
        }} />}
      <RepeatButtons row={row} target={occurrenceTarget(row, field.id, false)} onEdit={editPart} />
      {groupControls}
    </span>;
  };

  return <div ref={root} tabIndex={-1} data-inline-template data-export-ignore
    className={"nodrag nopan nowheel w-full min-w-0 cursor-text whitespace-pre-wrap break-words outline-none " + className}
    style={{ fontSize: template.style.fontSize, lineHeight: template.style.lineSpacing, color: template.style.textColor || undefined, fontFamily: template.style.fontFamily || undefined }}
    onKeyDown={keyDown} onClick={event => event.stopPropagation()} onDoubleClick={event => event.stopPropagation()}
    onCopy={event => {
      if (!selection || !(event.target as Element).closest(rowControls)) return;
      event.preventDefault();
      event.stopPropagation();
      copyRows(selection.keys, event.clipboardData);
    }}
    onPaste={event => {
      if (!selection || !(event.target as Element).closest(rowControls)) return;
      event.preventDefault();
      event.stopPropagation();
      changeRows("after", selection.keys, event.clipboardData);
    }}
    onKeyDownCapture={keyDownCapture} onInputCapture={event => {
      if (!(event.target instanceof HTMLSelectElement)) repeats.clear();
    }}
    onFocusCapture={event => {
      if (sections.length < 2) return;
      const nodeId = event.currentTarget.closest<HTMLElement>(".react-flow__node")?.dataset.id;
      const sectionId = event.target.closest<HTMLElement>("[data-inline-section]")?.dataset.inlineSection ?? active?.sectionId;
      if (!nodeId || !sectionId) return;
      const cell = event.currentTarget.closest<HTMLElement>("[data-row][data-column]")?.dataset;
      const rowId = cell?.row, columnId = cell?.column;
      const previous = useUIStore.getState().templateTextTarget;
      if (previous?.nodeId === nodeId && previous.sectionId === sectionId && previous.rowId === rowId && previous.columnId === columnId) return;
      // Section actions should follow direct editing, even after the user
      // closes and reopens the inspector. Don't publish every keystroke.
      useUIStore.setState({ templateTextTarget: { nodeId, rowId, columnId, sectionId, repeatId: "", fieldId: "" } });
    }}
    onPointerDown={event => event.stopPropagation()}
    onCompositionStart={() => { composing.current = true; }} onCompositionEnd={() => { composing.current = false; }}
    onBlur={event => {
      composing.current = false;
      flush();
      const next = event.relatedTarget;
      if (next instanceof Element && (root.current?.contains(next) || next.closest("[data-inline-template-popup], [data-universal-text-tools]"))) return;
      // Moving to a portal, changing rows or removing a button can briefly focus body.
      requestAnimationFrame(() => {
        if (root.current && !root.current.contains(document.activeElement) && !document.activeElement?.closest("[data-inline-template-popup], [data-universal-text-tools]")) onBlur?.();
      });
    }}>
    {sections.map(section => <div key={section.id} data-inline-section={section.id} className="mb-[0.5em] last:mb-0">
      {rows.filter(row => row.sectionId === section.id).map(row => {
        const entries = row.entries;
        const editing = row === active;
        const selected = !!selection?.keys.has(row.key);
        const number = row.number;
        return <div key={editing ? row.key + inputKeys : row.key} data-inline-row={number} data-active={editing || undefined}
          className={"relative min-h-[1.4em] rounded pl-[1.65em] " + (selected ? "bg-primary/20 ring-1 ring-inset ring-primary/50" : editing ? "bg-primary/10" : "hover:bg-primary/5")}
          style={{ textAlign: row.row.textAlign ?? "left", lineHeight: row.row.lineSpacing, paddingInlineStart: (1.65 + row.row.indent) + "em" }}
          onPointerDown={event => {
            if ((event.target as Element).closest("input,textarea,button,[data-inline-template-popup],[data-template-control]")) return;
            event.preventDefault();
            const id = (event.target as HTMLElement).closest<HTMLElement>("[data-row-field]")?.dataset.rowField;
            navigate(rowFocus(row, row.inputs.find(field => field.id === id)));
          }}>
          <button type="button" ref={selection?.cursor === row.key ? numberButton : undefined}
            data-select-template-row tabIndex={-1} aria-label={"Select row " + number} aria-pressed={selected}
            aria-controls={selection?.cursor === row.key ? actionBarId : undefined}
            title="Select row · Shift-click for a range · Ctrl/⌘-click to toggle · Alt+↑/↓ to move selected rows"
            onPointerDown={event => event.preventDefault()}
            onClick={event => selectRow(row, event.shiftKey, event.ctrlKey || event.metaKey)}
            className="absolute top-0 left-0 w-[2.2em] cursor-pointer rounded bg-background/90 text-center font-sans text-[0.65em] leading-[2.2] tabular-nums text-foreground/70 select-none hover:text-primary focus-visible:outline-2 focus-visible:outline-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground">{number}</button>
          {entries.map(({ field, value }) => renderField(row, field, value))}
          {editing && <span className="ml-1 inline-flex items-center gap-0.5 rounded bg-background align-middle font-sans text-[0.7em] font-normal text-foreground">
            <button type="button" tabIndex={-1} aria-label="Repeat row" title="Repeat row (Tab at last field). Shift-click for a blank copy."
              className="inline-flex items-center gap-1 rounded border border-current/30 px-1 hover:bg-primary/15"
              onPointerDown={e => e.preventDefault()} onClick={event => repeat(!event.shiftKey)}><CopyPlus size="1em" />Tab</button>
            <button type="button" tabIndex={-1} aria-label="Remove row" title="Remove this row" className="rounded p-1 hover:bg-destructive/15 hover:text-destructive"
              onPointerDown={e => e.preventDefault()} onClick={() => changeRows("delete", new Set([row.key]))}><X size="1em" /></button>
          </span>}
        </div>;
      })}
      {section.extraRows.map((text, i) => <textarea key={i} rows={1} data-extra-row={i} aria-label={"Extra text " + (i + 1)} defaultValue={text}
        onFocus={() => { if (selection) navigate({ key: "", sectionId: section.id, extraIndex: i }); }}
        className="block w-full resize-none bg-transparent [field-sizing:content]" onChange={event => {
          const value = event.target.value;
          edit(section.id, item => ({ ...item, extraRows: item.extraRows.map((old, index) => i === index ? value : old) }));
        }} />)}
      {!!section.deletedRowIds?.length && <button type="button" className="text-xs underline" onClick={() => {
        setSelection(null);
        edit(section.id, item => ({ ...item, deletedRowIds: undefined }), "structure");
        setFocus(entryFocus(inlineRows(template, draft.current), JSON.stringify([section.id, "", ""])));
      }}>Restore removed rows</button>}
    </div>)}
    {selection && <TemplateRowActions anchor={numberButton} id={actionBarId} count={selection.keys.size} copiedCount={copiedCount}
      moves={rowMoveOptions(rows, selection.keys)}
      prepareTableDeletion={prepareTableDeletion && ((sutraKey, occurrence) => {
        flush();
        const selected = rows.filter(row => selection.keys.has(row.key));
        const numbers = selected.map(row => row.number);
        const delimiter = useUIStore.getState().appSettings.sutraDelimiter;
        const sutras = rowSutraChoices(selected, delimiter);
        const sutra = sutras.find(item => item.key === sutraKey);
        if (sutraKey && !sutra) {
          toast.error("The selected sūtra changed. Select the template rows again.");
          return;
        }
        const plan = prepareTableDeletion(new Set(numbers), sutra && { key: sutra.key, delimiter, occurrence });
        if (!plan?.cellCount) {
          toast.error("The table changed. Select the template rows again.");
          return;
        }
        return { ...plan, numbers, sutras, sutra, occurrence, confirm: () => {
          const before = useCanvasStore.getState();
          const next = before.hasHydratedBoard && before.board?.id === boardId && plan.apply();
          if (!next) {
            toast.error("The table changed. Review the rows before deleting.");
            return;
          }
          // The whole table was written together. Never save this cell a second time.
          draft.current = next;
          finishRows(before, numbers[0] - 1);
        } };
      })}
      onAction={action => {
        if (action === "copy") void copyText(selectedRowText(template, rows, selection.keys));
        else if (action === "copyRows") copyRows(selection.keys);
        else if (action === "cancel") setSelection(null);
        else changeRows(action, selection.keys);
      }} />}
  </div>;
}
