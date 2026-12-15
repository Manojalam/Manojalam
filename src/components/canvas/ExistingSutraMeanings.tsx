"use client";
import { useId, useState } from "react";
import { NotebookPen, RefreshCw, ChevronDown, X } from "lucide-react";
import { useUIStore } from "@/store/ui-store";
import { TEXT_TOOL_EVENT, type TextToolAction } from "@/lib/text-tools";
import type { SutraOccurrence } from "@/lib/canvas/sutra-occurrences";
import { loadSourceSutraMeanings, SUTRA_MEANING_LABEL } from "@/lib/sanskrit/sutra-meanings";
import { SutraMeaningFormat } from "./SutraLookup";

type Choice = { editor: HTMLElement; entry: SutraOccurrence };
export function ExistingSutraMeanings({ nodeId, rowId, columnId }: { nodeId: string; rowId?: string; columnId?: string }) {
  const id = useId();
  const [choices, setChoices] = useState<Choice[] | null>(null);
  const [selected, setSelected] = useState<Choice | null>(null);
  const [meaning, setMeaning] = useState("");
  const [position, setPosition] = useState<"below" | "beside">("below");
  const [scale, setScale] = useState(80);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const choose = (choice: Choice) => {
    const preferences = useUIStore.getState().appSettings;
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
  return <div className="border-b border-foreground/10 text-xs" data-existing-sutra-meanings onKeyDown={event => event.stopPropagation()}>
    <div className="flex items-center">
      <button type="button" disabled={loading} aria-controls={id} aria-expanded={choices !== null} onClick={read}
        title={choices ? "Reload saved meanings" : undefined}
        className="flex min-w-0 flex-1 items-center gap-2.5 px-3 py-2.5 text-left text-[13px] font-semibold leading-5 hover:bg-foreground/5">
        <NotebookPen aria-hidden size={16} className="shrink-0 text-primary" />
        Add/edit sūtrārtha for existing sūtras
        {choices ? <RefreshCw aria-hidden size={14} className="ml-auto shrink-0" /> : <ChevronDown aria-hidden size={15} className="ml-auto shrink-0 text-foreground/65" />}
      </button>
      {choices && <button type="button" disabled={loading} aria-label="Close existing meanings" className="mr-1 rounded-md p-2 hover:bg-foreground/5"
        onClick={() => { setChoices(null); setSelected(null); setMessage(""); }}><X size={15} aria-hidden /></button>}
    </div>
    <div id={id} hidden={!choices} className="space-y-3 px-3 pb-3">
      {choices?.length === 0 && <p className="leading-relaxed text-foreground/75">No numbered sūtra here. Include its number, such as 1.2.13 or १.२.१३.</p>}
      {!!choices?.length && <div role="group" className="max-h-32 space-y-1 overflow-y-auto" aria-label="Existing sūtras">
        {choices.map((choice, index) => <button type="button" key={index} disabled={loading} aria-pressed={selected === choice}
          className="block w-full rounded-md border border-foreground/10 p-2 text-left text-sm hover:bg-foreground/5 aria-pressed:border-primary/40 aria-pressed:bg-primary/10"
          onClick={() => choose(choice)}>{index + 1}. {choice.entry.text}</button>)}
      </div>}
      {selected && <>
        <label className="block font-medium">Sūtrārtha
          <textarea aria-label="Existing sūtrārtha" rows={3} maxLength={5000}
            className="mt-1.5 block w-full rounded-md border border-input bg-background p-2 text-sm font-normal"
            value={meaning} onChange={event => setMeaning(event.target.value)} />
        </label>
        <div className="space-y-1">
          <button type="button" disabled={loading} className="min-h-8 rounded-md border border-foreground/15 px-2 py-1 font-medium hover:bg-foreground/5" onClick={async () => {
            setLoading(true); setMessage("");
            try {
              const meanings = await loadSourceSutraMeanings();
              const text = meanings[selected.entry.number];
              if (text) setMeaning(text); else setMessage("No Siddhānta Kaumudī opening line is available. You can write your own above.");
            } catch { setMessage("Could not load the source meaning. You can write your own above."); }
            finally { setLoading(false); }
          }}>{loading ? "Loading…" : "Use source meaning"}</button>
          <p className="text-foreground/75">{SUTRA_MEANING_LABEL}</p>
        </div>
        <SutraMeaningFormat existing position={position} scale={scale} onPosition={setPosition} onScale={setScale} />
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={!meaning.trim() || loading} className="flex-1 rounded-md bg-primary px-2 py-2 font-medium text-primary-foreground disabled:opacity-50" onClick={() => save(meaning)}>Save sūtrārtha</button>
          {selected.entry.meaning && <button type="button" disabled={loading} className="rounded-md border border-destructive/30 px-2 py-2 hover:bg-destructive/10" onClick={() => save("")}>Remove sūtrārtha</button>}
        </div>
      </>}
    </div>
    {message && <p role="status" className="px-3 pb-3 leading-relaxed">{message}</p>}
  </div>;
}
