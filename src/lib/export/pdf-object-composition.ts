import type { PDFDocument, PDFObject, PDFPage } from "pdf-lib";
import { resolvePrintPdfPagePlacement } from "./pdf";
import { resolvePdfObjectPageLayouts, type PdfObjectLayoutOptions } from "./pdf-object-layout";

type PdfLibrary = typeof import("pdf-lib");
type PdfBox = { left: number; bottom: number; right: number; top: number };
type Placement = { x: number; y: number; width: number; height: number };

function numbers(value: PDFObject | undefined, pdf: PdfLibrary): number[] | null {
  if (!(value instanceof pdf.PDFArray)) return null;
  const result: number[] = [];
  for (let index = 0; index < value.size(); index++) {
    const entry = value.lookup(index);
    if (!(entry instanceof pdf.PDFNumber) || !Number.isFinite(entry.asNumber())) return null;
    result.push(entry.asNumber());
  }
  return result;
}

/** Form XObjects preserve artwork and text, but links belong to their page. */
function copyUriLinks(source: PDFPage, target: PDFPage, crop: PdfBox, placement: Placement, pdf: PdfLibrary) {
  const annotations = source.node.Annots();
  if (!annotations) return;
  const destination = target.doc;
  const copier = pdf.PDFObjectCopier.for(source.doc.context, destination.context);
  const scaleX = placement.width / (crop.right - crop.left);
  const scaleY = placement.height / (crop.top - crop.bottom);
  const bottom = target.getHeight() - placement.y - placement.height;
  const point = (x: number, y: number) => [placement.x + (x - crop.left) * scaleX, bottom + (y - crop.bottom) * scaleY];
  for (let index = 0; index < annotations.size(); index++) {
    const annotation = annotations.lookup(index);
    if (!(annotation instanceof pdf.PDFDict) || annotation.get(pdf.PDFName.of("Subtype")) !== pdf.PDFName.of("Link")) continue;
    const action = annotation.lookup(pdf.PDFName.of("A"));
    if (!(action instanceof pdf.PDFDict) || action.get(pdf.PDFName.of("S")) !== pdf.PDFName.of("URI")) continue;
    const uri = action.lookup(pdf.PDFName.of("URI"));
    if (!(uri instanceof pdf.PDFString || uri instanceof pdf.PDFHexString)) continue;
    const rect = numbers(annotation.lookup(pdf.PDFName.of("Rect")), pdf);
    if (!rect || rect.length !== 4) continue;
    const left = Math.max(crop.left, Math.min(rect[0], rect[2]));
    const right = Math.min(crop.right, Math.max(rect[0], rect[2]));
    const low = Math.max(crop.bottom, Math.min(rect[1], rect[3]));
    const high = Math.min(crop.top, Math.max(rect[1], rect[3]));
    if (right <= left || high <= low) continue;
    const link = destination.context.obj({
      Type: "Annot", Subtype: "Link", P: target.ref,
      Rect: [...point(left, low), ...point(right, high)],
      A: { Type: "Action", S: "URI", URI: copier.copy(uri) },
      Border: [0, 0, 0],
    });
    for (const name of ["Border", "BS", "C", "F", "H"]) {
      const value = annotation.get(pdf.PDFName.of(name));
      if (value) link.set(pdf.PDFName.of(name), copier.copy(value));
    }
    const quads = numbers(annotation.lookup(pdf.PDFName.of("QuadPoints")), pdf);
    if (quads?.length && quads.length % 8 === 0) {
      const transformed: number[] = [];
      for (let offset = 0; offset < quads.length; offset += 8) {
        const quad = quads.slice(offset, offset + 8);
        const xs = [quad[0], quad[2], quad[4], quad[6]];
        const ys = [quad[1], quad[3], quad[5], quad[7]];
        if (Math.max(...xs) <= crop.left || Math.min(...xs) >= crop.right
          || Math.max(...ys) <= crop.bottom || Math.min(...ys) >= crop.top) continue;
        for (let coordinate = 0; coordinate < 8; coordinate += 2) {
          transformed.push(...point(
            Math.max(crop.left, Math.min(crop.right, quad[coordinate])),
            Math.max(crop.bottom, Math.min(crop.top, quad[coordinate + 1])),
          ));
        }
      }
      if (transformed.length) link.set(pdf.PDFName.of("QuadPoints"), destination.context.obj(transformed));
    }
    target.node.addAnnot(destination.context.register(link));
  }
}

