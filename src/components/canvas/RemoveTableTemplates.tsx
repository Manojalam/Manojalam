"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { templatedCellCount } from "@/lib/canvas/remove-applied-template";
import { readTable, type CanvasTable } from "@/lib/canvas/table";
import { useCanvasStore } from "@/store/canvas-store";
import { useUIStore } from "@/store/ui-store";

export function RemoveTableTemplates({ nodeId }: { nodeId: string }) {
  const node = useCanvasStore(state => state.nodes.find(item => item.id === nodeId));
  const locked = useCanvasStore(state => state.board?.accessRole === "viewer"
    || state.layers.some(layer => layer.id === node?.data.layerId && layer.locked));
  const presenting = useUIStore(state => state.presentationMode);
  const [snapshot, setSnapshot] = useState<CanvasTable | null>(null);
  const table = readTable(node?.data.table);
  const count = useMemo(() => templatedCellCount(table), [table]);
  if (node?.type !== "table") return null;
  const disabled = !count || locked || !!node.data.locked || presenting;
  const cells = count === 1 ? "1 cell" : `${count} cells`;
  const remove = () => {
    if (!snapshot || disabled) return;
    setSnapshot(null);
    if (!useCanvasStore.getState().removeAppliedTemplate(nodeId, { entireTable: snapshot })) {
      toast.error("The table changed. Review it before removing templates.");
      return;
    }
    const ui = useUIStore.getState();
    if (ui.fillingTableColumn?.nodeId === nodeId) useUIStore.setState({ fillingTableColumn: null });
    if (ui.templateTextTarget?.nodeId === nodeId) useUIStore.setState({ templateTextTarget: null });
    toast.success(`Removed templates and contents from ${cells}. Undo restores them together.`);
  };

  return <div className="space-y-1.5 border-b p-3">
    <Dialog open={snapshot !== null} onOpenChange={open => setSnapshot(open ? table : null)}>
      <DialogTrigger asChild>
        <Button type="button" disabled={disabled} variant="outline" size="sm" className="h-auto w-full whitespace-normal py-2">
          Remove templates and contents from entire table…
        </Button>
      </DialogTrigger>
      <DialogContent onKeyDown={event => event.stopPropagation()}>
        <DialogHeader>
          <DialogTitle>Remove templates from this entire table?</DialogTitle>
          <DialogDescription>
            {snapshot !== table
              ? "The table changed. Cancel and review the table before continuing."
              : `This will empty ${cells} across the table, including any extra text and links in those cells. Other cells, row labels, column headings and saved templates stay unchanged. You can undo this in one step.`}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap justify-end gap-2">
          <DialogClose asChild><Button type="button" variant="outline">Cancel</Button></DialogClose>
          <Button type="button" variant="destructive" disabled={disabled || snapshot !== table} onClick={remove}>Remove and empty cells</Button>
        </div>
      </DialogContent>
    </Dialog>
    <p className="text-xs text-muted-foreground">
      {count ? `Empties ${cells} and keeps the table layout and saved templates.` : "No cells in this table use templates."}
    </p>
  </div>;
}
