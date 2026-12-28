import { normalizeSutraQuery } from "../sanskrit/sutra-search";
import type { SearchOptions } from "./board-search";
import { normalizeLinkDisplayText, normalizeLinkHref } from "./rich-text-link";
import { searchTextOffsets } from "./search-highlight";

export type LinkSearchMode = "url" | "link" | "sutra";
export type LinkReplacement =
  | { href: string; label?: string; meaning?: string; removeSutra?: never }
  | { removeSutra: true; href?: never; label?: never; meaning?: never };

function sutraNumber(href: string) {
  return normalizeLinkHref(href)?.match(/^https?:\/\/(?:www\.)?ashtadhyayi\.com\/sutraani\/([1-8])\/([1-4])\/(\d{1,3})\/?(?:[?#].*)?$/)?.slice(1).join(".");
}

/** Match a whole destination or reference, even when several marks style its label. */
export function matchesLink(href: string, label: string, mode: LinkSearchMode, query: string): boolean {
  if (mode === "link" || !query.trim()) return false;
  if (mode === "url") {
    const target = normalizeLinkHref(query);
    return !!target && normalizeLinkHref(href) === target;
  }
  const number = sutraNumber(href);
  if (!number) return false;
  const needle = normalizeSutraQuery(query);
  if (/^[\d./]+$/.test(needle)) return number === needle.replaceAll("/", ".");
  if (needle.includes("://") || needle.includes("ashtadhyayi.com/")) return number === sutraNumber(needle);
  return !!needle && searchTextOffsets(normalizeSutraQuery(label), needle).length > 0;
}

const block = "p,div,h1,h2,h3,h4,h5,h6,li,blockquote,pre,td,th";
const skip = 'a,button,input,select,textarea,script,style,br,hr,img,svg,[hidden],[aria-hidden="true"]:not([data-table-search-text])';
type TextHit = { first: Text; start: number; last: Text; end: number; label: string };

/** Keep matches within one field or paragraph. Existing links break a run. */
function unlinkedHits(root: Element, query: string, options?: SearchOptions) {
  const hits: TextHit[] = [];
  let text = "";
  const parts: { node: Text; start: number; end: number }[] = [];
  const finish = () => {
    if (!text) return;
    let i = 0;
    for (const [start, end] of searchTextOffsets(text, query, options)) {
      while (parts[i].end <= start) i++;
      const first = parts[i];
      while (parts[i].end < end) i++;
      const last = parts[i];
      hits.push({ first: first.node, start: start - first.start, last: last.node, end: end - last.start, label: text.slice(start, end) });
    }
    parts.length = 0;
    text = "";
  };
  const visit = (element: Element) => {
    if (element.matches(skip)) { finish(); return; }
    const boundary = element.matches(block + ",[data-field-instance],[data-sutra-meaning]");
    if (boundary) finish();
    for (const child of element.childNodes) {
      if (child.nodeType === 1) visit(child as Element);
      else if (child.nodeType === 3 && child.nodeValue) {
        const start = text.length;
        text += child.nodeValue;
        parts.push({ node: child as Text, start, end: text.length });
      }
    }
    if (boundary) finish();
  };
  if (!root.closest("a")) visit(root);
  finish();
  return hits;
}

export function unlinkedTextMatches(root: Element, query: string, options?: SearchOptions): Range[] {
  return unlinkedHits(root, query, options).map(hit => {
    const range = root.ownerDocument.createRange();
    range.setStart(hit.first, hit.start);
    range.setEnd(hit.last, hit.end);
    return range;
  });
}

/** Split an inline mark at the boundary, keeping the original for earlier matches. */
function splitBefore(child: ChildNode) {
  const parent = child.parentElement!;
  if (!child.previousSibling) return parent;
  const right = parent.cloneNode(false) as HTMLElement;
  right.removeAttribute("id");
  parent.after(right);
  while (parent.lastChild !== child) right.prepend(parent.lastChild!);
  right.prepend(child);
  return right;
}

function wrapHit(hit: TextHit, href: string) {
  const { first, last, start, end } = hit;
  if (end < last.length) {
    last.after(last.data.slice(end));
    last.data = last.data.slice(0, end);
  }
  let left: ChildNode = first, right: ChildNode = last;
  if (start) {
    left = first.ownerDocument.createTextNode(first.data.slice(start));
    first.data = first.data.slice(0, start);
    first.after(left);
    if (first === last) right = left;
  }
  // Lift both ends to the same parent so mixed bold/italic text gets one link.
  while (left.parentNode !== right.parentNode) {
    if (!left.parentElement!.contains(right)) left = splitBefore(left);
    else {
      if (right.nextSibling) splitBefore(right.nextSibling);
      right = right.parentElement!;
    }
  }
  const link = first.ownerDocument.createElement("a");
  link.setAttribute("href", href);
  link.setAttribute("target", "_blank");
  link.setAttribute("rel", "noopener noreferrer");
  left.before(link);
  while (link.nextSibling !== right) link.append(link.nextSibling!);
  link.append(right);
}

function replaceLabel(element: Element, label: string) {
  // Inherit the first text run's marks, like ordinary Find and Replace.
  // A gloss can share a link wrapper in text pasted from a rich editor.
  const walker = element.ownerDocument.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const runs: Text[] = [];
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    if (element.tagName !== "A" || !node.parentElement?.closest("[data-sutra-meaning]")) runs.push(node);
  }
  if (runs.map(node => node.data).join("") === label) return false;
  if (!runs.length) element.prepend(label);
  else runs.forEach((node, i) => { node.data = i === 0 ? label : ""; });
  return true;
}

/** A list may share inline marks, or style the separators separately. Keep
 * exactly one separator between surviving references without flattening HTML.
 * Prose, other links, field boundaries and paragraphs start a new list. */
function removeSutraLinks(body: HTMLElement, selected: Set<Element>, separator?: string) {
  let previous: Element | undefined;
  let kept = false;
  let between: ChildNode[] = [];
  const reset = () => { previous = undefined; kept = false; between = []; };
  const gap = () => between.map(node => node.nodeName === "BR" ? "\n" : node.textContent).join("");
  const removeGap = () => between.forEach(node => node.remove());
  const visit = (element: Element) => {
    if (element.matches("a[href]")) {
      if (!sutraNumber(element.getAttribute("href")!)) { reset(); return; }
      const removing = selected.has(element);
      if (previous) {
        const text = gap();
        if (text === separator || (!/[\r\n]/.test(text) && /^[\s,;|/·•।॥+—–-]*$/u.test(text))) {
          if (removing || !kept) removeGap();
        } else kept = false;
      }
      previous = element;
      between = [];
      if (removing) element.remove();
      else kept = true;
      return;
    }
    if (element.hasAttribute("data-sutra-meaning")) {
      if (!previous || !/^\s*[—–-]?\s*$/.test(gap())) { reset(); return; }
      if (selected.has(previous)) {
        removeGap();
        element.remove();
      }
      between = [];
      return;
    }
    if (element.matches(skip)) { reset(); return; }
    const boundary = element.matches(block + ",[data-field-instance]");
    if (boundary) reset();
    for (const child of Array.from(element.childNodes)) {
      if (child.nodeType === 3 || child.nodeName === "BR") {
        if (previous) between.push(child);
      } else if (child.nodeType === 1) visit(child as Element);
    }
    if (boundary) reset();
  };
  visit(body);
}

export function searchLinkHtml(html: string, mode: LinkSearchMode, query: string, replacement?: LinkReplacement,
  occurrence?: number, separator?: string, options?: SearchOptions) {
  const matches: string[] = [];
  let count = 0;
  if (!html || !query.trim() || typeof DOMParser === "undefined") return { html, matches, count };
  const body = new DOMParser().parseFromString("", "text/html").body;
  body.innerHTML = html;
  const href = replacement?.href && normalizeLinkHref(replacement.href);
  const chosen = (index: number) => occurrence === undefined || occurrence === index;
  if (mode === "link") {
    const hits = unlinkedHits(body, query, options);
    for (const hit of hits) matches.push(hit.label);
    // Reverse order keeps the original text offsets valid during wrapping.
    if (href) for (let i = hits.length - 1; i >= 0; i--) {
      if (!chosen(i)) continue;
      wrapHit(hits[i], href);
      count++;
    }
  } else {
    const label = replacement?.label && normalizeLinkDisplayText(replacement.label);
    const parts = body.querySelectorAll("a[href],[data-sutra-meaning]");
    const removals = new Set<Element>();
    parts.forEach((anchor, i) => {
      const old = anchor.getAttribute("href");
      const text = anchor.textContent ?? "";
      if (!old || !matchesLink(old, text, mode, query)) return;
      matches.push(text);
      if (!chosen(matches.length - 1)) return;
      if (mode === "sutra" && replacement?.removeSutra) {
        removals.add(anchor);
        return;
      }
      if (!href || (mode === "sutra" && !label)) return;
      let changed = old !== href;
      if (changed) anchor.setAttribute("href", href);
      if (mode === "sutra" && label) {
        if (replaceLabel(anchor, label)) changed = true;
        const next = parts[i + 1];
        if (replacement?.meaning !== undefined && next?.hasAttribute("data-sutra-meaning")
          && next.closest(block) === anchor.closest(block)
          && next.closest("[data-field-instance]")?.getAttribute("data-field-instance") === anchor.closest("[data-field-instance]")?.getAttribute("data-field-instance")
          && replaceLabel(next, replacement.meaning)) changed = true;
      }
      if (changed) count++;
    });
    if (removals.size) {
      removeSutraLinks(body, removals, separator);
      count = removals.size;
    }
  }
  return { html: count ? body.innerHTML : html, matches, count };
}
