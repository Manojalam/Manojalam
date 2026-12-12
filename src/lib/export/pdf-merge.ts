/** Combine independently rendered pages without rasterizing their contents. */
export async function mergeBoardPdfPages(
  pages: readonly Uint8Array[],
  options: { title?: string; signal?: AbortSignal } = {},
): Promise<Uint8Array> {
  if (!pages.length) throw new Error("No PDF pages were rendered.");
  options.signal?.throwIfAborted();
  const { PDFDocument } = await import("pdf-lib");
  const result = await PDFDocument.create();
  if (options.title) result.setTitle(options.title);
  for (const [index, bytes] of pages.entries()) {
    options.signal?.throwIfAborted();
    const source = await PDFDocument.load(bytes).catch(cause => {
      options.signal?.throwIfAborted();
      throw new Error(`PDF page ${index + 1} could not be read. Please retry the export.`, { cause });
    });
    if (source.getPageCount() !== 1) {
      throw new Error(`PDF page ${index + 1} returned an unexpected number of pages. Please retry the export.`);
    }
    const [page] = await result.copyPages(source, [0]);
    options.signal?.throwIfAborted();
    result.addPage(page);
  }
  const bytes = await result.save();
  options.signal?.throwIfAborted();
  return bytes;
}
