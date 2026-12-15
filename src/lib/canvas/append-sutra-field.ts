import type { CardFieldValues } from "../types";
import { normalizeSutraQuery, sutraFieldValue, type SutraEntry } from "../sanskrit/sutra-search";
import { appendSutra, linkedFieldHtml, sutraMeaningHtml } from "./append-sutra";
import { colorSwatchHex } from "./custom-colors";
import { templateValueText } from "./template-value-html";

type Value = CardFieldValues[string];
export interface SutraItem {
  text: string;
  href?: string;
  number?: string;
  meaning: string;
  color?: string;
  // Keep each original rich fragment, even when the same rule occurs twice.
  before: string;
  labelHtml: string;
  meaningHtml: string;
  after: string;
}

function item(labelHtml: string, before = "", href?: string): SutraItem {
  const text = templateValueText(labelHtml);
  const number = href?.match(/^https?:\/\/ashtadhyayi\.com\/sutraani\/(\d)\/(\d)\/(\d+)(?:[/?#]|$)/)?.slice(1).join(".")
    ?? normalizeSutraQuery(text).match(/\b[1-8]\.[1-4]\.\d{1,3}\b/)?.[0];
  return { text, href, number, meaning: "", before, labelHtml, meaningHtml: "", after: "" };
}

/** A field stores ordinary editable HTML. Never split a sūtra or its gloss on commas. */
export function readSutraItems(value: Value | undefined, delimiter: string): SutraItem[] {
  if (!value?.text.trim()) return [];
  const html = linkedFieldHtml(value);
  if (typeof DOMParser === "undefined") return [item(html, "", value.href)];
  const { body } = new DOMParser().parseFromString(html, "text/html");
  const items: SutraItem[] = [];
  let pending = "";
  const separatorHtml = linkedFieldHtml({ text: delimiter });
  const flushText = () => {
    if (!pending) return;
    const previous = items.at(-1);
    if (previous) previous.after += pending;
    else {
      // Older manually entered references may have numbers without link markup.
      const chunks = separatorHtml && !pending.includes("<") ? pending.split(separatorHtml) : [];
      const numbered = chunks.map((text, i) => item(text, i ? separatorHtml : ""));
      if (numbered.length > 1 && numbered.every(entry => entry.number)) items.push(...numbered);
      else items.push(item(pending));
    }
    pending = "";
  };
  const visit = (node: Node, wrap: (html: string) => string) => {
    if (node.nodeType === 3) {
      pending += wrap(linkedFieldHtml({ text: node.textContent ?? "" }));
      return;
    }
    if (node.nodeType !== 1) return;
    const element = node as HTMLElement;
    const href = element.tagName === "A" && element.getAttribute("href");
    const rich = wrap(element.outerHTML);
    if (href) {
      if (!items.length && templateValueText(pending).trim()) {
        const separator = separatorHtml && pending.endsWith(separatorHtml) ? separatorHtml : "";
        if (separator) pending = pending.slice(0, -separator.length);
        flushText();
        pending = separator;
      }
      items.push(item(rich, pending, href));
      pending = "";
    } else if (element.hasAttribute("data-sutra-meaning")) {
      // A user may have entered a numbered rule without linking it.
      if (!items.length && pending) {
        const separator = pending.match(/(?: — |<br>)$/i)?.[0] ?? "";
        if (separator) pending = pending.slice(0, -separator.length);
        flushText();
        pending = separator;
      }
      if (!items.length) { pending += rich; return; }
      const previous = items.at(-1)!;
      previous.meaningHtml += pending + rich;
      previous.meaning += templateValueText(rich);
      previous.color ??= colorSwatchHex(element.style.color) ?? undefined;
      pending = "";
    } else if (element.querySelector("a[href],[data-sutra-meaning]")) {
      // The rich editor can wrap adjacent links and their separators in one mark.
      const shell = element.cloneNode(false) as HTMLElement;
      for (const child of Array.from(element.childNodes)) visit(child, contents => {
        shell.innerHTML = contents;
        return wrap(shell.outerHTML);
      });
    } else pending += rich;
  };
  for (const node of Array.from(body.childNodes)) visit(node, html => html);
  flushText();
  return items;
}

type Edit = { entry?: SutraEntry; meaning: string; color?: string };

/** A null index appends. A null change removes exactly one occurrence. */
export function editSutraItem(value: Value | undefined, delimiter: string, index: number | null, change: Edit | null): Value {
  const label = change?.entry && sutraFieldValue(change.entry);
  if (index === null) {
    if (!label || !change) return value ?? { text: "" };
    return appendSutra(value, { ...label, delimiter, meaning: change.meaning, meaningPosition: "beside", meaningScale: 80, meaningColor: change.color });
  }
  const entries = readSutraItems(value, delimiter);
  const selected = entries[index];
  if (!selected) return value ?? { text: "" };
  let remainingText = "";
  if (change) {
    if (label) {
      selected.labelHtml = linkedFieldHtml(label);
      selected.href = label.href;
    }
    selected.meaningHtml = change.meaning ? sutraMeaningHtml(change.meaning, "beside", 80, change.color) : "";
  } else {
    entries.splice(index, 1);
    if (!index && entries[0]) entries[0].before = "";
    // Text typed after the final link may be the user's own comment.
    if (selected.after) {
      const previous = entries[index - 1];
      if (previous) previous.after += selected.after;
      else remainingText = selected.after;
    }
  }
  const richText = entries.map(part => part.before + part.labelHtml + part.meaningHtml + part.after).join("") + remainingText;
  return { ...value, richText, text: templateValueText(richText), href: entries.length === 1 ? entries[0].href : undefined };
}
