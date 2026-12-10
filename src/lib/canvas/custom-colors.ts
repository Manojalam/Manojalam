import { renderedBorderColor } from "./node-border-color";

const HEX_COLOR_PATTERN = /^#[0-9a-f]{6}$/i;
const DEFAULT_COLOR_INPUT_VALUE = "#000000";
const EMBEDDED_COLOR_PATTERN = /#[0-9a-f]{6}\b|rgba?\([^)]*\)|hsla?\([^)]*\)/gi;
const MAX_COLOR_SOURCE_LENGTH = 50_000;

export const MAX_CUSTOM_COLORS = 18;

export const METALLIC_COLORS = [
  "#d4af37", "#c9b37e", "#b08d32", "#cd7f32", "#b87333",
  "#b76e79", "#e5e4e2", "#c0c0c0", "#71797e", "#2a3439",
] as const;

const METALLIC_COLOR_SET = new Set<string>(METALLIC_COLORS);

/** Hue families follow the wheel; each row runs from pale to vivid to dark. */
const HUE_FAMILIES = ["Red", "Orange", "Yellow", "Lime", "Green", "Emerald",
  "Cyan", "Azure", "Blue", "Violet", "Magenta", "Rose"] as const;
const SHADE_STEPS = [
  [10, 100], [25, 100], [45, 100], [65, 100], [85, 100],
  [100, 100], [100, 80], [100, 60], [100, 40], [100, 22],
] as const;

export const COLOR_SWATCH_GROUPS: readonly { name: string; colors: readonly string[] }[] = [
  { name: "Neutral", colors: ["#ffffff", "#f5f5f5", "#e5e5e5", "#d4d4d4", "#a3a3a3",
    "#808080", "#666666", "#404040", "#202020", "#000000"] },
  ...HUE_FAMILIES.map((name, index) => ({ name,
    colors: SHADE_STEPS.map(([s, v]) => hsvToHex({ h: index * 30, s, v })),
  })),
  { name: "Earth", colors: ["#fff8e7", "#f5e6ce", "#deb887", "#d2b48c", "#bc8f6f",
    "#a0522d", "#8b4513", "#704214", "#4b3621", "#2b1d14"] },
];

