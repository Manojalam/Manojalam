"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { searchTextOffsets, type SearchField } from "@/lib/canvas/search-highlight";
import { searchTemplateField, templateSearchOptions } from "@/lib/canvas/template-field-search";
import { replaceNodeSearch, replaceSearchText, searchTableCells } from "@/lib/canvas/search-replace";
import { nextSearchIndex, searchOccurrenceText, orderSearchResults, searchScopeIds, selectedSearchCells } from "@/lib/canvas/search-navigation";
import { Input } from "@/components/ui/input";
import { useUIStore } from "@/store/ui-store";
import { useCanvasStore } from "@/store/canvas-store";

type Match = { id: string; occurrence: number };
type Scope = "cells" | "selection" | "board";
const fieldKey = (field: SearchField) => JSON.stringify([field.templateId, field.fieldId]);

export function SearchPanel() {
  const searchPanelOpen = useUIStore(state => state.searchPanelOpen);
  const boardId = useCanvasStore(state => state.board?.id);
  const [showReplace, setShowReplace] = useState(false);
  const [replacement, setReplacement] = useState("");
  const [session, setSession] = useState(0);
  // Keep the shortcut available in focused editors without subscribing the
  // closed panel to every object edit or walking template fields while typing.
  useEffect(() => {
    const open = (event: KeyboardEvent) => {
      if (event.isComposing || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== "f") return;
      event.preventDefault();
      event.stopPropagation();
      const ui = useUIStore.getState();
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
    replacement={replacement} setReplacement={setReplacement} /> : null;
}

function OpenSearchPanel({ showReplace, toggleReplace, replacement, setReplacement }: {
  showReplace: boolean; toggleReplace: () => void; replacement: string; setReplacement: (value: string) => void;
}) {
  const setSearchPanelOpen = useUIStore(state => state.setSearchPanelOpen);
  const { searchQuery, setSearchQuery, searchResults, performSearch, nodes, edges, board, settings } = useCanvasStore(
    useShallow(({ searchQuery, setSearchQuery, searchResults, performSearch, nodes, edges, board, settings }) =>
      ({ searchQuery, setSearchQuery, searchResults, performSearch, nodes, edges, board, settings }))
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
  const [field, setField] = useState<SearchField>();
  const fieldOptions = useMemo(() => templateSearchOptions(
    tableScope ? (table ? [table] : []) : nodes, settings.cardTemplates ?? [], cells
  ), [nodes, tableScope, table, cells, settings.cardTemplates]);
  const [composing, setComposing] = useState(false);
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
    if (!tableScope && !field) performSearch(searchQuery);
  }, [searchQuery, nodes, edges, performSearch, tableScope, field]);
  const resetSearch = () => {
    clearHighlight();
    setCounts({});
    afterReplace.current = null;
    setReplaceMessage("");
  };

  const scopeIds = useMemo(() => scope === "selection" && !tableScope ? searchScopeIds(selection, nodes) : null,
    [scope, selection, nodes, tableScope]);
  const results = useMemo(() => {
    if (!searchQuery.trim()) return [];
    // A cell search never needs to walk the other objects or connections.
    if (tableScope) {
      if (!table) return [];
      const count = field
        ? searchTemplateField(table, settings.cardTemplates ?? [], field, searchQuery, undefined, undefined, cells).count
        : searchTableCells(table.data, cells, searchQuery);
      return count ? [{ id: table.id, count }] : [];
    }
    if (field) {
      const matches = new Map<string, number>();
      for (const node of nodes) {
        if (scopeIds && !scopeIds.has(node.id)) continue;
        const result = searchTemplateField(node, settings.cardTemplates ?? [], field, searchQuery);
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
      return [{ id, count: counts[id] ?? Math.max(1, searchTextOffsets(text, searchQuery).length) }];
    });
  }, [searchResults, nodes, edges, searchQuery, counts, scopeIds, tableScope, table, cells, field, settings.cardTemplates]);
  const matches = useMemo(() => results.flatMap(result => Array.from({ length: result.count }, (_, occurrence) => ({ id: result.id, occurrence }))), [results]);
  const activeIndex = active ? matches.findIndex(match => match.id === active.id && match.occurrence === active.occurrence) : -1;
  const navigate = useCallback((match: Match | undefined) => {
    if (!match) return;
    const node = nodes.find(item => item.id === match.id);
    const edge = edges.find(item => item.id === match.id);
    if (!node && !edge) return;
    lastAutomatic.current = JSON.stringify([board?.id, searchQuery, scope, selection, field]);
    setActive(match);
    const store = useCanvasStore.getState();
    store.setSelectedNodeIds(node ? [match.id] : []);
    store.setSelectedEdgeIds(edge ? [match.id] : []);
    window.dispatchEvent(new CustomEvent("vidya:fitview", {
      detail: { searchFocus: true, query: searchQuery, field, cells, occurrence: match.occurrence, nodeIds: node ? [match.id] : edge ? [edge.source, edge.target] : [] },
    }));
  }, [nodes, edges, searchQuery, board?.id, scope, selection, field, cells]);
  const step = useCallback((direction: number) => {
    navigate(matches[activeIndex < 0 ? 0 : nextSearchIndex(activeIndex, direction, matches.length)]);
  }, [navigate, matches, activeIndex]);

  const replace = (all: boolean) => {
    const store = useCanvasStore.getState();
    if (store.board?.accessRole === "viewer" || !searchQuery.trim()) return;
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
        const result = field ? searchTemplateField(node, store.settings.cardTemplates ?? [], field, searchQuery, replacement, target.occurrence, cells)
          : replaceNodeSearch(node.data, searchQuery, replacement, target.occurrence, cells);
        if (result.count) { patches.push({ id: node.id, patch: result.patch }); changed += result.count; }
        else skipped++;
      } else if (edge) {
        const result = replaceSearchText(String(edge.data?.label ?? edge.label ?? ""), searchQuery, replacement, target.occurrence);
        if (result.count) { edgePatches.set(edge.id, result.value); changed += result.count; }
      }
    }
    if (changed) {
      clearHighlight();
      afterReplace.current = all ? 0 : activeIndex + searchTextOffsets(replacement, searchQuery).length;
      store.pushHistory();
      patches.forEach(({ id, patch }) => store.updateNodeData(id, patch));
      if (edgePatches.size) store.setEdges(edges => edges.map(edge => edgePatches.has(edge.id)
        ? { ...edge, label: edgePatches.get(edge.id), data: { ...edge.data, label: edgePatches.get(edge.id) } } : edge));
      setCounts({});
    }
    setReplaceMessage(`${changed} replacement${changed === 1 ? "" : "s"}${skipped ? `; ${skipped} locked, shared-design, or non-editable object(s) skipped` : ""}. Undo restores the previous text.`);
  };

  useEffect(() => {
    const key = JSON.stringify([board?.id, searchQuery, scope, selection, field]);
    if (composing || !searchQuery.trim() || !matches.length || lastAutomatic.current === key) return;
    const timer = window.setTimeout(() => {
      if (lastAutomatic.current === key) return;
      lastAutomatic.current = key;
      const index = afterReplace.current ?? 0;
      afterReplace.current = null;
      navigate(matches[index < matches.length ? index : 0]);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [composing, searchQuery, scope, selection, field, board?.id, matches, navigate]);

  useEffect(() => {
    const onCount = (event: Event) => {
      const detail = (event as CustomEvent<{ nodeId: string; query: string; count: number; cells?: unknown }>).detail;
      if (tableScope || detail.cells || field || detail.query !== searchQuery) return;
      setCounts(previous => previous[detail.nodeId] === detail.count ? previous : { ...previous, [detail.nodeId]: detail.count });
      setActive(previous => previous?.id === detail.nodeId && previous.occurrence >= detail.count
        ? { ...previous, occurrence: Math.max(0, detail.count - 1) } : previous);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.isComposing) return;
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
  }, [searchQuery, field, step, close, tableScope]);

  return <div role="search" aria-label="Board match navigation"
    className="fixed left-20 top-24 z-50 flex max-w-[calc(100vw-6rem)] flex-wrap items-center gap-2 rounded-lg border border-border bg-card p-2 text-sm shadow-lg">
    <Input ref={input} className="mr-8 w-52" placeholder="Search this board..." aria-label="Search board" name="board-search"
      value={searchQuery} onChange={event => { resetSearch(); setSearchQuery(event.target.value); }}
      onCompositionStart={() => setComposing(true)} onCompositionEnd={() => setComposing(false)}
      onKeyDown={event => {
        if (event.key === "Enter" && !event.nativeEvent.isComposing) { event.preventDefault(); step(event.shiftKey ? -1 : 1); }
      }} />
    <select aria-label="Search scope" className="rounded border border-border bg-card px-2 py-1" value={scope} onChange={event => { resetSearch(); setScope(event.target.value as Scope); }}>
      {cellSelection && <option value="cells">{cellSelection.count === 1 ? "Selected cell" : `Selected cells (${cellSelection.count})`}</option>}
      <option value="selection" disabled={!selection.length}>{tableId ? "Entire table" : selection.length > 1 ? "Selected objects" : "Selected object"}</option>
      <option value="board">Entire board</option>
    </select>
    {(fieldOptions.length > 0 || field) && <select aria-label="Template field" className="max-w-64 rounded border border-border bg-card px-2 py-1"
      value={field ? fieldKey(field) : ""} onChange={event => { resetSearch(); setField(fieldOptions.find(option => fieldKey(option) === event.target.value)); }}>
      <option value="">All text</option>
      {field && !fieldOptions.some(option => fieldKey(option) === fieldKey(field)) && <option value={fieldKey(field)} disabled>Field unavailable</option>}
      {fieldOptions.map(option => <option key={fieldKey(option)} value={fieldKey(option)}>{option.label}</option>)}
    </select>}
    <span role="status" aria-live="polite" className="whitespace-nowrap">{activeIndex >= 0 ? `${activeIndex + 1} of ${matches.length}` : searchQuery.trim() ? "No matches" : "Type to search"}</span>
    <button disabled={!matches.length} className="rounded border px-2 py-1 disabled:opacity-40" aria-label="Previous match" title="Previous match (Shift+Tab or Shift+F3)" onClick={() => step(-1)}>Previous</button>
    <button disabled={!matches.length} className="rounded border px-2 py-1 disabled:opacity-40" aria-label="Next match" title="Next match (Tab or F3)" onClick={() => step(1)}>Next</button>
    {board?.accessRole !== "viewer" && <button className="rounded border px-2 py-1" aria-expanded={showReplace} onClick={toggleReplace}>Replace…</button>}
    <button className="px-2 py-1" aria-label="Close search" title="Close search (Escape)" onClick={close}>×</button>
    {showReplace && board?.accessRole !== "viewer" && <div className="flex w-full flex-wrap items-center gap-2 border-t border-border pt-2">
      <Input className="mr-8 w-52" placeholder="Replace with (empty deletes)" aria-label="Replace with" value={replacement} onChange={event => setReplacement(event.target.value)}
        onKeyDown={event => { if (event.key === "Enter" && !event.nativeEvent.isComposing) { event.preventDefault(); replace(false); } }} />
      <button disabled={!active || !matches.length} className="rounded border px-2 py-1 disabled:opacity-40" onClick={() => replace(false)}>Replace</button>
      <button disabled={!matches.length} className="rounded border px-2 py-1 disabled:opacity-40" onClick={() => replace(true)}>Replace all</button>
      <span aria-live="polite" className="text-xs text-muted-foreground">{replaceMessage || (cells
        ? cellSelection?.count === 1 ? "Replace all affects only this cell." : `Replace all affects only the ${cellSelection?.count} selected cells.`
        : "Uses the search scope above. Tab / Shift+Tab navigate matches.")}</span>
    </div>}
  </div>;
}
