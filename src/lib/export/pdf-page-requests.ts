import { mergeBoardPdfPages } from "./pdf-merge";

/** Keep each native render within the server's existing request limits. */
export async function requestNativePdfHtml(html: string, signal?: AbortSignal): Promise<Uint8Array> {
  signal?.throwIfAborted();
  const source = new Blob([html]);
  if (source.size > 40_000_000) throw new Error("This content is too large for vector PDF. Use the image PDF fallback.");
  const compressed = await new Response(source.stream().pipeThrough(new CompressionStream("gzip"))).blob();
  signal?.throwIfAborted();
  if (compressed.size > 4_000_000) throw new Error("This content is too large for vector PDF. Use the image PDF fallback.");
  const response = await fetch("/api/export-pdf", {
    method: "POST", headers: { "content-type": "application/gzip" }, body: compressed, signal,
  });
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    signal?.throwIfAborted();
    throw new Error(error?.message || "PDF export failed. Retry or use the image PDF fallback.");
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  signal?.throwIfAborted();
  return bytes;
}

export interface NativePdfPageRequestsOptions {
  pageCount: number;
  /** Called only after the previous page has finished rendering. */
  preparePage: (index: number) => Promise<string>;
  title?: string;
  signal?: AbortSignal;
  onProgress?: (completed: number, total: number) => void;
}

/** Retain PDF bytes, not all pages' embedded-font HTML, until the final merge. */
export async function renderNativePdfPages(options: NativePdfPageRequestsOptions): Promise<Uint8Array> {
  if (!Number.isSafeInteger(options.pageCount) || options.pageCount < 1) throw new RangeError("Select at least one object for PDF export.");
  const pages: Uint8Array[] = [];
  for (let index = 0; index < options.pageCount; index++) {
    options.signal?.throwIfAborted();
    try {
      const html = await options.preparePage(index);
      pages.push(await requestNativePdfHtml(html, options.signal));
      options.onProgress?.(index + 1, options.pageCount);
    } catch (error) {
      options.signal?.throwIfAborted();
      if (error instanceof Error && error.name === "AbortError") throw error;
      const detail = error instanceof Error ? error.message : "PDF export failed.";
      throw new Error(`Page ${index + 1} of ${options.pageCount}: ${detail}`, { cause: error });
    }
  }
  options.signal?.throwIfAborted();
  return mergeBoardPdfPages(pages, { title: options.title, signal: options.signal });
}
