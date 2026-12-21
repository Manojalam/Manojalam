import { decorateTemplateValue, valueParagraphStyle, inlineValueHtml, refreshEditedTemplate, valueParagraphOverrides, templateValueText } from "./template-value-html";
import type { BoardCardTemplate, CardTemplateRow, CardTemplateField, CardFieldValues, CardRowRepeat, CardSection } from "../types";
import { normalizeHexColor } from "./custom-colors";
import { TemplateRenderCache } from "./template-render-cache";
import { decodeValueKey, repeatRowValues, rowRepeatMode, valueKeys } from "./field-occurrences";
import { templateInputFields, fieldEntries } from "./template-field-entries";
export { templateInputFields, fieldEntries } from "./template-field-entries";
import { recoverTemplateFieldsInBody, type TemplateFieldAmbiguity } from "./template-field-recovery";
import { normalizeTemplateFieldLinks, syncCardSectionLinks } from "./template-field-links";
export { syncCardSectionLinks } from "./template-field-links";
export type { TemplateFieldAmbiguity } from "./template-field-recovery";

const escapeHtml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const templateColor = (value: unknown, fallback: string) => value === "" ? "" : normalizeHexColor(value) ?? fallback;
const bounded = (value: unknown, fallback: number, min: number, max: number) => typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;

export function newHomeworkTemplate(id: string): BoardCardTemplate {
  return {
    id, name: "Homework card", starter: "homework",
    style: { fillColor: "#ffffff", borderColor: "#6366f1", textColor: "#334155", fontFamily: "", fontSize: 22, lineSpacing: 1.5, width: 800 },
    rows: [
      { id: "question_row", indent: 0, fields: [{ id: "question", label: "Question", color: "#1d4ed8", kind: "multiline" }] },
      { id: "answer_row", indent: 2, fields: [
        { id: "answer", label: "Answer", color: "#15803d", kind: "text" },
        { id: "sutram", label: "Sūtram", color: "#be185d", kind: "sutra" },
        { id: "example", label: "Example", color: "#7e22ce", kind: "text" },
      ] },
      { id: "explanation_row", indent: 2, fields: [
        { id: "explanation", label: "Explanation", color: "#334155", kind: "multiline" },
        { id: "explanation_sutra", label: "Sūtra", color: "#be185d", kind: "sutra" },
      ] },
    ],
  };
}

/** Reopen a saved starter even after its name or fields have been customized. */
export function savedHomeworkTemplate(templates: BoardCardTemplate[] = [], preferredId?: string) {
  const matches = templates.filter(template => template.starter === "homework"
    // Boards saved before starter identity was persisted use these stable IDs.
    || (!template.starter && template.rows.some(row => row.id === "question_row" && row.fields.some(field => field.id === "question"))));
  return matches.find(template => template.id === preferredId) ?? matches.at(-1);
}

