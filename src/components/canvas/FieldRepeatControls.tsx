import { useState } from "react";
import type { CardTemplateField } from "@/lib/types";
import { rowRepeatMode } from "@/lib/canvas/field-occurrences";
import { useUIStore } from "@/store/ui-store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const separators = [
  { label: "Comma and space", value: ", " },
  { label: "Space", value: " " },
  { label: "Plus sign", value: " + " },
  { label: "None", value: "" },
];

/** Older templates can use separate fixed parts on either side of a field. */
export function hasBracketConstants(fields: CardTemplateField[], index: number) {
  const matches = (part: CardTemplateField | undefined, bracket: string) =>
    part?.kind === "constant" && part.constantText?.trim() === bracket &&
    (!part.constantWhenFieldId || part.constantWhenFieldId === fields[index]?.id);
  return matches(fields[index - 1], "[") && matches(fields[index + 1], "]");
}

type Props = {
  field: CardTemplateField;
  name: string;
  linked: boolean;
  wrapped: boolean;
  onChange: (patch: Partial<CardTemplateField>) => void;
};

export function FieldRepeatControls({ field, name, linked, wrapped, onChange }: Props) {
  const [custom, setCustom] = useState(false);
  const defaultSeparator = useUIStore(state => field.kind === "sutra" ? state.appSettings.sutraDelimiter : " ");
  const group = field.kind === "multipart";
  const spacing = <label className="flex items-center gap-2 text-xs">
    <input type="checkbox" aria-label={name + " space after field"} checked={field.spaceAfter !== false}
      onChange={event => onChange({ spaceAfter: event.target.checked })} />
    {group ? "Space after group" : "Space after field"}
  </label>;
  if (field.kind === "constant") return spacing;
  const repeat = !linked && field.repeatable !== false;
  const mode = rowRepeatMode(field);
  const separator = field.separator ?? defaultSeparator;
  const preset = custom ? undefined : separators.find(item => item.value === separator);
  const sample = ["A", "B", "C"].slice(0, repeat ? field.maxOccurrences ?? 3 : 1).join(separator);
  const example = (wrapped ? "[ " : "") + (field.prefix ?? "") + sample + (field.suffix ?? "") + (wrapped ? " ]" : "");
  const selectClass = "mt-1 h-8 w-full min-w-0 rounded-md border bg-background px-2";
  return <details className="group/repetition rounded border p-2 text-xs" aria-label={name + " repetition and separators"}>
    <summary className="cursor-pointer">
      {group ? "Group repetition and separators" : "Repetition and separators"}
      <span aria-hidden className="ml-2 inline-block max-w-[45%] truncate whitespace-pre align-middle text-muted-foreground group-open/repetition:hidden">{linked ? "Linked" : example}</span>
    </summary>
    <div className="mt-3 space-y-2.5">
      {spacing}
      {linked ? <p className="text-muted-foreground">Follows its source in Field links</p> : <>
        <label className="flex flex-wrap items-center gap-2">
          <input type="checkbox" aria-label={name + " allow repetition"} checked={repeat} onChange={event => onChange({ repeatable: event.target.checked })} />
          {group ? "Repeat all parts together" : "Allow repetition"}
          <kbd className="ml-auto text-muted-foreground">{group ? "Alt+Shift+Enter" : "Alt+Enter"}</kbd>
        </label>
        {repeat && <div className="grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-2">
          <label>Separator
            <select className={selectClass} aria-label={name + " separator"} value={preset?.label ?? "Custom"}
              onChange={event => {
                const item = separators.find(option => option.label === event.target.value);
                setCustom(!item);
                if (item) onChange({ separator: item.value });
              }}>
              {separators.map(option => <option key={option.label}>{option.label}</option>)}
              <option>Custom</option>
            </select>
          </label>
          <label>Maximum
            <Input type="number" min={1} step={1} aria-label={name + " maximum occurrences"}
              className="mt-1 h-8 px-2 text-xs" placeholder="Unlimited" value={field.maxOccurrences ?? ""}
              onChange={event => {
                const count = event.target.valueAsNumber;
                if (!event.target.value) onChange({ maxOccurrences: undefined });
                else if (Number.isSafeInteger(count) && count >= 1) onChange({ maxOccurrences: count });
              }} />
          </label>
          {!preset && <label className="col-span-2">Custom separator
            <Input className="mt-1 h-8 px-2" aria-label={name + " custom separator"} value={separator}
              placeholder="None" onChange={event => onChange({ separator: event.target.value })} />
          </label>}
        </div>}
      </>}
      <div className="grid grid-cols-2 gap-2">
        {(["prefix", "suffix"] as const).map(key => <label key={key}>{key === "prefix" ? "Prefix" : "Suffix"}
          <Input className="mt-1 h-8 px-2" aria-label={name + " " + key} value={field[key] ?? ""} placeholder="None"
            onChange={event => onChange({ [key]: event.target.value || undefined })} />
        </label>)}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {!wrapped && repeat && <Button type="button" size="sm" variant="outline" aria-label={name + " bracketed list"} onClick={() => {
          setCustom(false);
          onChange({ prefix: "[ ", separator: ", ", suffix: " ]", showWhenEmpty: false });
        }}>Bracketed list</Button>}
        <output className="min-w-0 whitespace-pre-wrap break-words rounded bg-muted px-2 py-1 text-sm" aria-label={name + " example"}>{example}</output>
      </div>
      {wrapped && <p className="text-muted-foreground">The surrounding constants already supply brackets.</p>}
      {(field.prefix || field.suffix) && <label className="flex items-center gap-2">
        <input type="checkbox" aria-label={name + " show only when filled"} checked={!field.showWhenEmpty}
          onChange={event => onChange({ showWhenEmpty: !event.target.checked })} />Show prefix and suffix only when filled
      </label>}
      {repeat && <label className="flex items-center gap-2">
        <input type="checkbox" aria-label={name + " copy on field repeat"} checked={!!field.copyOnFieldRepeat}
          onChange={event => onChange({ copyOnFieldRepeat: event.target.checked })} />
        {group ? "Copy values when repeating the group" : "Copy the value when repeating this field"}
      </label>}
      {!linked && <label className="block">When repeating the row
        <select className={selectClass} aria-label={name + " when repeating row"} value={mode}
          onChange={event => {
            const chosen = event.target.value as CardTemplateField["rowRepeatMode"];
            onChange({ rowRepeatMode: chosen, copyOnRepeat: chosen === "copy" });
          }}>
          <option value="copy">{group ? "Keep groups and use each part’s settings" : "Copy values and occurrences"}</option>
          <option value="structure">Keep occurrences, clear values</option>
          <option value="fresh">Start fresh with one empty {group ? "group" : "field"}</option>
        </select>
      </label>}
    </div>
  </details>;
}
