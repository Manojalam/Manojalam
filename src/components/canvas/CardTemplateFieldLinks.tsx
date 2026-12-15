import { useState } from "react";
import { Button } from "@/components/ui/button";
import { linkableTemplateFields, normalizeTemplateFieldLinks } from "@/lib/canvas/template-field-links";
import type { CardTemplateFieldLink, CardTemplateRow } from "@/lib/types";

interface Props {
  rows: CardTemplateRow[];
  links: CardTemplateFieldLink[];
  onChange: (links: CardTemplateFieldLink[]) => void;
}

export function CardTemplateFieldLinks({ rows, links, onChange }: Props) {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [mode, setMode] = useState<CardTemplateFieldLink["mode"]>("live");
  const choices = linkableTemplateFields(rows);
  const labels = new Map(choices.map(({ field, rowIndex }, index) => {
    const duplicate = choices.some(other => other.rowIndex === rowIndex && other.field.id !== field.id && other.field.label === field.label);
    const name = field.label.trim() || "Field";
    return [field.id, `Row ${rowIndex + 1} · ${name}${duplicate ? ` (${index + 1})` : ""}`];
  }));
  const destinations = new Set(links.map(link => link.to));
  const ready = labels.has(from) && labels.has(to) && from !== to && !destinations.has(to);
  const next = ready ? normalizeTemplateFieldLinks(rows, [...links, { from, to, mode }]) : links;
  const canAdd = next.length > links.length;
  const selectClass = "mt-1 block h-9 w-full rounded-md border bg-background px-2 text-sm";
  return <details className="rounded-md border p-3 text-xs">
    <summary className="cursor-pointer text-sm font-medium">Field links{links.length > 0 && ` (${links.length})`}</summary>
    <div className="mt-3 space-y-3">
      {links.map(link => <div key={link.to} className="flex items-center justify-between gap-2 rounded-md bg-muted/40 px-2 py-1.5">
        <div className="min-w-0 break-words">
          <p className="font-medium">{labels.get(link.from)} → {labels.get(link.to)}</p>
          <span className="text-muted-foreground">{link.mode === "live" ? "Keep linked" : "Copy once"}</span>
        </div>
        <Button type="button" variant="ghost" size="sm" aria-label={`Unlink ${labels.get(link.to)}`} onClick={() => onChange(links.filter(item => item.to !== link.to))}>Unlink</Button>
      </div>)}
      {choices.length < 2 ? <p className="text-muted-foreground">Add at least two text or long text fields to link them. You can also link text parts of a multi-part field.</p> : <>
        <p className="text-muted-foreground">Link text fields within each object or cell. Each field keeps its own styling.</p>
        <div className="grid grid-cols-2 gap-2">
          <label className="min-w-0">From
            <select aria-label="Link from field" className={selectClass} value={labels.has(from) ? from : ""} onChange={event => { setFrom(event.target.value); setTo(""); }}>
              <option value="">Choose a field</option>
              {Array.from(labels, ([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
          <label className="min-w-0">To
            <select aria-label="Link to field" className={selectClass} value={ready ? to : ""} disabled={!labels.has(from)} onChange={event => setTo(event.target.value)}>
              <option value="">Choose a field</option>
              {Array.from(labels, ([id, name]) => id !== from && <option key={id} value={id} disabled={destinations.has(id)}>{name}{destinations.has(id) && " (linked)"}</option>)}
            </select>
          </label>
        </div>
        <div className="flex items-end gap-2">
          <label className="min-w-0 flex-1">Behavior
            <select className={selectClass} value={mode} onChange={event => setMode(event.target.value as CardTemplateFieldLink["mode"])}>
              <option value="live">Keep linked</option>
              <option value="once">Copy once</option>
            </select>
          </label>
          <Button type="button" variant="outline" disabled={!canAdd} onClick={() => { onChange(next); setFrom(""); setTo(""); }}>Add link</Button>
        </div>
        {ready && !canAdd && <p role="alert" className="text-destructive">This would create a circular link. Choose a different field.</p>}
        <p className="text-muted-foreground">{mode === "live"
          ? "The destination follows the source and replaces any existing answer. Unlink to keep the current value and edit it independently."
          : "Copy the first completed answer into an unused field. You can then edit either answer independently."}</p>
        <p className="text-muted-foreground">Fields in the same row follow their own repeat. Links between rows use the original source row.</p>
      </>}
    </div>
  </details>;
}
