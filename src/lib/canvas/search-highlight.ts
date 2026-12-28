import { normalizeBoardSearch, searchMatchStarts, type SearchOptions } from "./board-search";
import type { TableAddress } from "./table";
import { tableSearchScope } from "./table-search-scope";

export const BOARD_SEARCH_HIGHLIGHT = "board-search-match";
export interface SearchField { templateId: string; fieldId: string }
/** Undefined searches all text. An empty list must never broaden a replacement. */
export type SearchFieldFilter = SearchField | readonly SearchField[];

export function matchesSearchField(filter: SearchFieldFilter, templateId: string, fieldId: string) {
  const matches = (item: SearchField) => item.templateId === templateId && item.fieldId === fieldId;
  return "fieldId" in filter ? matches(filter) : filter.some(matches);
}

export function matchesSearchSpan(filter: SearchFieldFilter, span: HTMLElement | null): span is HTMLElement {
  const owner = span?.dataset.fieldOwner;
  const label = span?.dataset.fieldLabel;
  return !!owner?.startsWith("card:") && !!label && matchesSearchField(filter, owner.slice(5), label);
}

let graphemes: Intl.Segmenter | undefined;

/** Counting and highlighting use identical Unicode normalization. Only
 * highlights and replacements need a map back to original UTF-16 offsets. */
export function normalizeSearchRun(text: string, offsets?: { starts: number[]; ends: number[] }, options?: SearchOptions) {
  if (!offsets) return normalizeBoardSearch(text, options);
  graphemes ??= new Intl.Segmenter(undefined, { granularity: "grapheme" });
  let normalized = "";
  for (const { segment, index } of graphemes.segment(text)) {
    const normalizedSegment = segment.normalize("NFC").replace(/\s+/gu, " ");
    const value = options?.matchCase ? normalizedSegment : normalizedSegment.toLocaleLowerCase();
    if (value === " " && normalized.endsWith(" ")) {
      offsets.ends[offsets.ends.length - 1] = index + segment.length;
      continue;
    }
    normalized += value;
    for (let i = 0; i < value.length; i++) {
      // Unchanged-length clusters retain exact offsets for substring searches
      // (e.g. कृति inside कृतिः), not the whole grapheme including its suffix.
      offsets.starts.push(index + (value.length === segment.length ? i : 0));
      offsets.ends.push(index + (value.length === segment.length ? i + 1 : segment.length));
    }
  }
  return normalized;
}

export function searchTextOffsets(text: string, query: string, options?: SearchOptions): [number, number][] {
  const needle = normalizeBoardSearch(query, options);
  if (!needle) return [];
  const starts: number[] = [], ends: number[] = [];
  const normalized = normalizeSearchRun(text, { starts, ends }, options);
  const matches: [number, number][] = [];
  for (const at of searchMatchStarts(normalized, needle, options)) {
    matches.push([starts[at], ends[at + needle.length - 1]]);
  }
  return matches;
}

export function clearBoardSearchHighlight() {
  if (typeof CSS !== "undefined" && CSS.highlights) {
    CSS.highlights.delete(BOARD_SEARCH_HIGHLIGHT);
    CSS.highlights.delete("board-search-active");
  }
  document.getElementById("board-search-highlight-style")?.remove();
}

/** Use the table's display order and never join a match across cell boundaries.
 * A merged cell can contain several separately authored inputs. */
function selectedCellRoots(root: Element, cells: readonly TableAddress[]): Element[] {
  const scope = tableSearchScope(cells);
  const roots: Element[] = [];
  if (!scope.size) return roots;
  for (const cell of root.querySelectorAll<HTMLElement>("td[data-cell-row][data-cell-column], th[data-cell-row][data-cell-column]")) {
    if (!scope.get(cell.dataset.cellRow!)?.has(cell.dataset.cellColumn!)) continue;
    const sources = cell.querySelectorAll<HTMLElement>('[role="group"][data-row][data-column], [data-table-search-text][data-row][data-column]');
    if (!sources.length) roots.push(cell);
    for (const source of sources) {
      if (scope.get(source.dataset.row!)?.has(source.dataset.column!)) roots.push(source);
    }
  }
  return roots;
}

type TextPart = { node: Text; start: number; end: number };
const blocks = "p,div,br,hr,li,h1,h2,h3,h4,h5,h6,blockquote,pre,td,th";
const excluded = 'button,script,style,textarea[data-table-input],[aria-hidden="true"]:not([data-table-search-text])';

