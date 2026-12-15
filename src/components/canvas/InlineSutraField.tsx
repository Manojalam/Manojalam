"use client";

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, Plus, Search, Trash2, X } from "lucide-react";
import type { CardFieldValues, CardTemplateField } from "@/lib/types";
import { editSutraItem, readSutraItems, type SutraItem } from "@/lib/canvas/append-sutra-field";
import { colorSwatchHex } from "@/lib/canvas/custom-colors";
import { templateValueText } from "@/lib/canvas/template-value-html";
import { searchSutras, type SutraEntry } from "@/lib/sanskrit/sutra-search";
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

// Rows mount and unmount as the user moves through the template. Fetch only when
// the picker opens, share the catalog, and allow a failed request to be retried.
let catalog: Promise<SutraEntry[]> | undefined;
let definitions: Promise<Record<string, string>> | undefined;
function loadCatalog() {
  return catalog ??= fetch("/sanskrit/sutras.json").then(async response => {
    if (!response.ok) throw new Error("Sūtra lookup unavailable");
    return (await response.json()).data as SutraEntry[];
  }).catch(error => { catalog = undefined; throw error; });
}

export function InlineSutraField(props: Props) {
  const root = useRef<HTMLSpanElement>(null);
  const add = useRef<HTMLButtonElement>(null);
  const delimiter = useUIStore(state => state.appSettings.sutraDelimiter);
  const items = useMemo(() => readSutraItems(props.value, delimiter), [props.value, delimiter]);
  // undefined = closed, null = add, number = edit this occurrence.
  const [index, setIndex] = useState<number | null | undefined>(props.autoFocus ? null : undefined);
  useLayoutEffect(() => {
    const element = root.current!;
    const open = () => setIndex(null);
    element.addEventListener("template-focus", open);
    return () => element.removeEventListener("template-focus", open);
  }, []);
  const label = props.field.label || "Sūtra";
  return <span ref={root} data-template-control={props.field.id} data-sutra-lookup="" className="nodrag nopan whitespace-pre-wrap">
    {items.map((item, i) => <span key={i}>
      {templateValueText(item.before)}
      <button type="button" className="inline rounded text-left hover:bg-primary/10 hover:underline" style={{ color: props.field.color || undefined }}
        aria-label={`Edit ${label} ${i + 1}: ${item.text}`} aria-haspopup="dialog" aria-expanded={index === i}
        onClick={() => setIndex(i)}>
        {item.text}
        {item.meaning && <span style={{ fontSize: "80%", color: item.color }}> — {item.meaning}</span>}
      </button>
      {templateValueText(item.after)}
    </span>)}
    <button ref={add} type="button" data-inline-sutra-add="" aria-label={`Add sūtra for ${label}`} aria-expanded={index === null} aria-haspopup="dialog"
      className="inline-flex items-center gap-1 rounded border border-dashed px-1 align-baseline text-[0.85em] hover:bg-primary/10"
      onKeyDown={event => { if (event.key === "Enter" && !event.ctrlKey && !event.metaKey) event.stopPropagation(); }}
      onClick={() => setIndex(null)}>
      {items.length ? <Plus className="size-[1em]" /> : <><Search className="size-[1em]" />{label}</>}
    </button>
    {index !== undefined && typeof document !== "undefined" && createPortal(
      <SutraPicker key={index ?? "add"} {...props} root={root} items={items} index={index} delimiter={delimiter}
        onClose={() => setIndex(undefined)} onAdd={() => setIndex(null)} onReturn={() => add.current?.focus({ preventScroll: true })} />,
      document.body,
    )}
  </span>;
}

type PickerProps = Props & {
  root: RefObject<HTMLSpanElement | null>;
  items: SutraItem[];
  index: number | null;
  delimiter: string;
  onClose: () => void;
  onAdd: () => void;
  onReturn: () => void;
};

function SutraPicker({ root, field, value, index, items, delimiter, onChange, onPrevious, onAdvance, onAdd, onClose, onReturn }: PickerProps) {
  const popup = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const swatch = useRef<HTMLInputElement>(null);
  const listId = useId();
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
      if (event.target instanceof Node && !popup.current?.contains(event.target) && !root.current?.contains(event.target)) onClose();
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
    loadCatalog().then(data => { if (active) setEntries(data); }, () => { if (active) setCatalogError(true); });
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
  const finish = () => { onClose(); onReturn(); onAdvance(); };
  const save = (another: boolean) => {
    if (invalid || waiting) return;
    if (selected || entry) {
      const text = include ? meaning.trim() : "";
      if (entry || text !== selected?.meaning || (text && color !== selected?.color)) {
        onChange(editSutraItem(value, delimiter, index, { entry, meaning: text, color: color ?? swatch.current?.value }));
      }
    }
    if (!another) return finish();
    setQuery(""); setCursor(-1); setDrafts({}); onAdd();
    input.current?.focus({ preventScroll: true });
  };
  const keyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.nativeEvent.isComposing || event.keyCode === 229) { event.stopPropagation(); return; }
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") return;
    event.stopPropagation();
    if (event.key === "Escape") { event.preventDefault(); finish(); return; }
    if (event.target === input.current && ["Tab", "ArrowDown", "ArrowUp"].includes(event.key)) {
      event.preventDefault();
      const back = event.key === "ArrowUp" || (event.shiftKey && event.key === "Tab");
      if (results.length) setCursor(i => i < 0 ? (back ? results.length - 1 : 0) : (i + (back ? -1 : 1) + results.length) % results.length);
    } else if (event.key === "Enter" && (event.target === input.current || (event.target instanceof HTMLTextAreaElement && !event.shiftKey))) {
      event.preventDefault();
      if (!event.repeat) save(false);
    }
  };
  const retry = () => { setCatalogError(false); setMeaningError(false); setAttempt(n => n + 1); };
  const label = field.label || "Sūtra";
  return <div ref={popup} data-inline-template-popup="" data-sutra-lookup="" role="dialog" aria-label={`Sūtra lookup for ${label}`}
    className="nodrag nopan nowheel fixed z-[120] space-y-2 overflow-y-auto overscroll-contain rounded-xl border bg-popover p-3 text-left text-sm text-popover-foreground shadow-xl"
    onKeyDown={keyDown} onPointerDown={event => event.stopPropagation()} onClick={event => event.stopPropagation()}>
    <div className="flex items-center gap-2">
      <button type="button" aria-label="Previous field" className="rounded p-1 hover:bg-muted" onClick={() => { onClose(); onReturn(); onPrevious(); }}><ArrowLeft className="size-4" /></button>
      <strong className="min-w-0 flex-1 truncate">{selected ? `Edit ${selected.text}` : `Add · ${label}`}</strong>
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
    <div className="flex flex-wrap items-center gap-2 text-xs">
      {selected && <button type="button" className="flex items-center gap-1 rounded p-1 text-destructive hover:bg-destructive/10"
        onClick={() => { onChange(editSutraItem(value, delimiter, index, null)); onClose(); onReturn(); }}><Trash2 className="size-3.5" />Remove</button>}
      <button type="button" disabled={invalid || waiting || (!selected && !entry)} className="ml-auto rounded border px-2 py-1.5 disabled:opacity-50" onClick={() => save(true)}>Save + add</button>
      <button type="button" disabled={invalid || waiting} className="rounded bg-primary px-2 py-1.5 text-primary-foreground disabled:opacity-50" onClick={() => save(false)}>{selected || entry ? "Save & next" : "Skip"}</button>
    </div>
    <p className="text-xs text-muted-foreground">Tab / Shift+Tab to browse · Enter to save · Esc to skip</p>
  </div>;
}
