import type { Node } from "@xyflow/react";

const sutraUrl = /^https?:\/\/ashtadhyayi\.com\/sutraani\/[1-8]\/[1-4]\/\d+(?:\/|$)/;
const sutraNumber = /[1-8१-८]\.[1-4१-४]\.[0-9०-९]{1,3}(?![0-9०-९])/;
const htmlKeys = new Set(["richText", "labelRichText", "labelHeaderRichText", "html", "baseline"]);
const fontSize = (value: unknown, inherited: number): number => {
  if (typeof value === "number") return Number.isFinite(value) && value > 0 ? value : inherited;
  if (typeof value !== "string") return inherited;
  const match = value.trim().match(/^(\d+(?:\.\d+)?)(px|pt|em|%)?$/);
  if (!match || Number(match[1]) <= 0) return inherited;
  return Number(match[1]) * (match[2] === "%" ? inherited / 100 : match[2] === "em" ? inherited : match[2] === "pt" ? 4 / 3 : 1);
};

function effectiveSize(element: Element, root: HTMLElement, base: number): number {
  const ancestors: HTMLElement[] = [];
  let current: Element | null = element;
  while (current && current !== root) { ancestors.unshift(current as HTMLElement); current = current.parentElement; }
  return ancestors.reduce((size, item) => fontSize(item.style?.fontSize, size), base);
}

function previousContent(node: globalThis.Node | null): globalThis.Node | null {
  let previous = node?.previousSibling ?? null;
  while (previous?.nodeType === 3 && !previous.textContent?.trim()) previous = previous.previousSibling;
  return previous;
}

/** Only the exact old lookup shape is inferred; ordinary smaller notes are left alone. */
function legacyMeaning(span: HTMLElement): boolean {
  if (!span.style.fontSize || span.closest("a")) return false;
  const separator = previousContent(span);
  const below = separator?.nodeType === 1 && (separator as Element).tagName === "BR";
  const beside = separator?.nodeType === 3 && separator.textContent?.trim() === "—";
  if (!below && !beside) return false;
  const previous = previousContent(separator);
  const anchor = previous?.nodeType === 1
    ? (previous as Element).matches("a") ? previous as Element : (previous as Element).querySelector("a:last-child")
    : null;
  if (!anchor || !sutraUrl.test(anchor.getAttribute("href") ?? "")) return false;
  // Card inserts used percentages; older editor inserts used px plus a final break.
  const percentage = /^(?:[5-9]\d|100)(?:\.\d+)?%$/.test(span.style.fontSize);
  const next = span.nextElementSibling;
  return percentage || (!!next && next.tagName === "BR");
}

function precedingSutra(target: HTMLElement, root: HTMLElement): Element | null {
  const all: globalThis.Node[] = [];
  const collect = (node: globalThis.Node) => {
    all.push(node);
    for (const child of Array.from(node.childNodes)) collect(child);
  };
  collect(root);
  const targetIndex = all.indexOf(target);
  const block = target.closest("p, li, h1, h2, h3, h4, h5, h6") ?? root;
  for (let index = targetIndex - 1; index >= 0; index--) {
    const node = all[index];
    if (node === block) break;
    if (node.nodeType !== 3 || !node.parentElement || !node.textContent?.trim()) continue;
    const element = node.parentElement;
    if (!block.contains(element) || element.closest('[data-sutra-meaning="true"]')) continue;
    const anchor = element.closest("a");
    if ((anchor && sutraUrl.test(anchor.getAttribute("href") ?? "")) || sutraNumber.test(node.textContent)) return element;
  }
  return null;
}

