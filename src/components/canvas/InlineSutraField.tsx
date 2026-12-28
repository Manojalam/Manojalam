"use client";

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, Copy, Plus, Search, Trash2, X } from "lucide-react";
import { copyText } from "./CopyTextButton";
import type { CardFieldValues, CardTemplateField } from "@/lib/types";
import { editSutraItem, insertAfterSutra, insertBeforeSutra, readSutraItems, sutraDisplayValue, type SutraItem } from "@/lib/canvas/append-sutra-field";
import { colorSwatchHex } from "@/lib/canvas/custom-colors";
import { templateValueText } from "@/lib/canvas/template-value-html";
import { loadSutraCatalog, searchSutras, type SutraEntry } from "@/lib/sanskrit/sutra-search";
import { loadSourceSutraMeanings, SUTRA_MEANING_LABEL } from "@/lib/sanskrit/sutra-meanings";
import { useUIStore } from "@/store/ui-store";

type Props = {
  field: CardTemplateField;
  value: CardFieldValues[string] | undefined;
  onChange: (value: CardFieldValues[string]) => void;
  onAdvance: () => void;
  onPrevious: () => void;
  autoFocus?: boolean;
};

let definitions: Promise<Record<string, string>> | undefined;

type PickerTarget = { mode: "edit" | "add" | "before"; position: number };