export function normalizeCardTemplates(value: unknown): BoardCardTemplate[] {
  if (!Array.isArray(value)) return [];
  const ids = new Set<string>();
  return value.flatMap(item => {
    if (!item || typeof item.id !== "string" || !item.id || ids.has(item.id) || typeof item.name !== "string" || !item.name.trim() || !Array.isArray(item.rows)) return [];
    const fieldIds = new Set<string>();
    const rowIds = new Set<string>();
    const rows: BoardCardTemplate["rows"] = [];
    for (const row of item.rows) {
      if (!row || typeof row.id !== "string" || rowIds.has(row.id) || !Array.isArray(row.fields)) continue;
      rowIds.add(row.id);
      const fields: BoardCardTemplate["rows"][number]["fields"] = [];
      const readFields = (source: CardTemplateField[], nested = false): CardTemplateField[] => {
      const fields: CardTemplateField[] = [];
      for (const field of source) {
        if (!field || typeof field.id !== "string" || !field.id || fieldIds.has(field.id) || typeof field.label !== "string") continue;
        fieldIds.add(field.id);
        fields.push({ id: field.id, label: field.label, color: templateColor(field.color, "#334155"), kind: ["link", "multiline", "sutra", "constant", ...(!nested ? ["multipart"] : [])].includes(field.kind) ? field.kind : "text",
          ...(typeof field.copyOnRepeat === "boolean" ? { copyOnRepeat: field.copyOnRepeat } : {}),
          ...Object.fromEntries((["prefix", "suffix", "separator"] as const).filter(key => typeof field[key] === "string").map(key => [key, field[key]])),
          ...Object.fromEntries((["repeatable", "copyOnFieldRepeat", "showWhenEmpty", "spaceAfter"] as const).filter(key => typeof field[key] === "boolean").map(key => [key, field[key]])),
          ...(typeof field.maxOccurrences === "number" && Number.isSafeInteger(field.maxOccurrences) && field.maxOccurrences > 0 ? { maxOccurrences: field.maxOccurrences } : {}),
          ...(field.rowRepeatMode === "copy" || field.rowRepeatMode === "structure" || field.rowRepeatMode === "fresh" ? { rowRepeatMode: field.rowRepeatMode } : {}),
          ...(field.kind === "multipart" && !nested ? { parts: readFields(Array.isArray(field.parts) ? field.parts : [], true) } : {}),
          ...(field.kind === "constant" ? { constantText: typeof field.constantText === "string" ? field.constantText : "", ...(field.constantAlways === true ? { constantAlways: true } : {}), ...(typeof field.constantWhenFieldId === "string" && field.constantWhenFieldId ? { constantWhenFieldId: field.constantWhenFieldId } : {}) } : {}),
          ...(typeof field.fontFamily === "string" && field.fontFamily ? { fontFamily: field.fontFamily } : {}),
          ...(typeof field.fontSize === "number" && Number.isFinite(field.fontSize) ? { fontSize: bounded(field.fontSize, 22, 8, 100) } : {}),
          ...Object.fromEntries((["strike", "superscript", "subscript"] as const).filter(key => typeof field[key] === "boolean").map(key => [key, field[key]])),
          ...(typeof field.highlightColor === "string" ? { highlightColor: normalizeHexColor(field.highlightColor) || "" } : {}),
          ...(typeof field.bold === "boolean" ? { bold: field.bold } : {}), ...(typeof field.italic === "boolean" ? { italic: field.italic } : {}), ...(typeof field.underline === "boolean" ? { underline: field.underline } : {}),
        });
      }
      return fields;
      };
      fields.push(...readFields(row.fields));
      if (fields.length) rows.push({ ...(row.collapsible === true ? { collapsible: true, collapsedByDefault: row.collapsedByDefault === true } : {}),
        ...(typeof row.collapseParentId === "string" && rows.some(parent => parent.id === row.collapseParentId && parent.collapsible) ? { collapseParentId: row.collapseParentId } : {}), id: row.id, indent: bounded(row.indent, 0, 0, 10), fields,
        ...(["left", "center", "right", "justify"].includes(row.textAlign) ? { textAlign: row.textAlign } : {}),
        ...(typeof row.lineSpacing === "number" && Number.isFinite(row.lineSpacing) ? { lineSpacing: bounded(row.lineSpacing, 1.5, 1, 4) } : {}),
      });
    }
    if (!rows.length) return [];
    ids.add(item.id);
    const style = item.style ?? {};
    const fieldLinks = normalizeTemplateFieldLinks(rows, item.fieldLinks);
    return [{ id: item.id, name: item.name.trim(), ...(item.starter === "homework" ? { starter: "homework" as const } : {}), rows, ...(fieldLinks.length ? { fieldLinks } : {}), style: {
      fillColor: templateColor(style.fillColor, "#ffffff"),
      borderColor: templateColor(style.borderColor, "#6366f1"),
      textColor: templateColor(style.textColor, "#334155"),
      fontFamily: typeof style.fontFamily === "string" ? style.fontFamily : "",
      fontSize: bounded(style.fontSize, 22, 8, 100),
      lineSpacing: bounded(style.lineSpacing, 1.5, 1, 4),
      width: bounded(style.width, 800, 240, 2400),
    } }];
  });
}

export function safeCardLink(href: string | undefined): string | undefined {
  if (!href) return undefined;
  try {
    const url = new URL(href.trim());
    return ["https:", "http:", "mailto:"].includes(url.protocol) ? url.href : undefined;
  } catch { return undefined; }
}

/** A pasted step can keep its own design anywhere in the section. Anchor to
 * the original slot so deleting a neighbouring repeat never moves this one. */
export function insertCardRowRepeat(repeats: CardRowRepeat[], rowId: string, anchorId: string, side: "before" | "after",
  id: string, values: CardFieldValues = {}, targetRowId = rowId): CardRowRepeat[] {
  const index = anchorId ? repeats.findIndex(repeat => repeat.id === anchorId) : -1;
  if (anchorId && index < 0) return repeats;
  const anchor = repeats[index];
  const slot = anchor?.anchorRowId ?? anchor?.rowId ?? targetRowId;
  const position = anchor ? anchor.position ?? "after" : side;
  const next = [...repeats];
  // Before the base row means after its preceding copies. After means first
  // among following copies. Within a group the array preserves paste order.
  const at = anchor ? index + (side === "after" ? 1 : 0) : side === "before" ? next.length : 0;
  next.splice(at, 0, { id, rowId, ...(slot !== rowId ? { anchorRowId: slot } : {}),
    position, newLine: true, values: structuredClone(values) });
  return next;
}

