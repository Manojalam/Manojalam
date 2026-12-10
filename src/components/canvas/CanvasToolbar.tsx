"use client";

import { useCanvasStore } from "@/store/canvas-store";
import { IMAGE_FILE_ACCEPT } from "@/lib/canvas/node-media";
import { addBoardImages } from "@/lib/canvas/add-board-images";
import { ImportDialog } from "./ImportDialog";
import { ObjectClipboardMenu } from "@/components/canvas/ObjectClipboardMenu";
import { useEffect, useRef, useState } from "react";
import {
  PenLine, MousePointer2, SquareDashedMousePointer, Hand, StickyNote, Type, Spline, Frame,
  BookOpen, Scroll, GraduationCap, ChevronRight,
  FolderInput, ImagePlus, Network, Table2, LayoutTemplate, PanelRight, Settings2, Upload,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Tooltip, TooltipContent, TooltipTrigger, TooltipProvider } from "@/components/ui/tooltip";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useUIStore } from "@/store/ui-store";
import type { CanvasTool } from "@/lib/types";
import { useDeviceProfile } from "@/lib/use-device-profile";
import { FLOWCHART_SHAPES } from "@/components/canvas/flowchart-shapes";

/* ── Sanskrit submenu ── */
interface SanskritItem {
  tool: CanvasTool;
  label: string;
  icon: React.ReactNode;
}

const SANSKRIT_TOOLS: SanskritItem[] = [
  { tool: "sanskrit", label: "Sanskrit Card", icon: <BookOpen className="h-5 w-5 stroke-[1.5]" /> },
  { tool: "shloka",   label: "Śloka Card",    icon: <Scroll className="h-5 w-5 stroke-[1.5]" /> },
  { tool: "grammar",  label: "Grammar Card",  icon: <GraduationCap className="h-5 w-5 stroke-[1.5]" /> },
];

/* ── Divider ── */
function Divider() {
  return <div className="canvas-toolbar-divider my-1 mx-2 h-px bg-border" />;
}

/* ── Simple tool button ── */
function ToolBtn({
  tool, icon, label, shortcut, onClick,
}: {
  tool?: CanvasTool;
  icon: React.ReactNode;
  label: string;
  shortcut?: string;
  onClick?: () => void;
}) {
  const isActive = useUIStore(state => tool !== undefined && state.activeTool === tool);
  const setActiveTool = useUIStore(state => state.setActiveTool);
  const tooltipSide = useDeviceProfile().kind === "phone" ? "top" : "right";

  const handleClick = () => {
    if (onClick) onClick();
    else if (tool) setActiveTool(tool);
  };

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          data-universal-text-tools={label === "Object properties" ? "properties-trigger" : undefined}
          onMouseDown={event => { if (label === "Object properties") event.preventDefault(); }}
          onClick={handleClick}
          className={cn(
            "flex h-9 w-9 items-center justify-center rounded-lg transition-all duration-100",
            isActive
              ? "bg-primary text-primary-foreground shadow-sm"
              : "text-muted-foreground hover:bg-accent hover:text-accent-foreground"
          )}
          aria-label={label}
          aria-pressed={tool ? isActive : undefined}
        >
          {icon}
        </button>
      </TooltipTrigger>
      <TooltipContent side={tooltipSide} className="flex items-center gap-2 rounded-lg text-xs">
        <span>{label}</span>
        {shortcut && (
          <kbd className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-mono text-muted-foreground">{shortcut}</kbd>
        )}
      </TooltipContent>
    </Tooltip>
  );
}