export function InlineSutraField(props: Props) {
  const root = useRef<HTMLSpanElement>(null);
  const { field } = props;
  const appDelimiter = useUIStore(state => state.appSettings.sutraDelimiter);
  const delimiter = field.separator ?? appDelimiter;
  const value = useMemo(() => sutraDisplayValue(props.value, field.separator), [props.value, field.separator]);
  const items = useMemo(() => readSutraItems(value, delimiter), [value, delimiter]);
  const limit = field.repeatable === false ? 1 : field.maxOccurrences ?? Infinity;
  const canAdd = items.length < limit;
  const [target, setTarget] = useState<PickerTarget | undefined>(() => props.autoFocus
    ? canAdd ? { mode: "add", position: items.length } : { mode: "edit", position: 0 } : undefined);
  useLayoutEffect(() => {
    const element = root.current!;
    const open = () => setTarget(canAdd ? { mode: "add", position: items.length } : { mode: "edit", position: 0 });
    element.addEventListener("template-focus", open);
    return () => element.removeEventListener("template-focus", open);
  }, [canAdd, items.length]);
  const insert = (position: number, current = value, mode: "add" | "before" = "add") => {
    if (position >= limit || !canAdd) return;
    if (field.copyOnFieldRepeat && (mode === "before" || position > 0)) {
      props.onChange(mode === "before" ? insertBeforeSutra(current, delimiter, position, "copy")
        : insertAfterSutra(current, delimiter, position - 1, "copy"));
      setTarget({ mode: "edit", position });
    } else setTarget({ mode, position });
  };
  const restoreFocus = () => {
    const move = () => {
      const element = root.current;
      const next = element?.querySelector<HTMLButtonElement>("[data-add-sutra]") ?? element?.querySelector<HTMLButtonElement>("[data-edit-sutra]");
      next?.focus({ preventScroll: true });
    };
    move();
    // The last Add button disappears on reaching the configured limit.
    requestAnimationFrame(() => { if (document.activeElement === document.body) move(); });
  };
  const handleKey = (event: KeyboardEvent<HTMLButtonElement>, position: number) => {
    if (event.key !== "Enter" || event.ctrlKey || event.metaKey || event.shiftKey || event.nativeEvent.isComposing) return;
    event.stopPropagation();
    if (event.altKey) {
      event.preventDefault();
      if (!event.repeat) insert(position);
    }
  };
  const label = props.field.label || "Sūtra";
  const requested = value?.sutraSlots ?? 1;
  const slots = Math.min(limit, Math.max(items.length + 1, Number.isSafeInteger(requested) ? requested : 1));
  const pendingSlots = Math.max(0, slots - items.length);
  // Large structure-only rows get one compact add control with a count. Never
  // allocate DOM elements proportional to an imported board's raw slot count.
  const visibleSlots = pendingSlots > 5 ? 1 : pendingSlots;
  return <span ref={root} data-template-control={props.field.id} data-sutra-lookup="" className="nodrag nopan whitespace-pre-wrap">
    {items.map((item, i) => <span key={i} className="group/sutra relative">
      {templateValueText(item.before)}
      <button type="button" data-edit-sutra="" className="inline rounded text-left hover:bg-primary/10 hover:underline" style={{ color: field.color || undefined }}
        aria-label={`Edit ${label} ${i + 1}: ${item.text}`} aria-haspopup="dialog" aria-expanded={target?.mode === "edit" && target.position === i}
        onKeyDown={event => handleKey(event, i + 1)} onClick={() => setTarget({ mode: "edit", position: i })}>
        {item.text}
        {item.meaning && <span style={{ fontSize: "80%", color: item.color }}> — {item.meaning}</span>}
      </button>
      {canAdd && i < items.length - 1 && <button type="button" tabIndex={-1} aria-label={`Insert after ${label} ${i + 1}`}
        title="Insert after this sūtra (Alt+Enter)" onClick={() => insert(i + 1)}
        className="invisible absolute right-0 -top-[0.65em] z-10 rounded-full border bg-background p-0.5 text-foreground group-hover/sutra:visible group-focus-within/sutra:visible">
        <Plus className="size-[0.75em]" />
      </button>}
      {templateValueText(item.after)}
    </span>)}
    {Array.from({ length: visibleSlots }, (_, i) => <button key={i} type="button" data-add-sutra=""
      aria-label={i ? `Add sūtra for ${label} ${items.length + i + 1}` : `Add sūtra for ${label}`} aria-expanded={target?.mode === "add" && target.position === items.length}
      aria-haspopup="dialog" title="Add sūtra (Alt+Enter)"
      className="inline-flex items-center gap-1 rounded border border-dashed px-1 align-baseline text-[0.85em] hover:bg-primary/10"
      onKeyDown={event => handleKey(event, items.length)} onClick={() => insert(items.length)}>
      {items.length && pendingSlots === 1 ? <Plus className="size-[1em]" /> : <><Search className="size-[1em]" />{label}</>}
      {visibleSlots < pendingSlots && <span>× {pendingSlots}</span>}
    </button>)}
    {target && typeof document !== "undefined" && createPortal(
      <SutraPicker key={target.mode + target.position + ":" + items.length} {...props} value={value} root={root} items={items} target={target} limit={limit} delimiter={delimiter}
        onClose={() => setTarget(undefined)} onAdd={insert} onReturn={restoreFocus} />,
      document.body,
    )}
  </span>;
}

type PickerProps = Props & {
  root: RefObject<HTMLSpanElement | null>;
  items: SutraItem[];
  target: PickerTarget;
  limit: number;
  delimiter: string;
  onClose: () => void;
  onAdd: (position: number, current?: CardFieldValues[string], mode?: "add" | "before") => void;
  onReturn: () => void;
};

