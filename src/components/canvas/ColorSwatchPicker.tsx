"use client";

import { GeneralColorGrid } from "./GeneralColorGrid";
import { useId, useMemo, useState } from "react";
import { Check, ChevronDown, X } from "lucide-react";

import { AppColorPicker } from "@/components/canvas/AppColorPicker";
import { CollapsibleColorSection } from "@/components/canvas/CollapsibleColorSection";
import {
  arrangeColorPalette,
  colorSwatchHex,
  colorSwatchMatches,
  colorsUsedOnBoard,
  forgetCustomColor,
  GENERAL_COLOR_PALETTE,
  METALLIC_COLORS,
  hexToRgb,
  isMetallicColor,
} from "@/lib/canvas/custom-colors";
import {
  surfaceEffectPresetPatch,
  surfaceEffectStyle,
} from "@/lib/canvas/surface-effects";
import { cn } from "@/lib/utils";
import { useCanvasStore } from "@/store/canvas-store";
import { useUIStore } from "@/store/ui-store";



interface ColorSwatchPickerProps {
  value?: string;
  onChange: (color: string) => void;
  /** Clears the color using caller-specific semantics. Defaults to onChange(""). */
  onClear?: () => void;
  /** Called for a color chosen through the vivid or exact custom-color panel. */
  onCustomColor?: (color: string) => void;
  /** Additional colors relevant to this control. */
  extra?: string[];
  size?: "sm" | "md";
  /** Initial state for the General and Saved palette sections. */
  defaultSectionsOpen?: boolean;
  /** Prevents implying that Clear is selected when a multi-selection has mixed colors. */
  mixed?: boolean;
  /** An unset override uses automatic colors rather than a cleared border. */
  automatic?: boolean;
  /** Apply before pointer focus can clear an active rich-text selection. */
  selectionSafe?: boolean;
}

function DirectColorOption({
  color,
  value,
  mixed,
  compact,
  selectionSafe,
  onSelect,
  onRemove,
}: {
  color: string;
  value?: string;
  mixed: boolean;
  compact: boolean;
  selectionSafe: boolean;
  onSelect: () => void;
  onRemove?: () => void;
}) {
  const selected = colorSwatchMatches(value, color, mixed);
  const rgb = hexToRgb(color);
  const darkForeground = !!rgb
    && (rgb.r * 0.299 + rgb.g * 0.587 + rgb.b * 0.114) > 175;
  const metallicStyle = isMetallicColor(color)
    ? surfaceEffectStyle({
        ...surfaceEffectPresetPatch("metallic"),
        surfaceEffectDepth: 2,
      })
    : {};
  return (
    <span
      className={cn(
        "group color-swatch relative inline-flex",
        compact ? "h-5 w-5" : "h-6 w-6",
      )}
    >
      <button
        type="button"
        aria-label={selected ? `Selected color ${color}` : `Select color ${color}`}
        aria-pressed={selected}
        onPointerDown={(event) => {
          if (!selectionSafe || !event.isPrimary || event.button !== 0) return;
          event.preventDefault();
          onSelect();
        }}
        onClick={(event) => {
          if (!selectionSafe || event.detail === 0) onSelect();
        }}
        className={cn(
          "peer relative h-full w-full rounded-md border transition-transform hover:z-20 hover:scale-110",
          selected
            ? "z-10 border-white/90 ring-[3px] ring-primary ring-offset-1 ring-offset-background shadow-lg"
            : "border-border/50"
        )}
        style={{ backgroundColor: color, ...metallicStyle }}
      >
        {selected && (
          <Check
            aria-hidden="true"
            className={cn(
              "absolute inset-0 m-auto h-3 w-3",
              darkForeground ? "text-slate-900" : "text-white"
            )}
            strokeWidth={3}
          />
        )}
      </button>
      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute bottom-full left-1/2 z-30 mb-1 -translate-x-1/2",
          "whitespace-nowrap rounded border border-border bg-popover px-1.5 py-0.5",
          "font-mono text-[9px] uppercase text-popover-foreground shadow-md",
          "opacity-0 transition-opacity peer-hover:opacity-100 peer-focus-visible:opacity-100"
        )}
      >
        {color}
      </span>
      {onRemove && (
        <button
          type="button"
          title={`Remove ${color} from the saved palette`}
          aria-label={`Remove ${color} from the saved palette`}
          onPointerDown={(event) => {
            event.stopPropagation();
            if (!event.isPrimary || event.button !== 0) return;
            event.preventDefault();
            onRemove();
          }}
          onClick={(event) => {
            event.stopPropagation();
            if (event.detail === 0) onRemove();
          }}
          className={cn(
            "absolute -right-1 -top-1 z-40 flex h-3.5 w-3.5 items-center justify-center rounded-full",
            "border border-background bg-destructive text-destructive-foreground shadow-sm",
            "opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100"
          )}
        >
          <X className="h-2.5 w-2.5" strokeWidth={3} />
        </button>
      )}
    </span>
  );
}

