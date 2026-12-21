import type { BoardCardTemplate, CardFieldValues, CardSection, CardTemplateField, CardTemplateRow } from "../types";
import { expandedSectionRows, insertCardRowRepeat, rowInstanceId, syncCardSectionLinks, withInsertedRepeats } from "./card-templates";
import { decodeValueKey, valueKey } from "./field-occurrences";
import type { InlineRow } from "./inline-template";
import { isSafeLinkHref } from "./rich-text-link";
import { inlineValueHtml, valueParagraphStyle } from "./template-value-html";

export const TEMPLATE_ROWS_MIME = "application/x-manojalam-template-rows";

type Field = Pick<CardTemplateField, "id" | "label" | "kind"> & { group?: number };
type CopiedRow = { rowId: string; fields: Field[]; values: CardFieldValues };
export type TemplateRowClipboard = { version: 1; rows: CopiedRow[] };
const fieldKinds = new Set<Field["kind"]>(["text", "multiline", "link", "sutra", "multipart", "constant"]);

// The destination owns styling and punctuation. Carry just enough information
// to recognise equivalent fields in a separately created template.
function layout(row: CardTemplateRow): Field[] {
  return row.fields.flatMap(({ id, kind, label, parts, constantText }, index) => [
    { id, kind, label: kind === "constant" ? constantText ?? "" : label },
    ...(parts ?? []).map(part => ({ id: part.id, kind: part.kind, group: index,
      label: part.kind === "constant" ? part.constantText ?? "" : part.label })),
  ]);
}

/** Original rows share one values map. Never copy answers from unselected rows. */
export function copyTemplateRows(template: BoardCardTemplate, rows: InlineRow[], keys: ReadonlySet<string>): TemplateRowClipboard {
  const layouts = new Map(template.rows.map(row => [row.id, layout(row)]));
  const selected = rows.filter(row => keys.has(row.key)).map(row => {
    const fields = layouts.get(row.row.id)!;
    const ids = new Set(fields.filter(field => field.kind !== "constant").map(field => field.id));
    const values = Object.fromEntries(Object.entries(row.values).filter(([key]) => ids.has(decodeValueKey(key).fieldId)));
    return { rowId: row.row.id, fields, values };
  });
  return structuredClone({ version: 1, rows: selected });
}

/** Custom clipboard data can also come from another application. Validate the
 * whole block before accepting it, without falling back to a partial paste. */
export function parseTemplateRows(input: string): TemplateRowClipboard | null {
  try {
    const payload: TemplateRowClipboard = JSON.parse(input);
    if (payload?.version !== 1 || !Array.isArray(payload.rows) || !payload.rows.length) return null;
    for (const row of payload.rows) {
      if (typeof row.rowId !== "string" || !Array.isArray(row.fields) || !row.fields.length
        || !row.values || typeof row.values !== "object" || Array.isArray(row.values)) return null;
      const ids = new Map<string, Field["kind"]>();
      for (const field of row.fields) {
        if (typeof field.id !== "string" || !field.id || ids.has(field.id)
          || typeof field.label !== "string" || !fieldKinds.has(field.kind)
          || (field.group !== undefined && !Number.isSafeInteger(field.group))) return null;
        ids.set(field.id, field.kind);
      }
      for (const [key, value] of Object.entries(row.values)) {
        const kind = ids.get(decodeValueKey(key).fieldId);
        if (!kind || kind === "constant" || typeof value.text !== "string") return null;
        if (value.occurrenceIds !== undefined && (!Array.isArray(value.occurrenceIds)
          || !value.occurrenceIds.every(id => typeof id === "string" && id))) return null;
        if (value.primaryGroupIndex !== undefined && (kind !== "multipart" || !Number.isSafeInteger(value.primaryGroupIndex)
          || value.primaryGroupIndex < 0 || value.primaryGroupIndex > (value.occurrenceIds?.length ?? 0))) return null;
        if (value.href !== undefined && (typeof value.href !== "string" || (value.href && !isSafeLinkHref(value.href)))) return null;
        if (value.richText !== undefined && typeof value.richText !== "string") return null;
        if (value.paragraphStyle !== undefined && typeof value.paragraphStyle !== "string") return null;
        if (value.richText !== undefined) value.richText = inlineValueHtml(value.richText);
        if (value.paragraphStyle !== undefined) value.paragraphStyle = valueParagraphStyle(value.paragraphStyle);
        if (value.sutraSeparator !== undefined && typeof value.sutraSeparator !== "string") return null;
        if (value.sutraSlots !== undefined && (!Number.isSafeInteger(value.sutraSlots) || value.sutraSlots < 1)) return null;
      }
    }
    return payload;
  } catch { return null; }
}

function matchDefinition(source: CopiedRow, layouts: Map<string, Field[]>, anchorId: string) {
  const candidates = [...layouts].filter(([, fields]) => fields.length === source.fields.length
    && fields.every(({ id, kind, label, group }, index) => {
      const from = source.fields[index];
      return from.kind === kind && from.group === group && (id === from.id ||
        (kind === "constant" ? label === from.label : label.trim().normalize().toLowerCase() === from.label.trim().normalize().toLowerCase()));
    }));
  const match = candidates.find(([id]) => id === source.rowId)
    ?? candidates.find(([id]) => id === anchorId)
    ?? (candidates.length === 1 ? candidates[0] : null);
  if (!match) return null;
  const [rowId, fields] = match;
  const mapping = new Map(source.fields.map((field, i) => [field.id, fields[i].id]));
  const values = Object.fromEntries(Object.entries(source.values).map(([key, answer]) => {
    const { fieldId, groupId, occurrenceId } = decodeValueKey(key);
    const value = { ...answer };
    delete value.pendingCopyFrom;
    return [valueKey(mapping.get(fieldId)!, groupId, occurrenceId), value];
  }));
  return { rowId, values };
}

/** Every inserted row gets an independent identity. Unlike Repeat, explicit
 * paste keeps even the fields whose normal repeat rule is "fresh". */
export function pasteTemplateRows(template: BoardCardTemplate, sections: CardSection[], anchor: InlineRow,
  side: "before" | "after", clipboard: TemplateRowClipboard, newId: () => string) {
  const section = sections.find(item => item.id === anchor.sectionId);
  if (!section || !clipboard.rows.length || !expandedSectionRows(template, section)
    .some(item => item.row.id === anchor.row.id && item.repeatId === anchor.repeatId)) return null;
  const layouts = new Map(template.rows.map(row => [row.id, layout(row)]));
  let repeats = section.rowRepeats ?? [];
  const used = new Set([...layouts.keys(), ...repeats.map(row => row.id), ...(section.deletedRowIds ?? [])]);
  const ids: string[] = [];
  for (const row of clipboard.rows) {
    const mapped = matchDefinition(row, layouts, anchor.row.id);
    if (!mapped) return null;
    const id = newId();
    if (!id || used.has(id)) return null;
    used.add(id);
    repeats = insertCardRowRepeat(repeats, mapped.rowId, ids.at(-1) ?? anchor.repeatId,
      ids.length ? "after" : side, id, mapped.values, anchor.row.id);
    ids.push(id);
  }
  const next = syncCardSectionLinks(template, withInsertedRepeats(template, section, repeats, rowInstanceId(anchor), side, ids), "preserve");
  return { ids, sections: sections.map(item => item === section ? next : item) };
}
