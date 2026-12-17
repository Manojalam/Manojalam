import type { ExportFormat } from "./types";

type Extension = ExportFormat | "vidyamap.json" | "md" | "txt" | "html" | "pptx";

/** The editable suggestion still uses each format's original naming rules until changed. */
export function exportNameOverride(value: string | undefined, suggestion: string | undefined) {
  const name = value?.trim();
  return name && name !== suggestion?.trim() ? name : undefined;
}

/** Leave each format's existing automatic naming rule in charge when blank. */
export function customExportStem(value?: string): string | undefined {
  const stem = value?.trim()
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-")
    .replace(/[. ]+$/, "")
    .replace(/(?:\.(?:png|jpe?g|svg|pdf|pptx|(?:vidyamap\.)?json|md|txt|html))+$/i, "")
    .replace(/^[. ]+|[. ]+$/g, "");
  if (!stem || !/[^.\s-]/.test(stem)) return undefined;
  return /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(stem) ? "_" + stem : stem;
}

export function customExportFilename(value: string | undefined, extension: Extension): string | undefined {
  const stem = customExportStem(value);
  return stem && stem + "." + extension;
}