function PaletteSection({
  label,
  hint,
  colors,
  value,
  mixed,
  compact,
  defaultOpen,
  selectionSafe,
  onChange,
  onRemove,
}: {
  label: string;
  hint: string;
  colors: string[];
  value?: string;
  mixed: boolean;
  compact: boolean;
  defaultOpen: boolean;
  selectionSafe: boolean;
  onChange: (color: string) => void;
  onRemove?: (color: string) => void;
}) {
  if (!colors.length) return null;
  return (
    <CollapsibleColorSection
      label={label}
      hint={hint}
      defaultOpen={defaultOpen}
      preserveCurrentFocus={selectionSafe}
    >
      <div className="grid grid-cols-8 gap-2">
        {colors.map((color) => (
          <DirectColorOption
            key={color}
            color={color}
            value={value}
            mixed={mixed}
            compact={compact}
            selectionSafe={selectionSafe}
            onSelect={() => onChange(color)}
            onRemove={onRemove ? () => onRemove(color) : undefined}
          />
        ))}
      </div>
    </CollapsibleColorSection>
  );
}

const quickColors = ["#ffffff", "#bfc4cf", "#252731", "#f87171", "#fbbf24", "#4ade80", "#22d3ee", "#6385ff", "#a78bfa", "#f9a8d4"];