function SutraPicker({ root, field, value, target, items, limit, delimiter, onChange, onPrevious, onAdvance, onAdd, onClose, onReturn }: PickerProps) {
  const popup = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const swatch = useRef<HTMLInputElement>(null);
  const listId = useId();
  const index = target.mode === "edit" ? target.position : null;
  const selected = index === null ? undefined : items[index];
  const preference = useUIStore(state => state.appSettings.sutraIncludeMeaning);
  const custom = useUIStore(state => state.appSettings.sutraCustomMeanings);
  const [include, setInclude] = useState(selected ? !!selected.meaning : preference);
  const [color, setColor] = useState(selected?.color ?? items.find(item => item.color)?.color);
  const [entries, setEntries] = useState<SutraEntry[]>([]);
  const [meanings, setMeanings] = useState<Record<string, string>>();
  const [catalogError, setCatalogError] = useState(false);
  const [meaningError, setMeaningError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(-1);
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  // Newly attached meanings use the object's text color unless the user chose
  // another shade for a meaning in this field.
  useLayoutEffect(() => {
    if (!swatch.current || !root.current) return;
    const row = root.current.closest("[data-inline-row]") ?? root.current;
    swatch.current.value = color ?? colorSwatchHex(getComputedStyle(row).color) ?? "#808080";
  }, [include, color, root]);

  useLayoutEffect(() => {
    const panel = popup.current!, anchor = root.current!;
    const place = () => {
      const rect = anchor.getBoundingClientRect();
      const width = Math.min(380, window.innerWidth - 16);
      const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
      const above = rect.top > window.innerHeight - rect.bottom;
      const room = above ? rect.top : window.innerHeight - rect.bottom;
      const height = Math.min(window.innerHeight - 16, Math.max(260, room - 16));
      Object.assign(panel.style, {
        left: left + "px", width: width + "px", maxHeight: height + "px",
        top: above ? "auto" : Math.max(8, Math.min(rect.bottom + 6, window.innerHeight - height - 8)) + "px",
        bottom: above ? Math.max(8, Math.min(window.innerHeight - rect.top + 6, window.innerHeight - height - 8)) + "px" : "auto",
      });
    };
    place();
    input.current?.focus({ preventScroll: true });
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [root]);
  useEffect(() => {
    const outside = (event: Event) => {
      // The next occurrence can mount and focus before this picker's passive
      // effect has been cleaned up. A detached picker must not close its successor.
      if (popup.current && event.target instanceof Node && !popup.current.contains(event.target) && !root.current?.contains(event.target)) onClose();
    };
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("focusin", outside, true);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("focusin", outside, true);
    };
  }, [root, onClose]);
  useEffect(() => {
    let active = true;
    loadSutraCatalog().then(data => { if (active) setEntries(data); }, () => { if (active) setCatalogError(true); });
    return () => { active = false; };
  }, [attempt]);
  useEffect(() => {
    if (!include) return;
    let active = true;
    definitions ??= loadSourceSutraMeanings().catch(error => { definitions = undefined; throw error; });
    definitions.then(data => { if (active) setMeanings(data); }, () => { if (active) setMeaningError(true); });
    return () => { active = false; };
  }, [include, attempt]);

  const results = useMemo(() => query.trim() ? searchSutras(entries, query) : entries, [query, entries]);
  const entry = results[cursor];
  const start = Math.floor(Math.max(0, cursor) / 5) * 5;
  const number = entry?.number ?? selected?.number ?? "";
  const original = !entry || entry.number === selected?.number;
  const meaning = drafts[number] ?? ((original && selected?.meaning) || custom[number] || meanings?.[number] || "");
  const waiting = include && !!number && !meaning && !meanings && !meaningError;
  const invalid = !!query.trim() && !entry;
  const moreAllowed = items.length + (selected ? 0 : 1) < limit;
  const previous = () => { onClose(); onReturn(); onPrevious(); };
  const finish = () => { onClose(); onReturn(); onAdvance(); };
  const readChange = () => ({ entry, meaning: include ? meaning.trim() : "", color: color ?? swatch.current?.value });
  const insertBefore = () => {
    if (index === null || invalid || waiting || !moreAllowed) return;
    if (!entry) return onAdd(index, value, "before");
    // A result already chosen in Edit belongs in a new slot. Leave the original intact.
    onChange(insertBeforeSutra(value, delimiter, index, readChange()));
    finish();
  };
  const save = (another: boolean) => {
    if (invalid || waiting || (another && !moreAllowed)) return;
    let current = value;
    if (selected || entry) {
      const change = readChange();
      if (entry || change.meaning !== selected?.meaning || (change.meaning && color !== selected?.color)) {
        if (target.mode === "before") current = insertBeforeSutra(value, delimiter, target.position, change);
        else if (index === null && target.position < items.length) current = insertAfterSutra(value, delimiter, target.position - 1, change);
        else current = editSutraItem(value, delimiter, index, change);
        if (!another || !field.copyOnFieldRepeat) onChange(current);
      }
    } else if (another) return;
    if (!another) return finish();
    onAdd(target.position + 1, current);
  };
  const keyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.nativeEvent.isComposing || event.keyCode === 229) { event.stopPropagation(); return; }
    if ((event.ctrlKey || event.metaKey || (event.altKey && event.shiftKey)) && event.key === "Enter") return;
    event.stopPropagation();
    if (event.altKey && event.key === "Enter") {
      event.preventDefault();
      if (!event.repeat) save(true);
      return;
    }
    if (event.key === "Escape") { event.preventDefault(); finish(); return; }
    if (event.target === input.current && ["Tab", "ArrowDown", "ArrowUp"].includes(event.key)) {
      event.preventDefault();
      if (event.key === "Tab" && event.shiftKey) return previous();
      const back = event.key === "ArrowUp";
      if (results.length) setCursor(i => i < 0 ? (back ? results.length - 1 : 0) : (i + (back ? -1 : 1) + results.length) % results.length);
    } else if (event.key === "Enter" && (event.target === input.current || (event.target instanceof HTMLTextAreaElement && !event.shiftKey))) {
      event.preventDefault();
      if (!event.repeat) save(false);
    }
  };
  const retry = () => { setCatalogError(false); setMeaningError(false); setAttempt(n => n + 1); };
  const label = field.label || "Sūtra";
  const title = selected ? `Edit ${selected.text}`
    : target.mode === "before" ? `Insert before ${items[target.position]?.text}`
    : target.position < items.length ? `Insert after ${items[target.position - 1]?.text}` : `Add · ${label}`;
  return <div ref={popup} data-inline-template-popup="" data-template-control={field.id} data-sutra-lookup="" role="dialog" aria-label={`Sūtra lookup for ${label}`}
    className="nodrag nopan nowheel fixed z-[120] space-y-2 overflow-y-auto overscroll-contain rounded-xl border bg-popover p-3 text-left text-sm text-popover-foreground shadow-xl"
    onKeyDown={keyDown} onPointerDown={event => event.stopPropagation()} onClick={event => event.stopPropagation()}>
    <div className="flex items-center gap-2">
      <button type="button" aria-label="Previous field" aria-keyshortcuts="Shift+Tab" title="Previous field (Shift+Tab)" className="rounded p-1 hover:bg-muted" onClick={previous}><ArrowLeft className="size-4" /></button>
      <strong className="min-w-0 flex-1 truncate" title={title}>{title}</strong>
      {selected && <button type="button" aria-label="Copy sūtra text" title="Copy sūtra text with link" className="rounded p-1 hover:bg-muted"
        onMouseDown={event => event.preventDefault()} onClick={() => void copyText({ text: selected.text, richText: selected.labelHtml })}>
        <Copy className="size-4" />
      </button>}
      <button type="button" aria-label="Close lookup" className="rounded p-1 hover:bg-muted" onClick={() => { onClose(); onReturn(); }}><X className="size-4" /></button>
    </div>
    <input ref={input} role="combobox" aria-autocomplete="list" aria-controls={listId} aria-expanded={!!results.length}
      aria-activedescendant={entry ? listId + "-" + cursor : undefined} aria-label={`Find sūtra for ${label}`}
      className="w-full rounded-md border bg-background px-2 py-1.5 text-foreground" autoComplete="off"
      placeholder={selected ? "Find a replacement sūtra…" : "3.4.89, ३.४.८९, Sanskrit or Roman words"}
      value={query} onChange={event => { setQuery(event.target.value); setCursor(event.target.value.trim() ? 0 : -1); }} />
    {catalogError ? <p role="status">Could not load sūtras. <button type="button" className="underline" onClick={retry}>Retry</button></p>
      : !entries.length ? <p role="status">Loading sūtras…</p>
      : !results.length ? <p role="status">No matching sūtra.</p>
      : <div id={listId} role="listbox" aria-label="Sūtra results">
        {results.slice(start, start + 5).map((result, offset) =>
          <button key={result.number} id={listId + "-" + (start + offset)} type="button" role="option" tabIndex={-1}
            aria-selected={cursor === start + offset} aria-setsize={results.length} aria-posinset={start + offset + 1}
            className="flex w-full items-center justify-between gap-2 rounded px-2 py-1 text-left hover:bg-muted aria-selected:bg-primary/15 aria-selected:ring-1 aria-selected:ring-inset aria-selected:ring-primary"
            onMouseDown={event => event.preventDefault()} onClick={() => { setCursor(start + offset); input.current?.focus({ preventScroll: true }); }}>
            <span lang="sa" className="break-words">{result.text}</span><span className="shrink-0 text-xs text-muted-foreground">{result.number}</span>
          </button>)}
      </div>}
    <div className="flex flex-wrap items-center justify-between gap-1 border-t pt-2 text-xs">
      <label className="flex items-center gap-2"><input type="checkbox" checked={include} onChange={event => {
        setInclude(event.target.checked);
        if (!selected) useUIStore.getState().updateAppSettings({ sutraIncludeMeaning: event.target.checked });
      }} />Include sūtrārtha</label>
      {include && <label className="flex items-center gap-1">Color<input ref={swatch} type="color" aria-label="Sūtrārtha color" className="h-6 w-8" onChange={event => setColor(event.target.value)} /></label>}
    </div>
    {include && <div className="space-y-1 text-xs">
      <textarea aria-label="Sūtrārtha" rows={2} className="w-full rounded border bg-background p-2 text-sm text-foreground" maxLength={5000}
        placeholder={waiting ? "Loading sūtrārtha…" : number ? "Write a meaning…" : "Choose a sūtra first"} disabled={!selected && !entry}
        value={meaning} onChange={event => setDrafts({ ...drafts, [number]: event.target.value })} />
      {meaningError ? <p>Source unavailable. <button type="button" className="underline" onClick={retry}>Retry</button></p>
        : meanings?.[number] ? <button type="button" className="text-muted-foreground underline" onClick={() => setDrafts({ ...drafts, [number]: meanings[number] })}>Use {SUTRA_MEANING_LABEL}</button>
          : !waiting && number && <p>No source meaning available. You can write your own.</p>}
    </div>}
    <div className="flex flex-wrap items-center gap-1 text-xs">
      {selected && <button type="button" className="flex items-center gap-1 rounded p-1 text-destructive hover:bg-destructive/10"
        onClick={() => { onChange(editSutraItem(value, delimiter, index, null)); onClose(); onReturn(); }}><Trash2 className="size-3.5" />Remove</button>}
      {selected && moreAllowed && <button type="button" title={entry ? "Insert the selected result before this sūtra" : "Add a sūtra before this one"}
        disabled={invalid || waiting} className="ml-auto rounded border px-1.5 py-1.5 disabled:opacity-50" onClick={insertBefore}>Insert before</button>}
      {moreAllowed && <button type="button" title="Save and insert after this sūtra (Alt+Enter)" disabled={invalid || waiting || (!selected && !entry)}
        className={(!selected ? "ml-auto " : "") + "rounded border px-1.5 py-1.5 disabled:opacity-50"} onClick={() => save(true)}>
        {field.copyOnFieldRepeat ? "Save + copy" : selected ? "Insert after" : "Save + add"}
      </button>}
      <button type="button" disabled={invalid || waiting} className={(!moreAllowed ? "ml-auto " : "") + "rounded bg-primary px-2 py-1.5 text-primary-foreground disabled:opacity-50"} onClick={() => save(false)}>{selected || entry ? "Save & next" : "Skip"}</button>
    </div>
    <p className="text-xs text-muted-foreground">Tab or ↑/↓ to browse · Enter to save · Esc to skip · Shift+Tab for previous field · Alt+↑/↓ to switch rows without saving this lookup</p>
  </div>;
}
