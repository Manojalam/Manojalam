import assert from "node:assert/strict";
import test from "node:test";
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber, PDFRawStream, PDFString, StandardFonts, decodePDFRawStream, rgb } from "pdf-lib";
import { arrangeBoardPdfObjects } from "./pdf-object-composition";
import { resolvePdfObjectPageLayouts, type PdfObjectLayoutOptions } from "./pdf-object-layout";
import { addPdfSourceTextPages } from "./pdf-source-text";
import { createMultiPageBoardPdf, resolvePrintPdfPagePlacement } from "./pdf";

const sizes = [
  { width: 800, height: 400 }, { width: 300, height: 700 }, { width: 500, height: 500 },
  { width: 650, height: 300 }, { width: 350, height: 600 },
];
const labels = ["ज्ञानम्", "क्षत्रियः", "विधिनिर्णयः", "भूवादयः", "पदार्थः"];
const uri = (index: number) => `https://ashtadhyayi.com/sutraani/1/3/${index + 1}`;
const word = (index: number, text = labels[index]) => ({ text, x: 20, y: 20, width: 180, height: 24 });
const png = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64"));

async function nativeSource(options: PdfObjectLayoutOptions = {}, sourceSizes = sizes, sourceLabels = labels) {
  const doc = await PDFDocument.create();
  doc.setTitle("Original Sanskrit board");
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const mappedWords = sourceSizes.map((size, index) => {
    const placement = resolvePrintPdfPagePlacement(size.width, size.height, options.paperSize, options.orientation, 24);
    const page = doc.addPage([placement.pageWidth, placement.pageHeight]);
    page.drawRectangle({ x: placement.imageX, y: placement.imageY, width: placement.imageWidth, height: placement.imageHeight, color: rgb(.9, .7, .5) });
    page.drawText(`Object ${index + 1}`, { x: placement.imageX + 20 * placement.pointsPerPixel,
      y: placement.pageHeight - placement.imageY - 90 * placement.pointsPerPixel, size: 14 * placement.pointsPerPixel, font });
    const left = placement.imageX + 20 * placement.pointsPerPixel;
    const top = placement.pageHeight - placement.imageY - 20 * placement.pointsPerPixel;
    const right = left + 180 * placement.pointsPerPixel;
    const bottom = top - 24 * placement.pointsPerPixel;
    page.node.addAnnot(doc.context.register(doc.context.obj({
      Type: "Annot", Subtype: "Link", Rect: [left, bottom, right, top],
      QuadPoints: [left, top, right, top, left, bottom, right, bottom],
      A: { S: "URI", URI: PDFString.of(uri(index)) }, Border: [0, 0, 0],
    })));
    // Paper-margin links must not remain after the object area is cropped.
    page.node.addAnnot(doc.context.register(doc.context.obj({ Type: "Annot", Subtype: "Link", Rect: [0, 0, 5, 5],
      A: { S: "URI", URI: PDFString.of("https://example.com/outside-object") } })));
    return { pageIndex: index, words: [{ ...word(index, sourceLabels[index]), x: left, y: placement.imageY + 20 * placement.pointsPerPixel,
      width: 180 * placement.pointsPerPixel, height: 24 * placement.pointsPerPixel }] };
  });
  return addPdfSourceTextPages(await doc.save(), mappedWords);
}

async function imageSource(options: PdfObjectLayoutOptions = {}, sourceSizes = sizes, sourceLabels = labels) {
  const result = await createMultiPageBoardPdf({
    pages: sourceSizes.map((size, index) => ({ png, sourceWidth: size.width, sourceHeight: size.height,
      exportBounds: { x: 0, y: 0, ...size }, sourceWords: [word(index, sourceLabels[index])],
      links: [{ href: uri(index), bounds: { x: 20, y: 20, width: 180, height: 24 } }],
    })), paperSize: options.paperSize, orientation: options.orientation, margin: 24,
  });
  return new Uint8Array(await result.blob.arrayBuffer());
}

function near(actual: number, expected: number, message = "coordinate") {
  assert.ok(Math.abs(actual - expected) < .015, `${message}: expected ${expected}, got ${actual}`);
}