/** Inline marks can split a single word. Cells, paragraphs and line breaks
 * always separate words even when textContent has no intervening space. */
export function searchTextRuns(root: Element, field?: SearchFieldFilter) {
  const runs: { text: string; parts: TextPart[] }[] = [];
  let parts: TextPart[] = [];
  let text = "";
  let instance: string | HTMLElement | undefined;
  const finish = () => {
    if (!text) return;
    runs.push({ text, parts });
    text = "";
    parts = [];
  };
  const visit = (element: Element) => {
    for (const child of element.childNodes) {
      if (child.nodeType === 1) {
        const el = child as Element;
        if (el.matches(excluded)) continue;
        const boundary = el.matches(blocks);
        if (boundary) finish();
        visit(el);
        if (boundary) finish();
      } else if (child.nodeType === 3 && child.nodeValue) {
        if (field) {
          const span = element.closest<HTMLElement>("[data-field-label]");
          if (!matchesSearchSpan(field, span)) continue;
          const id = span.dataset.fieldInstance ?? span;
          if (instance !== id) finish();
          instance = id;
        }
        parts.push({ node: child as Text, start: text.length, end: text.length + child.nodeValue.length });
        text += child.nodeValue;
      }
    }
  };
  visit(root);
  finish();
  return runs;
}

export function searchRanges(root: Element, query: string, field?: SearchFieldFilter, options?: SearchOptions): Range[] {
  const ranges: Range[] = [];
  for (const { text, parts } of searchTextRuns(root, field)) {
    for (const [start, end] of searchTextOffsets(text, query, options)) {
      const first = parts.find(item => item.end > start);
      const last = parts.find(item => item.end >= end);
      if (!first || !last) continue;
      const range = document.createRange();
      range.setStart(first.node, start - first.start);
      range.setEnd(last.node, end - last.start);
      if (Array.from(range.getClientRects()).some(rect => rect.width && rect.height)) ranges.push(range);
    }
  }
  return ranges;
}

/** Paint matches without editing rich text, creating undo entries, or saving markup. */
export function highlightBoardSearch(root: Element, query: string, activeIndex = 0, field?: SearchFieldFilter, cells?: readonly TableAddress[],
  findRanges?: (root: Element) => Range[]): Range[] {
  const find = findRanges ?? ((el: Element) => searchRanges(el, query, field));
  const ranges = cells ? selectedCellRoots(root, cells).flatMap(find) : find(root);
  if (typeof Highlight !== "undefined" && CSS.highlights) {
    if (!document.getElementById("board-search-highlight-style")) {
      // Runtime rule avoids older CSS build parsers dropping the Highlight API selector.
      const style = document.createElement("style");
      style.id = "board-search-highlight-style";
      style.textContent = "::highlight(board-search-match) { background-color: #ffe066; color: #171717; } ::highlight(board-search-active) { background-color: #ff9f43; color: #111111; text-decoration: underline; }";
      document.head.append(style);
    }
    CSS.highlights.set(BOARD_SEARCH_HIGHLIGHT, new Highlight(...ranges));
    const active = ranges[Math.min(Math.max(activeIndex, 0), ranges.length - 1)];
    const highlight = new Highlight(...(active ? [active] : []));
    highlight.priority = 1;
    CSS.highlights.set("board-search-active", highlight);
  }
  return ranges;
}

/** Refresh browser ranges when an editor replaces text nodes or virtualization remounts it. */
export function observeBoardSearch(
  container: Element,
  selector: string,
  query: string,
  activeIndex: number,
  onRefresh: (ranges: Range[]) => void,
  field?: SearchFieldFilter,
  cells?: readonly TableAddress[],
  findRanges?: (root: Element) => Range[],
): () => void {
  let frame = 0;
  let stopped = false;
  const refresh = () => {
    frame = 0;
    if (stopped) return;
    const target = container.querySelector(selector);
    if (!target) { clearBoardSearchHighlight(); return; }
    onRefresh(highlightBoardSearch(target, query, activeIndex, field, cells, findRanges));
  };
  const observer = new MutationObserver(() => {
    if (!frame) frame = requestAnimationFrame(refresh);
  });
  observer.observe(container, { childList: true, characterData: true, subtree: true });
  return () => {
    stopped = true;
    observer.disconnect();
    cancelAnimationFrame(frame);
  };
}