/** Shared solid-colour choices. Metals are offered only in their own section. */
export const GENERAL_COLOR_PALETTE: readonly string[] = COLOR_SWATCH_GROUPS.flatMap(group => [...group.colors]);

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export interface HsvColor {
  h: number;
  s: number;
  v: number;
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export function rgbToHex({ r, g, b }: RgbColor): string {
  return `#${[r, g, b]
    .map((channel) => Math.round(clamp(channel, 0, 255)).toString(16).padStart(2, "0"))
    .join("")}`;
}

export function hexToRgb(value: unknown): RgbColor | null {
  const normalized = normalizeHexColor(value);
  if (!normalized) return null;
  return {
    r: Number.parseInt(normalized.slice(1, 3), 16),
    g: Number.parseInt(normalized.slice(3, 5), 16),
    b: Number.parseInt(normalized.slice(5, 7), 16),
  };
}

export function rgbToHsv({ r, g, b }: RgbColor): HsvColor {
  const red = clamp(r, 0, 255) / 255;
  const green = clamp(g, 0, 255) / 255;
  const blue = clamp(b, 0, 255) / 255;
  const maximum = Math.max(red, green, blue);
  const minimum = Math.min(red, green, blue);
  const delta = maximum - minimum;
  let hue = 0;

  if (delta > 0) {
    if (maximum === red) hue = 60 * (((green - blue) / delta) % 6);
    else if (maximum === green) hue = 60 * ((blue - red) / delta + 2);
    else hue = 60 * ((red - green) / delta + 4);
  }

  return {
    h: hue < 0 ? hue + 360 : hue,
    s: maximum === 0 ? 0 : (delta / maximum) * 100,
    v: maximum * 100,
  };
}

export function hexToHsv(value: unknown): HsvColor | null {
  const rgb = hexToRgb(value);
  return rgb ? rgbToHsv(rgb) : null;
}

function isPaletteNeutral({ s, v }: HsvColor): boolean {
  return s < 12 || v < 18;
}

/**
 * Arrange a mixed palette into a predictable visual sequence:
 * light-to-dark neutrals, then colors around the hue wheel from red to pink.
 */
export function arrangeColorPalette(values: readonly string[]): string[] {
  const colors: Array<{
    color: string;
    hsv: HsvColor | null;
    index: number;
  }> = [];
  const seen = new Set<string>();

  values.forEach((value, index) => {
    const color = colorSwatchHex(value) ?? value.trim();
    const identity = color.toLowerCase();
    if (!color || seen.has(identity)) return;
    seen.add(identity);
    colors.push({ color, hsv: hexToHsv(color), index });
  });

  return colors
    .sort((left, right) => {
      if (!left.hsv || !right.hsv) {
        if (!left.hsv && !right.hsv) return left.index - right.index;
        return left.hsv ? -1 : 1;
      }

      const leftNeutral = isPaletteNeutral(left.hsv);
      const rightNeutral = isPaletteNeutral(right.hsv);
      if (leftNeutral !== rightNeutral) return leftNeutral ? -1 : 1;
      if (leftNeutral && rightNeutral) {
        return right.hsv.v - left.hsv.v || left.index - right.index;
      }

      // Rotate the hue wheel by 15° so reds straddling 0° remain together.
      const leftHue = (left.hsv.h + 15) % 360;
      const rightHue = (right.hsv.h + 15) % 360;
      return leftHue - rightHue
        || right.hsv.v - left.hsv.v
        || right.hsv.s - left.hsv.s
        || left.index - right.index;
    })
    .map(({ color }) => color);
}

export function hsvToHex({ h, s, v }: HsvColor): string {
  const hue = ((h % 360) + 360) % 360;
  const saturation = clamp(s, 0, 100) / 100;
  const brightness = clamp(v, 0, 100) / 100;
  const chroma = brightness * saturation;
  const segment = hue / 60;
  const second = chroma * (1 - Math.abs((segment % 2) - 1));
  const offset = brightness - chroma;
  let red = 0;
  let green = 0;
  let blue = 0;

  if (segment < 1) [red, green] = [chroma, second];
  else if (segment < 2) [red, green] = [second, chroma];
  else if (segment < 3) [green, blue] = [chroma, second];
  else if (segment < 4) [green, blue] = [second, chroma];
  else if (segment < 5) [red, blue] = [second, chroma];
  else [red, blue] = [chroma, second];

  return rgbToHex({
    r: (red + offset) * 255,
    g: (green + offset) * 255,
    b: (blue + offset) * 255,
  });
}

/** Accept a six-digit hex value with or without its leading hash. */
export function normalizeHexColor(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  const candidate = trimmed.startsWith("#") ? trimmed : `#${trimmed}`;
  return HEX_COLOR_PATTERN.test(candidate) ? candidate.toLowerCase() : null;
}

export function isMetallicColor(value: unknown): boolean {
  const normalized = normalizeHexColor(value);
  return normalized !== null && METALLIC_COLOR_SET.has(normalized);
}

function hslToRgbColor(hue: number, saturation: number, lightness: number): RgbColor {
  const h = ((hue % 360) + 360) % 360;
  const s = clamp(saturation, 0, 100) / 100;
  const l = clamp(lightness, 0, 100) / 100;
  const chroma = (1 - Math.abs(2 * l - 1)) * s;
  const segment = h / 60;
  const second = chroma * (1 - Math.abs((segment % 2) - 1));
  const offset = l - chroma / 2;
  const [red, green, blue] = segment < 1 ? [chroma, second, 0]
    : segment < 2 ? [second, chroma, 0]
      : segment < 3 ? [0, chroma, second]
        : segment < 4 ? [0, second, chroma]
          : segment < 5 ? [second, 0, chroma]
            : [chroma, 0, second];
  return {
    r: (red + offset) * 255,
    g: (green + offset) * 255,
    b: (blue + offset) * 255,
  };
}

/** Convert the CSS color forms used by generated layouts into a selectable opaque swatch. */
export function colorSwatchHex(value: unknown): string | null {
  const hex = normalizeHexColor(value);
  if (hex) return hex;
  if (typeof value !== "string") return null;
  const normalized = value.trim().toLowerCase();
  if (!normalized || normalized === "transparent") return null;

  const rgb = normalized.match(
    /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*(?:\d*\.?\d+))?\s*\)$/
  );
  if (rgb) {
    const channels = rgb.slice(1, 4).map(Number);
    return channels.every((channel) => channel >= 0 && channel <= 255)
      ? rgbToHex({ r: channels[0], g: channels[1], b: channels[2] })
      : null;
  }

  const hsl = normalized.match(
    /^hsla?\(\s*(-?[\d.]+)(?:deg)?\s*,\s*([\d.]+)%\s*,\s*([\d.]+)%(?:\s*,\s*(?:\d*\.?\d+))?\s*\)$/
  );
  if (!hsl) return null;
  const hue = Number(hsl[1]);
  const saturation = Number(hsl[2]);
  const lightness = Number(hsl[3]);
  if (![hue, saturation, lightness].every(Number.isFinite)) return null;
  return rgbToHex(hslToRgbColor(hue, saturation, lightness));
}

