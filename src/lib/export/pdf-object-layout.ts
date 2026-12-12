import type { ExportPageOrder } from "./object-pages";
import { resolvePrintPdfPagePlacement, type PdfPageOrientation, type PdfPaperSize } from "./pdf";

export type PdfObjectPageFit = "paper" | "content";
export type PdfObjectArrangement = "auto" | "side-by-side" | "stacked" | "grid";

export interface PdfObjectLayoutOptions {
  objectsPerPage?: number;
  order?: ExportPageOrder;
  paperSize?: PdfPaperSize;
  orientation?: PdfPageOrientation;
  margin?: number;
  fit?: PdfObjectPageFit;
  arrangement?: PdfObjectArrangement;
  /** Grid only: fill this many columns across, then continue on the next row. */
  columns?: number;
}

export interface PdfObjectPageLayout {
  pageWidth: number;
  pageHeight: number;
  /** Coordinates are PDF points measured from the page's top-left corner. */
  items: Array<{ index: number; x: number; y: number; width: number; height: number }>;
}

const GUTTER = 12;

export function groupPdfObjects<T>(items: readonly T[], objectsPerPage = 1): T[][] {
  if (!Number.isSafeInteger(objectsPerPage) || objectsPerPage < 1) {
    throw new RangeError("Objects per PDF page must be a positive safe integer.");
  }
  const groups: T[][] = [];
  for (let index = 0; index < items.length; index += objectsPerPage) groups.push(items.slice(index, index + objectsPerPage));
  return groups;
}

function contentBounds(page: PdfObjectPageLayout, margin: number): PdfObjectPageLayout {
  const left = Math.min(...page.items.map(item => item.x));
  const top = Math.min(...page.items.map(item => item.y));
  const right = Math.max(...page.items.map(item => item.x + item.width));
  const bottom = Math.max(...page.items.map(item => item.y + item.height));
  return {
    pageWidth: right - left + 2 * margin,
    pageHeight: bottom - top + 2 * margin,
    items: page.items.map(item => ({ ...item, x: item.x - left + margin, y: item.y - top + margin })),
  };
}

