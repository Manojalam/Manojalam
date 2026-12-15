"use client";

import { createContext, useContext, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, LayoutTemplate, Layers, Network, Download, Copy } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

import { useCanvasStore } from "@/store/canvas-store";
import { useUIStore } from "@/store/ui-store";
import { SaveBoxTemplateButton } from "./SaveBoxTemplateButton";
import { TemplateLauncher } from "./TemplateLauncher";

export type BoardToolCategory = "all" | "create" | "templates" | "text" | "appearance" | "arrange" | "connections" | "board";
export const BoardToolCategoryContext = createContext<BoardToolCategory>("create");
export const BOARD_TOOL_CATEGORIES: { id: BoardToolCategory; label: string }[] = [
  { id: "create", label: "Create" }, { id: "templates", label: "Templates" },
  { id: "text", label: "Text" }, { id: "appearance", label: "Appearance" },
  { id: "arrange", label: "Arrange" }, { id: "connections", label: "Connections" },
  { id: "board", label: "Board" },
];

export const BoardToolbarHost = createContext<HTMLElement | null>(null);

export function DockedSelectionTools({ children }: { children: ReactNode }) {
  const host = useContext(BoardToolbarHost);
  return host ? createPortal(children, host) : null;
}

export function BoardToolMenu({ label, children }: { label: string; children: ReactNode }) {
  const tab = useUIStore(state => state.propertiesTab);
  const category = useContext(BoardToolCategoryContext);
  if (category === "all" && tab !== (label === "Arrange" ? "layout" : "data")) return null;
  if (category === "all") {
    const [title, Icon] = label === "Add & connect" ? ["Notes & connections", Network] as const
      : label === "Arrange" ? ["Layers & alignment", Layers] as const
      : label === "Edit" ? ["Edit & copy", Copy] as const : ["Export selection", Download] as const;
    return <section className="property-actions min-w-0 border-b border-foreground/10 p-3" aria-label={label}>
      <h4 className="mb-2 flex items-center gap-2.5 text-[13px] font-semibold"><Icon size={16} aria-hidden className="text-primary" />{title}</h4>
      <div className="board-quick-actions flex min-w-0 flex-wrap items-center gap-1">{children}</div>
    </section>;
  }
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className="flex h-9 shrink-0 items-center gap-1 rounded-md px-2.5 text-xs font-medium hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
          {label}<ChevronDown className="h-3 w-3" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" sideOffset={8} className="board-tool-menu max-h-[min(65dvh,32rem)] w-80 max-w-[calc(100vw-1rem)] overflow-y-auto p-2">
        <p className="px-2 pb-2 pt-1 text-xs font-semibold text-muted-foreground">{label}</p>
        {children}
      </PopoverContent>
    </Popover>
  );
}


export function BoardToolGroup({ label, children }: { label: string; children: ReactNode }) {
  const tab = useUIStore(state => state.propertiesTab);
  const category = useContext(BoardToolCategoryContext);
  const categories: Record<string, BoardToolCategory[]> = { Create: ["create"], Format: ["text", "appearance"], Organize: ["create", "arrange", "connections"], Templates: ["templates"], "Edit & share": ["create", "arrange"] };
  if (category !== "all" && categories[label] && !categories[label].includes(category)) return null;
  if (category === "all") {
    const homes: Record<string, string[]> = { Format: ["style"], Text: ["text"], Organize: ["layout", "data"], "Edit & share": ["data"] };
    if (homes[label] && !homes[label].includes(tab)) return null;
    if (label === "Organize" || label === "Edit & share") return <section aria-label={label}>{children}</section>;
    return <section className="board-quick-actions flex flex-wrap items-center gap-1 border-b border-foreground/10 p-2 empty:hidden" aria-label={label}>{children}</section>;
  }

  return <div className="board-tool-group flex shrink-0 flex-col border-r px-1.5" role="group" aria-label={label}>
    <span className="px-1 text-[10px] font-semibold text-muted-foreground">{label}</span>
    <div className="board-quick-actions flex items-center gap-1">{children}</div>
  </div>;
}

/** Template management is also available outside Properties. */
export function BoardTemplatesButton() {
  const selectedNode = useCanvasStore(state => state.selectedNodeIds.length === 1
    ? state.nodes.find(node => node.id === state.selectedNodeIds[0]) : undefined);
  return <BoardToolGroup label="Templates">
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className="flex h-9 shrink-0 items-center gap-1.5 rounded-md px-2 text-xs font-medium hover:bg-accent" aria-label="Choose template">
          <LayoutTemplate className="h-4 w-4" /><span>Choose template</span><ChevronDown className="h-3 w-3" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="max-h-[65dvh] w-80 max-w-[calc(100vw-1rem)] overflow-y-auto p-0">
        <TemplateLauncher />
      </PopoverContent>
    </Popover>
    {selectedNode && <SaveBoxTemplateButton key={selectedNode.id} node={selectedNode} />}
  </BoardToolGroup>;
}