/** A block of copies can have a different insertion point from the row supplying the answers. */
export function repeatCardSectionRow(template: BoardCardTemplate, section: CardSection, rowId: string, anchorId: string, side: "before" | "after", id: string, copyContents: boolean, sourceId = anchorId): CardSection {
  const row = template.rows.find(row => row.id === rowId);
  if (!row) return section;
  section = syncCardSectionLinks(template, section);
  const answers = (repeatId: string) => repeatId ? section.rowRepeats?.find(repeat => repeat.id === repeatId)?.values ?? {} : section.values;
  const source = answers(sourceId);
  const values = copyContents ? repeatRowValues(row.fields, source) : {};
  const excluded = new Set(row.fields.flatMap(field => templateInputFields([field])
    .filter(part => rowRepeatMode(field) !== "copy" || rowRepeatMode(part) !== "copy").map(part => part.id)));
  // A one-time link must not undo an explicit instruction to start blank.
  for (const link of template.fieldLinks ?? []) {
    if (link.mode !== "once" || !excluded.has(link.to)) continue;
    const parent = row.fields.find(group => group.kind === "multipart" && group.parts?.some(part => part.id === link.to));
    for (const key of valueKeys(values, link.to, parent?.id)) values[key] ??= { text: "" };
  }
  const repeats = insertCardRowRepeat(section.rowRepeats ?? [], rowId, anchorId, side, id, values);
  const next = syncCardSectionLinks(template, withInsertedRepeats(template, section, repeats, anchorId || rowId, side, [id]));
  if (!copyContents || !section.editedText || typeof DOMParser === "undefined") return next;
  // Generate selective copies from their field values. Cloning the old visible
  // row would also copy excluded text and constants whose dependencies are empty.
  if (excluded.size) return next;
  const body = new DOMParser().parseFromString(renderCardSections(template, [section]).richText, "text/html").body;
  const identity = (element: Element): string[] | undefined => {
    try { return JSON.parse(element.getAttribute("data-field-instance") || "null") ?? undefined; } catch { return undefined; }
  };
  const locate = (repeatId: string) => {
    const fields = new Set(fieldEntries(row, answers(repeatId)).map(entry => entry.field.id));
    const belongs = (element: Element) => { const key = identity(element); return key?.[0] === section.id && key[1] === repeatId && fields.has(key[2]); };
    const paragraphs = Array.from(body.querySelectorAll("p")).filter(paragraph => {
      const spans = Array.from(paragraph.querySelectorAll("[data-field-instance]"));
      return spans.some(belongs) || (!repeatId && !spans.length
        && paragraph.getAttribute("data-template-row") === JSON.stringify([section.id, rowId]));
    });
    return { paragraphs, belongs };
  };
  const { paragraphs, belongs } = locate(sourceId);
  const anchors = sourceId === anchorId ? paragraphs : locate(anchorId).paragraphs;
  if (!paragraphs.length || !anchors.length) return next;
  const copies = paragraphs.map(paragraph => {
    const clone = paragraph.cloneNode(true) as HTMLElement;
    // Legacy rows may contain multiple inline repeats in the same paragraph.
    for (const span of Array.from(clone.querySelectorAll("[data-field-instance]"))) {
      if (!belongs(span)) { span.remove(); continue; }
      const key = identity(span)!;
      span.setAttribute("data-field-instance", JSON.stringify([key[0], id, key[2]]));
    }
    return clone;
  });
  if (side === "before") anchors[0].before(...copies);
  else anchors.at(-1)!.after(...copies);
  return { ...next, editedText: { html: body.innerHTML, baseline: renderCardSection(template, next).richText } };
}

/** Repeat the row design with independent answers on either side of its original. */
export function expandedCardRows(template: BoardCardTemplate, values: CardFieldValues, repeats: CardRowRepeat[] = [], deletedRowIds: string[] = []) {
  return expandedSectionRows(template, { id: "", values, extraRows: [], rowRepeats: repeats, deletedRowIds });
}

export function rowInstanceId(entry: { row: CardTemplateRow; repeatId: string }) {
  return entry.repeatId || entry.row.id;
}

export function expandedSectionRows(template: BoardCardTemplate, section: CardSection) {
  let { values, rowRepeats: repeats = [] } = section;
  const { deletedRowIds, rowOrder } = section;
  if (template.fieldLinks?.length) {
    const linked = syncCardSectionLinks(template, section, "render");
    values = linked.values;
    repeats = linked.rowRepeats ?? [];
  }
  const definitions = new Map(template.rows.map((row, index) => [row.id, { row, rowNumber: index + 1 }]));
  const deleted = new Set(deletedRowIds);
  const groups = new Map<string, { before: CardRowRepeat[]; after: CardRowRepeat[] }>();
  const counts = new Map<string, number>();
  for (const copy of repeats) {
    if (deleted.has(copy.id) || !definitions.has(copy.rowId)) continue;
    const slot = copy.anchorRowId && definitions.has(copy.anchorRowId) ? copy.anchorRowId : copy.rowId;
    const group = groups.get(slot) ?? { before: [], after: [] };
    group[copy.position === "before" ? "before" : "after"].push(copy);
    groups.set(slot, group);
  }
  const expand = (copy: CardRowRepeat) => {
    const copyNumber = (counts.get(copy.rowId) ?? 0) + 1;
    counts.set(copy.rowId, copyNumber);
    return { ...definitions.get(copy.rowId)!, values: copy.values, repeatId: copy.id, copyNumber, newLine: copy.newLine === true };
  };
  const rows = template.rows.flatMap((row, index) => {
    const group = groups.get(row.id);
    const entries = group?.before.map(expand) ?? [];
    if (!deleted.has(row.id)) entries.push({ row, rowNumber: index + 1, values, repeatId: "", copyNumber: 0, newLine: false });
    if (group) for (const copy of group.after) entries.push(expand(copy));
    return entries;
  });
  if (!rowOrder?.length) return rows;
  // Reorder only known rows. A newly added definition keeps its design slot,
  // and stale, duplicated or removed IDs cannot hide or duplicate an answer.
  const byId = new Map(rows.map(entry => [rowInstanceId(entry), entry]));
  if (byId.size !== rows.length) return rows;
  const ordered: typeof rows = [];
  for (const id of new Set(rowOrder)) {
    const entry = byId.get(id);
    if (entry) ordered.push(entry);
  }
  const known = new Set(ordered);
  let index = 0;
  return rows.map(entry => known.has(entry) ? ordered[index++] : entry);
}

