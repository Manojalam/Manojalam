"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { Node } from "@xyflow/react";

/** Keep drag gestures out of rich-text editors while using React Flow's drag engine. */
export function SelectedObjectDragSurfaces({ nodes }: { nodes: Node[] }) {
  const selected = nodes.filter(node => node.selected && !node.hidden && node.draggable !== false);
  const ids = selected.map(node => node.id).join("\n");
  const [hosts, setHosts] = useState<HTMLElement[]>([]);
  useEffect(() => {
    const wanted = new Set(ids.split("\n"));
    const refresh = () => {
      const next = Array.from(document.querySelectorAll<HTMLElement>(".react-flow__node[data-id]")).filter(node => wanted.has(node.dataset.id!));
      setHosts(previous => previous.length === next.length && previous.every((node, i) => node === next[i]) ? previous : next);
    };
    refresh();
    const observer = new MutationObserver(refresh);
    const canvas = document.querySelector(".react-flow__nodes");
    if (canvas) observer.observe(canvas, { childList: true });
    return () => observer.disconnect();
  }, [ids]);
  const multiple = selected.length > 1;
  const blurEditor = () => {
    if (document.activeElement instanceof HTMLElement && document.activeElement.isContentEditable) document.activeElement.blur();
  };
  return hosts.filter(host => selected.some(node => node.id === host.dataset.id)).map(host => createPortal(<>
    {multiple && <div data-selection-drag-surface data-export-ignore aria-label="Drag selected objects" title="Drag to move selected objects" className="nopan absolute inset-2 z-40 cursor-move" onPointerDown={blurEditor} />}
    <div data-object-move-handle data-export-ignore aria-label={multiple ? "Move selected objects" : "Move selected object"} title="Drag to move; arrow keys also move selected objects" className="nopan absolute bottom-full right-0 z-50 mb-2 cursor-move select-none rounded-md border border-primary bg-popover px-3 py-1 text-xs font-medium text-popover-foreground shadow-sm" onPointerDown={blurEditor}>
      ↔ {multiple ? `Move ${selected.length} objects` : "Move object"}
    </div>
  </>, host, host.dataset.id));
}
