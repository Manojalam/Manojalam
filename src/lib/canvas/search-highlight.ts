import { normalizeBoardSearch } from "./board-search";
import type { TableAddress } from "./table";
import { tableSearchScope } from "./table-search-scope";

export const BOARD_SEARCH_HIGHLIGHT = "board-search-match";
export interface SearchField { templateId: string; fieldId: string }

let graphemes: Intl.Segmenter | undefined;

/** Counting and highlighting use identical Unicode normalization. Only
 * highlights and replacements need a map back to original UTF-16 offsets. */
export function normalizeSearchRun(text: string, offsets?: { starts: number[]; ends: number[] }) {
  graphemes ??= new Intl.Segmenter(undefined, { granularity: "grapheme" });
  let normalized = "";
  for (const { segment, index } of graphemes.segment(text)) {
    const value = segment.normalize("NFC").toLocaleLowerCase().replace(/\s+/gu, " ");
    if (value === " " && normalized.endsWith(" ")) {
      if (offsets) offsets.ends[offsets.ends.length - 1] = index + segment.length;
      continue;
    }
    normalized += value;
    if (!offsets) continue;
    for (let i = 0; i < value.length; i++) {
      // Unchanged-length clusters retain exact offsets for substring searches
      // (e.g. कृति inside कृतिः), not the whole grapheme including its suffix.
      offsets.starts.push(index + (value.length === segment.length ? i : 0));
      offsets.ends.push(index + (value.length === segment.length ? i + 1 : segment.length));
    }
  }
  return normalized;
}

export function searchTextOffsets(text: string, query: string): [number, number][] {
  const needle = normalizeBoardSearch(query);
  if (!needle) return [];
  const starts: number[] = [], ends: number[] = [];
  const normalized = normalizeSearchRun(text, { starts, ends });
  const matches: [number, number][] = [];
  for (let at = normalized.indexOf(needle); at !== -1; at = normalized.indexOf(needle, at + needle.length)) {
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

function searchRanges(root: Element, query: string, field?: SearchField): Range[] {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      return node.parentElement?.closest('button, script, style, textarea[data-table-input], [aria-hidden="true"]:not([data-table-search-text])')
        ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
    },
  });
  const nodes: { node: Text; start: number; end: number }[] = [];
  const offsets: [number, number][] = [];
  let text = "";
  let paragraph: Element | null = null, instance: string | undefined, start = 0;
  const finishField = () => {
    for (const [a, b] of searchTextOffsets(text.slice(start), query)) offsets.push([a + start, b + start]);
    start = text.length;
  };
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    if (field) {
      const span = node.parentElement?.closest<HTMLElement>("[data-field-label]");
      if (span?.dataset.fieldOwner !== "card:" + field.templateId || span.dataset.fieldLabel !== field.fieldId) continue;
      const row = span.closest("p");
      if (text.length > start && (paragraph !== row || instance !== span.dataset.fieldInstance)) finishField();
      paragraph = row;
      instance = span.dataset.fieldInstance;
    }
    nodes.push({ node, start: text.length, end: text.length + node.length });
    text += node.data;
  }
  finishField();
  return offsets.flatMap(([start, end]) => {
    const first = nodes.find(item => item.end > start);
    const last = nodes.find(item => item.end >= end);
    if (!first || !last) return [];
    const range = document.createRange();
    range.setStart(first.node, start - first.start);
    range.setEnd(last.node, end - last.start);
    return Array.from(range.getClientRects()).some(rect => rect.width && rect.height) ? [range] : [];
  });
}

/** Paint matches without editing rich text, creating undo entries, or saving markup. */
export function highlightBoardSearch(root: Element, query: string, activeIndex = 0, field?: SearchField, cells?: readonly TableAddress[],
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
  field?: SearchField,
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