/** Find CSS colors embedded in rich text, gradients, and other style strings. */
export function extractColorSwatches(value: unknown): string[] {
  if (typeof value !== "string") return [];
  const direct = colorSwatchHex(value);
  if (direct) return [direct];
  if (!value || value.length > MAX_COLOR_SOURCE_LENGTH) return [];

  const colors: string[] = [];
  for (const match of value.matchAll(EMBEDDED_COLOR_PATTERN)) {
    const color = colorSwatchHex(match[0]);
    if (color && !colors.includes(color)) colors.push(color);
  }
  return colors;
}

// Editing one cell replaces the board's node array, but most rich text stays
// identical. Cache long strings by value, not their mutable containing objects.
// Short colors and IDs are cheaper to parse directly and should not evict HTML.
const colorSourceCache = new Map<string, string[]>();
const MAX_CACHED_COLOR_SOURCES = 1024;
const MAX_CACHED_COLOR_SOURCE_CHARACTERS = 2_000_000;
let cachedColorSourceCharacters = 0;

function cachedColorSwatches(value: string): string[] {
  if (value.length < 64 || value.length > MAX_COLOR_SOURCE_LENGTH) {
    return extractColorSwatches(value);
  }
  const cached = colorSourceCache.get(value);
  if (cached) {
    colorSourceCache.delete(value);
    colorSourceCache.set(value, cached);
    return cached;
  }
  const colors = extractColorSwatches(value);
  colorSourceCache.set(value, colors);
  cachedColorSourceCharacters += value.length;
  while (colorSourceCache.size > MAX_CACHED_COLOR_SOURCES
    || cachedColorSourceCharacters > MAX_CACHED_COLOR_SOURCE_CHARACTERS) {
    const oldest = colorSourceCache.keys().next().value;
    if (oldest === undefined) break;
    colorSourceCache.delete(oldest);
    cachedColorSourceCharacters -= oldest.length;
  }
  return colors;
}

function collectColorValues(
  value: unknown,
  colors: string[],
  visited: WeakSet<object>
) {
  if (typeof value === "string") {
    for (const color of cachedColorSwatches(value)) {
      if (!colors.includes(color)) colors.push(color);
    }
    return;
  }
  if (!value || typeof value !== "object" || visited.has(value)) return;
  visited.add(value);
  if (Array.isArray(value)) {
    value.forEach((entry) => collectColorValues(entry, colors, visited));
    return;
  }
  Object.values(value).forEach((entry) => collectColorValues(entry, colors, visited));
}

/**
 * Return every color actually present in the current board snapshot.
 * Results are cached by the immutable node/edge array references so every
 * visible picker can share the same traversal.
 */