/** Repeat and paste follow the visible anchor even after it has been moved. */
export function withInsertedRepeats(template: BoardCardTemplate, section: CardSection, rowRepeats: CardRowRepeat[],
  anchor: string, side: "before" | "after", ids: string[]): CardSection {
  const next = { ...section, rowRepeats };
  if (!section.rowOrder?.length) return next;
  const order = expandedSectionRows(template, { ...section, deletedRowIds: undefined }).map(rowInstanceId);
  const index = order.indexOf(anchor);
  if (index < 0) return next;
  order.splice(index + (side === "after" ? 1 : 0), 0, ...ids);
  return { ...next, rowOrder: order };
}

/** Extra lines use the same section identity as template fields. Their array
 * index stays stable even when preceding blank lines are omitted in read mode. */
export function extraRowFieldId(index: number) { return "@extra:" + index; }
export function extraRowIndex(fieldId: string): number | undefined {
  if (!/^@extra:(0|[1-9]\d*)$/.test(fieldId)) return;
  const index = Number(fieldId.slice(7));
  return Number.isSafeInteger(index) ? index : undefined;
}

/** Escape values and label metadata, and validate link destinations. */
export function renderCardTemplate(template: BoardCardTemplate, values: CardFieldValues = {}, extraRows: string[] = [], repeats: CardRowRepeat[] = [], sectionId = "first", deletedRowIds: string[] = []) {
  return renderCardSection(template, { id: sectionId, values, extraRows, rowRepeats: repeats, deletedRowIds });
}

function renderCardSection(template: BoardCardTemplate, section: CardSection) {
  const { id: sectionId, extraRows } = section;
  const rows = expandedSectionRows(template, section)
    .map(entry => ({ ...entry, fields: fieldEntries(entry.row, entry.values) }));
  const paragraphs: (typeof rows)[] = [];
  for (const entry of rows) {
    if (!entry.fields.some(({ value }) => value?.text.trim())) continue;
    const previous = paragraphs.at(-1);
    if (!previous || previous[0].row.id !== entry.row.id || entry.newLine || previous.at(-1)!.newLine) paragraphs.push([entry]);
    else previous.push(entry);
  }
  const filledExtraRows = extraRows.flatMap((text, index) => text.trim() ? [{ text, index }] : []);
  // New repeats are paragraphs; legacy inline repeats keep their authored layout.
  const textStyle = `color: ${template.style.textColor || "inherit"}; font-size: ${template.style.fontSize}px; font-family: ${escapeHtml((template.style.fontFamily || "inherit").replace(/[;{}<>]/g, ""))};`;
  const richText = paragraphs.map(entries => {
    const row = entries[0].row;
    const fields = entries.map(({ fields: items, repeatId }) => items.map(({ field, value }) => {
      if (!value?.text) return "";
      const text = value.richText ? inlineValueHtml(value.richText) : escapeHtml(value.text).replace(/\r?\n/g, "<br>");
      const href = field.kind === "link" || field.kind === "sutra" ? safeCardLink(value?.href) : undefined;
      // Preserve edge spaces and trailing verse separators outside the link decoration.
      const parts = value.text.match(/^(\s*)([\s\S]*?[^\s\u0964\u0965|])([\s\u0964\u0965|]*)$/);
      const content = value.richText && /<[^>]+>/.test(text) ? (href && !/<a\b/i.test(text) ? `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${text}</a>` : text) : href && parts
        ? `${escapeHtml(parts[1]).replace(/\r?\n/g, "<br>")}<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(parts[2]).replace(/\r?\n/g, "<br>")}</a>${escapeHtml(parts[3]).replace(/\r?\n/g, "<br>")}`
        : text;
      let styledContent = content;
      if (field.bold) styledContent = `<strong>${styledContent}</strong>`;
      if (field.italic) styledContent = `<em>${styledContent}</em>`;
      if (field.underline) styledContent = `<u>${styledContent}</u>`;
      if (field.strike) styledContent = `<s>${styledContent}</s>`;
      if (field.superscript) styledContent = `<sup>${styledContent}</sup>`;
      else if (field.subscript) styledContent = `<sub>${styledContent}</sub>`;
      if (field.highlightColor) styledContent = `<mark style="background-color: ${field.highlightColor}; color: inherit">${styledContent}</mark>`;
      const fontStyle = `; font-size: ${bounded(field.fontSize ?? template.style.fontSize, 22, 8, 100)}px`
        + ((field.fontFamily || template.style.fontFamily) ? `; font-family: ${escapeHtml((field.fontFamily || template.style.fontFamily!).replace(/[;{}<>]/g, ""))}` : "");
      const attributes = { "data-field-instance": JSON.stringify([sectionId, repeatId, field.id]), "data-field-label": decodeValueKey(field.id).fieldId, "data-field-owner": "card:" + template.id, "data-field-name": field.label };
      const style = `color: ${field.color || template.style.textColor || "inherit"}${fontStyle}`;
      return `<span ${Object.entries(attributes).map(([name, value]) => `${name}="${escapeHtml(value)}"`).join(" ")} style="${style}">${decorateTemplateValue(styledContent, attributes, style)}</span>`;
    }).join("")).join("");
    const localParagraph = entries.flatMap(entry => templateInputFields(entry.row.fields).map(field => entry.values[field.id]).filter(Boolean)).map(value => valueParagraphStyle(value.paragraphStyle || "").split(";").filter(rule => !/^\s*(text-align|padding-left|text-indent)\s*:/.test(rule)).join(";")).filter(Boolean).at(-1) || "";
    const rowKey = escapeHtml(JSON.stringify([sectionId, row.id]));
    const parent = row.collapseParentId && template.rows.slice(0, template.rows.indexOf(row)).find(candidate => candidate.id === row.collapseParentId && candidate.collapsible);
    const collapse = ` data-template-row="${rowKey}"${row.collapsible ? ` data-template-collapsible="true" data-template-collapsed="${row.collapsedByDefault === true}"` : ""}${parent ? ` data-template-parent="${escapeHtml(JSON.stringify([sectionId, parent.id]))}"` : ""}`;
    return `<p${collapse} style="${textStyle} text-align: ${row.textAlign || "left"}; white-space: pre-wrap; padding-left: ${row.indent}em; text-indent: 0em; line-height: ${row.lineSpacing ?? template.style.lineSpacing}; ${localParagraph}">${fields}</p>`;
  }).join("") + filledExtraRows.map(({ text, index }) => {
    const instance = escapeHtml(JSON.stringify([sectionId, "", extraRowFieldId(index)]));
    return `<p style="${textStyle} text-align: left; white-space: pre-wrap; line-height: ${template.style.lineSpacing}"><span data-field-instance="${instance}" style="${textStyle}">${escapeHtml(text).replace(/\r?\n/g, "<br>")}</span></p>`;
  }).join("");
  const text = paragraphs.map(entries => entries.map(({ fields }) => fields.map(({ value }) => value?.text ?? "").join("")).join("")).concat(filledExtraRows.map(row => row.text)).join("\n");
  return { richText, text };
}

