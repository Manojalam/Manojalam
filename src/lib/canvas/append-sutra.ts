import type { CardFieldValues } from "../types";
import { inlineValueHtml } from "./template-value-html";

const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/\n/g, "<br>");
export function linkedFieldHtml(value: { text: string; href?: string; richText?: string }) {
  const text = value.richText ? inlineValueHtml(value.richText) : escape(value.text);
  if (/<a\b/i.test(text)) return text;
  return value.href && /^https?:\/\//i.test(value.href)
    ? `<a href="${escape(value.href)}" target="_blank" rel="noopener noreferrer">${text}</a>` : text;
}

/** Append to the current editable value; each result retains its own source link. */
export function appendSutra(current: CardFieldValues[string] | undefined, next: { text: string; href: string; delimiter?: string; meaning?: string }): CardFieldValues[string] {
  const { delimiter = ", ", meaning, ...value } = next;
  const text = meaning ? `${value.text}\n${meaning}\n` : value.text;
  const html = `${linkedFieldHtml(value)}${meaning ? `<br>${escape(meaning)}<br>` : ""}`;
  if (!current?.text.trim()) return { ...current, ...value, text, richText: html };
  const previous = linkedFieldHtml(current);
  return {
    ...current,
    text: `${current.text}${delimiter}${text}`,
    href: undefined,
    richText: `${previous}${escape(delimiter)}${html}`,
  };
}
