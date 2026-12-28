import { nodePlainText, nodeRichTextPlainText, uniqueNodeTextValues } from "./node-text";

/** Search authored content, never asset URLs, styles, or serialized image data. */
export function boardSearchText(data: Record<string, unknown>): string {
  const values = [nodePlainText(data), ...uniqueNodeTextValues(data)];
  const add = (value: unknown) => { if (typeof value === "string") values.push(value); };
  const addRich = (value: unknown) => { if (typeof value === "string") values.push(nodeRichTextPlainText(value)); };
  const sections = (value: unknown) => {
    if (!Array.isArray(value)) return;
    for (const section of value) {
      if (section?.values && typeof section.values === "object") Object.values(section.values).forEach(add);
    }
  };
  sections(data.cardSections);
  if (Array.isArray(data.tags)) data.tags.forEach(add);
  const table = data.table as { labelHeader?: string; columns?: { name?: string; richText?: string }[]; rows?: { label?: string; labelRichText?: string; cells?: string[]; richCells?: Record<string, string>; templates?: Record<string, { sections?: unknown }> }[] } | undefined;
  if (table) {
    add(table.labelHeader);
    table.columns?.forEach(column => { add(column.name); addRich(column.richText); });
    table.rows?.forEach(row => {
      add(row.label); addRich(row.labelRichText);
      row.cells?.forEach(add);
      Object.values(row.richCells ?? {}).forEach(addRich);
      Object.values(row.templates ?? {}).forEach(card => sections(card.sections));
    });
  }
  return values.filter(Boolean).join(" ").replace(/\s+/gu, " ").trim();
}

export interface SearchOptions {
  wholeWord?: boolean;
  matchCase?: boolean;
}

export function normalizeBoardSearch(value: string, options?: SearchOptions): string {
  const normalized = value.normalize("NFC").replace(/\s+/gu, " ").trim();
  return options?.matchCase ? normalized : normalized.toLocaleLowerCase();
}

// Include Devanagari vowel signs, virama, visarga and joiners in the word.
// Inspect up to two UTF-16 units on each side to handle astral letters too.
const wordBefore = /[\p{L}\p{M}\p{N}\p{Pc}\u200c\u200d]$/u;
const wordAfter = /^[\p{L}\p{M}\p{N}\p{Pc}\u200c\u200d]/u;

/** Both inputs are already normalized. Keep literal searches fast and safe for punctuation. */
export function* searchMatchStarts(text: string, needle: string, options?: SearchOptions) {
  if (!needle) return;
  let from = 0;
  while (from < text.length) {
    const at = text.indexOf(needle, from);
    if (at === -1) break;
    const end = at + needle.length;
    if (options?.wholeWord && (wordBefore.test(text.slice(Math.max(0, at - 2), at)) || wordAfter.test(text.slice(end, end + 2)))) {
      // A rejected partial match can overlap a later complete word or phrase.
      from = at + 1;
      continue;
    }
    yield at;
    from = end;
  }
}

export function countSearchMatches(text: string, query: string, options?: SearchOptions): number {
  const needle = normalizeBoardSearch(query, options);
  if (!needle) return 0;
  const starts = searchMatchStarts(normalizeBoardSearch(text, options), needle, options);
  let count = 0;
  while (!starts.next().done) count++;
  return count;
}

export function boardSearchMatches(text: string, query: string, options?: SearchOptions): boolean {
  const needle = normalizeBoardSearch(query, options);
  if (!needle) return false;
  const value = normalizeBoardSearch(text, options);
  return options?.wholeWord ? !searchMatchStarts(value, needle, options).next().done : value.includes(needle);
}
