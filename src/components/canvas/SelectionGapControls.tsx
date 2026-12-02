"use client";

import { useRef } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export function SelectionGapControls({ horizontal, vertical, onApply }: {
  horizontal?: number;
  vertical?: number;
  onApply: (axis: "x" | "y", gap: number) => void;
}) {
  return <div>
    <p className="mb-1.5 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Gap between objects</p>
    <div className="grid grid-cols-2 gap-2">
      <GapField axis="x" value={horizontal} onApply={onApply} />
      <GapField axis="y" value={vertical} onApply={onApply} />
    </div>
    <p className="mt-1.5 text-[9px] leading-snug text-muted-foreground">
      One-time spacing for selected objects only. Apply or Enter sets that axis; Tab only moves focus. Adding or moving objects does not reapply it.
    </p>
  </div>;
}

function GapField({ axis, value, onApply }: {
  axis: "x" | "y";
  value?: number;
  onApply: (axis: "x" | "y", gap: number) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const name = axis === "x" ? "Horizontal" : "Vertical";
  const apply = () => {
    const input = inputRef.current;
    if (!input || !Number.isFinite(input.valueAsNumber) || !input.reportValidity()) return;
    onApply(axis, input.valueAsNumber);
  };
  return <div className="space-y-1">
    <label className="space-y-1 text-[10px] text-muted-foreground">
      <span>{name} gap (px)</span>
      <Input ref={inputRef} key={value ?? "mixed"} type="number" inputMode="decimal"
        aria-label={`${name} gap between objects`} min={0} step="any" required
        defaultValue={value ?? ""} placeholder="Mixed" className="h-7 px-2 text-[10px]"
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === "Enter") { event.preventDefault(); apply(); }
          if (event.key === "Escape") { event.preventDefault(); event.currentTarget.value = value === undefined ? "" : String(value); }
        }} />
    </label>
    <Button type="button" variant="outline" size="sm" className="h-7 w-full px-1 text-[10px]"
      onClick={apply}>Apply {name.toLowerCase()} gap</Button>
  </div>;
}