async function verifyComposition(bytes: Uint8Array, options: PdfObjectLayoutOptions, sourceSizes = sizes, sourceLabels = labels) {
  const expected = resolvePdfObjectPageLayouts(sourceSizes, options);
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = getDocument({ data: bytes.slice() });
  try {
    const doc = await task.promise;
    assert.equal(doc.numPages, expected.length);
    for (const [pageIndex, layout] of expected.entries()) {
      const page = await doc.getPage(pageIndex + 1);
      const viewport = page.getViewport({ scale: 1 });
      near(viewport.width, layout.pageWidth, "paper width");
      near(viewport.height, layout.pageHeight, "paper height");
      const textItems = (await page.getTextContent()).items.filter(item => "str" in item);
      const text = textItems.map(item => item.str).join(" ");
      for (const [index, label] of sourceLabels.entries()) {
        assert.equal(text.split(label).length - 1, layout.items.some(item => item.index === index) ? 1 : 0, `${label} on page ${pageIndex + 1}`);
      }
      const links = await page.getAnnotations();
      assert.equal(links.length, layout.items.length);
      const actualBoxes: Array<{ x: number; y: number; width: number; height: number }> = [];
      for (const item of layout.items) {
        const sourceSize = sourceSizes[item.index];
        const scale = item.width / sourceSize.width;
        const left = item.x + 20 * scale;
        const top = layout.pageHeight - item.y - 20 * scale;
        const expectedRect = [left, top - 24 * scale, left + 180 * scale, top];
        const link = links.find(annotation => annotation.url === uri(item.index));
        assert.ok(link, "the original URI remains clickable");
        link.rect.forEach((coordinate: number, index: number) => near(coordinate, expectedRect[index], "link rectangle"));
        // Recover object bounds from the actual link's known source position,
        // independently of the planner's selected grid/slot geometry.
        const actualScale = (link.rect[2] - link.rect[0]) / 180;
        actualBoxes.push({ x: link.rect[0] - 20 * actualScale,
          y: viewport.height - link.rect[3] - 20 * actualScale,
          width: sourceSize.width * actualScale, height: sourceSize.height * actualScale });
        const textItem = textItems.find(candidate => candidate.str === sourceLabels[item.index]);
        assert.ok(textItem, "Sanskrit is searchable inside the embedded object");
        near(textItem.transform[4], left, "source text x");
        near(textItem.transform[5], top - 24 * .8 * scale, "source text baseline");
      }
      for (let index = 1; index < actualBoxes.length; index++) {
        const previous = actualBoxes[index - 1], next = actualBoxes[index];
        if (options.arrangement === "side-by-side") {
          assert.ok(previous.x + previous.width + 11.98 <= next.x, "forced horizontal objects have separate left-to-right bounds and a gutter");
          near(previous.y + previous.height / 2, next.y + next.height / 2, "horizontal object centers");
        } else if (options.arrangement === "stacked") {
          assert.ok(previous.y + previous.height + 11.98 <= next.y, "forced vertical objects have separate top-to-bottom bounds and a gutter");
          near(previous.x + previous.width / 2, next.x + next.width / 2, "vertical object centers");
        }
      }
      if (options.arrangement === "grid") {
        const columns = Math.min(options.columns ?? 2, actualBoxes.length);
        for (let index = 1; index < actualBoxes.length; index++) {
          const previous = actualBoxes[index - 1], next = actualBoxes[index];
          if (index % columns) {
            assert.ok(previous.x + previous.width + 11.98 <= next.x, "grid fills each row from left to right");
            near(previous.y + previous.height / 2, next.y + next.height / 2, "grid row centers");
          }
          if (index >= columns) {
            const above = actualBoxes[index - columns];
            assert.ok(above.y + above.height + 11.98 <= next.y, "grid continues onto the next row");
            near(above.x + above.width / 2, next.x + next.width / 2, "grid column centers");
          }
        }
      }
    }
  } finally { await task.destroy(); }
}

