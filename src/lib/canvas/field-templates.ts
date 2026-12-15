import { cardSections, normalizeCardTemplates, renderCardSections } from "./card-templates";
import type { TableTemplateContent } from "./table";

const fieldViews = new WeakMap<object, Record<string, TableTemplateContent>>();

/** Keep each independently editable field usable when its saved design goes away. */
export function readFieldTemplates(data: Record<string, unknown>): Record<string, TableTemplateContent> {
  const source = data.fieldTemplates;
  if (!source || typeof source !== "object" || Array.isArray(source)) return {};
  const cached = fieldViews.get(source);
  if (cached) return cached;
  const result: Record<string, TableTemplateContent> = {};
  for (const [field, raw] of Object.entries(source)) {
    if (!/^[a-z][A-Za-z]*$/.test(field) && !field.startsWith("sector:")) continue;
    const template = normalizeCardTemplates([raw?.template])[0];
    if (!template) continue;
    result[field] = { template, sections: cardSections({ cardSections: raw.sections }), independent: true };
  }
  fieldViews.set(source, result);
  return result;
}

/** Include independently rendered field text in search, outlines and slides. */
export function additionalTemplateText(data: Record<string, unknown>): string {
  const extra = typeof data.templateExtraText === "string" ? data.templateExtraText : "";
  if (!data.fieldTemplates) return extra;
  return [extra, ...Object.values(readFieldTemplates(data)).map(card => renderCardSections(card.template, card.sections).text)]
    .filter(Boolean).join("\n");
}