function setDocumentInfo(target: PDFDocument, source: PDFDocument, title?: string) {
  const copiedTitle = title ?? source.getTitle();
  if (copiedTitle) target.setTitle(copiedTitle);
  const author = source.getAuthor(), subject = source.getSubject();
  if (author) target.setAuthor(author);
  if (subject) target.setSubject(subject);
}

/**
 * Recompose one-object-per-page exports using their original vector content.
 * Both native and image PDFs use the same 24pt source-paper placement; the
 * requested margin affects only the newly composed pages.
 */
export async function arrangeBoardPdfObjects(
  bytes: Uint8Array,
  sourceSizes: readonly { width: number; height: number }[],
  options: PdfObjectLayoutOptions & { signal?: AbortSignal; title?: string } = {},
): Promise<Uint8Array> {
  options.signal?.throwIfAborted();
  const sizes = sourceSizes.map(size => ({ ...size }));
  const settings = { ...options };
  const layouts = resolvePdfObjectPageLayouts(sizes, settings);
  if (!sizes.length) throw new Error("No PDF objects were supplied.");
  const pdf = await import("pdf-lib");
  const source = await pdf.PDFDocument.load(bytes, { updateMetadata: false }).catch(cause => {
    settings.signal?.throwIfAborted();
    throw new Error("The object PDF could not be read. Please retry the export.", { cause });
  });
  settings.signal?.throwIfAborted();
  if (source.getPageCount() !== sizes.length) {
    throw new Error(`The object PDF has ${source.getPageCount()} pages; expected ${sizes.length}. Please retry the export.`);
  }
  const crops = sizes.map((size, index): PdfBox => {
    const page = source.getPage(index);
    const original = resolvePrintPdfPagePlacement(size.width, size.height, settings.paperSize, settings.orientation, 24);
    const media = page.getMediaBox();
    // Chromium rounds paper dimensions slightly; large differences mean the
    // source was rendered with different settings, so guessing would crop it.
    if (Math.abs(page.getWidth() - original.pageWidth) > 2 || Math.abs(page.getHeight() - original.pageHeight) > 2
      || media.x !== 0 || media.y !== 0 || page.getRotation().angle % 360 !== 0) {
      throw new Error(`Object ${index + 1} has unexpected PDF page dimensions. Please retry the export.`);
    }
    return { left: original.imageX, bottom: page.getHeight() - original.imageY - original.imageHeight,
      right: original.imageX + original.imageWidth, top: page.getHeight() - original.imageY };
  });
  if ((settings.objectsPerPage ?? 1) === 1 && (settings.fit ?? "paper") === "paper" && (settings.margin ?? 24) === 24) {
    if (!settings.title || settings.title === source.getTitle()) return bytes;
    source.setTitle(settings.title);
    const titled = await source.save();
    settings.signal?.throwIfAborted();
    return titled;
  }
  const result = await pdf.PDFDocument.create();
  setDocumentInfo(result, source, settings.title);
  // One embedding batch shares the resource copier, so common source font
  // programs and images are not duplicated for every object.
  const embeddedObjects = await result.embedPages(source.getPages(), crops).catch(cause => {
    settings.signal?.throwIfAborted();
    throw new Error("The PDF objects could not be prepared for placement. Please retry the export.", { cause });
  });
  for (const layout of layouts) {
    settings.signal?.throwIfAborted();
    const page = result.addPage([layout.pageWidth, layout.pageHeight]);
    for (const item of layout.items) {
      settings.signal?.throwIfAborted();
      const original = source.getPage(item.index);
      try {
        const embedded = embeddedObjects[item.index];
        await embedded.embed();
        settings.signal?.throwIfAborted();
        page.drawPage(embedded, { x: item.x, y: layout.pageHeight - item.y - item.height,
          width: item.width, height: item.height });
        copyUriLinks(original, page, crops[item.index], item, pdf);
      } catch (cause) {
        settings.signal?.throwIfAborted();
        throw new Error(`Object ${item.index + 1} could not be placed in the PDF. Please retry the export.`, { cause });
      }
    }
  }
  const resultBytes = await result.save();
  settings.signal?.throwIfAborted();
  return resultBytes;
}
