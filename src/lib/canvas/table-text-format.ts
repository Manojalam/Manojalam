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

/** Table-wide style overrides are local; shared template definitions stay intact. */
export function tableTextTemplate(template: BoardCardTemplate, value: unknown): BoardCardTemplate {
  const overrides = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  if (!Object.keys(overrides).length) return template;
  const fields = (items: CardTemplateField[]): CardTemplateField[] => items.map(field => ({ ...field,
    ...(overrides.fontFamily !== undefined ? { fontFamily: String(overrides.fontFamily) } : {}),
    ...(overrides.fontSize !== undefined ? { fontSize: Number(overrides.fontSize) } : {}),
    ...(overrides.fontWeight !== undefined ? { bold: overrides.fontWeight === "bold" } : {}),
    ...(overrides.fontStyle !== undefined ? { italic: overrides.fontStyle === "italic" } : {}),
    ...(overrides.textColor !== undefined ? { color: String(overrides.textColor) } : {}),
    ...(overrides.textHighlightColor !== undefined ? { highlightColor: String(overrides.textHighlightColor) } : {}),
    ...(field.parts ? { parts: fields(field.parts) } : {}),
  }));
  return { ...template, style: { ...template.style, ...overrides }, rows: template.rows.map(row => ({ ...row,
    ...(overrides.lineSpacing !== undefined ? { lineSpacing: Number(overrides.lineSpacing) } : {}),
    ...(overrides.textAlign !== undefined ? { textAlign: overrides.textAlign as typeof row.textAlign } : {}),
    fields: fields(row.fields),
  })) };
}
