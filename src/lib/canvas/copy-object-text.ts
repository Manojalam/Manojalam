import type { Node } from "@xyflow/react";
import type { BoardCardTemplate } from "../types";
import { objectTemplateFields, readFieldTemplates } from "./apply-content-template";
import { cardSections, normalizeCardTemplates, renderCardSections, renderCardTemplate } from "./card-templates";
import type { InlineRow } from "./inline-template";
import { nodePlainText } from "./node-text";
import { plainTextToRichText, richTextToPlainText, sanitizePastedHtml } from "./rich-text-paste";
import { tableSearchOrder } from "./search-replace";
import { readTable, type TableAddress, type TableTemplateContent } from "./table";
import { copyTableCell } from "./table-cell-clipboard";

export type TextCopy = { text: string; richText: string };

function combine(parts: TextCopy[]): TextCopy {
  const filled = parts.filter(part => part.text.trim());
  return { text: filled.map(part => part.text).join("\n"), richText: filled.map(part => part.richText).join("") };
}

function content(value: unknown, html: unknown): TextCopy {
  const text = typeof value === "string" ? value : "";
  const richText = typeof html === "string" && richTextToPlainText(html) === text.trim()
    ? html : plainTextToRichText(text);
  return { text, richText };
}

/** The inline editor has already resolved live links and expanded repeated rows. */
export function selectedRowText(template: BoardCardTemplate, rows: InlineRow[], keys: ReadonlySet<string>) {
  return combine(rows.filter(row => keys.has(row.key)).map(row =>
    renderCardTemplate({ ...template, rows: [row.row], fieldLinks: undefined }, row.values)
  ));
}

/** Read the same answers shown in the object, without copying editor controls or other cells. */
export function objectTextCopy(node: Node, templates: BoardCardTemplate[], cells?: readonly TableAddress[]): TextCopy {
  const { data } = node;
  const cardText = (card: TableTemplateContent) =>
    renderCardSections(templates.find(item => item.id === card.template.id) ?? card.template, card.sections);
  if (node.type === "table") {
    const table = readTable(data.table);
    // Each merged cell has already been expanded to its physical addresses.
    const source = { ...table, merges: undefined };
    const lines = new Map<string, TextCopy[]>();
    for (const address of tableSearchOrder(table, cells)) {
      const cell = copyTableCell(source, address);
      if (!cell) continue;
      const line = lines.get(address.rowId) ?? [];
      const note = content(cell.text, cell.richText);
      line.push(cell.template ? combine([cardText(cell.template), note]) : note);
      lines.set(address.rowId, line);
    }
    return {
      text: Array.from(lines.values(), line => line.map(cell => cell.text).join("\t")).join("\n"),
      richText: Array.from(lines.values(), line => line.map(cell => cell.richText).join("")).join(""),
    };
  }
  if (data.cardTemplateId && !data.freeCardLayout) {
    const template = templates.find(item => item.id === data.cardTemplateId) ?? normalizeCardTemplates([data.cardTemplateSnapshot])[0];
    if (template) return combine([renderCardSections(template, cardSections(data)), content(data.templateExtraText, data.templateExtraRichText)]);
  }
  const fields = objectTemplateFields(node);
  if (fields.length) {
    const cards = readFieldTemplates(data);
    const parts = combine(fields.flatMap(field => [
      ...(cards[field] ? [cardText(cards[field])] : []),
      content(data[field], data[field + "RichText"]),
    ]));
    if (parts.text) return parts;
  }
  return content(nodePlainText(data), data.richText);
}

/** Standard clipboard formats only. A text copy must never paste as a new object. */
export function textClipboardFormats(copy: TextCopy) {
  return { "text/plain": copy.text, "text/html": sanitizePastedHtml(copy.richText) };
}
