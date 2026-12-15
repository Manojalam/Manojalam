import type { BoardCardTemplate, CardFieldValues, CardSection, CardTemplateFieldLink, CardTemplateRow } from "../types";
import { occurrenceIds, valueKey } from "./field-occurrences";

/** Only ordinary text inputs can mirror one another. Links and sūtras own their URLs and rich content. */
export function linkableTemplateFields(rows: CardTemplateRow[]) {
  return rows.flatMap((row, rowIndex) => row.fields
    .flatMap(input => (input.kind === "multipart" ? input.parts ?? [] : [input])
      .map(field => ({ field, parentId: input.kind === "multipart" ? input.id : undefined })))
    .filter(({ field }) => field.kind === "text" || field.kind === "multiline")
    .map(item => ({ ...item, rowId: row.id, rowIndex })));
}

/** Reject circular references and ambiguous destinations, even in imported templates. */
export function normalizeTemplateFieldLinks(rows: CardTemplateRow[], value: unknown): CardTemplateFieldLink[] {
  if (!Array.isArray(value) || !value.length) return [];
  const fields = new Set(linkableTemplateFields(rows).map(({ field }) => field.id));
  const incoming = new Map<string, CardTemplateFieldLink>();
  for (const item of value) {
    if (!item || (item.mode !== "live" && item.mode !== "once")) continue;
    const { from, to, mode } = item;
    if (!fields.has(from) || !fields.has(to) || incoming.has(to)) continue;
    let origin = from;
    while (origin !== to && incoming.has(origin)) origin = incoming.get(origin)!.from;
    if (origin !== to) incoming.set(to, { from, to, mode });
  }
  // Apply chains source first regardless of the order the user added the links.
  const links: CardTemplateFieldLink[] = [];
  for (const link of incoming.values()) {
    const chain: CardTemplateFieldLink[] = [];
    let current: CardTemplateFieldLink | undefined = link;
    while (current) {
      incoming.delete(current.to);
      chain.push(current);
      current = incoming.get(current.from);
    }
    links.push(...chain.reverse());
  }
  return links;
}

/**
 * Each section has its own answers. Fields on the same repeated line use that
 * copy's answers. References across rows always point to the original row.
 * Pass false while typing, true on field commit. Persistence uses "preserve" to
 * keep pending copies live through idle saves without starting new drafts.
 */
export function syncCardSectionLinks(template: BoardCardTemplate, section: CardSection, commit: boolean | "preserve" | "render" = true): CardSection {
  if (!template.fieldLinks?.length) return section;
  const links = normalizeTemplateFieldLinks(template.rows, template.fieldLinks);
  const locations = new Map(linkableTemplateFields(template.rows).map(item => [item.field.id, item]));
  const deleted = new Set(section.deletedRowIds);
  const sync = (original: CardFieldValues, rowId?: string, base?: CardFieldValues) => {
    let values = original;
    for (const { from, to, mode } of links) {
      const { rowId: targetRow, parentId: targetParent } = locations.get(to)!;
      if (rowId === undefined ? deleted.has(targetRow) : targetRow !== rowId) continue;
      const { rowId: sourceRow, parentId: sourceParent } = locations.get(from)!;
      const source = base && sourceRow !== rowId ? base : values;
      // Match parts of the same group by occurrence ID. Across groups or rows,
      // the primary field is the source. Extra answers keep their own values.
      for (const groupId of targetParent ? occurrenceIds(values, targetParent) : [""]) {
        const key = valueKey(to, groupId);
        const sourceKey = valueKey(from, sourceParent === targetParent ? groupId : "");
        const text = (sourceRow !== rowId && deleted.has(sourceRow)) ? "" : source[sourceKey]?.text ?? "";
        const target = values[key];
        const structure = target?.occurrenceIds ? { occurrenceIds: target.occurrenceIds } : {};
        // An explicitly cleared destination stays empty after a one-time copy.
        if (mode === "once") {
          const pending = target?.pendingCopyFrom === from;
          if (!pending && (Object.prototype.hasOwnProperty.call(values, key) || !text.trim())) continue;
          const keepPending = commit === false || (commit !== true && pending);
          if (pending && !text.trim()) {
            if (values === original) values = { ...original };
            if (target.occurrenceIds?.length) values[key] = { text: "", ...structure };
            else delete values[key];
            continue;
          }
          if (pending && keepPending && target.text === text) continue;
          if (values === original) values = { ...original };
          values[key] = { text, ...structure, ...(keepPending ? { pendingCopyFrom: from } : {}) };
          continue;
        }
        // Older live mirrors can have matching text but stale inline typography.
        // Display the linked text with its own field design without rewriting
        // stored answers, one-time copies or the formatting of the source.
        if ((target?.text ?? "") === text && !(commit === "render" && target?.richText)) continue;
        if (values === original) values = { ...original };
        // Transfer only the text. Font and marks come from the destination's design.
        values[key] = { text, ...structure, ...(target?.paragraphStyle ? { paragraphStyle: target.paragraphStyle } : {}) };
      }
    }
    return values;
  };
  const values = sync(section.values);
  let rowRepeats = section.rowRepeats;
  section.rowRepeats?.forEach((repeat, index) => {
    if (deleted.has(repeat.id)) return;
    const linked = sync(repeat.values, repeat.rowId, values);
    if (linked === repeat.values) return;
    if (rowRepeats === section.rowRepeats) rowRepeats = [...section.rowRepeats!];
    rowRepeats![index] = { ...repeat, values: linked };
  });
  return values === section.values && rowRepeats === section.rowRepeats
    ? section : { ...section, values, ...(rowRepeats ? { rowRepeats } : {}) };
}
