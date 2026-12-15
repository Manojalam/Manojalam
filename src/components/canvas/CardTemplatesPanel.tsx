"use client";

import { useState, type ReactNode } from "react";
import { CheckCircle2, ChevronDown, Copy, Ellipsis, FilePlus2, LayoutTemplate, PenLine, Plus, Trash2 } from "lucide-react";
import type { BoardCardTemplate } from "@/lib/types";
import { generateId } from "@/lib/utils";
import { newHomeworkTemplate } from "@/lib/canvas/card-templates";
import { useCanvasStore } from "@/store/canvas-store";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { CardTemplateDesigner } from "./CardTemplateDesigner";
import { ConnectorTemplateActions } from "./edges/ConnectorTemplate";
import { createTemplateText, TemplateUseActions } from "./TemplateUseActions";

type Props = {
  scope: string;
  applied?: BoardCardTemplate;
  canApply: boolean;
  connectors: boolean;
  edit?: () => void;
  locked: boolean;
  readOnly: boolean;
  hint?: string;
  children?: ReactNode;
};

export function CardTemplatesPanel({ scope, applied, canApply, connectors, edit, locked, readOnly, hint, children }: Props) {
  const templates = useCanvasStore(state => state.settings.cardTemplates) ?? [];
  const remove = useCanvasStore(state => state.deleteCardTemplate);
  const [chosen, setChosen] = useState("");
  const [design, setDesign] = useState<BoardCardTemplate | null>(null);
  const [deleting, setDeleting] = useState(false);
  // A cell copied from elsewhere can carry its own design. It remains editable
  // even when the board library is empty or the original was deleted.
  const choices = applied && !templates.some(item => item.id === applied.id) ? [applied, ...templates] : templates;
  const template = choices.find(item => item.id === (chosen || applied?.id)) ?? choices[0];
  const current = !!applied && applied.id === template?.id;
  const saved = templates.some(item => item.id === template?.id);
  const create = () => {
    const blank = newHomeworkTemplate(generateId());
    setDesign({ ...blank, starter: undefined, name: "My template", rows: [{ id: generateId(), indent: 0, fields: [{ id: generateId(), label: "My label", color: "#334155", kind: "text" }] }] });
  };
  return <section aria-label="Templates" className="min-w-0 space-y-2.5 px-4 py-3.5">
    <div className="flex min-h-6 items-center justify-between gap-2">
      <span className="min-w-0 truncate font-medium text-foreground/75">{scope}</span>
      {template && <Button type="button" size="sm" variant="ghost" className="h-7 shrink-0 gap-1 px-1.5 text-primary hover:text-primary" disabled={readOnly} onClick={create}>
        <Plus aria-hidden />Create template
      </Button>}
    </div>
    {children}
    {template ? <>
      <div className="flex min-w-0 items-center gap-1.5">
        <div className="relative min-w-0 flex-1">
          <LayoutTemplate size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-primary" aria-hidden />
          <select aria-label="Template" title={template.name} className="h-10 w-full min-w-0 appearance-none truncate rounded-lg border border-foreground/15 bg-card pl-9 pr-8 text-[13px] font-semibold shadow-sm outline-none transition-colors hover:border-primary/60 focus-visible:ring-2 focus-visible:ring-primary"
            value={template.id} onChange={event => setChosen(event.target.value)}>
            {choices.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
          <ChevronDown size={15} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 opacity-60" aria-hidden />
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" size="icon" variant="ghost" disabled={readOnly} aria-label="More template actions" title="More template actions"><Ellipsis /></Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-48 border-foreground/15 [&_[role=menuitem]]:text-xs">
            {canApply && saved && <DropdownMenuItem onSelect={() => createTemplateText(template.id)}><FilePlus2 />Create new text</DropdownMenuItem>}
            <DropdownMenuItem onSelect={() => setDesign({ ...structuredClone(template), id: generateId(), name: template.name + " copy" })}><Copy />Duplicate template</DropdownMenuItem>
            {saved && <><DropdownMenuSeparator />
              <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => setDeleting(true)}><Trash2 />Delete template…</DropdownMenuItem>
            </>}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <div className="flex flex-wrap items-stretch gap-2 [&>button]:h-auto [&>button]:min-h-9 [&>button]:flex-1 [&>button]:whitespace-normal [&>button]:px-2 [&>button]:py-1.5">
        {connectors ? <ConnectorTemplateActions template={template} onEdit={current ? edit : undefined} />
          : current && edit ? <Button size="sm" disabled={locked} onClick={edit}><PenLine aria-hidden />Edit in place</Button>
          : canApply ? <TemplateUseActions kind="card" template={template} applyOnly />
          : <Button size="sm" disabled={readOnly} onClick={() => createTemplateText(template.id)}><FilePlus2 aria-hidden />Create new text</Button>}
        <Button size="sm" variant="outline" className="border-foreground/15 bg-card" disabled={readOnly} onClick={() => setDesign(template)}>Update template</Button>
      </div>
      {applied && !current && <button type="button" onClick={() => setChosen(applied.id)} title="Return to the applied template"
        className="flex w-full min-w-0 items-center gap-1.5 text-left text-foreground/75 hover:text-primary">
        <CheckCircle2 size={14} className="shrink-0 text-primary" aria-hidden />
        <span className="truncate">Currently using {applied.name}</span>
      </button>}
      {deleting && <Dialog open onOpenChange={setDeleting}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="break-words">Delete “{template.name}”?</DialogTitle>
            <DialogDescription>This removes the saved design from this board. Existing objects keep their displayed text.</DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <DialogClose asChild><Button variant="outline">Cancel</Button></DialogClose>
            <Button variant="destructive" disabled={readOnly} onClick={() => { remove(template.id); setDeleting(false); setChosen(""); }}>Delete template</Button>
          </div>
        </DialogContent>
      </Dialog>}
    </> : <div className="space-y-3 rounded-lg border border-dashed border-foreground/20 bg-card/60 p-4 text-center">
      <LayoutTemplate className="mx-auto size-6 text-primary" aria-hidden />
      <p className="leading-relaxed text-foreground/75">Create a reusable set of fields or choose a template from another board.</p>
      <Button size="sm" disabled={readOnly} onClick={create}><Plus aria-hidden />Create template</Button>
    </div>}
    {hint && <p className="leading-relaxed text-foreground/70">{hint}</p>}
    {design && <CardTemplateDesigner key={design.id} initial={design} onClose={() => setDesign(null)} onSaved={id => { setChosen(id); setDesign(null); }} />}
  </section>;
}
