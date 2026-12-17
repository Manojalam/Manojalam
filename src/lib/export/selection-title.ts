import type { Node } from "@xyflow/react";
import { nodeRichTextPlainText } from "../canvas/node-text";
import { readTable, tableHeadingText } from "../canvas/table";
import type { ExportScope } from "./types";

const MAX_TITLE_LENGTH = 60;

function firstLine(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.trim().split(/[\r\n\t]/, 1)[0].replace(/\s+/g, " ").trim();
}

/** Shorten a long heading at a word boundary, keeping Sanskrit conjuncts intact. */
function heading(value: unknown): string {
  const line = firstLine(value);
  if (line.length <= MAX_TITLE_LENGTH) return line;
  const end = line.lastIndexOf(" ", MAX_TITLE_LENGTH);
  return end > 0 ? line.slice(0, end).replace(/\s+[-–—|]+$/, "") : "";
}

/** Resolve the title only while exporting. Never feed a flattened table into a filename. */
export function visualExportTitle(
  scope: ExportScope | null, nodes: readonly Node[], boardTitle: string, requestedTitle?: string,
): string {
  const fallback = boardTitle.trim() || "Board";
  if (!scope || scope.kind === "board") return fallback;
  const ids = scope.kind === "frame" ? [scope.frameId]
    : scope.kind === "subtree" ? scope.rootIds ?? [scope.rootId] : scope.nodeIds;
  if (ids.length !== 1) return fallback;
  const node = nodes.find(item => item.id === ids[0] && !item.hidden);
  if (!node) return fallback;
  const data = node.data;
  const title = heading(requestedTitle) || heading(data.title);
  if (title) return title;
  if (node.type === "table" || data.table) {
    return heading(tableHeadingText(readTable(data.table))) || fallback;
  }
  const label = heading(data.name) || heading(data.topic) || heading(data.label) || heading(data.centerText);
  if (label) return label;
  const line = firstLine(nodeRichTextPlainText(data.richText)) || firstLine(data.text) || firstLine(data.devanagari);
  return line && line.length <= MAX_TITLE_LENGTH ? line : fallback;
}
