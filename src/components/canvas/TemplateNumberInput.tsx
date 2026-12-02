"use client";

import type { ComponentProps } from "react";
import { Input } from "@/components/ui/input";

type Props = Omit<ComponentProps<typeof Input>, "value" | "defaultValue" | "onChange" | "onBlur" | "onKeyDown" | "min" | "max"> & {
  value: number | undefined;
  min: number;
  max: number;
  optional?: boolean;
  onValueChange: (value: number | undefined) => void;
};

/** Keep unfinished keyboard input (empty, 1., etc.) until Enter or blur. */
export function TemplateNumberInput({ value, min, max, optional, onValueChange, ...props }: Props) {
  return <Input {...props} key={value ?? "default"} type="number" step="any" min={min} max={max} defaultValue={value ?? ""}
    onBlur={event => {
      const input = event.currentTarget;
      if (!input.value.trim() && optional && !input.validity.badInput) {
        if (value !== undefined) onValueChange(undefined);
        return;
      }
      const next = input.valueAsNumber;
      if (!Number.isFinite(next)) { input.value = value === undefined ? "" : String(value); return; }
      const bounded = Math.min(max, Math.max(min, next));
      input.value = String(bounded);
      if (bounded !== value) onValueChange(bounded);
    }}
    onKeyDown={event => {
      if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); }
      if (event.key === "Escape") {
        event.preventDefault(); event.stopPropagation();
        event.currentTarget.value = value === undefined ? "" : String(value);
        event.currentTarget.blur();
      }
    }} />;
}
