import type { Node } from "@xyflow/react";
import { captureShapeFormat } from "./shape-format";

const extraKeys = ["surfaceEffects", "surfaceEffect", "surfaceEffectDepth", "surfaceEffectStrength", "surfaceEffectAngle", "lineSpacing", "paragraphIndent", "firstLineIndent", "tabSize", "background"] as const;
const supported = new Set(["shape", "text", "sticky", "table", "frame", "mindmap", "sanskrit", "shloka", "grammar"]);
const memory = new Map<string, Record<string, unknown>>();
const storageKey = (type: string) => "manojalam-object-style:" + type;

export function captureObjectStyle(data: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries({ ...captureShapeFormat(data), ...Object.fromEntries(extraKeys.map(key => [key, data[key]])) }).filter(([, value]) => value !== undefined).map(([key,value]) => [key, structuredClone(value)]));
}

export function rememberObjectStyle(node: Node): void {
  if (!supported.has(node.type || "")) return;
  const type = node.type!;
  const style = captureObjectStyle(node.data);
  if (JSON.stringify(memory.get(type)) === JSON.stringify(style)) return;
  memory.set(type, style);
  try { localStorage.setItem(storageKey(type), JSON.stringify(style)); } catch { /* Keep the in-memory preference when storage is unavailable. */ }
}

export function withRememberedObjectStyle(node: Node): Node {
  if (!supported.has(node.type || "")) return node;
  const type = node.type!;
  let style = memory.get(type);
  if (!style) {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey(type)) || "null");
      if (saved && typeof saved === "object" && !Array.isArray(saved)) style = captureObjectStyle(saved);
    } catch { /* Invalid or unavailable preferences fall back to normal defaults. */ }
    if (style) memory.set(type, style);
  }
  return style ? { ...node, data: { ...node.data, ...structuredClone(style) } } : node;
}
