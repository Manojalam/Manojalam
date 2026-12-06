/** Sūtra and meaning are sibling runs, so retain their common inherited size. */
export function sutraMeaningFontSize(sutraSize: unknown, scale = 80): string {
  const ratio = (Number.isFinite(scale) ? Math.max(50, Math.min(100, scale)) : 80) / 100;
  const match = typeof sutraSize === "string" && sutraSize.trim().match(/^(\d+(?:\.\d+)?)(px|pt|em|rem|%)$/i);
  if (!match) return `${ratio * 100}%`;
  return `${Number((Number(match[1]) * ratio).toFixed(4))}${match[2]}`;
}
