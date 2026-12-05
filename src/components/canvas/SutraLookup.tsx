"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { useUIStore } from "@/store/ui-store";
import { searchSutras, sutraFieldValue, type SutraEntry } from "@/lib/sanskrit/sutra-search";

let catalog: Promise<SutraEntry[]> | undefined;
function loadCatalog() {
  if (!catalog) catalog = fetch("/sanskrit/sutras.json").then(async response => {
    if (!response.ok) throw new Error("Could not load the sūtra list");
    return (await response.json()).data as SutraEntry[];
  }).catch(error => { catalog = undefined; throw error; });
  return catalog;
}

export function SutraLookup({ label, onChoose, nextInputId, insertion = false }: { label: string; insertion?: boolean; nextInputId?: string; onChoose: (value: { text: string; href: string; delimiter: string; meaning?: string; meaningPosition?: "below" | "beside"; meaningScale?: number }) => void }) {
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
    fetch("/sanskrit/sutra-meanings.json").then(async response => {
      if (!response.ok) throw new Error("Meaning lookup unavailable");
      const payload = await response.json() as { data: Record<string, string>; sources?: Record<string, string> };
      // Reject commentary entries if an older cached dataset is returned.
      return Object.fromEntries(Object.entries(payload.data).filter(([number]) => !payload.sources?.[number] || payload.sources[number] === "sutrartha"));
    }).then(data => { if (active) { setMeanings(data); setMeaningError(""); } }, () => { if (active) setMeaningError("Could not load sūtrārtha. Uncheck and check the option to retry."); });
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
  const results = searchSutras(entries, query);
  const expanded = open && !!query.trim() && !!entries.length && !error;
  const active = expanded ? results[activeIndex] : undefined;
  const insertEntry = (entry: SutraEntry, custom?: string) => {
    const meaning = includeMeaning ? custom ?? meanings?.[entry.number] : undefined;
    setMeaningError(includeMeaning && !meaning ? `Inserted ${entry.number} without a meaning: a concise Sanskrit sūtrārtha is not available from the source.` : "");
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
  return <div ref={rootRef} data-sutra-lookup className="space-y-1 rounded-md border p-2"
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) { setOpen(false); setActiveIndex(-1); } }}
    onKeyDown={event => { if (["Tab", "Enter", " "].includes(event.key)) event.stopPropagation(); }}>
    <Input ref={inputRef} aria-label={`Find sūtra for ${label}`} placeholder="Find sūtra: 3.4.89, ३.४.८९, Sanskrit or Roman words" value={query}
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
          {entry.text}{" "}<span className="ml-2 text-muted-foreground">{entry.number}</span>
        </button>) : <p role="status" className="p-2 text-xs text-muted-foreground">No matching sūtra. Try its number or a shorter phrase.</p>}
      </div>}
    <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={includeMeaning} onChange={event => { setMeaningError(""); setPending(null); useUIStore.getState().updateAppSettings({ sutraIncludeMeaning: event.target.checked }); }} />Include sūtrārtha</label>
    {includeMeaning && <div className="space-y-2 rounded border p-2 text-xs">
      <div className="flex flex-wrap gap-2">{[[false, "Source meaning"], [true, "Write my own"]].map(([value, title]) => <button key={String(value)} type="button" aria-pressed={manual === value} className={`rounded border px-2 py-1 ${manual === value ? "bg-primary text-primary-foreground" : ""}`} onClick={() => { setManual(value as boolean); setPending(null); }}>{title}</button>)}</div>
      {manual && !pending && <p>Choose a sūtra above, then write or edit its meaning.</p>}
      {manual && pending && <>
        <p>{pending.text} · {pending.number}</p>
        <textarea ref={meaningInputRef} aria-label="Your sūtrārtha" rows={3} maxLength={5000} className="w-full rounded border bg-background p-2" value={draft} onChange={event => setDraft(event.target.value)} />
        <button type="button" disabled={!draft.trim()} className="rounded border px-2 py-1 disabled:opacity-40" onClick={() => {
          const meaning = draft.trim();
          useUIStore.getState().updateAppSettings({ sutraCustomMeanings: { ...useUIStore.getState().appSettings.sutraCustomMeanings, [pending.number]: meaning } });
          insertEntry(pending, meaning);
        }}>Insert sūtra and meaning</button>
        <p>Your meaning is remembered for this sūtra in your preferences.</p>
      </>}
      <div className="flex flex-wrap items-center gap-2"><span>Meaning position</span>{(["below", "beside"] as const).map(position => <button key={position} type="button" aria-label={`Meaning ${position}`} aria-pressed={meaningPosition === position} className={`rounded border px-2 py-1 ${meaningPosition === position ? "bg-primary text-primary-foreground" : ""}`} onClick={() => useUIStore.getState().updateAppSettings({ sutraMeaningPosition: position })}>{position === "below" ? "Below" : "Beside"}</button>)}</div>
      <label className="flex items-center gap-2">Meaning text size <input aria-label="Meaning text size percent" type="number" min={50} max={100} key={meaningScale} defaultValue={meaningScale} className="w-16 rounded border bg-background p-1" onBlur={event => { if (event.target.value) useUIStore.getState().updateAppSettings({ sutraMeaningScale: Math.max(50, Math.min(100, Number(event.target.value))) }); }} />% of sūtra</label>
    </div>}
    {includeMeaning && !manual && <p role="status" className="text-xs text-muted-foreground">{meaningError || (!meanings ? "Loading sūtrārtha…" : "Adds only Ashtadhyayi.com’s concise Sanskrit meaning below the sūtra. If unavailable, inserts the sūtra alone.")}</p>}
    <label className="block text-xs text-muted-foreground">Separator between sūtras
      <Input aria-label={`Separator between sūtras for ${label}`} value={delimiter} maxLength={80} placeholder="No separator" className="mt-1" onChange={event => useUIStore.getState().updateAppSettings({ sutraDelimiter: event.target.value })} />
    </label>
    <p className="text-[10px] text-muted-foreground">{insertion ? "Inserts at your cursor; the separator is added between adjacent sūtras." : "Choose results to append them with your separator. Edit or remove entries in the text below."} Source: <a href="https://ashtadhyayi.com" target="_blank" rel="noopener noreferrer" className="underline">Ashtadhyayi.com</a></p>
  </div>;
}