/** Older cards become the first section without changing any of their answers. */
export function cardSections(data: Record<string, unknown>): CardSection[] {
  const sections = Array.isArray(data.cardSections) ? data.cardSections.filter(section => section && typeof section.id === "string" && section.values && typeof section.values === "object") : [];
  if (sections.length) return sections.map(section => ({ id: section.id, ...(Array.isArray(section.deletedRowIds) ? { deletedRowIds: section.deletedRowIds.filter((id: unknown) => typeof id === "string") } : {}), ...(section.editedText && typeof section.editedText.html === "string" && typeof section.editedText.baseline === "string" ? { editedText: structuredClone(section.editedText) } : {}), values: structuredClone(section.values), extraRows: Array.isArray(section.extraRows) ? section.extraRows.filter((row: unknown) => typeof row === "string") : [],
    ...(Array.isArray(section.rowOrder) ? { rowOrder: section.rowOrder.filter((id: unknown) => typeof id === "string") } : {}),
    ...(Array.isArray(section.rowRepeats) ? { rowRepeats: section.rowRepeats.flatMap((repeat: CardRowRepeat) => repeat && typeof repeat.id === "string" && typeof repeat.rowId === "string" && repeat.values && typeof repeat.values === "object" && !Array.isArray(repeat.values) ? [{
      id: repeat.id, rowId: repeat.rowId,
      ...(typeof repeat.anchorRowId === "string" ? { anchorRowId: repeat.anchorRowId } : {}),
      ...(typeof repeat.newLine === "boolean" ? { newLine: repeat.newLine } : {}),
      ...(repeat.position === "before" || repeat.position === "after" ? { position: repeat.position } : {}),
      values: structuredClone(repeat.values),
    }] : []) } : {}),
  }));
  return [{ id: "first", values: structuredClone((data.cardFieldValues ?? {}) as CardFieldValues), extraRows: Array.isArray(data.cardExtraRows) ? data.cardExtraRows.filter((row: unknown) => typeof row === "string") : [] }];
}

/** Clear an instance's content without detaching its template or changing its structure. */
export function clearTemplateValues(sections: CardSection[]): CardSection[] {
  return sections.map(section => ({
    id: section.id,
    values: {},
    extraRows: section.extraRows.map(() => ""),
    ...(section.rowOrder ? { rowOrder: [...section.rowOrder] } : {}),
    ...(section.rowRepeats ? { rowRepeats: section.rowRepeats.map(repeat => ({ ...repeat, values: {} })) } : {}),
  }));
}