/** Normalize detached authored HTML; no mounted editor or canvas measurement is required. */
export function normalizeSutraMeaningHtml(html: string, scale = 80, baseFontSize = 16) {
  if (typeof DOMParser === "undefined") return { html, meaningCount: 0, changedCount: 0 };
  const ratio = Number.isFinite(scale) ? Math.max(50, Math.min(100, scale)) : 80;
  const body = new DOMParser().parseFromString(`<html><body>${html}</body></html>`, "text/html").body;
  const targets = Array.from(body.querySelectorAll<HTMLElement>('span[data-sutra-meaning="true"], span[style]'))
    .filter(span => span.getAttribute("data-sutra-meaning") === "true" || legacyMeaning(span))
    .filter(span => !span.parentElement?.closest('[data-sutra-meaning="true"]'));
  let meaningCount = 0, changedCount = 0;
  for (const target of targets) {
    const sutra = precedingSutra(target, body);
    if (!sutra) continue;
    // Detached HTML cannot safely resolve root-relative, viewport or calculated sizes.
    let fontContext: Element | null = sutra;
    let supported = true;
    while (fontContext && fontContext !== body) {
      const value = (fontContext as HTMLElement).style?.fontSize;
      if (value && value !== "inherit" && !/^\d+(?:\.\d+)?(?:px|pt|em|%)?$/.test(value)) supported = false;
      fontContext = fontContext.parentElement;
    }
    if (!supported) continue;
    meaningCount++;
    const original = target.outerHTML;
    const base = fontSize(baseFontSize, 16);
    const size = effectiveSize(sutra, body, base) * ratio / 100;
    let common: Element = target.parentElement ?? body;
    while (!common.contains(sutra) && common.parentElement) common = common.parentElement;
    let source: Element | null = sutra;
    let explicitPixels = false;
    while (source && source !== common) {
      if (/^\d+(?:\.\d+)?(?:px|pt)$/.test((source as HTMLElement).style?.fontSize ?? "")) explicitPixels = true;
      source = source.parentElement;
    }
    const round = (value: number) => Math.round(value * 10000) / 10000;
    target.style.fontSize = explicitPixels ? `${round(size)}px`
      : `${round(size / effectiveSize(target.parentElement ?? body, body, base) * 100)}%`;
    target.setAttribute("data-sutra-meaning", "true");
    target.setAttribute("data-sutra-meaning-scale", String(ratio));
    // A nested explicit size must not override the meaning's new size.
    for (const child of Array.from(target.querySelectorAll<HTMLElement>("[style]"))) {
      if (child.style.fontSize) child.style.removeProperty("font-size");
    }
    if (target.outerHTML !== original) changedCount++;
  }
  return { html: changedCount ? body.innerHTML : html, meaningCount, changedCount };
}

/** One immutable board update, including stored template values and their edited HTML caches. */
export function normalizeBoardSutraMeanings(
  nodes: Node[], scale = 80, lockedLayerIds: ReadonlySet<string> = new Set(), defaultFontSize = 16,
) {
  const changedNodeIds: string[] = [];
  let meaningCount = 0, changedCount = 0, skippedLockedNodes = 0;
  const mapHtml = (html: string, base: number) => {
    const result = normalizeSutraMeaningHtml(html, scale, base);
    meaningCount += result.meaningCount; changedCount += result.changedCount;
    return result.html;
  };
  const walk = (value: unknown, key: string, inherited: number): unknown => {
    if (typeof value === "string") return htmlKeys.has(key) ? mapHtml(value, inherited) : value;
    if (Array.isArray(value)) {
      const next = value.map(item => walk(item, "", inherited));
      return next.some((item, index) => item !== value[index]) ? next : value;
    }
    if (!value || typeof value !== "object") return value;
    const record = value as Record<string, unknown>;
    const style = record.style && typeof record.style === "object" ? record.style as Record<string, unknown> : {};
    const base = fontSize(record.fontSize, fontSize(style.fontSize, inherited));
    let changed = false;
    const next = Object.fromEntries(Object.entries(record).map(([name, child]) => {
      let updated: unknown;
      if (name === "richCells" && child && typeof child === "object") {
        const mapped = Object.fromEntries(Object.entries(child).map(([id, html]) => [id, typeof html === "string" ? mapHtml(html, base) : html]));
        updated = Object.entries(mapped).some(([id, html]) => html !== (child as Record<string, unknown>)[id]) ? mapped : child;
      } else updated = walk(child, name, base);
      if (updated !== child) changed = true;
      return [name, updated];
    }));
    return changed ? next : value;
  };
  const nextNodes = nodes.map(node => {
    if (node.data.locked || lockedLayerIds.has(String(node.data.layerId ?? ""))) { skippedLockedNodes++; return node; }
    const data = walk(node.data, "", defaultFontSize) as typeof node.data;
    if (data === node.data) return node;
    changedNodeIds.push(node.id);
    return { ...node, data };
  });
  return { nodes: changedNodeIds.length ? nextNodes : nodes, changedNodeIds, meaningCount, changedCount, skippedLockedNodes };
}
