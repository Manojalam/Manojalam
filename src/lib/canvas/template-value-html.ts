import { sanitizePastedHtml, richTextToPlainText } from "./rich-text-paste";
import { TemplateRenderCache } from "./template-render-cache";
import { fieldSpacePrefix, needsFieldSpace } from "./template-field-spacing";

const sanitizedValues = new TemplateRenderCache(512, 500_000);

/** Values are inline content; retain safe formatting while converting paragraphs to line breaks. */
export function inlineValueHtml(html: string): string {
  // The same value is used for defaults, captured fields and the final card.
  // Exact input keys keep sanitization authoritative without reparsing each use.
  return sanitizedValues.render(html, typeof DOMParser === "undefined" ? null : DOMParser,
    () => ({ richText: sanitizeInlineValueHtml(html), text: "" })).richText;
}

function sanitizeInlineValueHtml(html: string): string {
  // Server-side rendering has no DOMParser. Preserve only inert typography declarations
  // through the conservative clipboard fallback, which otherwise removes every style.
  const styles: string[] = [];
  if (typeof DOMParser === "undefined") html = html.replace(/\sdata-template-safe-style=(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "").replace(/\sstyle=(?:"([^"]*)"|'([^']*)')/gi, (_match, double: string, single: string) => {
    const style = (double ?? single).split(";").filter(declaration => {
      const [property, value] = declaration.split(":").map(part => part.trim());
      return /^(color|background-color|font-family|font-size|font-style|font-weight|text-decoration|vertical-align|letter-spacing)$/.test(property)
        && !!value && /^[a-z0-9#.,()%\s'"_-]+$/i.test(value) && !/url|expression/i.test(value);
    }).join("; ");
    styles.push(style.replace(/"/g, "&quot;"));
    return ` data-template-safe-style="${styles.length - 1}"`;
  });
  const safe = sanitizePastedHtml(`<div data-pm-slice="0 0 []">${html}</div>`, true)
    .replace(/data-template-safe-style="(\d+)"/g, (_match, index: string) => `style="${styles[Number(index)] || ""}"`);
  return safe.replace(/<\/?div\b[^>]*>/gi, "").replace(/<\/p>\s*<p\b[^>]*>/gi, "<br>").replace(/<\/?p\b[^>]*>/gi, "");
}
export function templateValueText(html: string): string {
  return richTextToPlainText("x" + html + "x").slice(1, -1);
}

/** Older generated extra lines were the only paragraphs without a row key
 * or field identity. Reuse them instead of appending the same answer again.
 * Never attach an identity to an ambiguous or hand-rewritten paragraph. */
function identifyLegacyExtraRows(body: HTMLElement, before: HTMLElement, after: HTMLElement, keys: string[]) {
  const unmarked = (root: HTMLElement) => Array.from(root.querySelectorAll<HTMLElement>(
    'p:not([data-template-row]) > span:only-child:not([data-field-instance])'
  )).filter(span => span.parentElement?.childNodes.length === 1);
  const previous = unmarked(before);
  if (!previous.length) return;
  const authored = unmarked(body);
  const generated = new Map(Array.from(after.querySelectorAll<HTMLElement>('p > span[data-field-instance*="@extra:"]'),
    span => [span.dataset.fieldInstance!, span]));
  // Older blank lines were omitted. When every slot was present, preserve
  // all indices, including a slot that has just been cleared.
  const ids = previous.length === keys.length ? keys : keys.filter(key => generated.has(key));
  for (const [i, span] of previous.entries()) {
    const key = ids[i];
    if (!key) break;
    const text = templateValueText(span.innerHTML);
    const matches = authored.filter(item => templateValueText(item.innerHTML) === text);
    if (matches.length === 1) matches[0].dataset.fieldInstance = key;
    const next = generated.get(key);
    if (next && templateValueText(next.innerHTML) === text) span.replaceWith(next.cloneNode(true));
    else span.dataset.fieldInstance = key;
  }
}

/** Refresh changed template values without replacing surrounding hand-edited text. */
export function refreshEditedTemplate(html: string, baseline: string, generated: string, constantFieldIds: ReadonlySet<string> = new Set(), legacyExtras?: string[], reorderRows = false): string {
  if (baseline === generated || typeof DOMParser === "undefined") return html;
  const parse = (value: string) => new DOMParser().parseFromString(value, "text/html").body;
  const body = parse(html), before = parse(baseline), after = parse(generated);
  if (legacyExtras) identifyLegacyExtraRows(body, before, after, legacyExtras);
  const spans = (root: HTMLElement) => Array.from(root.querySelectorAll<HTMLElement>("[data-field-instance]")).filter(span => !span.parentElement?.closest("[data-field-instance]"));
  const index = (root: HTMLElement) => {
    const all = spans(root);
    const byKey = new Map<string, HTMLElement[]>();
    for (const span of all) {
      const key = span.dataset.fieldInstance!;
      const fragments = byKey.get(key);
      if (fragments) fragments.push(span); else byKey.set(key, [span]);
    }
    return { all, byKey };
  };
  const beforeFields = index(before), afterFields = index(after);
  let currentFields: ReturnType<typeof index> | undefined;
  // Most edits change just one field. Keep unchanged lookups linear in the
  // document size, and rebuild only after DOM mutations so newly inserted
  // fields and paragraphs are visible to subsequent insertions in this refresh.
  const bodyFields = () => currentFields ??= index(body);
  for (const paragraph of Array.from(after.querySelectorAll<HTMLElement>("p"))) {
    const key = spans(paragraph)[0]?.dataset.fieldInstance;
    if (!key) continue;
    const oldParagraph = beforeFields.byKey.get(key)?.[0]?.closest("p");
    const target = bodyFields().byKey.get(key)?.[0]?.closest("p");
    if (!oldParagraph || !target) continue;
    for (const attribute of ["data-template-row", "data-template-parent", "data-template-collapsible"]) {
      const value = paragraph.getAttribute(attribute);
      if (value !== null) target.setAttribute(attribute, value); else target.removeAttribute(attribute);
    }
    if (!target.hasAttribute("data-template-collapsed")) target.setAttribute("data-template-collapsed", paragraph.getAttribute("data-template-collapsed") || "false");
    for (const property of ["line-height", "text-align", "padding-left"]) {
      const current = target.style.getPropertyValue(property);
      if (!current || current === oldParagraph.style.getPropertyValue(property)) target.style.setProperty(property, paragraph.style.getPropertyValue(property));
    }
  }
  const keys = new Set([...beforeFields.all, ...afterFields.all, ...bodyFields().all.filter(span => constantFieldIds.has(span.dataset.fieldLabel || ""))].map(span => span.dataset.fieldInstance!));
  const newSpaces: HTMLElement[] = [];
  for (const key of keys) {
    const old = beforeFields.byKey.get(key) ?? [];
    const next = afterFields.byKey.get(key) ?? [];
    const targets = bodyFields().byKey.get(key) ?? [];
    // A refresh applies changed values, not repairs to the user's authored text.
    // Reasserting unchanged constants removes typed spaces and duplicates separators.
    if (old.map(span => span.outerHTML).join("") === next.map(span => span.outerHTML).join("")) continue;
    if (!old.length && next[0]?.dataset.fieldLabel?.startsWith(fieldSpacePrefix)) {
      newSpaces.push(next[0]);
      continue;
    }
    if (targets.length) {
      for (const span of next) targets[0].before(span.cloneNode(true));
      for (const target of targets) {
        const parent = target.closest("p"); target.remove();
        if (parent && !parent.textContent?.trim() && !parent.querySelector("[data-field-instance]")) parent.remove();
      }
      currentFields = undefined;
    } else if (next.length && !old.length) {
      // Insert a newly populated field alongside its row; new rows follow the closest preceding row.
      const paragraph = next[0].closest("p");
      const order = paragraph ? spans(paragraph) : [];
      const position = order.indexOf(next[0]);
      const existing = (span: HTMLElement) => bodyFields().byKey.get(span.dataset.fieldInstance!)?.[0];
      const following = order.slice(position + 1).find(span => existing(span));
      const precedingInRow = order.slice(0, position).reverse().find(span => existing(span));
      const sibling = following ?? precedingInRow;
      if (sibling) {
        let anchor = existing(sibling)!;
        // A link/bold wrapper belongs to that field, not to the new neighboring part.
        while (anchor.parentElement && anchor.parentElement.tagName !== "P" && anchor.parentElement !== body
          && spans(anchor.parentElement).every(span => span.dataset.fieldInstance === sibling.dataset.fieldInstance)) anchor = anchor.parentElement;
        for (const span of next) {
          const clone = span.cloneNode(true) as HTMLElement;
          if (following) anchor.before(clone);
          else { anchor.after(clone); anchor = clone; }
        }
        currentFields = undefined;
      } else if (paragraph) {
        const index = afterFields.all.indexOf(next[0]);
        const preceding = afterFields.all.slice(0, index).reverse().find(existing);
        const anchor = preceding && existing(preceding)?.closest("p");
        if (anchor) anchor.after(paragraph.cloneNode(true));
        else {
          // A section may have started with only an extra line. The first
          // template answer belongs before it, even after a captured edit.
          const following = afterFields.all.slice(index + 1).find(existing);
          const nextParagraph = following && existing(following)?.closest("p");
          if (nextParagraph) nextParagraph.before(paragraph.cloneNode(true));
          else body.append(paragraph.cloneNode(true));
        }
        currentFields = undefined;
      }
    }
  }
  // Wait until both neighbors have been refreshed. A legacy edit may already
  // separate them with a space, a line break or free text. Never double it.
  for (const space of newSpaces) {
    const neighbor = (element: Element | null) => bodyFields().byKey.get(element?.getAttribute("data-field-instance") ?? "");
    let left = neighbor(space.previousElementSibling)?.at(-1);
    let right = neighbor(space.nextElementSibling)?.[0];
    if (!left || !right || left.closest("p") !== right.closest("p")) continue;
    if (!needsFieldSpace(left.textContent ?? "", right.textContent ?? "")) continue;
    // Place the space outside any link or formatting wrapper on either side.
    while (!left.nextSibling && left.parentElement && !left.parentElement.contains(right)) left = left.parentElement;
    while (!right.previousSibling && right.parentElement && !right.parentElement.contains(left)) right = right.parentElement;
    if (left.nextSibling === right) right.before(space.cloneNode(true));
  }
  if (reorderRows) {
    // Reuse authored paragraphs (including formatting and punctuation). Only
    // swap slots occupied by template answers, leaving free text in place.
    const ranks = new Map<string, number>();
    for (const [rank, paragraph] of Array.from(after.querySelectorAll<HTMLElement>("p[data-template-row]")).entries()) {
      for (const field of spans(paragraph)) ranks.set(field.dataset.fieldInstance!, rank);
    }
    const paragraphs = Array.from(body.querySelectorAll("p")).flatMap(element => {
      const rank = spans(element).map(field => ranks.get(field.dataset.fieldInstance!)).find(value => value !== undefined);
      return rank === undefined ? [] : [{ element, rank }];
    });
    const sorted = [...paragraphs].sort((a, b) => a.rank - b.rank);
    const slots = paragraphs.map(({ element }, i) => {
      if (element === sorted[i].element) return;
      const slot = body.ownerDocument.createComment("");
      element.replaceWith(slot);
      return slot;
    });
    slots.forEach((slot, i) => slot?.replaceWith(sorted[i].element));
  }
  return body.innerHTML;
}

/** TipTap parses nested textStyle spans independently. Carry inherited defaults and identity into each run. */
export function decorateTemplateValue(content: string, attributes: Record<string, string>, style: string): string {
  // Plain values and formatting/link wrappers have no nested textStyle runs to
  // decorate. They are already escaped/sanitized by the template renderer.
  if (typeof DOMParser === "undefined" || !/<span\b/i.test(content)) return content;
  const body = new DOMParser().parseFromString(`<span style="${style}">${content}</span>`, "text/html").body;
  const root = body.firstElementChild as HTMLElement;
  for (const span of Array.from(root.querySelectorAll<HTMLElement>("span"))) {
    for (const [name, value] of Object.entries(attributes)) span.setAttribute(name, value);
    for (const property of ["color", "font-size", "font-family"]) {
      if (span.style.getPropertyValue(property)) continue;
      let parent = span.parentElement;
      while (parent && parent !== body) {
        const value = parent.style.getPropertyValue(property);
        if (value) { span.style.setProperty(property, value); break; }
        parent = parent.parentElement;
      }
    }
  }
  return root.innerHTML;
}

/** Only paragraph formatting can be overridden here; never carry arbitrary layout CSS from imported values. */
export function valueParagraphStyle(style: string): string {
  const rules: string[] = [];
  for (const declaration of style.split(";")) {
    const [property, raw] = declaration.split(":").map(value => value.trim());
    if (property === "text-align" && ["left", "center", "right", "justify"].includes(raw)) rules.push(`${property}: ${raw}`);
    if (["line-height", "padding-left", "text-indent", "tab-size"].includes(property) && /^-?\d+(\.\d+)?(em|px)?$/.test(raw) && Math.abs(parseFloat(raw)) <= 100) rules.push(`${property}: ${raw}`);
  }
  return rules.join("; ");
}

/** Editor-serialized neutral defaults are not user formatting overrides. */
export function valueParagraphOverrides(style: string, baseline = ""): string {
  const rules = (value: string) => new Map(valueParagraphStyle(value).split(";").filter(Boolean).map(rule => rule.split(":").map(part => part.trim())) as [string, string][]);
  const defaults = new Map<string, string>([["text-align", "left"], ["padding-left", "0"], ["text-indent", "0"], ["tab-size", "4"]]);
  for (const [property, value] of rules(baseline)) defaults.set(property, value);
  const equivalent = (a: string, b: string) => a === b || (/^0(?:em|px)?$/.test(a) && /^0(?:em|px)?$/.test(b));
  return [...rules(style)].filter(([property,value]) => !equivalent(value, defaults.get(property) || "")).map(([property,value]) => property + ": " + value).join("; ");
}
