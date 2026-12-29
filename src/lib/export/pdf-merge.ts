/** Several output sheets can refer to the same native print job. */
export interface RenderedPdfSheet {
  bytes: Uint8Array;
  index: number;
  count: number;
}

/** Chromium rounds paper dimensions slightly. Larger differences, rotation or
 * a shifted media box would crop artwork when the sheet is placed again. */
export function matchesPrintSheet(
  page: import("pdf-lib").PDFPage,
  placement: { pageWidth: number; pageHeight: number },
) {
  const media = page.getMediaBox();
  return Math.abs(page.getWidth() - placement.pageWidth) <= 2
    && Math.abs(page.getHeight() - placement.pageHeight) <= 2
    && media.x === 0 && media.y === 0 && page.getRotation().angle % 360 === 0;
}

/** Copy each source's sheets together so embedded fonts remain shared, then
 * insert them in the requested order (including interleaved cached sheets). */
export async function mergeBoardPdfPages(
  pages: readonly (Uint8Array | RenderedPdfSheet)[],
  options: { title?: string; signal?: AbortSignal } = {},
): Promise<Uint8Array> {
  if (!pages.length) throw new Error("No PDF pages were rendered.");
  options.signal?.throwIfAborted();
  const { PDFDocument } = await import("pdf-lib");
  const result = await PDFDocument.create();
  if (options.title) result.setTitle(options.title);
  const groups = new Map<Uint8Array, { position: number; index: number; count: number }[]>();
  pages.forEach((page, position) => {
    const { bytes, index, count } = page instanceof Uint8Array ? { bytes: page, index: 0, count: 1 } : page;
    const group = groups.get(bytes) ?? [];
    group.push({ position, index, count });
    groups.set(bytes, group);
  });
  const ordered: import("pdf-lib").PDFPage[] = [];
  for (const [bytes, group] of groups) {
    const pageNumber = group[0].position + 1;
    options.signal?.throwIfAborted();
    const source = await PDFDocument.load(bytes).catch(cause => {
      options.signal?.throwIfAborted();
      throw new Error(`PDF page ${pageNumber} could not be read. Please retry the export.`, { cause });
    });
    if (group.some(({ index, count }) => count !== source.getPageCount() || !Number.isInteger(index) || index < 0 || index >= count)) {
      throw new Error(`PDF page ${pageNumber} returned an unexpected number of pages. Please retry the export.`);
    }
    const copied = await result.copyPages(source, group.map(page => page.index));
    options.signal?.throwIfAborted();
    group.forEach((page, index) => { ordered[page.position] = copied[index]; });
  }
  for (const page of ordered) result.addPage(page);
  const bytes = await result.save();
  options.signal?.throwIfAborted();
  return bytes;
}
