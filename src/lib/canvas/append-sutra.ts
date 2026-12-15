import type { CardFieldValues } from "../types";
import { inlineValueHtml } from "./template-value-html";

const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/\n/g, "<br>");
export function linkedFieldHtml(value: { text: string; href?: string; richText?: string }) {
  const text = value.richText ? inlineValueHtml(value.richText) : escape(value.text);
  if (/<a\b/i.test(text)) return text;
  return value.href && /^https?:\/\//i.test(value.href)
    ? `<a href="${escape(value.href)}" target="_blank" rel="noopener noreferrer">${text}</a>` : text;
}

export function sutraMeaningHtml(meaning: string, position: "below" | "beside", meaningScale: number, meaningColor?: string) {
  const color = meaningColor && /^#[0-9a-f]{6}$/i.test(meaningColor) ? `; color: ${meaningColor}` : "";
  const scale = Math.max(50, Math.min(100, meaningScale));
  return `${position === "beside" ? " — " : "<br>"}<span data-sutra-meaning="true" data-sutra-meaning-scale="${scale}" style="font-size: ${scale}%${color}">${escape(meaning)}</span>`;
}

/** Append to the current editable value; each result retains its own source link. */
export function appendSutra(current: CardFieldValues[string] | undefined, next: { text: string; href: string; delimiter?: string; meaning?: string; meaningPosition?: "below" | "beside"; meaningScale?: number; meaningColor?: string }): CardFieldValues[string] {
  const { delimiter = ", ", meaning, meaningPosition = "below", meaningScale = 80, meaningColor, ...value } = next;
  const text = meaning ? `${value.text}${meaningPosition === "beside" ? " — " : "\n"}${meaning}` : value.text;
  const html = linkedFieldHtml(value) + (meaning ? sutraMeaningHtml(meaning, meaningPosition, meaningScale, meaningColor) : "");
  if (!current?.text.trim()) return { ...current, ...value, text, richText: html };
  const previous = linkedFieldHtml(current);
  return {
    ...current,
    text: `${current.text}${delimiter}${text}`,
    href: undefined,
    richText: `${previous}${escape(delimiter)}${html}`,
  };
}