test("native objects combine 2 or 3 per page with exact Unicode, vectors and transformed URI links", async () => {
  const source = await nativeSource();
  for (const objectsPerPage of [2, 3]) {
    const options = { objectsPerPage };
    const result = await arrangeBoardPdfObjects(source, sizes, { ...options, title: "Combined Sanskrit objects" });
    await verifyComposition(result, options);
    const doc = await PDFDocument.load(result);
    assert.equal(doc.getTitle(), "Combined Sanskrit objects");
    const streams = doc.context.enumerateIndirectObjects().map(([, object]) => object)
      .filter((object): object is PDFRawStream => object instanceof PDFRawStream);
    const forms = streams.filter(stream => stream.dict.get(PDFName.of("Subtype")) === PDFName.of("Form"));
    assert.ok(forms.length >= sizes.length, "objects remain Form XObjects");
    assert.equal(streams.filter(stream => stream.dict.get(PDFName.of("Subtype")) === PDFName.of("Image")).length, 0, "native pages are never rasterized");
    assert.ok(forms.some(stream => /\bm\b[\s\S]*\bl\b[\s\S]*\bf\b/.test(new TextDecoder().decode(decodePDFRawStream(stream).decode()))), "vector path and fill operators survive");
    const first = doc.getPage(0);
    const annotation = first.node.Annots()!.lookup(0) as PDFDict;
    const quad = annotation.lookup(PDFName.of("QuadPoints")) as PDFArray;
    assert.equal(quad.size(), 8, "link quadrilaterals remain present");
    const item = resolvePdfObjectPageLayouts(sizes, options)[0].items[0];
    const pageHeight = first.getHeight(), scale = item.width / sizes[0].width;
    near(quad.lookup(0, PDFNumber).asNumber(), item.x + 20 * scale);
    near(quad.lookup(1, PDFNumber).asNumber(), pageHeight - item.y - 20 * scale);
  }
});

test("image PDFs keep their searchable source layer and links when composed", async () => {
  const options = { objectsPerPage: 3, paperSize: "a4", order: "top-to-bottom" } as const;
  const result = await arrangeBoardPdfObjects(await imageSource(options), sizes, options);
  await verifyComposition(result, options);
  const doc = await PDFDocument.load(result);
  assert.ok(doc.context.enumerateIndirectObjects().some(([, object]) => object instanceof PDFRawStream
    && object.dict.get(PDFName.of("Subtype")) === PDFName.of("Image")), "original images remain embedded");
});

for (const sourceType of ["native", "image"] as const) {
  test(`${sourceType} PDF objects honor side-by-side and stacked arrangements with 2 or 3 objects per page`, async () => {
    const sourceOptions = { paperSize: "a4" } as const;
    const source = await (sourceType === "native" ? nativeSource(sourceOptions) : imageSource(sourceOptions));
    for (const arrangement of ["side-by-side", "stacked"] as const) {
      for (const objectsPerPage of [2, 3]) {
        const options = { ...sourceOptions, arrangement, objectsPerPage,
          // Object sequence must not change when the requested arrangement
          // differs from the board's traversal direction.
          order: arrangement === "side-by-side" ? "top-to-bottom" : "left-to-right",
          fit: objectsPerPage === 3 ? "content" : "paper", margin: objectsPerPage === 3 ? 0 : 24,
        } as const;
        const result = await arrangeBoardPdfObjects(source, sizes, options);
        await verifyComposition(result, options);
        const doc = await PDFDocument.load(result);
        assert.equal(doc.getPageCount(), Math.ceil(sizes.length / objectsPerPage));
        const images = doc.context.enumerateIndirectObjects().filter(([, object]) => object instanceof PDFRawStream
          && object.dict.get(PDFName.of("Subtype")) === PDFName.of("Image"));
        assert.equal(images.length > 0, sourceType === "image", "forced arrangement preserves the original rendering path");
      }
    }
  });
  test(`${sourceType} PDFs place six objects in configurable grids and retain a partial final row`, async () => {
    const sixSizes = [...sizes, { width: 420, height: 260 }];
    const sixLabels = [...labels, "षष्ठः"];
    const source = await (sourceType === "native" ? nativeSource({}, sixSizes, sixLabels) : imageSource({}, sixSizes, sixLabels));
    for (const columns of [3, 2]) {
      const options = { objectsPerPage: 6, arrangement: "grid", columns, order: "top-to-bottom" } as const;
      const result = await arrangeBoardPdfObjects(source, sixSizes, options);
      await verifyComposition(result, options, sixSizes, sixLabels);
      assert.equal((await PDFDocument.load(result)).getPageCount(), 1);
    }
    const partialSource = await (sourceType === "native" ? nativeSource() : imageSource());
    const options = { objectsPerPage: 3, arrangement: "grid", columns: 2, fit: "content", margin: 0 } as const;
    const result = await arrangeBoardPdfObjects(partialSource, sizes, options);
    await verifyComposition(result, options);
    assert.equal((await PDFDocument.load(result)).getPageCount(), 2);
  });
}

