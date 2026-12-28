import type { Node } from "@xyflow/react";
import type { BoardCardTemplate } from "../types";
import { linkedFieldHtml } from "./append-sutra";
import { objectTemplateFields, readFieldTemplates } from "./apply-content-template";
import type { SearchOptions } from "./board-search";
import { cardSections, cardTemplateNodeData, normalizeCardTemplates, safeCardLink, syncCardSectionLinks } from "./card-templates";
import { decodeValueKey } from "./field-occurrences";
import { inlineRows } from "./inline-template";
import { matchesLink, searchLinkHtml, unlinkedTextMatches, type LinkReplacement, type LinkSearchMode } from "./link-search-html";
import { NODE_TEXT_FIELDS, nodeRichTextPlainText } from "./node-text";
import { plainTextToRichText } from "./rich-text-paste";
import { matchesSearchField, matchesSearchSpan, type SearchFieldFilter } from "./search-highlight";
import { visitTableText } from "./search-replace";
import { normalizeTable, readTable, tablePlainText, type TableAddress, type TableTemplateContent } from "./table";
import { templateValueText } from "./template-value-html";

export interface LinkSearch {
  mode: LinkSearchMode;
  query: string;
  options?: SearchOptions;
  field?: SearchFieldFilter;
  cells?: readonly TableAddress[];
}

/** Search and edit the same source values, never the generated copy of a template. */
export function searchNodeLinks(node: Node, definitions: BoardCardTemplate[], search: LinkSearch,
  replacement?: LinkReplacement, occurrence?: number) {
  const { mode, query, field, cells } = search;
  const selectedFields = field && ("templateId" in field ? [field] : field);
  const { data } = node;
  const matches: string[] = [];
  const patch: Record<string, unknown> = {};
  let count = 0;
  const visit = (html: string, separator?: string) => {
    if (!html || (mode !== "link" && !/<a\b/i.test(html))) return;
    const at = occurrence === undefined ? undefined : occurrence - matches.length;
    const result = searchLinkHtml(html, mode, query, replacement, at, separator, search.options);
    matches.push(...result.matches);
    count += result.count;
    if (result.count) return result;
  };
  const ordinary = (plain: string, rich: string | undefined, update: (next: { plain: string; rich: string }) => void) => {
    if (field || (!rich && mode !== "link")) return;
    const result = visit(rich || plainTextToRichText(plain));
    if (result) update({ plain: mode === "sutra" ? nodeRichTextPlainText(result.html) : plain, rich: result.html });
  };

  // Callers supply independent sections on edits, and shared read-only views for counts.
  const card = (item: TableTemplateContent) => {
    const { template, sections } = item;
    if (selectedFields && !selectedFields.some(item => item.templateId === template.id)) return;
    const before = count;
    for (const row of inlineRows(template, sections)) {
      for (const input of row.inputs) {
        if (field && !matchesSearchField(field, template.id, decodeValueKey(input.id).fieldId)) continue;
        const answer = row.values[input.id];
        if (!answer?.text || (mode !== "link" && !answer.href && !answer.richText)) continue;
        const result = visit(linkedFieldHtml(answer), answer.sutraSeparator ?? input.separator);
        if (!result) continue;
        const { html } = result;
        const section = sections.find(part => part.id === row.sectionId)!;
        const values = row.repeatId ? section.rowRepeats!.find(part => part.id === row.repeatId)!.values : section.values;
        const body = new DOMParser().parseFromString(html, "text/html").body;
        const links = body.querySelectorAll("a[href]");
        const singleHref = links.length === 1 ? links[0].getAttribute("href") ?? undefined : undefined;
        // Keep the URL input authoritative for a single linked field. Storing
        // another copy in its rich text would mask the next manual URL edit.
        const wholeLink = input.kind === "link" && safeCardLink(singleHref) && links[0].textContent === body.textContent;
        if (wholeLink) links[0].replaceWith(...Array.from(links[0].childNodes));
        values[input.id] = {
          ...answer, pendingCopyFrom: undefined, text: templateValueText(html),
          ...(replacement?.removeSutra && answer.sutraSlots && { sutraSlots: Math.max(1, answer.sutraSlots - result.count) }),
          richText: wholeLink && !body.childElementCount ? undefined : body.innerHTML,
          href: wholeLink || input.kind === "sutra" ? singleHref : undefined,
        };
      }
    }
    if (count !== before) item.sections = sections.map(section => syncCardSectionLinks(template, section, "preserve"));
  };

  if (data.table) {
    const table = replacement ? normalizeTable(data.table) : readTable(data.table);
    visitTableText(table, cells, ordinary, card);
    if (count) Object.assign(patch, { table, text: tablePlainText(table) });
  } else if (!cells) {
    const editText = (name: string, htmlKey: string) => {
      const plain = typeof data[name] === "string" ? data[name] : "";
      const rich = typeof data[htmlKey] === "string" ? data[htmlKey] : undefined;
      if (plain || rich) ordinary(plain, rich, next => {
        patch[name] = next.plain;
        patch[htmlKey] = next.rich;
        if (name === "text" && next.plain !== plain) {
          for (const alias of NODE_TEXT_FIELDS) if (data[alias] === plain) patch[alias] = next.plain;
        }
      });
    };
    if (data.cardTemplateId && !data.freeCardLayout) {
      const template = definitions.find(item => item.id === data.cardTemplateId) ?? normalizeCardTemplates([data.cardTemplateSnapshot])[0];
      if (template) {
        const item = { template, sections: cardSections(data) };
        card(item);
        if (count) Object.assign(patch, cardTemplateNodeData(template, {}, [], item.sections));
      }
    } else if (["text", "shape", "mindmap", "sticky"].includes(node.type ?? "")) editText("text", "richText");
    editText("templateExtraText", "templateExtraRichText");
    const fields = readFieldTemplates(data);
    let updatedFields = fields;
    for (const name of objectTemplateFields(node)) {
      const item = fields[name];
      if (item) {
        const before = count;
        const target = replacement ? structuredClone(item) : item;
        card(target);
        if (before !== count) updatedFields = { ...updatedFields, [name]: target };
      }
      editText(name, name + "RichText");
    }
    if (updatedFields !== fields) patch.fieldTemplates = updatedFields;
  }
  return { matches, patch, count };
}

/** A destination is invisible. Highlight the associated words, even when several
 * identical labels lead to different URLs. */
export function linkSearchRanges(root: Element, search: LinkSearch) {
  const { field, mode, query } = search;
  const fieldRoots = field ? Array.from(root.querySelectorAll<HTMLElement>("[data-field-label]"))
    .filter(el => matchesSearchSpan(field, el) && !el.parentElement?.closest("[data-field-label]")) : [root];
  const ranges = mode === "link" ? fieldRoots.flatMap(el => unlinkedTextMatches(el, query, search.options))
    : Array.from(root.querySelectorAll("a[href]")).flatMap(anchor => {
      // The editor can put the link outside a styled field or inside it.
      if (field && !fieldRoots.some(el => el.contains(anchor) || anchor.contains(el))) return [];
      if (!matchesLink(anchor.getAttribute("href")!, anchor.textContent ?? "", mode, query)) return [];
      const range = document.createRange();
      range.selectNodeContents(anchor);
      return [range];
    });
  return ranges.filter(range => Array.from(range.getClientRects()).some(rect => rect.width && rect.height));
}