/* ── Shapes popover button ── */
function ShapesBtn() {
  const isActive = useUIStore(state => state.activeTool === "shape");
  const setActiveTool = useUIStore(state => state.setActiveTool);
  const shapeVariant = useUIStore(state => state.shapeVariant);
  const setShapeVariant = useUIStore(state => state.setShapeVariant);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    try {
      const saved = localStorage.getItem("manojalam-last-shape");
      const shape = FLOWCHART_SHAPES.find(item => item.variant === saved);
      if (shape) setShapeVariant(shape.variant);
    } catch { /* Storage may be unavailable; the in-memory selection still works. */ }
  }, [setShapeVariant]);
  const currentShape = FLOWCHART_SHAPES.find((s) => s.variant === shapeVariant) ?? FLOWCHART_SHAPES[1];
  const panelSide = useDeviceProfile().kind === "phone" ? "top" : "right";

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <div className="relative h-9 w-9">
        <Tooltip>
          <TooltipTrigger asChild>
            <button type="button"
              className={cn("flex h-9 w-9 items-center justify-center rounded-lg transition-all duration-100",
                isActive ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-accent hover:text-accent-foreground")}
              aria-label={`Draw ${currentShape.label}`} aria-pressed={isActive}
              onClick={() => { setOpen(false); setActiveTool("shape"); }}>
              {currentShape.icon}
            </button>
          </TooltipTrigger>
          <TooltipContent side={panelSide} className="text-xs">{currentShape.label} · click to draw</TooltipContent>
        </Tooltip>
        <PopoverTrigger asChild>
          <button type="button" aria-label="Choose shape" title="Choose shape"
            className="absolute -bottom-1 -right-1 flex h-4 w-4 items-center justify-center rounded bg-background text-muted-foreground shadow-sm hover:bg-accent hover:text-accent-foreground">
            <ChevronRight className="h-3 w-3" />
          </button>
        </PopoverTrigger>
      </div>

      <PopoverContent side={panelSide} align="center" className="max-h-[70vh] w-auto overflow-y-auto p-2" sideOffset={12}>
        <p className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Shapes</p>
        <div className="grid grid-cols-4 gap-1">
          {FLOWCHART_SHAPES.map((s) => (
            <Tooltip key={s.variant}>
              <TooltipTrigger asChild>
                <button
                  className={cn(
                    "flex h-10 w-10 flex-col items-center justify-center rounded-lg transition-all",
                    shapeVariant === s.variant && isActive
                      ? "bg-primary text-primary-foreground"
                      : "text-foreground hover:bg-accent hover:text-accent-foreground"
                  )}
                  onClick={() => {
                    setShapeVariant(s.variant);
                    try { localStorage.setItem("manojalam-last-shape", s.variant); } catch { /* Keep the selection for this session. */ }
                    setActiveTool("shape");
                    setOpen(false);
                  }}
                  aria-label={s.label}
                >
                  {s.icon}
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom" className="text-xs">{s.label}</TooltipContent>
            </Tooltip>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/* ── Sanskrit popover button ── */
function SanskritBtn() {
  const activeTool = useUIStore(state => state.activeTool);
  const setActiveTool = useUIStore(state => state.setActiveTool);
  const [open, setOpen] = useState(false);
  const isSanskritTool = activeTool === "sanskrit" || activeTool === "shloka" || activeTool === "grammar";
  const panelSide = useDeviceProfile().kind === "phone" ? "top" : "right";

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <button
              className={cn(
                "relative flex h-9 w-9 items-center justify-center rounded-lg transition-all duration-100",
                isSanskritTool
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:bg-accent hover:text-accent-foreground"
              )}
              aria-label="Sanskrit tools"
            >
              <span className="text-[15px] font-bold leading-none" style={{ fontFamily: "serif" }}>सं</span>
              <ChevronRight className="absolute -right-0.5 bottom-0.5 h-2.5 w-2.5 opacity-50" />
            </button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent side={panelSide} className="text-xs">Sanskrit Cards</TooltipContent>
      </Tooltip>

      <PopoverContent side={panelSide} align="end" className="w-44 p-2" sideOffset={12}>
        <p className="mb-1.5 px-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Sanskrit</p>
        <div className="flex flex-col gap-0.5">
          {SANSKRIT_TOOLS.map((s) => (
            <button
              key={s.tool}
              className={cn(
                "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition-all",
                activeTool === s.tool
                  ? "bg-primary text-primary-foreground"
                  : "text-foreground hover:bg-accent hover:text-accent-foreground"
              )}
              onClick={() => {
                setActiveTool(s.tool);
                setOpen(false);
              }}
            >
              {s.icon}
              <span>{s.label}</span>
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/* ── Layout panel toggle ── */
function LayoutBtn() {
  const layoutPanelOpen = useUIStore((s) => s.layoutPanelOpen);
  const setLayoutPanelOpen = useUIStore((s) => s.setLayoutPanelOpen);
  const tooltipSide = useDeviceProfile().kind === "phone" ? "top" : "right";
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          onClick={() => setLayoutPanelOpen(!layoutPanelOpen)}
          className={cn(
            "flex h-9 w-9 items-center justify-center rounded-lg transition-all duration-100",
            layoutPanelOpen
              ? "bg-primary text-primary-foreground shadow-sm"
              : "text-muted-foreground hover:bg-accent hover:text-accent-foreground"
          )}
          aria-label="Layouts"
        >
          <Network className="h-[18px] w-[18px] stroke-[1.5]" />
        </button>
      </TooltipTrigger>
      <TooltipContent side={tooltipSide} className="text-xs">Layouts</TooltipContent>
    </Tooltip>
  );
}

function TouchMultiSelectBtn() {
  const device = useDeviceProfile();
  const active = useUIStore((s) => s.touchSelectionMode);
  const setTouchSelectionMode = useUIStore((s) => s.setTouchSelectionMode);
  const setActiveTool = useUIStore((s) => s.setActiveTool);
  const tooltipSide = device.kind === "phone" ? "top" : "right";

  if (!device.isTouch) return null;

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          onClick={() => {
            setActiveTool("select");
            setTouchSelectionMode(!active);
          }}
          className={cn(
            "flex h-9 w-9 items-center justify-center rounded-lg transition-all duration-100",
            active
              ? "bg-primary text-primary-foreground shadow-sm"
              : "text-muted-foreground hover:bg-accent hover:text-accent-foreground"
          )}
          aria-label="Multi-select"
          aria-pressed={active}
        >
          <SquareDashedMousePointer className="h-[18px] w-[18px] stroke-[1.5]" />
        </button>
      </TooltipTrigger>
      <TooltipContent side={tooltipSide} className="text-xs">Multi-select drag</TooltipContent>
    </Tooltip>
  );
}

/* ── Main toolbar ── */
export function CanvasToolbar() {
  const [importOpen, setImportOpen] = useState(false);
  const folderInput = useRef<HTMLInputElement>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const [addingImage, setAddingImage] = useState(false);
  const viewer = useCanvasStore(s => s.board?.accessRole === "viewer");
  const addImages = async (files: File[], folder = false) => {
    if (!files.length || addingImage || viewer) return;
    setAddingImage(true);
    try {
      const added = await addBoardImages(files, undefined, folder ? "vertical-notes" : undefined);
      if (folder && added?.length) {
        await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
        window.dispatchEvent(new CustomEvent("vidya:fitview", { detail: { nodeIds: added.slice(0, 2).map(node => node.id) } }));
      }
    }
    finally { setAddingImage(false); }
  };
  const setActiveTool = useUIStore(state => state.setActiveTool);

  return (
    <TooltipProvider delayDuration={300}>
      <div className="vidya-float-panel canvas-toolbar flex flex-col items-center gap-0.5 p-1.5">
        {/* Navigation */}
        <ToolBtn tool="select" icon={<MousePointer2 className="h-[18px] w-[18px] stroke-[1.5]" />} label="Select" shortcut="V" />
        <ToolBtn tool="pan"    icon={<Hand className="h-[18px] w-[18px] stroke-[1.5]" />}          label="Hand / Pan" shortcut="H" />
        <TouchMultiSelectBtn />
        <ObjectClipboardMenu />

        <Divider />

        {/* Creation */}
        <ToolBtn tool="sticky" icon={<StickyNote className="h-[18px] w-[18px] stroke-[1.5]" />}   label="Sticky Note" shortcut="S" />
        <ToolBtn tool="pen" icon={<PenLine className="h-5 w-5" />} label="Handwriting" />
        <ToolBtn tool="text"   icon={<Type className="h-[18px] w-[18px] stroke-[1.5]" />}          label="Text" shortcut="T" />
        {!viewer && <ToolBtn icon={<ImagePlus className="h-[18px] w-[18px]" />} label={addingImage ? "Adding image…" : "Add image to board"} onClick={() => { if (!addingImage) imageInput.current?.click(); }} />}
        {!viewer && <ToolBtn icon={<FolderInput className="h-[18px] w-[18px]" />} label={addingImage ? "Importing images…" : "Import image folder with notes"} onClick={() => { if (!addingImage) folderInput.current?.click(); }} />}
        {/* Shapes (with popover) */}
        <ShapesBtn />
        <ToolBtn tool="table" icon={<Table2 className="h-[18px] w-[18px] stroke-[1.5]" />} label="Table" />

        <ToolBtn
          icon={<Spline className="h-[18px] w-[18px] stroke-[1.5]" />}
          label="Connector"
          shortcut="C"
          onClick={() => setActiveTool("connector")}
          tool="connector"
        />
        <ToolBtn tool="frame"  icon={<Frame className="h-[18px] w-[18px] stroke-[1.5]" />}         label="Frame / swim lane" />

        <Divider />

        {/* Layouts */}
        <LayoutBtn />

        <ToolBtn icon={<LayoutTemplate className="h-[18px] w-[18px]" />} label="Templates" onClick={() => useUIStore.getState().setBoardPanel("templates")} />
        <ToolBtn icon={<PanelRight className="h-[18px] w-[18px]" />} label="Object properties" onClick={() => useUIStore.getState().setBoardPanel("selection")} />
        <ToolBtn icon={<Settings2 className="h-[18px] w-[18px]" />} label="Board settings" onClick={() => useUIStore.getState().setBoardPanel("board")} />
        <Divider />

        {/* Sanskrit (with popover) */}
        <SanskritBtn />
        <ToolBtn icon={<Upload className="h-[18px] w-[18px]" />} label="Import file" onClick={() => setImportOpen(true)} />
      </div>
      <input ref={imageInput} type="file" accept={IMAGE_FILE_ACCEPT} multiple hidden aria-label="Board image files" onChange={event => { const files = Array.from(event.currentTarget.files ?? []); event.currentTarget.value = ""; void addImages(files); }} />
      <input ref={folderInput} type="file" multiple hidden {...{ webkitdirectory: "", directory: "" }} aria-label="Image folder" onChange={event => { const files = Array.from(event.currentTarget.files ?? []); event.currentTarget.value = ""; void addImages(files, true); }} />
      <ImportDialog open={importOpen} onOpenChange={setImportOpen} />
    </TooltipProvider>
  );
}