/** Template rows own horizontal layout, including instances edited directly on the canvas. */
function templateRowAlignment(html: string, template: BoardCardTemplate): string {
  const decode = (value: string) => value.replace(/&quot;|&#34;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&");
  return html.replace(/<p\b([^>]*)>([\s\S]*?)<\/p>/gi, (paragraph, attributes: string, content: string) => {
    const key = attributes.match(/data-template-row=(?:"([^"]*)"|'([^']*)')/i);
    let rowId: string | undefined;
    try { rowId = key ? JSON.parse(decode(key[1] ?? key[2]))[1] : undefined; } catch { /* Legacy markup can still identify its field. */ }
    const field = content.match(/data-field-label=(?:"([^"]*)"|'([^']*)')/i);
    const row = template.rows.find(row => row.id === rowId) ?? (!key && field
      ? template.rows.find(row => templateInputFields(row.fields).some(input => input.id === decode(field[1] ?? field[2]))) : undefined);
    if (!row) return paragraph;
    const style = attributes.match(/\sstyle=(?:"([^"]*)"|'([^']*)')/i);
    const kept = (style?.[1] ?? style?.[2] ?? "").split(";").filter(rule => !/^\s*(text-align|padding-left|text-indent|font-size|font-family)\s*:/i.test(rule)).join(";");
    const next = attributes.replace(/\sstyle=(?:"[^"]*"|'[^']*')/i, "");
    const font = `font-size: ${template.style.fontSize}px; font-family: ${escapeHtml((template.style.fontFamily || "inherit").replace(/[;{}<>]/g, ""))}`;
    return '<p' + next + ' style="' + kept + '; ' + font + '; text-align: ' + (row.textAlign || "left") + '; padding-left: ' + row.indent + 'em; text-indent: 0em">' + content + '</p>';
  });
}

const renderedSections = new TemplateRenderCache();

export function renderCardSections(template: BoardCardTemplate, sections: CardSection[]) {
  return renderedSections.render(JSON.stringify([template, sections]), typeof DOMParser === "undefined" ? null : DOMParser, () => {
    const content = sections.map(section => {
      const generated = renderCardSection(template, section);
      if (!section.editedText) return generated;
      const { html, baseline } = section.editedText;
      const legacyExtras = section.extraRows.length && !baseline.includes("@extra:")
        ? section.extraRows.map((_, i) => JSON.stringify([section.id, "", extraRowFieldId(i)])) : undefined;
      const constants = new Set(template.rows.flatMap(row => templateInputFields(row.fields)).filter(field => field.kind === "constant").map(field => field.id));
      const richText = templateRowAlignment(refreshEditedTemplate(html, baseline, generated.richText, constants, legacyExtras, !!section.rowOrder?.length), template);
      return { richText, text: templateValueText(richText) };
    }).filter(section => section.text.trim());
    return {
      richText: content.map(section => section.richText).join(`<p data-template-section-separator="true" style="line-height: ${template.style.lineSpacing}"><br></p>`),
      text: content.map(section => section.text).join("\n\n"),
    };
  });
}

export function cardTemplateNodeData(template: BoardCardTemplate, values: CardFieldValues = {}, extraRows: string[] = [], sections: CardSection[] = [{ id: "first", values, extraRows }]) {
  if (template.fieldLinks?.length) sections = sections.map(section => syncCardSectionLinks(template, section, "preserve"));
  const first = sections[0] ?? { values, extraRows };
  return {
    ...renderCardSections(template, sections),
    cardSections: structuredClone(sections),
    cardExtraRows: [...first.extraRows],
    cardTemplateId: template.id,
    cardTemplateSnapshot: structuredClone(template),
    cardFieldValues: structuredClone(first.values),
  };
}

export function detachCardTemplateData(data: Record<string, unknown>) {
  const next = { ...data };
  if (data.templateExtraText || data.templateExtraRichText) {
    next.text = [data.text, data.templateExtraText].filter(Boolean).join("\n");
    next.richText = [data.richText, data.templateExtraRichText].filter(Boolean).join("");
    delete next.templateExtraText;
    delete next.templateExtraRichText;
  }
  delete next.cardTemplateId;
  delete next.cardTemplateSnapshot;
  delete next.cardFieldValues;
  delete next.cardExtraRows;
  delete next.cardSections;
  return next;
}

/** Capture inline edits back into values while retaining any freely authored content/layout. */
export function cardSectionsFromText(template: BoardCardTemplate, sections: CardSection[], html: string): CardSection[] {
  if (typeof DOMParser === "undefined") return sections;
  const body = new DOMParser().parseFromString(html, "text/html").body;
  recoverTemplateFieldsInBody(body, template, sections, templateInputFields);
  const next = structuredClone(sections);
  const inputFields = template.rows.flatMap(row => templateInputFields(row.fields)).filter(field => field.kind !== "constant");
  const parentIds = new Map(template.rows.flatMap(row => row.fields.flatMap(group => group.kind === "multipart"
    ? (group.parts ?? []).map(part => [part.id, group.id] as const) : [])));
  const withoutParagraphOverrides = (values: CardFieldValues): CardFieldValues => Object.fromEntries(Object.entries(values).map(([id, value]) => [id, { ...value, paragraphStyle: undefined }]));
  const defaults = new DOMParser().parseFromString(sections.map(section => renderCardSection(template, {
    ...section, values: withoutParagraphOverrides(section.values),
    rowRepeats: section.rowRepeats?.map(repeat => ({ ...repeat, values: withoutParagraphOverrides(repeat.values) })),
  }).richText).join(""), "text/html").body;
  // A repeated card can contain hundreds of fields. Scan each document once,
  // rather than searching the entire card for every field and every repeated row.
  const indexFields = (root: HTMLElement) => {
    const all = Array.from(root.querySelectorAll<HTMLElement>("[data-field-instance]"));
    const first = new Map<string, HTMLElement>();
    const outer = new Map<string, HTMLElement[]>();
    for (const span of all) {
      const key = span.dataset.fieldInstance!;
      if (!first.has(key)) first.set(key, span);
      if (span.parentElement?.closest("[data-field-instance]")) continue;
      const fragments = outer.get(key);
      if (fragments) fragments.push(span); else outer.set(key, [span]);
    }
    return { all, first, outer };
  };
  const editedFields = indexFields(body), defaultFields = indexFields(defaults);
  // Find/replace also passes through this capture path. Keep the editable
  // answers in sync with their displayed paragraphs in each section.
  for (const section of next) section.extraRows.forEach((_, index) => {
    const key = JSON.stringify([section.id, "", extraRowFieldId(index)]);
    const fragments = editedFields.outer.get(key);
    if (fragments) section.extraRows[index] = fragments.map(span => templateValueText(span.innerHTML)).join("");
  });
  let definitionDefaults: Map<string, HTMLElement> | undefined;
  const defaultFieldStyle = (fieldId: string): HTMLElement | undefined => {
    // Empty fields are absent from rendered defaults. Retyping one still
    // inherits its template typography, rather than creating local formatting.
    if (!definitionDefaults) {
      definitionDefaults = new Map();
      const root = new DOMParser().parseFromString(renderCardTemplate(template,
        Object.fromEntries(inputFields.map(field => [field.id, { text: "x" }]))).richText, "text/html").body;
      for (const span of Array.from(root.querySelectorAll<HTMLElement>("[data-field-label]"))) {
        if (!definitionDefaults.has(span.dataset.fieldLabel!)) definitionDefaults.set(span.dataset.fieldLabel!, span);
      }
    }
    return definitionDefaults.get(fieldId);
  };
  const inheritedHighlights = new Map(inputFields.map(field => {
    const probe = body.ownerDocument.createElement("span");
    probe.style.backgroundColor = field.highlightColor || "";
    return [field, probe.style.backgroundColor] as const;
  }));
  for (const section of next) for (const entry of [{ id: "", values: section.values }, ...(section.rowRepeats ?? [])]) {
    for (const field of inputFields) for (const id of valueKeys(entry.values, field.id, parentIds.get(field.id))) {
      const key = JSON.stringify([section.id, entry.id, id]);
      const inheritedHighlight = inheritedHighlights.get(field);
      const fragments = editedFields.outer.get(key) ?? [], original = defaultFields.outer.get(key)?.[0];
      if (!fragments.length && !original) continue;
      const inherited = original ?? defaultFieldStyle(field.id);
      const local = fragments.map(fragment => {
        const clone = fragment.cloneNode(true) as HTMLElement;
        for (const element of [clone, ...Array.from(clone.querySelectorAll<HTMLElement>("span"))]) {
          for (const attribute of Array.from(element.attributes)) if (attribute.name.startsWith("data-field-")) element.removeAttribute(attribute.name);
          if (inherited) for (const property of Array.from(element.style)) if (element.style.getPropertyValue(property) === inherited.style.getPropertyValue(property)) element.style.removeProperty(property);
          if (!element.getAttribute("style")) element.removeAttribute("style");
        }
        // TipTap moves bold/italic/link marks outside the label span. Keep those local marks.
        // Template marks remain inherited. An explicitly removed mark needs a local normal override.
        for (const [tag, enabled, property, normal] of [["strong", field.bold, "font-weight", "normal"], ["em", field.italic, "font-style", "normal"], ["u", field.underline, "text-decoration", "none"], ["s", field.strike, "text-decoration", "none"], ["sup", field.superscript, "vertical-align", "baseline"], ["sub", field.subscript, "vertical-align", "baseline"]] as const) {
          if (!enabled) continue;
          const marked = fragment.closest(tag) || fragment.querySelector(tag);
          if (!marked) clone.style.setProperty(property, normal);
          clone.querySelectorAll(tag).forEach(mark => mark.replaceWith(...Array.from(mark.childNodes)));
        }
        if (inheritedHighlight) {
          if (!fragment.closest("mark") && !fragment.querySelector("mark")) clone.style.backgroundColor = "transparent";
          clone.querySelectorAll<HTMLElement>("mark").forEach(mark => { if (mark.style.backgroundColor === inheritedHighlight) mark.replaceWith(...Array.from(mark.childNodes)); });
        }
        let result = clone.outerHTML;
        let parent = fragment.parentElement;
        while (parent && parent.tagName !== "P" && parent !== body) {
          if (["STRONG", "EM", "U", "S", "A", "MARK", "SUP", "SUB"].includes(parent.tagName) && !(parent.tagName === "STRONG" && field.bold) && !(parent.tagName === "EM" && field.italic) && !(parent.tagName === "U" && field.underline) && !(parent.tagName === "S" && field.strike) && !(parent.tagName === "SUP" && field.superscript) && !(parent.tagName === "SUB" && field.subscript) && !(parent.tagName === "MARK" && inheritedHighlight === parent.style.backgroundColor)) { const wrapper = parent.cloneNode(false) as HTMLElement; wrapper.innerHTML = result; result = wrapper.outerHTML; }
          parent = parent.parentElement;
        }
        return { html: result, paragraph: fragment.closest("p") };
      });
      const richText = inlineValueHtml(local.map((item, index) => (index && item.paragraph !== local[index - 1].paragraph ? "<br>" : "") + item.html).join(""));
      const paragraph = fragments[0]?.closest("p"), baseParagraph = inherited?.closest("p");
      const paragraphStyle = valueParagraphOverrides(paragraph?.getAttribute("style") || "", baseParagraph?.getAttribute("style") || "");
      entry.values[id] = { ...entry.values[id], text: templateValueText(richText), richText, paragraphStyle: paragraphStyle || undefined };
    }
  }
  // New text can inherit the preceding constant's mark when typed at the end of a line.
  // Keep those authored additions independent rather than letting a constant refresh erase them.
  const constants = new Set(template.rows.flatMap(row => templateInputFields(row.fields)).filter(field => field.kind === "constant").map(field => field.id));
  let activeLiterals: Set<string> | undefined;
  for (const span of editedFields.all) {
    const label = span.dataset.fieldLabel || "";
    if (!constants.has(label) && !label.startsWith("@literal:")) continue;
    const original = defaultFields.first.get(span.dataset.fieldInstance!);
    if (original && span.textContent !== original.textContent) {
      for (const attr of Array.from(span.attributes)) if (attr.name.startsWith("data-field-")) span.removeAttribute(attr.name);
    } else if (label.startsWith("@literal:")) {
      // A whole-board replacement can empty an answer while leaving its
      // generated commas and brackets in the captured HTML. Drop only those
      // no longer supplied by the design, preserving any hand-edited text.
      if (!activeLiterals) {
        activeLiterals = new Set();
        for (const section of next) for (const entry of expandedSectionRows(template, section)) {
          for (const { field } of fieldEntries(entry.row, entry.values)) {
            if (field.id.startsWith("@literal:")) activeLiterals.add(JSON.stringify([section.id, entry.repeatId, field.id]));
          }
        }
      }
      if (!activeLiterals.has(span.dataset.fieldInstance!)) span.remove();
    }
  }
  const chunks = new Map(next.map(section => [section.id, ""]));
  let active = next[0]?.id;
  for (const element of Array.from(body.children)) {
    if (element.hasAttribute("data-template-section-separator")) continue;
    const mark = element.querySelector<HTMLElement>("[data-field-instance]");
    if (mark) { try { const id = JSON.parse(mark.dataset.fieldInstance!)[0]; if (chunks.has(id)) active = id; } catch { /* Unrecognized pasted labels remain ordinary text. */ } }
    if (active) chunks.set(active, chunks.get(active)! + element.outerHTML);
  }
  // Only remove rows that were actually rendered before this edit. Empty,
  // unfilled rows and collapsed rows must remain available in the form.
  // Read identities after constant edits above, which can remove their labels.
  const presentFields = new Set(editedFields.all.flatMap(span => span.hasAttribute("data-field-instance") ? [span.dataset.fieldInstance!] : []));
  const rowFields = new Map(template.rows.map(row => [row, templateInputFields(row.fields)]));
  for (const section of next) {
    const previous = sections.find(item => item.id === section.id)!;
    const before = new DOMParser().parseFromString(previous.editedText?.html ?? renderCardSection(template, previous).richText, "text/html").body;
    const previousFields = new Set(Array.from(before.querySelectorAll<HTMLElement>("[data-field-instance]")).map(span => span.dataset.fieldInstance!));
    const repeatValues = new Map(section.rowRepeats?.map(copy => [copy.id, copy.values]));
    const present = (fields: ReadonlySet<string>, row: CardTemplateRow, repeatId: string) => {
      const values = repeatValues.get(repeatId) ?? section.values;
      return rowFields.get(row)!.some(field => valueKeys(values, field.id, parentIds.get(field.id))
        .some(id => fields.has(JSON.stringify([section.id, repeatId, id]))));
    };
    const deleted = new Set(section.deletedRowIds ?? []);
    for (const repeat of section.rowRepeats ?? []) {
      const row = template.rows.find(row => row.id === repeat.rowId);
      if (!row) continue;
      if (present(presentFields, row, repeat.id)) deleted.delete(repeat.id);
      else if (present(previousFields, row, repeat.id)) deleted.add(repeat.id);
    }
    for (const row of template.rows) {
      if (present(presentFields, row, "")) deleted.delete(row.id);
      else if (present(previousFields, row, "")) deleted.add(row.id);
    }
    section.deletedRowIds = [...deleted];
  }
  // The captured HTML still shows the old destination. Keep that exact value in
  // the baseline so refreshEditedTemplate can update it without losing free text.
  const capturedTemplate = template.fieldLinks?.length ? { ...template, fieldLinks: undefined } : template;
  for (const section of next) section.editedText = { html: chunks.get(section.id) || "", baseline: renderCardSection(capturedTemplate, section).richText };
  return template.fieldLinks?.length ? next.map(section => syncCardSectionLinks(template, section)) : next;
}

/** Explicitly recognize old visible text without scanning or modifying other objects. */
export function recoverCardSections(template: BoardCardTemplate, sections: CardSection[]): {
  sections: CardSection[]; recoveredCount: number; ambiguities: TemplateFieldAmbiguity[];
} {
  let recoveredCount = 0;
  const ambiguities: TemplateFieldAmbiguity[] = [];
  if (typeof DOMParser === "undefined") return { sections, recoveredCount, ambiguities };
  const recovered = sections.map(section => {
    if (!section.editedText?.html) return section;
    const body = new DOMParser().parseFromString(section.editedText.html, "text/html").body;
    const result = recoverTemplateFieldsInBody(body, template, [section], templateInputFields);
    ambiguities.push(...result.ambiguities);
    recoveredCount += result.recoveredCount;
    return result.recoveredCount ? cardSectionsFromText(template, [section], body.innerHTML)[0] : section;
  });
  return { sections: recoveredCount ? recovered : sections, recoveredCount, ambiguities };
}