/** Leave board-wide palette collection and the full grid unmounted until requested. */
export function InspectorColors({ label, ...props }: ColorSwatchPickerProps & { label: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const color = colorSwatchHex(props.value);
  return <div className="space-y-1.5">
    <div className="flex items-center justify-between gap-2 text-xs">
      <button type="button" aria-expanded={open} aria-controls={id} aria-label={`Choose ${label.toLowerCase()}`}
        onMouseDown={event => event.preventDefault()} onClick={() => setOpen(!open)}
        className="flex min-h-7 grow items-center gap-2 rounded-md text-left hover:bg-foreground/5">
        <span className="size-5 shrink-0 rounded-md border border-foreground/15" style={{ backgroundColor: color ?? "transparent" }} />
        <span className="font-medium">{label}</span>
        <span className="ml-auto text-foreground/70">{open ? "Less" : "More colors"}</span>
        <ChevronDown size={14} className={cn(open && "rotate-180")} />
      </button>
      {!open && <button type="button" title="Clear color" aria-label={`Clear ${label.toLowerCase()}`}
        className="rounded-md px-1.5 py-1 text-foreground/70 hover:bg-foreground/5 hover:text-foreground"
        onMouseDown={event => event.preventDefault()} onClick={props.onClear ?? (() => props.onChange(""))}>Clear</button>}
    </div>
    <div id={id} hidden={!open}>{open && <ColorSwatchPicker {...props} />}</div>
    {!open && <div className="flex justify-between gap-1 [&>span]:min-w-0 [&>span]:flex-1" role="group" aria-label={label}>
      {quickColors.map(value => <DirectColorOption key={value} color={value} value={props.value} mixed={!!props.mixed}
        compact={false} selectionSafe={!!props.selectionSafe} onSelect={() => props.onChange(value)} />)}
    </div>}
  </div>;
}

export function ColorSwatchPicker({
  value,
  onChange,
  onClear,
  onCustomColor,
  extra = [],
  size = "md",
  defaultSectionsOpen = true,
  mixed = false,
  automatic = false,
  selectionSafe = false,
}: ColorSwatchPickerProps) {
  const savedColors = useUIStore((state) => state.appSettings.customColors);
  const updateAppSettings = useUIStore((state) => state.updateAppSettings);
  const nodes = useCanvasStore((state) => state.nodes);
  const edges = useCanvasStore((state) => state.edges);
  const normalizedValue = colorSwatchHex(value);
  const hueSortedSavedColors = useMemo(
    () => arrangeColorPalette(savedColors),
    [savedColors]
  );
  const usedBoardColors = colorsUsedOnBoard(nodes, edges);
  const hueSortedUsedColors = useMemo(() => {
    return arrangeColorPalette([
      ...usedBoardColors,
      ...extra,
      ...(normalizedValue ? [normalizedValue] : []),
    ]);
  }, [extra, normalizedValue, usedBoardColors]);
  const compact = size === "sm";
  const isCleared = !mixed && !automatic && (!value || value.trim().toLowerCase() === "transparent");

  const applyCustomColor = (color: string) => {
    onCustomColor?.(color);
    onChange(color);
  };
  const clearColor = () => (onClear ?? (() => onChange("")))();
  const removeSavedColor = (color: string) => {
    updateAppSettings({
      customColors: forgetCustomColor(savedColors, color),
    });
  };

  return (
    <div data-app-color-picker="true" className="space-y-2" aria-label="Colors">
      {mixed ? <p className="text-[10px] text-muted-foreground">Mixed colors</p>
        : automatic ? <p className="text-[10px] text-muted-foreground">Automatic colors</p>
        : normalizedValue && (
        <div className="flex items-center gap-2 text-[10px]" aria-label={`Current color ${normalizedValue}`}>
          <span className="h-4 w-4 rounded border border-black/15" style={{ backgroundColor: normalizedValue }} />
          <span>Current color</span>
          <span className="ml-auto font-mono uppercase">{normalizedValue}</span>
        </div>
      )}
      <CollapsibleColorSection label="General colors"
        hint={`${GENERAL_COLOR_PALETTE.length} solid colours`}
        defaultOpen={defaultSectionsOpen} preserveCurrentFocus={selectionSafe}>
        <GeneralColorGrid renderSwatch={color => <DirectColorOption color={color}
          value={value} mixed={mixed} compact={compact} selectionSafe={selectionSafe}
          onSelect={() => onChange(color)} />} />
      </CollapsibleColorSection>

      <PaletteSection
        label="Saved palette"
        hint="Hue order"
        onRemove={removeSavedColor}
        colors={hueSortedSavedColors}
        value={value}
        mixed={mixed}
        compact={compact}
        defaultOpen={defaultSectionsOpen}
        selectionSafe={selectionSafe}
        onChange={onChange}
      />

      <PaletteSection label="Metal colors" hint="Gold, silver, copper & more" colors={[...METALLIC_COLORS]} value={value} mixed={mixed} compact={compact} defaultOpen={false} selectionSafe={selectionSafe} onChange={onChange} />

      <PaletteSection
        label="Used colors"
        hint={`${hueSortedUsedColors.length} on this board`}
        colors={hueSortedUsedColors}
        value={value}
        mixed={mixed}
        compact={compact}
        defaultOpen={false}
        selectionSafe={selectionSafe}
        onChange={onChange}
      />

      <div className="grid grid-cols-2 gap-1">
        <button
          type="button"
          title="Clear color"
          aria-label="Clear color"
          aria-pressed={isCleared}
          onPointerDown={(event) => {
            if (!selectionSafe || !event.isPrimary || event.button !== 0) return;
            event.preventDefault();
            clearColor();
          }}
          onClick={(event) => {
            if (!selectionSafe || event.detail === 0) clearColor();
          }}
          className={cn(
            "flex items-center justify-center gap-1.5 rounded-md border px-2 text-[9px] font-medium",
            compact ? "h-6" : "h-7",
            isCleared
              ? "border-primary bg-primary/10 text-primary"
              : "border-border/60 text-muted-foreground hover:bg-muted hover:text-foreground"
          )}
        >
          <X className="h-3 w-3" />
          Clear
        </button>

        <AppColorPicker
          value={normalizedValue ?? value}
          extraColors={hueSortedUsedColors}
          onChange={applyCustomColor}
          preserveCurrentFocus={selectionSafe}
        >
          <button
            type="button"
            title="Create or save another color"
            aria-label="Create or save another color"
            onPointerDown={(event) => {
              if (selectionSafe) event.preventDefault();
            }}
            className={cn(
              "flex items-center justify-center gap-1.5 rounded-md border border-border/60 px-2",
              "text-[9px] font-medium text-foreground transition-colors hover:border-primary/50 hover:bg-muted",
              compact ? "h-6" : "h-7"
            )}
          >
            <span
              className="flex h-3.5 w-3.5 items-center justify-center rounded-sm bg-gradient-to-br from-red-500 via-green-500 to-blue-600 text-[9px] font-bold text-white"
              aria-hidden="true"
            >
              +
            </span>
            More colors
          </button>
        </AppColorPicker>
      </div>
    </div>
  );
}
