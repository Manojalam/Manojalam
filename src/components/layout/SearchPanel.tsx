"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { countSearchMatches, type SearchOptions } from "@/lib/canvas/board-search";
import { searchRanges } from "@/lib/canvas/search-highlight";
import { searchTemplateField, selectedTemplateFields, templateSearchOptions, type FieldSelection } from "@/lib/canvas/template-field-search";
import { SearchFieldPicker } from "./SearchFieldPicker";
import { replaceNodeSearch, replaceSearchText, searchTableCells } from "@/lib/canvas/search-replace";
import { nextSearchIndex, searchOccurrenceText, orderSearchResults, searchScopeIds, selectedSearchCells } from "@/lib/canvas/search-navigation";
import { Input } from "@/components/ui/input";
import { useUIStore } from "@/store/ui-store";
import { useCanvasStore } from "@/store/canvas-store";
import { linkSearchRanges, searchNodeLinks, type LinkSearch } from "@/lib/canvas/link-search";
import type { LinkSearchMode } from "@/lib/canvas/link-search-html";
import { pasteDestination, useLinkReplacement } from "./SearchLinkReplacement";

type Match = { id: string; occurrence: number };
type Scope = "cells" | "selection" | "board";
type Mode = "text" | LinkSearchMode;
const prompts = {
  text: "Search this board…", url: "Current link URL", link: "Text to make clickable", sutra: "Sūtra number or text",
};
const hints = {
  text: "Tab and Shift+Tab move between matches.",
  url: "Matches an entire URL. Only the destination changes.",
  link: "Adds a link to matching words. Already linked text stays unchanged.",
  sutra: "Updates the full sūtra and its link. Meanings stay unchanged unless selected.",
};
const textFilters = [
  { key: "wholeWord", label: "Whole words", hint: "Find complete words only, including vowel signs and endings" },
  { key: "matchCase", label: "Match case", hint: "Distinguish uppercase and lowercase letters" },
] as const;

export function SearchPanel() {
  const searchPanelOpen = useUIStore(state => state.searchPanelOpen);
  const boardId = useCanvasStore(state => state.board?.id);
  const [showReplace, setShowReplace] = useState(false);
  const [replacement, setReplacement] = useState("");
  const [options, setOptions] = useState<SearchOptions>({});
  const [session, setSession] = useState(0);
  // Keep the shortcut available in focused editors without subscribing the
  // closed panel to every object edit or walking template fields while typing.
  useEffect(() => {
    const open = (event: KeyboardEvent) => {
      if (event.isComposing || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== "f") return;
      event.preventDefault();
      event.stopPropagation();
      const ui = useUIStore.getState();
      const target = event.target;
      if (target instanceof Element && target.closest(".react-flow__node")) {
        const selected = target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement
          ? target.value.slice(target.selectionStart ?? 0, target.selectionEnd ?? 0)
          : window.getSelection()?.toString();
        if (selected?.trim()) useCanvasStore.getState().setSearchQuery(selected.trim());
      }
      // An explicit Find from another cell starts there even if the last
      // search remains open. Navigating the results never changes the scope.
      if (ui.searchPanelOpen && event.target instanceof Element && event.target.closest("[data-cell-row][data-cell-column]")) {
        setSession(previous => previous + 1);
        return;
      }
      ui.setSearchPanelOpen(true);
      const input = document.querySelector<HTMLInputElement>('input[name="board-search"]');
      input?.focus();
      input?.select();
    };
    window.addEventListener("keydown", open, true);
    return () => window.removeEventListener("keydown", open, true);
  }, []);
  return searchPanelOpen ? <OpenSearchPanel key={JSON.stringify([boardId, session])} showReplace={showReplace} toggleReplace={() => setShowReplace(value => !value)}
    replacement={replacement} setReplacement={setReplacement} options={options} setOptions={setOptions} /> : null;
}

