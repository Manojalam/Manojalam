"use client";
import { useState } from "react";
import { useUIStore } from "@/store/ui-store";
import { TEXT_TOOL_EVENT, type TextToolAction } from "@/lib/text-tools";
import type { SutraOccurrence } from "@/lib/canvas/sutra-occurrences";
type Choice = { editor: HTMLElement; entry: SutraOccurrence };
export function ExistingSutraMeanings({ nodeId, rowId, columnId }: { nodeId: string; rowId?: string; columnId?: string }) {
  const preferences = useUIStore(state => state.appSettings);
  const [choices, setChoices] = useState<Choice[] | null>(null);
  const [selected, setSelected] = useState<Choice | null>(null);
  const [meaning, setMeaning] = useState("");
  const [position, setPosition] = useState<"below" | "beside">("below");
  const [scale, setScale] = useState(80);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const choose = (choice: Choice) => {
    setSelected(choice); setMeaning(choice.entry.meaning?.text ?? preferences.sutraCustomMeanings[choice.entry.number] ?? "");
    setPosition(choice.entry.meaning?.position ?? preferences.sutraMeaningPosition);
    setScale(choice.entry.meaning?.scale ?? preferences.sutraMeaningScale); setMessage("");
  };
  const read = () => {
    const root = document.querySelector(`[data-testid="rf__node-${CSS.escape(nodeId)}"]`);
    const container = rowId ? Array.from(root?.querySelectorAll<HTMLElement>('[data-row][data-column]') ?? []).find(element => element.dataset.row === rowId && element.dataset.column === columnId) : root;
    const next: Choice[] = [];
    container?.querySelectorAll<HTMLElement>('.tiptap.ProseMirror').forEach(editor => {
      editor.dispatchEvent(new CustomEvent<TextToolAction>(TEXT_TOOL_EVENT, { detail: { type: "sutra-entries", onResult: entries => next.push(...entries.map(entry => ({ editor, entry }))) } }));
    });
    setChoices(next); setSelected(null); setMessage(""); if (next.length === 1) choose(next[0]);
  };
  const save = (text: string) => {
    if (!selected?.editor.isConnected) { setMessage("Select the cell and reopen this control."); return; }
    selected.editor.dispatchEvent(new CustomEvent<TextToolAction>(TEXT_TOOL_EVENT, { detail: {
      type: "set-sutra-meaning", entry: selected.entry, meaning: text, meaningPosition: position, meaningScale: scale, allowInactive: true,
      onResult: error => {
        if (error) { setMessage(error); return; }
        if (text.trim()) useUIStore.getState().updateAppSettings({ sutraCustomMeanings: { ...useUIStore.getState().appSettings.sutraCustomMeanings, [selected.entry.number]: text.trim() } });
        setSelected(null); setChoices(null); setMessage(text.trim() ? "Sūtrārtha updated. The sūtra was kept." : "Sūtrārtha removed. The sūtra was kept.");
      },
    } }));
  };
  return <div className="mt-3 space-y-2 rounded border p-2 text-xs" data-existing-sutra-meanings onKeyDown={event => event.stopPropagation()}>
    <button type="button" className="w-full rounded border px-2 py-2 text-left font-medium" disabled={loading} onClick={read}>Add/edit sūtrārtha for existing sūtras</button>
    {choices?.length === 0 && <p>No numbered sūtra found in this cell or object. Include its number, such as 1.2.13 or १.२.१३.</p>}
    {!!choices?.length && <div className="max-h-32 space-y-1 overflow-y-auto" aria-label="Existing sūtras">{choices.map((choice, index) => <button type="button" key={index} disabled={loading} aria-pressed={selected === choice} className={`block w-full rounded border p-2 text-left ${selected === choice ? "bg-primary text-primary-foreground" : ""}`} onClick={() => choose(choice)}>{index + 1}. {choice.entry.text}</button>)}</div>}
    {selected && <div className="space-y-2">
      <p className="text-muted-foreground">Source: Kāśikā — first sentence.</p>
      <label className="block">Sūtrārtha<textarea aria-label="Existing sūtrārtha" rows={3} maxLength={5000} className="mt-1 w-full rounded border bg-background p-2" value={meaning} onChange={event => setMeaning(event.target.value)} /></label>
      <button type="button" disabled={loading} className="rounded border px-2 py-1" onClick={async () => {
        setLoading(true); setMessage("");
        try {
          const response = await fetch('/sanskrit/kashika-openings.json'); if (!response.ok) throw new Error();
          const payload = await response.json(); const source = payload.sources?.[selected.entry.number];
          const text = source === 'kashika-first-sentence' ? payload.data?.[selected.entry.number] : undefined;
          if (text) setMeaning(text); else setMessage("No Kāśikā opening sentence is available. You can write your own above.");
        } catch { setMessage("Could not load the source meaning. You can write your own above."); }
        finally { setLoading(false); }
      }}>{loading ? "Loading…" : "Use source meaning"}</button>
      <div className="flex gap-2">{(["below", "beside"] as const).map(value => <button key={value} type="button" aria-label={`Existing meaning ${value}`} aria-pressed={position === value} className={`rounded border px-2 py-1 ${position === value ? "bg-primary text-primary-foreground" : ""}`} onClick={() => setPosition(value)}>{value === "below" ? "Below" : "Beside"}</button>)}</div>
      <label className="flex items-center gap-2">Meaning text size<input aria-label="Existing meaning size percent" type="number" min={50} max={100} key={scale} defaultValue={scale} className="w-16 rounded border bg-background p-1" onBlur={event => { if (event.target.value) setScale(Math.max(50, Math.min(100, Number(event.target.value)))); }} />% of sūtra</label>
      <div className="flex gap-2"><button type="button" disabled={!meaning.trim() || loading} className="rounded border px-2 py-1 disabled:opacity-40" onClick={() => save(meaning)}>Save sūtrārtha</button>{selected.entry.meaning && <button type="button" className="rounded border px-2 py-1" onClick={() => save("")}>Remove sūtrārtha</button>}</div>
    </div>}
    {message && <p role="status">{message}</p>}
  </div>;
}