const boardUsedColorCache = new WeakMap<
  readonly unknown[],
  WeakMap<readonly unknown[], string[]>
>();

export function colorsUsedOnBoard(
  nodes: readonly unknown[],
  edges: readonly unknown[]
): string[] {
  const cachedByEdges = boardUsedColorCache.get(nodes);
  const cached = cachedByEdges?.get(edges);
  if (cached) return cached;

  const colors: string[] = [];
  const visited = new WeakSet<object>();
  collectColorValues(nodes, colors, visited);
  collectColorValues(edges, colors, visited);
  for (const node of nodes) {
    if (!node || typeof node !== "object") continue;
    const entry = node as { type?: string; data?: Record<string, unknown> };
    if (entry.data) collectColorValues(renderedBorderColor(entry.type, entry.data), colors, visited);
  }
  const arranged = arrangeColorPalette(colors);
  const edgeCache = cachedByEdges ?? new WeakMap<readonly unknown[], string[]>();
  edgeCache.set(edges, arranged);
  if (!cachedByEdges) boardUsedColorCache.set(nodes, edgeCache);
  return arranged;
}

/** Compare picker values without letting CSS syntax differences hide the selection marker. */
export function colorSwatchMatches(value: unknown, swatch: unknown, mixed = false): boolean {
  if (mixed || typeof value !== "string" || typeof swatch !== "string") return false;
  const normalizedValue = colorSwatchHex(value);
  const normalizedSwatch = colorSwatchHex(swatch);
  if (normalizedValue && normalizedSwatch) return normalizedValue === normalizedSwatch;
  return value.trim().toLowerCase() === swatch.trim().toLowerCase();
}

/** Border picker state for the fields that a selection actually edits. */
export function selectionBorderColorState(
  nodes: readonly { type?: string; data: Record<string, unknown> }[],
  isRadialMultiSelection: boolean
): { value: string | undefined; mixed: boolean; automatic: boolean } {
  const colors = nodes.map((node) => {
    if (!isRadialMultiSelection) return renderedBorderColor(node.type, node.data);
    const color = node.data.radialBorderColor;
    return typeof color === "string" ? color : undefined;
  });
  const value = colors[0];
  const mixed = colors.some((color) =>
    color !== value && !colorSwatchMatches(color, value)
  );
  return {
    value,
    mixed,
    automatic: isRadialMultiSelection && colors.length > 0 && !mixed && value === undefined,
  };
}

/** Return a valid value for an HTML color input without letting the browser reset it to black. */
export function colorInputValue(value: unknown, fallback = DEFAULT_COLOR_INPUT_VALUE): string {
  return colorSwatchHex(value)
    ?? colorSwatchHex(fallback)
    ?? DEFAULT_COLOR_INPUT_VALUE;
}

/** Combine the recent-color lists used by older and newer palette contexts. */
export function mergeCustomColors(...values: unknown[]): string[] {
  return normalizeCustomColors(values.flatMap((value) => Array.isArray(value) ? value : []));
}

export function normalizeCustomColors(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const colors: string[] = [];
  for (const candidate of value) {
    if (typeof candidate !== "string" || !HEX_COLOR_PATTERN.test(candidate)) continue;
    const normalized = candidate.toLowerCase();
    if (!colors.includes(normalized)) colors.push(normalized);
  }
  return colors.slice(-MAX_CUSTOM_COLORS);
}

export function rememberCustomColor(value: unknown, color: string): string[] {
  const normalized = color.toLowerCase();
  if (!HEX_COLOR_PATTERN.test(normalized)) return normalizeCustomColors(value);
  return [
    ...normalizeCustomColors(value).filter((candidate) => candidate !== normalized),
    normalized,
  ].slice(-MAX_CUSTOM_COLORS);
}

export function forgetCustomColor(value: unknown, color: string): string[] {
  const normalized = normalizeHexColor(color);
  if (!normalized) return normalizeCustomColors(value);
  return normalizeCustomColors(value).filter((candidate) => candidate !== normalized);
}