function OpenSearchPanel({ showReplace, toggleReplace, replacement, setReplacement, options, setOptions }: {
  showReplace: boolean; toggleReplace: () => void; replacement: string; setReplacement: (value: string) => void;
  options: SearchOptions; setOptions: (value: SearchOptions) => void;
}) {
  const setSearchPanelOpen = useUIStore(state => state.setSearchPanelOpen);
  const { searchQuery, setSearchQuery, searchResults, performSearch, nodes, edges, board, settings, layers } = useCanvasStore(
    useShallow(({ searchQuery, setSearchQuery, searchResults, performSearch, nodes, edges, board, settings, layers }) =>
      ({ searchQuery, setSearchQuery, searchResults, performSearch, nodes, edges, board, settings, layers }))
  );
  const [active, setActive] = useState<Match | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});
  // Navigating matches changes canvas selection. Freeze the initial search scope.
  const [{ selection, cellSelection, tableId }] = useState(() => {
    const store = useCanvasStore.getState();
    const selection = [...store.selectedNodeIds, ...store.selectedEdgeIds];
    const node = selection.length === 1 ? store.nodes.find(item => item.id === selection[0]) : undefined;
    return { selection, cellSelection: selectedSearchCells(node, useUIStore.getState()), tableId: node?.type === "table" ? node.id : undefined };
  });
  const [scope, setScope] = useState<Scope>(cellSelection ? "cells" : selection.length ? "selection" : "board");
  const cells = scope === "cells" ? cellSelection?.cells : undefined;
  const tableScope = !!tableId && scope !== "board";
  const table = tableScope ? nodes.find(node => node.id === tableId && node.type === "table") : undefined;
  const scopeIds = useMemo(() => scope === "selection" && !tableScope ? searchScopeIds(selection, nodes) : null,
    [scope, selection, nodes, tableScope]);
  const [fieldSelection, setFieldSelection] = useState<FieldSelection>();
  const fieldOptions = useMemo(() => templateSearchOptions(
    tableScope ? (table ? [table] : []) : scopeIds ? nodes.filter(node => scopeIds.has(node.id)) : nodes,
    settings.cardTemplates ?? [], cells
  ), [nodes, tableScope, table, scopeIds, cells, settings.cardTemplates]);
  const field = useMemo(() => selectedTemplateFields(fieldOptions, fieldSelection), [fieldOptions, fieldSelection]);
  const [mode, setMode] = useState<Mode>("text");
  const linkEdit = useLinkReplacement(mode, showReplace);
  const removing = linkEdit.replacement?.removeSutra === true;
  const hint = removing ? "Removes the matched sūtra, its attached meaning and the extra separator. Keeps the row." : hints[mode];
  const linkSearch = useMemo<LinkSearch | undefined>(() => mode === "text" ? undefined :
    { mode, query: searchQuery, cells, field, options: mode === "link" ? options : undefined }, [mode, searchQuery, cells, field, options]);
  const [composing, setComposing] = useState(false);
  // Parsing rich text on each keystroke is costly on boards with many tables.
  // Disable stale matches during typing, including during IME composition.
  const [settledQuery, setSettledQuery] = useState("");
  const pending = !!linkSearch && !!searchQuery.trim() && (composing || settledQuery !== searchQuery);
  useEffect(() => {
    if (mode === "text" || composing) return;
    const timer = window.setTimeout(() => setSettledQuery(searchQuery), 140);
    return () => window.clearTimeout(timer);
  }, [mode, composing, searchQuery]);
  const [replaceMessage, setReplaceMessage] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const lastAutomatic = useRef("");
  const afterReplace = useRef<number | null>(null);

  const clearHighlight = useCallback(() => {
    setActive(null);
    lastAutomatic.current = "";
    window.dispatchEvent(new Event("vidya:clear-search"));
  }, []);
  const close = useCallback(() => {
    clearHighlight();
    setSearchPanelOpen(false);
  }, [clearHighlight, setSearchPanelOpen]);

  useEffect(() => {
    input.current?.focus();
    input.current?.select();
    return () => { window.dispatchEvent(new Event("vidya:clear-search")); };
  }, []);

  useEffect(() => {
    if (!tableScope && !field && !linkSearch) performSearch(searchQuery, options);
  }, [searchQuery, nodes, edges, performSearch, tableScope, field, linkSearch, options]);
  const resetSearch = () => {
    clearHighlight();
    setCounts({});
    afterReplace.current = null;
    setReplaceMessage("");
  };

  const results = useMemo<{ id: string; count: number; labels?: string[] }[]>(() => {
    if (!searchQuery.trim() || pending || field?.length === 0) return [];
    if (linkSearch) {
      const found = new Map<string, string[]>();
      const hiddenLayers = new Set(layers.filter(layer => !layer.visible).map(layer => layer.id));
      for (const node of tableScope ? (table ? [table] : []) : nodes) {
        if (node.hidden || hiddenLayers.has(String(node.data.layerId)) || (scopeIds && !scopeIds.has(node.id))) continue;
        const { matches } = searchNodeLinks(node, settings.cardTemplates ?? [], linkSearch);
        if (matches.length) found.set(node.id, matches);
      }
      return orderSearchResults([...found.keys()], nodes, edges).map(id => {
        const labels = found.get(id)!;
        return { id, count: labels.length, labels };
      });
    }
    // A cell search never needs to walk the other objects or connections.
    if (tableScope) {
      if (!table) return [];
      const count = field
        ? searchTemplateField(table, settings.cardTemplates ?? [], field, searchQuery, undefined, undefined, cells, options).count
        : searchTableCells(table.data, cells, searchQuery, options);
      return count ? [{ id: table.id, count }] : [];
    }
    if (field) {
      const matches = new Map<string, number>();
      for (const node of nodes) {
        if (scopeIds && !scopeIds.has(node.id)) continue;
        const result = searchTemplateField(node, settings.cardTemplates ?? [], field, searchQuery, undefined, undefined, undefined, options);
        if (result.count) matches.set(node.id, result.count);
      }
      return orderSearchResults([...matches.keys()], nodes, edges).map(id => ({ id, count: matches.get(id)! }));
    }
    return orderSearchResults(searchResults, nodes, edges).flatMap(id => {
      const node = nodes.find(item => item.id === id);
      const edge = edges.find(item => item.id === id);
      if (!node && !edge) return [];
      if (scopeIds && !scopeIds.has(id) && !(edge && scopeIds.has(edge.source) && scopeIds.has(edge.target))) return [];
      const text = node ? searchOccurrenceText(node.data) : String(edge?.data?.label ?? edge?.label ?? "Connector");
      return [{ id, count: counts[id] ?? Math.max(1, countSearchMatches(text, searchQuery, options)) }];
    });
  }, [searchResults, nodes, edges, searchQuery, counts, scopeIds, tableScope, table, cells, field, settings.cardTemplates, linkSearch, pending, layers, options]);
  const matches = useMemo(() => results.flatMap(result => Array.from({ length: result.count }, (_, occurrence) => ({ id: result.id, occurrence }))), [results]);
  const activeIndex = active ? matches.findIndex(match => match.id === active.id && match.occurrence === active.occurrence) : -1;
  const navigate = useCallback((match: Match | undefined) => {
    if (!match) return;
    const node = nodes.find(item => item.id === match.id);
    const edge = edges.find(item => item.id === match.id);
    if (!node && !edge) return;
    lastAutomatic.current = JSON.stringify([board?.id, searchQuery, scope, selection, field, mode, options]);
    setActive(match);
    const store = useCanvasStore.getState();
    store.setSelectedNodeIds(node ? [match.id] : []);
    store.setSelectedEdgeIds(edge ? [match.id] : []);
    window.dispatchEvent(new CustomEvent("vidya:fitview", {
      detail: { searchFocus: true, query: searchQuery, field, cells, occurrence: match.occurrence,
        findRanges: (root: Element) => linkSearch ? linkSearchRanges(root, linkSearch) : searchRanges(root, searchQuery, field, options),
        nodeIds: node ? [match.id] : edge ? [edge.source, edge.target] : [] },
    }));
  }, [nodes, edges, searchQuery, board?.id, scope, selection, field, cells, mode, linkSearch, options]);
  const step = useCallback((direction: number) => {
    navigate(matches[activeIndex < 0 ? 0 : nextSearchIndex(activeIndex, direction, matches.length)]);
  }, [navigate, matches, activeIndex]);

  const replace = (all: boolean) => {
    const store = useCanvasStore.getState();
    if (store.board?.accessRole === "viewer" || !searchQuery.trim() || (linkSearch && !linkEdit.replacement)) return;
    const targets = all ? results.map(result => ({ id: result.id, occurrence: undefined })) : active ? [active] : [];
    const patches: { id: string; patch: Record<string, unknown> }[] = [];
    const edgePatches = new Map<string, string>();
    let changed = 0, skipped = 0;
    for (const target of targets) {
      const node = store.nodes.find(node => node.id === target.id);
      if (tableScope && (node?.id !== tableId || node?.type !== "table")) continue;
      const edge = store.edges.find(edge => edge.id === target.id);
      const data = node?.data ?? edge?.data ?? {};
      if (data.locked || store.layers.some(layer => layer.id === data.layerId && layer.locked)
        || data.sampleDesignId) { skipped++; continue; }
      if (node) {
        const result = linkSearch ? searchNodeLinks(node, store.settings.cardTemplates ?? [], linkSearch, linkEdit.replacement, target.occurrence)
          : field ? searchTemplateField(node, store.settings.cardTemplates ?? [], field, searchQuery, replacement, target.occurrence, cells, options)
          : replaceNodeSearch(node.data, searchQuery, replacement, target.occurrence, cells, options);
        if (result.count) { patches.push({ id: node.id, patch: result.patch }); changed += result.count; }
        else skipped++;
      } else if (edge) {
        const result = replaceSearchText(String(edge.data?.label ?? edge.label ?? ""), searchQuery, replacement, target.occurrence, false, options);
        if (result.count) { edgePatches.set(edge.id, result.value); changed += result.count; }
      }
    }
    if (changed) {
      if (all && removing) {
        const where = scope === "board" ? "the entire board" : cells ? "the selected cells" : tableScope ? "the entire table" : "the selected objects";
        if (!window.confirm(`Remove ${changed} matching sūtra${changed === 1 ? "" : "s"} from ${where}?\n\nThis also removes attached meanings and extra separators. The rows and other sūtras will stay in place.`)) return;
      }
      clearHighlight();
      afterReplace.current = all ? 0 : activeIndex + (linkSearch ? 0 : countSearchMatches(replacement, searchQuery, options));
      store.pushHistory();
      patches.forEach(({ id, patch }) => store.updateNodeData(id, patch));
      if (edgePatches.size) store.setEdges(edges => edges.map(edge => edgePatches.has(edge.id)
        ? { ...edge, label: edgePatches.get(edge.id), data: { ...edge.data, label: edgePatches.get(edge.id) } } : edge));
      setCounts({});
    }
    const summary = removing ? `Removed ${changed} sūtra${changed === 1 ? "" : "s"}.` : `${changed} replacement${changed === 1 ? "" : "s"}.`;
    setReplaceMessage(`${summary}${skipped ? ` ${skipped} locked or unchanged.` : ""}${changed ? " Undo restores the previous content." : ""}`);
  };

  useEffect(() => {
    const key = JSON.stringify([board?.id, searchQuery, scope, selection, field, mode, options]);
    if (composing || !searchQuery.trim() || !matches.length || lastAutomatic.current === key) return;
    const timer = window.setTimeout(() => {
      if (lastAutomatic.current === key) return;
      lastAutomatic.current = key;
      const index = afterReplace.current ?? 0;
      afterReplace.current = null;
      navigate(matches[index < matches.length ? index : 0]);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [composing, searchQuery, scope, selection, field, board?.id, matches, navigate, mode, options]);

  useEffect(() => {
    const onCount = (event: Event) => {
      const detail = (event as CustomEvent<{ nodeId: string; query: string; count: number; cells?: unknown }>).detail;
      if (linkSearch || tableScope || detail.cells || field || detail.query !== searchQuery) return;
      setCounts(previous => previous[detail.nodeId] === detail.count ? previous : { ...previous, [detail.nodeId]: detail.count });
      setActive(previous => previous?.id === detail.nodeId && previous.occurrence >= detail.count
        ? { ...previous, occurrence: Math.max(0, detail.count - 1) } : previous);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.isComposing || (event.target instanceof Element && event.target.closest("[data-search-fields]"))) return;
      if (event.key === "Escape") {
        event.preventDefault(); event.stopPropagation(); close();
      } else if (event.key === "Tab" || event.key === "F3") {
        // Capture before canvas shortcuts or native focus traversal can create nodes.
        event.preventDefault(); event.stopPropagation();
        step(event.shiftKey ? -1 : 1);
      }
    };
    window.addEventListener("vidya:search-match-count", onCount);
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("vidya:search-match-count", onCount);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [searchQuery, field, step, close, tableScope, linkSearch]);

  const currentLabel = active && results.find(result => result.id === active.id)?.labels?.[active.occurrence];
  const ready = !!matches.length && (!linkSearch || !!linkEdit.replacement);
  const changeQuery = (value: string) => { resetSearch(); setSearchQuery(value); };
  return <div role="search" aria-label="Board match navigation"
    className="fixed left-3 top-24 z-50 flex max-h-[calc(100dvh-7rem)] max-w-[calc(100vw-1.5rem)] flex-wrap items-center gap-2 overflow-auto rounded-lg border border-border bg-card p-2 text-sm shadow-lg sm:left-20 sm:max-w-[min(80rem,calc(100vw-6rem))]">
    <select aria-label="Search mode" value={mode} className="rounded border border-border bg-card px-2 py-1"
      onChange={event => {
        resetSearch();
        linkEdit.reset();
        setMode(event.target.value as Mode);
        if (!showReplace && event.target.value !== "text" && board?.accessRole !== "viewer") toggleReplace();
        input.current?.focus();
        input.current?.select();
      }}>
      <option value="text">Text</option>
      <option value="url">Change link URL</option>
      <option value="link">Make text a link</option>
      <option value="sutra">Replace sūtra</option>
    </select>
    <Input ref={input} className="mr-8 w-52" placeholder={prompts[mode]} aria-label="Search board" name="board-search"
      value={searchQuery} onChange={event => changeQuery(event.target.value)}
      onPaste={event => { if (mode === "url" || mode === "sutra") pasteDestination(event, changeQuery); }}
      onCompositionStart={() => setComposing(true)} onCompositionEnd={() => setComposing(false)}
      onKeyDown={event => {
        if (event.key === "Enter" && !event.nativeEvent.isComposing) { event.preventDefault(); step(event.shiftKey ? -1 : 1); }
      }} />
    {(mode === "text" || mode === "link") && <div role="group" aria-label="Text matching" className="flex items-center gap-1">
      {textFilters.map(({ key, label, hint }) => <button type="button" key={key} aria-label={label} title={hint}
        aria-pressed={!!options[key]}
        className="whitespace-nowrap rounded border px-2 py-1 text-xs font-medium hover:bg-muted aria-pressed:border-primary aria-pressed:bg-primary/15 aria-pressed:text-primary"
        onClick={() => {
          resetSearch();
          setOptions({ ...options, [key]: !options[key] });
          input.current?.focus();
        }}>{label}</button>)}
    </div>}
    <select aria-label="Search scope" className="rounded border border-border bg-card px-2 py-1" value={scope} onChange={event => { resetSearch(); setScope(event.target.value as Scope); }}>
      {cellSelection && <option value="cells">{cellSelection.count === 1 ? "Selected cell" : `Selected cells (${cellSelection.count})`}</option>}
      <option value="selection" disabled={!selection.length}>{tableId ? "Entire table" : selection.length > 1 ? "Selected objects" : "Selected object"}</option>
      <option value="board">Entire board</option>
    </select>
    {(fieldOptions.length > 0 || fieldSelection) && <SearchFieldPicker options={fieldOptions} selection={fieldSelection}
      onChange={value => { resetSearch(); setFieldSelection(value); }} returnFocus={() => input.current?.focus()} />}
    <div className="flex flex-wrap items-center gap-2">
      <span role="status" aria-live="polite" className="whitespace-nowrap">{pending ? "Searching…" : field?.length === 0 ? "No fields in scope" : activeIndex >= 0 ? `${activeIndex + 1} of ${matches.length}` : matches.length ? `${matches.length} found` : searchQuery.trim() ? "No matches" : "Type to search"}</span>
      <button disabled={!matches.length} className="rounded border px-2 py-1 disabled:opacity-40" aria-label="Previous match" title="Previous match (Shift+Tab or Shift+F3)" onClick={() => step(-1)}>Previous</button>
      <button disabled={!matches.length} className="rounded border px-2 py-1 disabled:opacity-40" aria-label="Next match" title="Next match (Tab or F3)" onClick={() => step(1)}>Next</button>
    </div>
    {board?.accessRole !== "viewer" && <button className="rounded border px-2 py-1" aria-expanded={showReplace} onClick={toggleReplace}>{showReplace ? "Hide replace" : "Replace…"}</button>}
    <button className="px-2 py-1" aria-label="Close search" title="Close search (Escape)" onClick={close}>×</button>
    {showReplace && board?.accessRole !== "viewer" && <div className="flex w-full flex-wrap items-center gap-2 border-t border-border pt-2">
      {linkSearch ? linkEdit.controls :
        <Input className="mr-8 w-52" placeholder="Replace with (empty deletes)" aria-label="Replace with" value={replacement} onChange={event => setReplacement(event.target.value)}
          onKeyDown={event => { if (event.key === "Enter" && !event.nativeEvent.isComposing) { event.preventDefault(); replace(false); } }} />}
      <button disabled={!active || !ready} className={`rounded px-3 py-1.5 disabled:opacity-40 ${removing ? "border border-destructive/50 text-destructive" : "bg-primary text-primary-foreground"}`}
        onClick={() => replace(false)}>{removing ? "Remove sūtra" : "Replace"}</button>
      <button disabled={!ready} className={`rounded border px-3 py-1.5 disabled:opacity-40 ${removing ? "border-destructive/50 text-destructive" : ""}`}
        onClick={() => replace(true)}>{removing ? "Remove all" : "Replace all"}</button>
      <span aria-live="polite" className="text-xs text-muted-foreground">{replaceMessage || (cells
        ? `${removing ? "Remove all" : "Replace all"} affects only ${cellSelection?.count === 1 ? "this cell" : "the " + cellSelection?.count + " selected cells"}.`
        : hint)}</span>
    </div>}
    {linkSearch && (currentLabel || !showReplace || cells || replaceMessage) && <div className="flex w-full flex-wrap items-center gap-2 text-xs text-muted-foreground">
      {currentLabel && <span className="max-w-80 truncate" title={currentLabel}>Found <strong className="font-medium text-foreground">{currentLabel}</strong></span>}
      {(!showReplace || cells || replaceMessage) && hint}
    </div>}
  </div>;
}
