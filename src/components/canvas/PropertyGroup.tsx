"use client";

import { useId, useState, type ReactNode } from "react";
import { ChevronDown, SlidersHorizontal, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

// Remember intentional disclosure changes across selections, without writing
// to the board or rerendering the rest of the inspector.
const preferences = new Map<string, boolean>();

export function PropertyGroup({
  label, description, icon: Icon = SlidersHorizontal, defaultOpen = false,
  children, rememberKey, className, bodyClassName, keepMounted = false,
}: {
  label: string;
  description?: string;
  icon?: LucideIcon;
  defaultOpen?: boolean;
  children: ReactNode;
  rememberKey?: string;
  className?: string;
  bodyClassName?: string;
  keepMounted?: boolean;
}) {
  const id = useId();
  const [open, setOpen] = useState(() => (rememberKey ? preferences.get(rememberKey) : undefined) ?? defaultOpen);
  return (
    <section className={cn("property-group min-w-0 border-b border-foreground/10", className)}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        aria-label={label}
        aria-describedby={!open && description ? id + "-hint" : undefined}
        onMouseDown={event => event.preventDefault()}
        onClick={() => {
          if (rememberKey) preferences.set(rememberKey, !open);
          setOpen(!open);
        }}
        className="property-heading flex w-full items-start gap-2.5 px-3 py-2.5 text-left text-foreground transition-colors hover:bg-foreground/5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
      >
        <Icon size={16} aria-hidden className="mt-0.5 shrink-0 text-primary" />
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] font-semibold leading-5">{label}</span>
          {!open && description && <span id={id + "-hint"} className="mt-0.5 block text-xs font-normal leading-4 text-foreground/65">{description}</span>}
        </span>
        <ChevronDown size={15} aria-hidden className={cn("mt-0.5 shrink-0 text-foreground/65 motion-safe:transition-transform", open && "rotate-180")} />
      </button>
      <div id={id} hidden={!open} className={cn("property-group-body space-y-3 px-3 pb-3", bodyClassName)}>
        {(open || keepMounted) && children}
      </div>
    </section>
  );
}
