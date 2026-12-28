"use client";

import { useState } from "react";
import { ChevronDown, ListFilter } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { fieldKey, type FieldOption, type FieldSelection } from "@/lib/canvas/template-field-search";

type Props = {
  options: FieldOption[];
  selection?: FieldSelection;
  onChange: (value?: FieldSelection) => void;
};

/** Group equally named fields within one template, while retaining each row's own ID. */
function groupFields(options: FieldOption[]) {
  const templates = new Map<string, { title: string; groups: Map<string, FieldOption[]> }>();
  for (const item of options) {
    const template = templates.get(item.templateId) ?? { title: item.templateName, groups: new Map<string, FieldOption[]>() };
    const name = item.label.normalize("NFC");
    const items = template.groups.get(name) ?? [];
    items.push(item);
    template.groups.set(name, items);
    templates.set(item.templateId, template);
  }
  return templates;
}

function FieldChoices({ options, selection, onChange }: Props) {
  const [mode, setMode] = useState<FieldSelection["mode"]>(selection?.mode ?? "include");
  const [checked, setChecked] = useState(() => new Set(selection?.fields.map(fieldKey)));
  const [query, setQuery] = useState("");
  const selected = options.filter(item => checked.has(fieldKey(item)));
  const remaining = mode === "include" ? selected.length : options.length - selected.length;
  const filter = query.trim().normalize("NFC").toLocaleLowerCase();
  const groups = groupFields(options.filter(item =>
    !filter || (item.templateName + " " + item.label).normalize("NFC").toLocaleLowerCase().includes(filter)));
  const choice = (items: FieldOption[], detail = false) => {
    const first = items[0];
    const count = items.filter(item => checked.has(fieldKey(item))).length;
    const single = items.length === 1;
    return <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 hover:bg-muted">
      <input type="checkbox" className="size-4 shrink-0 accent-primary"
        data-template-id={first.templateId} data-field-id={single ? first.fieldId : undefined} data-field-name={first.label}
        checked={count === items.length} ref={el => { if (el) el.indeterminate = count > 0 && count < items.length; }}
        onChange={event => {
          const next = new Set(checked);
          for (const item of items) {
            if (event.target.checked) next.add(fieldKey(item));
            else next.delete(fieldKey(item));
          }
          setChecked(next);
        }} />
      <span className="min-w-0 flex-1 break-words">{detail ? "Row " + first.rowNumber : first.label}</span>
      {!detail && <span className="shrink-0 text-xs text-muted-foreground">
        {single ? "Row " + first.rowNumber : items.length + " fields"}
      </span>}
    </label>;
  };
  return <>
    <div className="flex items-center justify-between gap-2">
      <strong>Template fields</strong>
      <button type="button" className="px-1 text-xs font-medium text-primary hover:underline" onClick={() => onChange()}>All text</button>
    </div>
    <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
      {(["include", "exclude"] as const).map(key => <button key={key} type="button" aria-pressed={mode === key}
        className="rounded-md py-1 font-medium aria-pressed:bg-background aria-pressed:text-primary aria-pressed:shadow-sm"
        onClick={() => setMode(key)}>{key === "include" ? "Include" : "Exclude"}</button>)}
    </div>
    <p className="text-xs text-muted-foreground">{mode === "include" ? "Search only the checked fields." : "Search only the other template fields."} Repeated rows are included.</p>
    {options.length > 8 && <input type="search" aria-label="Filter field names" placeholder="Find a field…" value={query}
      onChange={event => setQuery(event.target.value)} className="w-full rounded-md border border-border bg-background px-2 py-1.5" />}
    <div className="min-h-12 overflow-y-auto overscroll-contain">
      {!groups.size && <p className="p-2 text-xs text-muted-foreground">{filter ? "No matching fields" : "No fields in this scope"}</p>}
      {Array.from(groups, ([templateId, { title, groups: names }]) => <fieldset key={templateId} className="mb-1 min-w-0">
        <legend className="max-w-full truncate px-2 text-xs font-semibold text-muted-foreground">{title}</legend>
        {Array.from(names, ([label, items]) => <div key={label}>
          {items.length === 1 ? choice(items) :
            <details className="group">
              <summary className="flex cursor-pointer list-none items-center">
                {choice(items)}
                <ChevronDown aria-label={"Show rows for " + label} size={16} className="mx-1 group-open:rotate-180" />
              </summary>
              <div className="pl-5">{items.map(item => <div key={fieldKey(item)}>{choice([item], true)}</div>)}</div>
            </details>}
        </div>)}
      </fieldset>)}
    </div>
    <div className="flex items-center justify-between gap-2 border-t border-border pt-2">
      <span className="text-xs text-muted-foreground" aria-live="polite">{!selected.length ? "Choose fields" : remaining + " of " + options.length + " fields in scope"}</span>
      <button type="button" className="rounded-md bg-primary px-4 py-1.5 font-medium text-primary-foreground disabled:opacity-40"
        disabled={!selected.length || !remaining} onClick={() => onChange({ mode, fields: selected })}>Apply</button>
    </div>
  </>;
}

export function SearchFieldPicker({ options, selection, onChange, returnFocus }: Props & { returnFocus: () => void }) {
  const [open, setOpen] = useState(false);
  const names = new Set(selection?.fields.map(item => item.label));
  const single = selection?.fields.length === 1 ? selection.fields[0] : undefined;
  const row = single && options.some(item => item.templateId === single.templateId && item.label === single.label && item.fieldId !== single.fieldId)
    ? " · Row " + single.rowNumber : "";
  const summary = selection ? (selection.mode === "include" ? "Only " : "Except ") +
    (names.size === 1 ? selection.fields[0].label + row : selection.fields.length + " fields") : "Template fields";
  const title = selection?.fields.map(item => item.templateName + " · Row " + item.rowNumber + " · " + item.label).join("\n");
  return <Popover modal open={open} onOpenChange={setOpen}>
    <PopoverTrigger aria-label="Template fields" title={title || "Filter by the fields in your templates"}
      className={"flex max-w-52 items-center gap-1.5 rounded border px-2 py-1 " + (selection ? "border-primary bg-primary/15 text-primary" : "border-border")}>
      <ListFilter size={14} /><span className="truncate">{summary}</span><ChevronDown size={14} />
    </PopoverTrigger>
    <PopoverContent align="start" collisionPadding={12} aria-label="Filter template fields" data-search-fields=""
      className="z-[60] flex max-h-[min(30rem,var(--radix-popover-content-available-height))] w-80 max-w-[calc(100vw-1.5rem)] flex-col gap-2 text-sm"
      onCloseAutoFocus={event => { event.preventDefault(); returnFocus(); }}
      onKeyDown={event => event.stopPropagation()}>
      <FieldChoices options={options} selection={selection} onChange={value => { setOpen(false); onChange(value); }} />
    </PopoverContent>
  </Popover>;
}
