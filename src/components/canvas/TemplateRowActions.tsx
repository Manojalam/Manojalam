"use client";

import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { ArrowDown, ArrowUp, Copy, CopyPlus, Rows3, Table2, Trash2 } from "lucide-react";
import type { SutraChoice, SutraMatch } from "@/lib/canvas/table-template-rows";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type TableDeletion = {
  numbers: number[];
  sutras: SutraChoice[];
  sutra?: SutraChoice;
  occurrence?: SutraMatch["occurrence"];
  maxOccurrences: number;
  cellCount: number;
  rowCount: number;
  templateCount: number;
  confirm: () => void;
};

type Props = {
  anchor: RefObject<HTMLButtonElement | null>;
  id: string;
  count: number;
  copiedCount: number;
  moves: { earlier: boolean; later: boolean };
  prepareTableDeletion?: (sutraKey?: string, occurrence?: SutraMatch["occurrence"]) => TableDeletion | undefined;
  onAction: (action: "duplicate" | "copy" | "copyRows" | "before" | "after" | "earlier" | "later" | "delete" | "cancel") => void;
};

/** Keep actions at screen size even in a zoomed or scrollable cell. */
export function TemplateRowActions({ anchor, id, count, copiedCount, moves, onAction, prepareTableDeletion }: Props) {
  const bar = useRef<HTMLDivElement>(null);
  const [deletion, setDeletion] = useState<TableDeletion>();
  useLayoutEffect(() => {
    const button = anchor.current, panel = bar.current;
    if (!button || !panel) return;
    const editor = button.closest("[data-inline-template]")!;
    const selected = editor.querySelectorAll('[data-select-template-row][aria-pressed="true"]');
    const place = () => {
      const rect = button.getBoundingClientRect();
      const { offsetWidth: width, offsetHeight: height } = panel;
      const left = rect.right + width + 16 > window.innerWidth && rect.left > width + 16
        ? rect.left - width - 8 : rect.right + 8;
      // Prefer outside the editor, then outside the selection for very tall tables.
      const bounds = editor.getBoundingClientRect();
      const first = selected[0]?.getBoundingClientRect() ?? rect;
      const last = selected[selected.length - 1]?.closest("[data-inline-row]")?.getBoundingClientRect() ?? rect;
      const top = [bounds.top - height - 6, bounds.bottom + 6, first.top - height - 6, last.bottom + 6]
        .find(y => y >= 8 && y + height <= window.innerHeight - 8) ?? 8;
      panel.style.left = Math.max(8, Math.min(left, window.innerWidth - width - 8)) + "px";
      panel.style.top = Math.max(8, Math.min(top, window.innerHeight - height - 8)) + "px";
    };
    place();
    // Canvas panning and zoom change a transform without scrolling the window.
    const viewport = button.closest(".react-flow__viewport");
    const observer = new MutationObserver(place);
    if (viewport) observer.observe(viewport, { attributes: true, attributeFilter: ["style"] });
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  });

  if (deletion) {
    const { numbers, sutras, sutra, cellCount, rowCount, templateCount, maxOccurrences, occurrence } = deletion;
    const needsChoice = maxOccurrences > 1 && occurrence === undefined;
    const label = numbers.length === 1 ? "row " + numbers[0] : "rows " + numbers.join(", ");
    return <Dialog open onOpenChange={open => { if (!open) setDeletion(undefined); }}>
      <DialogContent data-table-row-delete="" data-inline-template-popup="" data-export-ignore
        className="max-h-[90dvh] grid-cols-1 overflow-y-auto"
        onKeyDown={event => event.stopPropagation()}
        onCloseAutoFocus={event => { event.preventDefault(); anchor.current?.focus({ preventScroll: true }); }}>
        <DialogHeader>
          <DialogTitle className="mr-5 max-h-28 overflow-auto leading-snug">
            {sutra ? "Delete rows containing this sūtra across this table?" : "Delete template " + label + " across this table?"}
          </DialogTitle>
          <DialogDescription aria-live="polite" aria-atomic="true">
            {needsChoice ? "Found" : "This will remove"} <strong className="text-foreground">{rowCount} template {rowCount === 1 ? "row" : "rows"}</strong>{" "}
            {needsChoice ? "in" : "from"}{" "}
            <strong className="text-foreground">{cellCount} {cellCount === 1 ? "cell" : "cells"}</strong>.
            {templateCount > 1 && " These cells use " + templateCount + " different templates."}
          </DialogDescription>
        </DialogHeader>
        {sutras.length > 0 && <label className="grid min-w-0 gap-1.5 text-sm font-medium">
          Match rows by
          <select aria-label="Match rows by" className="w-full min-w-0 rounded-md border bg-background px-2 py-2 text-base"
            value={sutra?.key ?? ""} onChange={event => setDeletion(prepareTableDeletion?.(event.target.value || undefined))}>
            <option value="">Row {numbers.length === 1 ? "number" : "numbers"} · {numbers.join(", ")}</option>
            <optgroup label="Sūtras in selected rows">
              {sutras.map(item => <option key={item.key} value={item.key}>{item.label}</option>)}
            </optgroup>
          </select>
        </label>}
        {sutra && maxOccurrences > 1 && <label className="grid min-w-0 gap-1.5 text-sm font-medium">
          Occurrence
          <select aria-label="Occurrence" required className="w-full min-w-0 rounded-md border bg-background px-2 py-2 text-base"
            value={occurrence ?? ""} onChange={event => {
              const value = event.target.value;
              setDeletion(prepareTableDeletion?.(sutra.key, value === "all" ? "all" : Number(value)));
            }}>
            <option value="" disabled>Choose which match to delete…</option>
            {Array.from({ length: maxOccurrences }, (_, index) => <option key={index} value={index + 1}>
              {["First match", "Second match", "Third match"][index] ?? "Match " + (index + 1)} in each cell
            </option>)}
            <option value="all">All matching rows in each cell</option>
          </select>
          <span className="text-xs font-normal text-muted-foreground">
            {needsChoice ? "Some cells have more than one matching row. Matches are counted from the top of each cell."
              : occurrence === 1 ? "This includes cells with only one matching row."
              : occurrence === "all" ? "Every matching row will be removed."
              : "Cells with fewer than " + occurrence + " matching rows are skipped."}
          </span>
        </label>}
        {sutra ? <p className="break-words text-sm">Each deletion removes the entire row containing <strong className="text-base">{sutra.label}</strong>
          {" "}in a sūtra field. <strong>This includes all other sūtras and text on that row.</strong></p>
          : <p className="text-sm">Each visible cell uses its own row numbers, including repeats. Missing numbers are skipped.
            The table layout, separate notes and saved templates stay in place.</p>}
        <p className="text-sm text-muted-foreground">Undo restores all affected cells together.</p>
        <div className="flex flex-wrap justify-end gap-2">
          <DialogClose asChild><Button type="button" variant="outline">Cancel</Button></DialogClose>
          <Button type="button" variant="destructive" disabled={needsChoice} onClick={() => {
            setDeletion(undefined);
            deletion.confirm();
          }}>Delete across table</Button>
        </div>
      </DialogContent>
    </Dialog>;
  }

  return createPortal(
    <div ref={bar} id={id} role="group" aria-label="Template row actions" data-template-row-actions
      data-inline-template-popup data-export-ignore
      className="nodrag nopan fixed z-[120] flex max-w-[calc(100vw-16px)] flex-wrap items-center gap-1 rounded-xl border bg-popover p-1 font-sans text-xs font-medium text-popover-foreground shadow-xl select-none [&_button]:inline-flex [&_button]:items-center [&_button]:gap-1 [&_button]:rounded-lg [&_button]:px-2 [&_button]:py-2"
      onPointerDown={event => event.preventDefault()}>
      <span role="status" className="px-2 tabular-nums">{count} {count === 1 ? "row" : "rows"} selected</span>
      <button type="button" className="hover:bg-accent" title="Duplicate using the template’s row repeat settings"
        onClick={() => onAction("duplicate")}><CopyPlus size={15} />Duplicate</button>
      <div className="flex items-center rounded-lg bg-muted/60">
        <button type="button" className="enabled:hover:bg-accent disabled:opacity-40" disabled={!moves.earlier}
          title="Move earlier in this section (Alt+↑)" aria-keyshortcuts="Alt+ArrowUp"
          onClick={() => onAction("earlier")}><ArrowUp size={15} />Move earlier</button>
        <button type="button" className="enabled:hover:bg-accent disabled:opacity-40" disabled={!moves.later}
          title="Move later in this section (Alt+↓)" aria-keyshortcuts="Alt+ArrowDown"
          onClick={() => onAction("later")}><ArrowDown size={15} />Move later</button>
      </div>
      <button type="button" className="hover:bg-accent" aria-keyshortcuts="Control+C Meta+C" title="Copy filled rows (Ctrl+C)"
        onClick={() => onAction("copyRows")}><Rows3 size={15} />Copy rows</button>
      <button type="button" className="hover:bg-accent" title="Copy only the text and links"
        onClick={() => onAction("copy")}><Copy size={15} />Copy text</button>
      <button type="button" className="text-destructive hover:bg-destructive/10" aria-keyshortcuts="Delete"
        title={prepareTableDeletion ? "Delete selected rows in this cell only" : "Delete selected rows"}
        onClick={() => onAction("delete")}><Trash2 size={15} />Delete</button>
      {prepareTableDeletion && <button type="button" aria-haspopup="dialog"
        className="text-destructive hover:bg-destructive/10" title="Match template rows across visible cells by row number or sūtra"
        onClick={() => setDeletion(prepareTableDeletion())}><Table2 size={15} />Delete across table…</button>}
      <button type="button" className="hover:bg-accent" aria-keyshortcuts="Escape" onClick={() => onAction("cancel")}>Cancel</button>
      {copiedCount > 0 && <div className="flex basis-full flex-wrap items-center gap-1 border-t pt-1">
        <span role="status" className="mr-auto px-2 text-muted-foreground">{copiedCount} {copiedCount === 1 ? "row" : "rows"} copied</span>
        <button type="button" className="hover:bg-accent" onClick={() => onAction("before")}>
          <ArrowUp size={15} />Paste above
        </button>
        <button type="button" className="bg-primary/10 text-primary hover:bg-primary/20" aria-keyshortcuts="Control+V Meta+V"
          title="Insert below the selection (Ctrl+V)" onClick={() => onAction("after")}>
          <ArrowDown size={15} />Paste below
        </button>
      </div>}
    </div>, document.body,
  );
}
