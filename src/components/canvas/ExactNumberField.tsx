"use client";

import { Input } from "@/components/ui/input";

/** Native draft input: do not rewrite unfinished decimals or clear selection while typing. */
export function ExactNumberField({ value, mixed = false, min, max, label, allowClear = true, onCommit }: {
  value?: number;
  mixed?: boolean;
  min: number;
  max?: number;
  label: string;
  allowClear?: boolean;
  onCommit: (value: number | undefined) => void;
}) {
  return <Input
    key={value ?? "mixed"}
    type="number"
    inputMode="decimal"
    aria-label={label}
    min={min}
    max={max}
    step="any"
    defaultValue={value ?? ""}
    placeholder={mixed ? "Mixed" : "Auto"}
    className="h-7 px-2 text-[10px]"
    onKeyDown={(event) => {
      event.stopPropagation();
      if (event.key === "Enter") {
        event.preventDefault();
        event.currentTarget.blur();
      }
      if (event.key === "Escape") {
        event.preventDefault();
        event.currentTarget.value = value === undefined ? "" : String(value);
        event.currentTarget.blur();
      }
    }}
    onBlur={(event) => {
      const input = event.currentTarget;
      if (!input.value && !input.validity.badInput && allowClear) {
        if (value !== undefined) onCommit(undefined);
        return;
      }
      const parsed = input.valueAsNumber;
      if (!Number.isFinite(parsed)) {
        input.value = value === undefined ? "" : String(value);
        return;
      }
      const next = Math.max(min, Math.min(max ?? Infinity, parsed));
      input.value = String(next);
      if (next !== value) onCommit(next);
    }}
  />;
}