test("explicit automatic arrangement preserves the existing default placements", async () => {
  const source = await nativeSource();
  for (const objectsPerPage of [2, 3]) {
    const result = await arrangeBoardPdfObjects(source, sizes, { objectsPerPage, arrangement: "auto" });
    await verifyComposition(result, { objectsPerPage });
  }
});

test("content fit and zero margins remove outer paper whitespace, including the final partial group", async () => {
  const source = await nativeSource();
  for (const objectsPerPage of [1, 2, 3]) {
    const options = { objectsPerPage, fit: "content", margin: 0 } as const;
    const result = await arrangeBoardPdfObjects(source, sizes, options);
    await verifyComposition(result, options);
    const layouts = resolvePdfObjectPageLayouts(sizes, options);
    for (const layout of layouts) {
      near(Math.min(...layout.items.map(item => item.x)), 0);
      near(Math.min(...layout.items.map(item => item.y)), 0);
      near(Math.max(...layout.items.map(item => item.x + item.width)), layout.pageWidth);
      near(Math.max(...layout.items.map(item => item.y + item.height)), layout.pageHeight);
    }
    assert.equal(layouts.at(-1)!.items.length, sizes.length % objectsPerPage || objectsPerPage);
  }
});

test("default one-object paper output preserves its existing bytes and annotations", async () => {
  const source = await nativeSource();
  assert.equal(await arrangeBoardPdfObjects(source, sizes), source);
  const result = await arrangeBoardPdfObjects(source, sizes, { title: "Renamed PDF" });
  const doc = await PDFDocument.load(result);
  assert.equal(doc.getTitle(), "Renamed PDF");
  assert.equal(doc.getPageCount(), 5);
  assert.equal(doc.getPage(0).node.Annots()!.size(), 2);
});

test("invalid sources and cancellation fail without returning a partial composition", async () => {
  const source = await nativeSource();
  await assert.rejects(arrangeBoardPdfObjects(new Uint8Array(), sizes), /object PDF could not be read/);
  await assert.rejects(arrangeBoardPdfObjects(source, sizes.slice(0, 1)), /5 pages; expected 1/);
  await assert.rejects(arrangeBoardPdfObjects(source, sizes, { paperSize: "a4" }), /Object 1.*dimensions/);
  await assert.rejects(arrangeBoardPdfObjects(source, [], { objectsPerPage: 2 }), /No PDF objects/);
  const controller = new AbortController(); controller.abort();
  await assert.rejects(arrangeBoardPdfObjects(source, sizes, { signal: controller.signal }), { name: "AbortError" });
  const during = new AbortController();
  const pending = arrangeBoardPdfObjects(source, sizes, { objectsPerPage: 2, signal: during.signal });
  queueMicrotask(() => during.abort());
  await assert.rejects(pending, { name: "AbortError" });
});

test("composition runs without the Node Buffer global", async () => {
  const source = await nativeSource();
  const savedBuffer = globalThis.Buffer;
  let result: Uint8Array;
  try {
    Object.defineProperty(globalThis, "Buffer", { value: undefined, configurable: true, writable: true });
    result = await arrangeBoardPdfObjects(source, sizes, { objectsPerPage: 2 });
  } finally { Object.defineProperty(globalThis, "Buffer", { value: savedBuffer, configurable: true, writable: true }); }
  await verifyComposition(result!, { objectsPerPage: 2 });
});
