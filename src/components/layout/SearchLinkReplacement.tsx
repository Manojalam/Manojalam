"use client";

import { useEffect, useMemo, useState, type ClipboardEvent } from "react";
import { Input } from "@/components/ui/input";
import { loadSutraCatalog, normalizeSutraQuery, searchSutras, sutraFieldValue, type SutraEntry } from "@/lib/sanskrit/sutra-search";
import { loadSourceSutraMeanings } from "@/lib/sanskrit/sutra-meanings";
import { normalizeLinkHref } from "@/lib/canvas/rich-text-link";
import type { LinkReplacement, LinkSearchMode } from "@/lib/canvas/link-search-html";
import { useUIStore } from "@/store/ui-store";

// Pasting a single rich link should work even when the clipboard's plain text
// contains only its visible label. Never insert HTML from the clipboard.
export function pasteDestination(event: ClipboardEvent<HTMLInputElement>, setValue: (value: string) => void) {
  const html = event.clipboardData.getData("text/html");
  if (!html) return;
  const template = document.createElement("template");
  template.innerHTML = html;
  const links = template.content.querySelectorAll("a[href]");
  if (links.length !== 1) return;
  const href = normalizeLinkHref(links[0].getAttribute("href") ?? "");
  if (!href) return;
  event.preventDefault();
  setValue(href);
}

export function useLinkReplacement(mode: LinkSearchMode | "text", enabled: boolean) {
  const [input, setInput] = useState("");
  const [catalog, setCatalog] = useState<SutraEntry[]>();
  const [includeMeaning, setIncludeMeaning] = useState(false);
  const [meanings, setMeanings] = useState<Record<string, string>>();
  const custom = useUIStore(state => state.appSettings.sutraCustomMeanings);
  const lookup = enabled && mode === "sutra";
  useEffect(() => {
    if (!lookup) return;
    let cancelled = false;
    loadSutraCatalog().then(data => { if (!cancelled) setCatalog(data); }, () => { if (!cancelled) setCatalog([]); });
    return () => { cancelled = true; };
  }, [lookup]);
  useEffect(() => {
    if (!lookup || !includeMeaning) return;
    let cancelled = false;
    loadSourceSutraMeanings().then(data => { if (!cancelled) setMeanings(data); }, () => { if (!cancelled) setMeanings({}); });
    return () => { cancelled = true; };
  }, [lookup, includeMeaning]);

  const results = useMemo(() => lookup && catalog ? searchSutras(catalog, input) : [], [catalog, input, lookup]);
  const number = normalizeSutraQuery(input).replace(/^https?:\/\/(?:www\.)?ashtadhyayi\.com\/sutraani\//, "").replace(/[\/।\s-]+/g, ".").replace(/\.$/, "");
  const selected = results[0]?.number === number ? results[0] : undefined;
  const meaning = selected && includeMeaning ? custom[selected.number] || meanings?.[selected.number] : undefined;
  const href = mode === "url" || mode === "link" ? normalizeLinkHref(input) : null;
  let replacement: LinkReplacement | undefined;
  const removing = lookup && input === "";
  if (removing) {
    replacement = { removeSutra: true };
  } else if (selected && (!includeMeaning || meaning)) {
    const value = sutraFieldValue(selected);
    replacement = { label: value.text, href: value.href, meaning };
  } else if (href) replacement = { href };

  const controls = mode === "sutra" ? <>
    <Input className="mr-8 w-64" aria-label="Replacement sūtra" placeholder="New sūtra (empty removes)"
      value={input} onChange={event => setInput(event.target.value)} onPaste={event => pasteDestination(event, setInput)} />
    {!removing && (selected ? <span className="max-w-80 truncate font-medium" title={selected.text}>{sutraFieldValue(selected).text}</span>
      : results.length ? <select aria-label="Choose replacement sūtra" className="max-w-80 rounded border bg-card p-2" value=""
        onChange={event => setInput(event.target.value)}>
        <option value="" disabled>Choose a sūtra…</option>
        {results.map(entry => <option key={entry.number} value={entry.number}>{sutraFieldValue(entry).text}</option>)}
      </select> : <span className="text-xs text-muted-foreground">{!catalog ? "Loading sūtras…" : !catalog.length ? "Sūtra lookup unavailable" : input.trim() ? "No matching sūtra" : "Enter a number or search by name"}</span>)}
    {!removing && <label className="flex items-center gap-1 text-xs">
      <input type="checkbox" checked={includeMeaning} onChange={event => setIncludeMeaning(event.target.checked)} />
      Update existing sūtrārtha
    </label>}
    {selected && includeMeaning && <span className="max-w-72 truncate text-xs" title={meaning}>
      {meaning || (meanings ? "No meaning available for this sūtra" : "Loading meaning…")}
    </span>}
  </> : <>
    <Input className="mr-8 w-72 max-w-full" type="url" placeholder="Paste a link or enter a URL" aria-label="New URL" value={input}
      onChange={event => setInput(event.target.value)} onPaste={event => pasteDestination(event, setInput)} />
    {input.trim() && !href && <span className="text-xs text-destructive">Enter a valid link.</span>}
  </>;
  return { replacement, controls, reset: () => { setInput(""); setIncludeMeaning(false); } };
}
