import type { LayoutVisualStyle } from "../types";

export function resolveLayoutVisualStyle(d: Record<string, unknown>): LayoutVisualStyle | undefined {
  const style = d.layoutVisualStyle as Partial<LayoutVisualStyle> | undefined;
  if (
    !style
    || typeof style.rootId !== "string"
    || typeof style.fillColor !== "string"
    || typeof style.borderColor !== "string"
    || typeof style.textColor !== "string"
  ) return undefined;
  return style as LayoutVisualStyle;
}

/** Resolve a node's border color: uses explicit borderColor or accent color. */
export function resolveBorderColor(d: Record<string, unknown>): string | undefined {
  const layoutStyle = resolveLayoutVisualStyle(d);
  if (layoutStyle && d.layoutAutoBorder !== false) return layoutStyle.borderColor;
  return (d.borderColor as string) ?? (d.color as string) ?? undefined;
}


/** Match the default border used by freeform object renderers. */
export function renderedBorderColor(type: string | undefined, data: Record<string, unknown>): string | undefined {
  if (type === "table") return typeof data.borderColor === "string" ? data.borderColor : "#94a3b8";
  if (type === "frame") return (data.color as string | undefined) ?? "#6366f1";
  const authored = resolveBorderColor(data);
  if (authored !== undefined) return authored;
  if (type === "shape") return "#4262ff";
  if (type === "mindmap") return "#6366f1";
  if (type === "text") return data.matrixCell ? "#94a3b8" : "transparent";
  return undefined;
}