/** Pack already ordered objects; the caller handles reversing the board order. */
export function resolvePdfObjectPageLayouts(
  sizes: readonly { width: number; height: number }[],
  options: PdfObjectLayoutOptions = {},
): PdfObjectPageLayout[] {
  const { paperSize = "letter", orientation = "auto", order = "left-to-right", margin = 24, fit = "paper", arrangement = "auto", columns: requestedColumns = 2 } = options;
  if (!Number.isFinite(margin) || margin < 0) throw new RangeError("PDF page margin must be a finite non-negative number.");
  if (!["letter", "a4"].includes(paperSize)) throw new RangeError("Unsupported PDF paper size.");
  if (!["auto", "portrait", "landscape"].includes(orientation)) throw new RangeError("Unsupported PDF page orientation.");
  if (!["left-to-right", "top-to-bottom"].includes(order)) throw new RangeError("Unsupported PDF object order.");
  if (!["paper", "content"].includes(fit)) throw new RangeError("Unsupported PDF page fit.");
  if (!["auto", "side-by-side", "stacked", "grid"].includes(arrangement)) throw new RangeError("Unsupported PDF object arrangement.");
  if (arrangement === "grid" && (!Number.isSafeInteger(requestedColumns) || requestedColumns < 1)) {
    throw new RangeError("PDF grid columns must be a positive safe integer.");
  }
  const indexed = sizes.map((size, index) => {
    if (!Number.isFinite(size.width) || size.width <= 0 || !Number.isFinite(size.height) || size.height <= 0) {
      throw new RangeError("PDF object dimensions must be positive finite numbers.");
    }
    return { ...size, index };
  });
  return groupPdfObjects(indexed, options.objectsPerPage).map(group => {
    if (group.length === 1) {
      const size = group[0];
      const placed = resolvePrintPdfPagePlacement(size.width, size.height, paperSize, orientation, margin);
      if (![placed.imageWidth, placed.imageHeight].every(value => Number.isFinite(value) && value > 0)) {
        throw new RangeError("PDF object dimensions cannot be represented at this scale.");
      }
      const page = {
        pageWidth: placed.pageWidth, pageHeight: placed.pageHeight,
        items: [{ index: size.index, x: placed.imageX, y: placed.imageY, width: placed.imageWidth, height: placed.imageHeight }],
      };
      const safeMargin = Math.min(margin, Math.min(placed.pageWidth, placed.pageHeight) / 2 - 1);
      return fit === "content" ? contentBounds(page, safeMargin) : page;
    }

    let best: { page: PdfObjectPageLayout; area: number; empty: number; margin: number } | undefined;
    const orientations: Array<Exclude<PdfPageOrientation, "auto">> = orientation === "auto" ? ["portrait", "landscape"] : [orientation];
    for (const direction of orientations) {
      const { pageWidth, pageHeight } = resolvePrintPdfPagePlacement(1, 1, paperSize, direction, 0);
      const safeMargin = Math.min(margin, Math.min(pageWidth, pageHeight) / 2 - 1);
      const availableWidth = pageWidth - 2 * safeMargin;
      const availableHeight = pageHeight - 2 * safeMargin;
      // Fixed gutters bound candidate work even for a very large requested
      // count. Never reduce a valid requested margin merely to fit more slots.
      const maxColumns = Math.min(group.length, Math.ceil(availableWidth / GUTTER));
      // Forced arrangements evaluate one grid per orientation, and never fall
      // back to another arrangement when the requested row/column cannot fit.
      const firstColumns = arrangement === "side-by-side" ? group.length
        : arrangement === "grid" ? Math.min(requestedColumns, group.length) : 1;
      const lastColumns = arrangement === "auto" ? maxColumns : Math.min(firstColumns, maxColumns);
      for (let columns = firstColumns; columns <= lastColumns; columns++) {
        const rows = Math.ceil(group.length / columns);
        const slotWidth = (availableWidth - (columns - 1) * GUTTER) / columns;
        const slotHeight = (availableHeight - (rows - 1) * GUTTER) / rows;
        if (slotWidth <= 0 || slotHeight <= 0) continue;
        let area = 0;
        const items = group.map((size, position) => {
          const downFirst = arrangement !== "grid" && order === "top-to-bottom";
          const column = downFirst ? Math.floor(position / rows) : position % columns;
          const row = downFirst ? position % rows : Math.floor(position / columns);
          // Normalize first so very large source coordinates do not overflow.
          const maximum = Math.max(size.width, size.height);
          const normalizedWidth = size.width / maximum;
          const normalizedHeight = size.height / maximum;
          const scale = Math.min(slotWidth / normalizedWidth, slotHeight / normalizedHeight);
          const width = normalizedWidth * scale;
          const height = normalizedHeight * scale;
          area += width * height;
          return { index: size.index, x: safeMargin + column * (slotWidth + GUTTER) + (slotWidth - width) / 2,
            y: safeMargin + row * (slotHeight + GUTTER) + (slotHeight - height) / 2, width, height };
        });
        if (items.some(item => !Number.isFinite(item.width) || !Number.isFinite(item.height) || item.width <= 0 || item.height <= 0)) {
          throw new RangeError("PDF object dimensions cannot be represented at this scale.");
        }
        const empty = columns * rows - group.length;
        if (!best || area > best.area + 1e-8 || (Math.abs(area - best.area) <= 1e-8 && empty < best.empty)) {
          best = { page: { pageWidth, pageHeight, items }, area, empty, margin: safeMargin };
        }
      }
    }
    if (!best) throw new RangeError("Too many objects to fit on one PDF page with the required gaps.");
    // Cropping this already bounded paper layout never enlarges a page beyond
    // standard paper dimensions (and therefore the PDF maximum page bounds).
    return fit === "content" ? contentBounds(best.page, best.margin) : best.page;
  });
}
