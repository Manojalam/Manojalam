"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { useUIStore } from "@/store/ui-store";
import { searchSutras, sutraFieldValue, type SutraEntry } from "@/lib/sanskrit/sutra-search";
import { loadSourceSutraMeanings, SUTRA_MEANING_LABEL } from "@/lib/sanskrit/sutra-meanings";

let catalog: Promise<SutraEntry[]> | undefined;
function loadCatalog() {
  if (!catalog) catalog = fetch("/sanskrit/sutras.json").then(async response => {
    if (!response.ok) throw new Error("Could not load the sūtra list");
    return (await response.json()).data as SutraEntry[];
  }).catch(error => { catalog = undefined; throw error; });
  return catalog;
}

const optionClass = "min-h-8 rounded-md border border-transparent px-2 py-1.5 text-xs font-medium hover:bg-foreground/5 aria-pressed:border-primary/40 aria-pressed:bg-primary/10";

type Position = "below" | "beside";

/** Keep a saved meaning's draft separate from the insertion preferences. */
export function SutraMeaningFormat({ position, scale, onPosition, onScale, existing = false, panel = true }: {
  position: Position; scale: number; onPosition: (value: Position) => void;
  onScale: (value: number) => void; existing?: boolean; panel?: boolean;
}) {
  return <>
    <div className={panel ? "flex flex-wrap items-center justify-between gap-2 text-xs" : "flex flex-wrap items-center gap-2"}>
      <span>{panel ? "Position" : "Meaning position"}</span>
      <div className={panel ? "flex rounded-md bg-foreground/5" : "contents"}>
        {(["below", "beside"] as const).map(value => <button key={value} type="button"
          aria-label={`${existing ? "Existing meaning" : "Meaning"} ${value}`} aria-pressed={position === value}
          className={panel ? optionClass : `rounded border px-2 py-1 ${position === value ? "bg-primary text-primary-foreground" : ""}`}
          onClick={() => onPosition(value)}>{value === "below" ? "Below" : "Beside"}</button>)}
      </div>
    </div>
    <label className="flex flex-wrap items-center gap-2 text-xs">
      <span className={panel ? "mr-auto" : undefined}>Meaning text size</span>
      <input aria-label={existing ? "Existing meaning size percent" : "Meaning text size percent"}
        type="number" min={50} max={100} key={scale} defaultValue={scale}
        className={panel ? "h-8 w-16 rounded-md border border-input bg-background px-2" : "w-16 rounded border bg-background p-1"}
        onBlur={event => {
          const value = event.currentTarget.valueAsNumber;
          const next = Number.isFinite(value) ? Math.max(50, Math.min(100, value)) : scale;
          event.currentTarget.value = String(next);
          if (next !== scale) onScale(next);
        }} />
      % of sūtra
    </label>
  </>;
}

