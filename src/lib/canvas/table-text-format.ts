import type { BoardCardTemplate, CardTemplateField } from "../types";
import type { CanvasTable } from "./table";

export const TABLE_TEXT_FIELDS = new Set(["fontFamily", "fontSize", "fontWeight", "fontStyle", "textColor", "textHighlightColor", "textAlign", "lineSpacing", "paragraphIndent", "firstLineIndent", "tabSize"]);

/** Update authored HTML throughout a table without changing structure, text or links. */
export function mapTableRichText(table: CanvasTable, format: (html: string) => string): CanvasTable {
  const walk = (value: unknown, key = ""): unknown => {
    if (typeof value === "string") return ["richText", "labelRichText", "labelHeaderRichText", "html", "baseline"].includes(key) ? format(value) : value;
    if (Array.isArray(value)) return value.map(item => walk(item));
    if (!value || typeof value !== "object") return value;
    return Object.fromEntries(Object.entries(value).map(([name, child]) => [name, name === "richCells" && child && typeof child === "object"
      ? Object.fromEntries(Object.entries(child).map(([id, html]) => [id, typeof html === "string" ? format(html) : html]))
      : walk(child, name)]));
  };
  return walk(table) as CanvasTable;
}

/** The table size is the default for unsized fields. Explicit field and group
 * sizes keep the same hierarchy as the template preview. */
export function tableTextTemplate(template: BoardCardTemplate, value: unknown): BoardCardTemplate {
  const overrides = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const keys = Object.keys(overrides);
  if (!keys.length) return template;
  const style = { ...template.style, ...overrides };
  if (keys.length === 1 && keys[0] === "fontSize") return { ...template, style };
  const fields = (items: CardTemplateField[]): CardTemplateField[] => items.map(field => ({ ...field,
    ...(overrides.fontFamily !== undefined ? { fontFamily: String(overrides.fontFamily) } : {}),
    ...(overrides.fontWeight !== undefined ? { bold: overrides.fontWeight === "bold" } : {}),
    ...(overrides.fontStyle !== undefined ? { italic: overrides.fontStyle === "italic" } : {}),
    ...(overrides.textColor !== undefined ? { color: String(overrides.textColor) } : {}),
    ...(overrides.textHighlightColor !== undefined ? { highlightColor: String(overrides.textHighlightColor) } : {}),
    ...(field.parts ? { parts: fields(field.parts) } : {}),
  }));
  return { ...template, style, rows: template.rows.map(row => ({ ...row,
    ...(overrides.lineSpacing !== undefined ? { lineSpacing: Number(overrides.lineSpacing) } : {}),
    ...(overrides.textAlign !== undefined ? { textAlign: overrides.textAlign as typeof row.textAlign } : {}),
    fields: fields(row.fields),
  })) };
}
