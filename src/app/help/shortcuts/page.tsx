import Link from "next/link";
import { AppShell } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/badge";

const SHORTCUTS = [
  { keys: ["Tab"], desc: "Create child node from selected (outside text editing)" },
  { keys: ["Tab"], desc: "While editing: insert a tab, indent selected paragraphs, or nest a list item" },
  { keys: ["Shift", "Tab"], desc: "While editing: remove a preceding tab or reduce indentation" },
  { keys: ["Ctrl", "↑ / ↓"], desc: "In a template, go to the same field in the previous or next row that has it" },
  { keys: ["Alt", "↑ / ↓"], desc: "Go to the previous or next editable template row, keeping the same field when available" },
  { keys: ["↑ / ↓"], desc: "With a template row number selected, select the previous or next row" },
  { keys: ["Alt", "↑ / ↓"], desc: "With template row numbers selected, move those rows earlier or later" },
  { keys: ["Ctrl/Cmd", "]"], desc: "While editing: increase paragraph indent" },
  { keys: ["Ctrl/Cmd", "["], desc: "While editing: decrease paragraph indent" },
  { keys: ["Enter"], desc: "Create sibling node" },
  { keys: ["Shift", "Enter"], desc: "Edit multiline text in node" },
  { keys: ["Delete", "Backspace"], desc: "Delete selected" },
  { keys: ["⌘/Ctrl", "C"], desc: "Copy selected" },
  { keys: ["⌘/Ctrl", "V"], desc: "Paste" },
  { keys: ["⌘/Ctrl", "D"], desc: "Duplicate selected with style and content" },
  { keys: ["⌘/Ctrl", "Z"], desc: "Undo" },
  { keys: ["⌘/Ctrl", "Shift", "Z"], desc: "Redo" },
  { keys: ["⌘/Ctrl", "S"], desc: "Save board" },
  { keys: ["⌘/Ctrl", "F"], desc: "Search board" },
  { keys: ["⌘/Ctrl", "K"], desc: "Command palette" },
  { keys: ["⌘/Ctrl", "drag / double-click"], desc: "Add another text range while editing" },
  { keys: ["Space", "drag"], desc: "Pan canvas" },
  { keys: ["+"], desc: "Zoom in" },
  { keys: ["-"], desc: "Zoom out" },
  { keys: ["F"], desc: "Fit view" },
  { keys: ["V"], desc: "Select tool" },
  { keys: ["H"], desc: "Hand / pan tool" },
  { keys: ["M"], desc: "Mind-map node tool" },
  { keys: ["S"], desc: "Sticky note tool" },
  { keys: ["T"], desc: "Text block tool" },
  { keys: ["C"], desc: "Connector tool" },
  { keys: ["R"], desc: "Shape tool" },
];

export default function ShortcutsPage() {
  return (
    <AppShell>
      <div className="mx-auto max-w-2xl p-6">
        <h1 className="text-2xl font-bold">Keyboard Shortcuts</h1>
        <p className="mt-1 text-muted-foreground">Work faster with keyboard-first workflows</p>

        <div className="mt-8 space-y-2">
          {SHORTCUTS.map(({ keys, desc }) => (
            <div key={desc} className="flex items-center justify-between rounded-lg border px-4 py-3">
              <span className="text-sm">{desc}</span>
              <div className="flex gap-1">
                {keys.map((k) => (
                  <Badge key={k} variant="secondary" className="font-mono text-xs">{k}</Badge>
                ))}
              </div>
            </div>
          ))}
        </div>

        <p className="mt-6 text-sm text-muted-foreground">
          See also: <Link href="/help/sanskrit-tools" className="text-primary hover:underline">Sanskrit tools guide</Link>
        </p>
      </div>
    </AppShell>
  );
}