export function SutraLookup({ label, onChoose, nextInputId, insertion = false, panel = false }: { label: string; insertion?: boolean; panel?: boolean; nextInputId?: string; onChoose: (value: { text: string; href: string; delimiter: string; meaning?: string; meaningPosition?: "below" | "beside"; meaningScale?: number }) => void }) {
  const delimiter = useUIStore(state => state.appSettings.sutraDelimiter);
  const includeMeaning = useUIStore(state => state.appSettings.sutraIncludeMeaning);
  const meaningPosition = useUIStore(state => state.appSettings.sutraMeaningPosition);
  const meaningScale = useUIStore(state => state.appSettings.sutraMeaningScale);
  const customMeanings = useUIStore(state => state.appSettings.sutraCustomMeanings);
  const [manual, setManual] = useState(false);
  const [pending, setPending] = useState<SutraEntry | null>(null);
  const [draft, setDraft] = useState("");
  const meaningInputRef = useRef<HTMLTextAreaElement>(null);
  const [meanings, setMeanings] = useState<Record<string, string> | null>(null);
  const [meaningError, setMeaningError] = useState("");
  useEffect(() => {
    if (!includeMeaning) return;
    let active = true;
    loadSourceSutraMeanings().then(data => { if (active) { setMeanings(data); setMeaningError(""); } }, () => { if (active) setMeaningError("Could not load sūtrārtha. Uncheck and check the option to retry."); });
    return () => { active = false; };
  }, [includeMeaning]);
  const [query, setQuery] = useState("");
  const [entries, setEntries] = useState<SutraEntry[]>([]);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open || !query.trim()) return;
    // Handle the search popup before a containing Radix dialog's document listener.
    const dismiss = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.isComposing || !(event.target instanceof Node) || !rootRef.current?.contains(event.target)) return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      setActiveIndex(-1);
      inputRef.current?.focus();
      setOpen(false);
    };
    window.addEventListener("keydown", dismiss, true);
    return () => window.removeEventListener("keydown", dismiss, true);
  }, [open, query]);
  useEffect(() => {
    let active = true;
    loadCatalog().then(data => { if (active) { setEntries(data); setError(false); } }, () => { if (active) setError(true); });
    return () => { active = false; };
  }, [retry]);
  const results = useMemo(() => searchSutras(entries, query), [entries, query]);
  const expanded = open && !!query.trim() && !!entries.length && !error;
  const active = expanded ? results[activeIndex] : undefined;
  const insertEntry = (entry: SutraEntry, custom?: string) => {
    const meaning = includeMeaning ? custom ?? meanings?.[entry.number] : undefined;
    setMeaningError(includeMeaning && !meaning ? `Inserted ${entry.number} without a meaning: a Siddhānta Kaumudī opening line is not available from the source.` : "");
    onChoose({ ...sutraFieldValue(entry), delimiter, ...(meaning ? { meaning, meaningPosition, meaningScale } : {}) });
    setPending(null);
    setQuery("");
    setActiveIndex(-1);
    setOpen(false);
    requestAnimationFrame(() => {
      const target = nextInputId ? document.getElementById(nextInputId) : inputRef.current;
      (target ?? inputRef.current)?.focus();
    });
  };
  const choose = (entry: SutraEntry) => {
    if (includeMeaning && manual) {
      setPending(entry);
      setDraft(customMeanings[entry.number] ?? meanings?.[entry.number] ?? "");
      setOpen(false);
      requestAnimationFrame(() => meaningInputRef.current?.focus());
      return;
    }
    if (includeMeaning && !meanings) return;
    insertEntry(entry);
  };
  useEffect(() => {
    if (expanded) listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, expanded]);
  return <div ref={rootRef} data-sutra-lookup className={panel ? "space-y-2.5 border-b border-foreground/10 p-3" : "space-y-1 rounded-md border p-2"}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) { setOpen(false); setActiveIndex(-1); } }}
    onKeyDown={event => { if (["Tab", "Enter", " "].includes(event.key)) event.stopPropagation(); }}>
    {panel && <h3 className="flex items-center gap-2.5 text-[13px] font-semibold leading-5">
      <Search size={16} aria-hidden className="text-primary" />Insert a sūtra
    </h3>}
    <Input ref={inputRef} aria-label={`Find sūtra for ${label}`} placeholder={panel ? "Number, Sanskrit or Roman text" : "Find sūtra: 3.4.89, ३.४.८९, Sanskrit or Roman words"} value={query}
      className={panel ? "bg-background placeholder:text-foreground/65" : undefined}
      role="combobox" aria-autocomplete="list" aria-expanded={expanded} aria-controls={expanded ? listId : undefined}
      aria-activedescendant={active ? `${listId}-${active.number}` : undefined}
      onChange={event => { setQuery(event.target.value); setPending(null); if (meanings) setMeaningError(""); setActiveIndex(-1); setOpen(true); }}
      onFocus={() => setOpen(true)}
      onKeyDown={event => {
        if (event.nativeEvent.isComposing) return;
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          event.stopPropagation();
          setOpen(true);
          if (results.length) setActiveIndex(index => event.key === "ArrowDown"
            ? Math.min(index + 1, results.length - 1)
            : index < 0 ? results.length - 1 : Math.max(index - 1, 0));
        } else if (event.key === "Enter" && query.trim()) {
          event.preventDefault();
          event.stopPropagation();
          if (active ?? results[0]) choose((active ?? results[0])!);
        }
      }} />
    {error ? <p className="text-xs">Lookup unavailable. You can enter text and a link manually. <button type="button" className="underline" onClick={() => setRetry(value => value + 1)}>Retry</button></p>
      : !entries.length ? <p className="text-xs text-muted-foreground">Loading sūtras…</p>
      : expanded && <div ref={listRef} id={listId} role="listbox" className="max-h-44 overflow-y-auto" aria-label={`Sūtra results for ${label}`}>
        {results.length ? results.map((entry, index) => <button key={entry.number} id={`${listId}-${entry.number}`} type="button" role="option" aria-selected={index === activeIndex} tabIndex={0}
          className={`block w-full rounded px-2 py-2 text-left text-sm hover:bg-muted ${index === activeIndex ? "bg-muted ring-1 ring-inset ring-primary" : ""}`}
          onFocus={() => setActiveIndex(index)}
          onKeyDown={event => {
            if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
            event.preventDefault(); event.stopPropagation();
            const options = listRef.current?.querySelectorAll<HTMLButtonElement>('[role="option"]');
            options?.[Math.max(0, Math.min(results.length - 1, index + (event.key === "ArrowDown" ? 1 : -1)))]?.focus();
          }}
          onMouseDown={event => event.preventDefault()} onClick={() => choose(entry)}>
          {entry.text}{" "}<span className={panel ? "ml-1 whitespace-nowrap text-xs text-foreground/75 tabular-nums" : "ml-2 text-muted-foreground"}>{entry.number}</span>
        </button>) : <p role="status" className="p-2 text-xs text-muted-foreground">No matching sūtra. Try its number or a shorter phrase.</p>}
      </div>}
    <div className={panel ? "flex flex-wrap items-center justify-between gap-1.5" : "contents"}>
      <label className={panel ? "flex min-h-7 cursor-pointer items-center gap-2 text-xs font-medium" : "flex items-center gap-2 text-xs"}>
        <input type="checkbox" className={panel ? "size-4 accent-primary" : undefined} checked={includeMeaning} onChange={event => {
          setMeaningError("");
          setPending(null);
          useUIStore.getState().updateAppSettings({ sutraIncludeMeaning: event.target.checked });
        }} />
        Include sūtrārtha
      </label>
      {panel && <a href="https://ashtadhyayi.com" target="_blank" rel="noopener noreferrer"
        className="text-xs text-foreground/75 underline underline-offset-2 hover:text-foreground">Ashtadhyayi.com</a>}
    </div>
    {includeMeaning && <div className={panel ? "space-y-2.5 text-xs" : "space-y-2 rounded border p-2 text-xs"}>
      <div className={panel ? "grid grid-cols-2 rounded-md bg-foreground/5" : "flex flex-wrap gap-2"}>
        {([[false, "Source meaning"], [true, "Write my own"]] as const).map(([value, title]) => (
          <button key={String(value)} type="button" aria-pressed={manual === value}
            className={panel ? optionClass : `rounded border px-2 py-1 ${manual === value ? "bg-primary text-primary-foreground" : ""}`}
            onClick={() => { setManual(value); setPending(null); }}>{title}</button>
        ))}
      </div>
      {manual && !pending && <p>Choose a sūtra above, then write or edit its meaning.</p>}
      {manual && pending && <>
        <p>{pending.text} · {pending.number}</p>
        <textarea ref={meaningInputRef} aria-label="Your sūtrārtha" rows={3} maxLength={5000} className="w-full rounded border bg-background p-2" value={draft} onChange={event => setDraft(event.target.value)} />
        <button type="button" disabled={!draft.trim()} className={panel ? "w-full rounded-md bg-primary px-2 py-2 font-medium text-primary-foreground disabled:opacity-50" : "rounded border px-2 py-1 disabled:opacity-40"} onClick={() => {
          const meaning = draft.trim();
          useUIStore.getState().updateAppSettings({ sutraCustomMeanings: { ...useUIStore.getState().appSettings.sutraCustomMeanings, [pending.number]: meaning } });
          insertEntry(pending, meaning);
        }}>Insert sūtra and meaning</button>
        <p>Your meaning is remembered for this sūtra in your preferences.</p>
      </>}
      <SutraMeaningFormat panel={panel} position={meaningPosition} scale={meaningScale}
        onPosition={sutraMeaningPosition => useUIStore.getState().updateAppSettings({ sutraMeaningPosition })}
        onScale={sutraMeaningScale => useUIStore.getState().updateAppSettings({ sutraMeaningScale })} />
    </div>}
    {includeMeaning && !manual && <p role="status" className={panel ? "text-xs leading-relaxed text-foreground/75" : "text-xs text-muted-foreground"}>{meaningError || (!meanings ? "Loading sūtrārtha…" : panel ? SUTRA_MEANING_LABEL : `${SUTRA_MEANING_LABEL}, from Ashtadhyayi.com. If unavailable, inserts the sūtra alone.`)}</p>}
    {!panel && <>
      <label className="block text-xs text-muted-foreground">Separator between sūtras
        <Input aria-label={`Separator between sūtras for ${label}`} value={delimiter} maxLength={80} placeholder="No separator" className="mt-1" onChange={event => useUIStore.getState().updateAppSettings({ sutraDelimiter: event.target.value })} />
      </label>
      <p className="text-[10px] text-muted-foreground">{insertion ? "Inserts at your cursor; the separator is added between adjacent sūtras." : "Choose results to append them with your separator. Edit or remove entries in the text below."} Source: <a href="https://ashtadhyayi.com" target="_blank" rel="noopener noreferrer" className="underline">Ashtadhyayi.com</a></p>
    </>}
  </div>;
}
