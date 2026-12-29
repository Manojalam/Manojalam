import { matchesPrintSheet, mergeBoardPdfPages, type RenderedPdfSheet } from "./pdf-merge";

class SplitBatchError extends Error {}
const tooLarge = "This content is too large for vector PDF. Use the image PDF fallback.";

/** Keep each native render within the server's existing request limits. */
export async function requestNativePdfHtml(html: string, signal?: AbortSignal): Promise<Uint8Array> {
  signal?.throwIfAborted();
  const source = new Blob([html]);
  if (source.size > 40_000_000) throw new SplitBatchError(tooLarge);
  const compressed = await new Response(source.stream().pipeThrough(new CompressionStream("gzip"))).blob();
  signal?.throwIfAborted();
  if (compressed.size > 4_000_000) throw new SplitBatchError(tooLarge);
  const response = await fetch("/api/export-pdf", {
    method: "POST", headers: { "content-type": "application/gzip" }, body: compressed, signal,
  });
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    signal?.throwIfAborted();
    const message = error?.message || "PDF export failed. Retry or use the image PDF fallback.";
    // A combined job may exceed the renderer's size, word or time limits.
    // Never fan out authentication, quota, font or connectivity failures.
    if ([413, 500, 504].includes(response.status)) throw new SplitBatchError(message);
    throw new Error(message);
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  signal?.throwIfAborted();
  return bytes;
}

/** Keep completed jobs in memory only. A six-sheet PDF shares fonts, so charge
 * and evict its bytes once, even when only one sheet was recently reused. */
export class NativePdfPageCache {
  private readonly batches = new Map<Uint8Array, readonly (string | undefined)[]>();
  private size = 0;

  constructor(private readonly maxBytes = 32_000_000) {}

  get(key: string): RenderedPdfSheet | undefined {
    for (const [bytes, keys] of this.batches) {
      const index = keys.indexOf(key);
      if (index === -1) continue;
      this.batches.delete(bytes);
      this.batches.set(bytes, keys);
      return { bytes, index, count: keys.length };
    }
  }

  remember(bytes: Uint8Array, keys: readonly (string | undefined)[]) {
    if (bytes.length > this.maxBytes || !keys.some(Boolean)) return;
    this.batches.set(bytes, keys);
    this.size += bytes.length;
    for (const oldest of this.batches.keys()) {
      if (this.size <= this.maxBytes && this.batches.size <= 128) break;
      this.batches.delete(oldest);
      this.size -= oldest.length;
    }
  }
}

export interface NativePdfPageRequestsOptions<T = string> {
  pageCount: number;
  preparePage: (index: number) => Promise<T>;
  /** Without a document builder each page is already a complete HTML document. */
  createDocument?: (pages: readonly T[]) => string;
  sourceLength?: (page: T) => number;
  placement?: (page: T) => { pageWidth: number; pageHeight: number };
  cache?: NativePdfPageCache;
  cacheKey?: (page: T) => Promise<string | undefined>;
  title?: string;
  signal?: AbortSignal;
  onProgress?: (completed: number, total: number) => void;
}

/** Bound preparation and rendering to a small group. Keep only PDF bytes for
 * finished groups so even a cancelled export can reuse validated sheets. */
export async function renderNativePdfPages<T = string>(options: NativePdfPageRequestsOptions<T>): Promise<Uint8Array> {
  if (!Number.isSafeInteger(options.pageCount) || options.pageCount < 1) throw new RangeError("Select at least one object for PDF export.");
  type Pending = { page: T; key?: string; position: number };
  const pages: RenderedPdfSheet[] = [];
  let completed = 0;
  const finish = (position: number, sheet: RenderedPdfSheet) => {
    options.signal?.throwIfAborted();
    pages[position] = sheet;
    options.onProgress?.(++completed, options.pageCount);
  };
  const fail = (error: unknown, first: number, last = first): never => {
    options.signal?.throwIfAborted();
    if (error instanceof Error && error.name === "AbortError") throw error;
    const detail = error instanceof Error ? error.message : "PDF export failed.";
    const label = first === last ? `Page ${first + 1}` : `Pages ${first + 1}–${last + 1}`;
    throw new Error(`${label} of ${options.pageCount}: ${detail}`, { cause: error });
  };
  async function render(batch: Pending[]): Promise<void> {
    options.signal?.throwIfAborted();
    let bytes: Uint8Array;
    try {
      const html = options.createDocument ? options.createDocument(batch.map(item => item.page)) : String(batch[0].page);
      bytes = await requestNativePdfHtml(html, options.signal);
      const { PDFDocument } = await import("pdf-lib");
      const doc = await PDFDocument.load(bytes);
      if (doc.getPageCount() !== batch.length) throw new SplitBatchError("Unexpected PDF page count. Retry the export.");
      const placement = options.placement;
      if (placement && batch.some(({ page }, index) => !matchesPrintSheet(doc.getPage(index), placement(page)))) {
        throw new SplitBatchError("Unexpected PDF page dimensions. Retry the export.");
      }
    } catch (error) {
      if (batch.length > 1 && error instanceof SplitBatchError) {
        const middle = Math.ceil(batch.length / 2);
        await render(batch.slice(0, middle));
        return render(batch.slice(middle));
      }
      return fail(error, batch[0].position, batch[batch.length - 1].position);
    }
    options.signal?.throwIfAborted();
    options.cache?.remember(bytes, batch.map(item => item.key));
    batch.forEach(({ position }, index) => finish(position, { bytes, index, count: batch.length }));
  }
  // Overlap the next group's DOM work with the current upload and print. Only
  // one request is ever active, and a failure cannot leave a background job.
  let active: Promise<void> | undefined;
  let renderError: unknown;
  async function submit(batch: Pending[]) {
    await active;
    if (renderError) throw renderError;
    if (!options.createDocument) return render(batch);
    active = render(batch).catch(error => { renderError = error; });
  }
  try {
    let pending: Pending[] = [];
    let length = 0;
    for (let index = 0; index < options.pageCount; index++) {
      options.signal?.throwIfAborted();
      if (renderError) throw renderError;
      let page: T;
      let key: string | undefined;
      try {
        page = await options.preparePage(index);
        options.signal?.throwIfAborted();
        key = await options.cacheKey?.(page);
      } catch (error) {
        return fail(error, index);
      }
      const cached = key && options.cache?.get(key);
      if (cached) {
        finish(index, cached);
        continue;
      }
      const size = options.sourceLength?.(page) ?? 0;
      if (pending.length && length + size > 40_000_000) {
        await submit(pending);
        pending = [];
        length = 0;
      }
      pending.push({ page, key, position: index });
      length += size;
      if (!options.createDocument || pending.length === 6) {
        await submit(pending);
        pending = [];
        length = 0;
      }
    }
    if (pending.length) await submit(pending);
  } finally {
    await active;
  }
  if (renderError) throw renderError;
  options.signal?.throwIfAborted();
  return mergeBoardPdfPages(pages, { title: options.title, signal: options.signal });
}
