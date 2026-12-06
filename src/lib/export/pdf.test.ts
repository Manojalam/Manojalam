import assert from "node:assert/strict";
import test from "node:test";

import {
  createBoardPdf,
  createMultiPageBoardPdf,
  pdfRectForExportLink,
  pdfRectForPlacedExportLink,
  resolvePdfLinkHref,
  resolvePdfPageSize,
  resolvePrintPdfPagePlacement,
} from "./pdf";

const ONE_PIXEL_PNG = Uint8Array.from(Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64"
));

test("creates a single proportional PDF page and caps oversized dimensions", () => {
  assert.deepEqual(resolvePdfPageSize(2_000, 1_000), {
    width: 1_500,
    height: 750,
    pointsPerPixel: 0.75,
  });
  const huge = resolvePdfPageSize(40_000, 20_000);
  assert.equal(huge.width, 14_400);
  assert.equal(huge.height, 7_200);
});

test("maps a clipped chart link into PDF page coordinates", () => {
  const page = resolvePdfPageSize(1_000, 500);
  assert.deepEqual(
    pdfRectForExportLink(
      { x: 150, y: 75, width: 200, height: 40 },
      { x: 100, y: 50, width: 1_000, height: 500 },
      page
    ),
    { x: 37.5, y: 18.75, width: 150, height: 30 }
  );
  assert.equal(
    pdfRectForExportLink(
      { x: -200, y: -100, width: 20, height: 20 },
      { x: 100, y: 50, width: 1_000, height: 500 },
      page
    ),
    null
  );
});

test("fits a wide Matrix section onto a printable Letter page", () => {
  const page = resolvePrintPdfPagePlacement(1_600, 900, "letter", "auto", 24);

  assert.equal(page.pageWidth, 792);
  assert.equal(page.pageHeight, 612);
  assert.equal(page.imageX, 24);
  assert.equal(page.imageWidth, 744);
  assert.equal(page.imageHeight, 418.5);
  assert.equal(page.imageY, 96.75);
  assert.equal(page.pointsPerPixel, 0.465);
  assert.deepEqual(
    pdfRectForPlacedExportLink(
      { x: 200, y: 100, width: 160, height: 40 },
      { x: 100, y: 50, width: 1_600, height: 900 },
      page
    ),
    { x: 70.5, y: 120, width: 74.4, height: 18.6 }
  );
});

test("keeps safe PDF destinations and resolves app-relative links", () => {
  assert.equal(
    resolvePdfLinkHref("https://example.com/docs", "https://manojalam.app/app/boards/1"),
    "https://example.com/docs"
  );
  assert.equal(
    resolvePdfLinkHref("/help/shortcuts", "https://manojalam.app/app/boards/1"),
    "https://manojalam.app/help/shortcuts"
  );
  assert.equal(
    resolvePdfLinkHref("javascript:alert(1)", "https://manojalam.app/app/boards/1"),
    null
  );
});

test("writes clickable URL annotations into the generated PDF", async () => {
  const result = await createBoardPdf({
    png: ONE_PIXEL_PNG,
    sourceWidth: 800,
    sourceHeight: 400,
    exportBounds: { x: 100, y: 50, width: 800, height: 400 },
    links: [{
      href: "https://example.com/docs",
      bounds: { x: 180, y: 90, width: 220, height: 36 },
    }],
    title: "Clickable chart",
  });
  const bytes = new Uint8Array(await result.blob.arrayBuffer());
  const source = Buffer.from(bytes).toString("latin1");

  assert.equal(Buffer.from(bytes.subarray(0, 4)).toString("ascii"), "%PDF");
  assert.ok(result.blob.size > 500);
  assert.equal(result.linkAnnotationCount, 1);
  assert.match(source, /\/URI\s*\(https:\/\/example\.com\/docs\)/);
});

test("creates one printable PDF page per selected Matrix section", async () => {
  const metadataValue = "MANOJALAM_OUTLINE_V1:{\"version\":1}";
  const result = await createMultiPageBoardPdf({
    pages: [
      {
        png: ONE_PIXEL_PNG,
        sourceWidth: 1_200,
        sourceHeight: 700,
        exportBounds: { x: 0, y: 0, width: 1_200, height: 700 },
      },
      {
        png: ONE_PIXEL_PNG,
        sourceWidth: 700,
        sourceHeight: 1_200,
        exportBounds: { x: 0, y: 0, width: 700, height: 1_200 },
      },
    ],
    paperSize: "letter",
    orientation: "auto",
    title: "Matrix sections",
    xmpMetadata: {
      value: metadataValue,
      namespaceUri: "https://manojalam.app/ns/outline/",
    },
  });
  const bytes = new Uint8Array(await result.blob.arrayBuffer());
  const source = Buffer.from(bytes).toString("utf8");

  assert.equal(Buffer.from(bytes.subarray(0, 4)).toString("ascii"), "%PDF");
  assert.equal(result.pageCount, 2);
  assert.equal(result.pageWidth, 792);
  assert.equal(result.pageHeight, 612);
  assert.equal(result.linkAnnotationCount, 0);
  assert.match(source, /MANOJALAM_OUTLINE_V1:/);

  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const loadingTask = pdfjs.getDocument({ data: bytes });
  try {
    const document = await loadingTask.promise;
    const metadata = await document.getMetadata();
    assert.equal(metadata.metadata?.get("jspdf:metadata"), metadataValue);
  } finally {
    await loadingTask.destroy();
  }
});

function assertNear(actual: number, expected: number, label: string): void {
  assert.ok(Math.abs(actual - expected) < 0.02,
    `${label}: expected ${expected}, received ${actual}`);
}

test("image PDF keeps searchable Sanskrit at source coordinates and retains its links", async () => {
  const sourceWords = [
    { text: "क्षत्रियः", x: 40, y: 30, width: 240, height: 24 },
    { text: "विधिनिर्णयः", x: 65, y: 110, width: 180, height: 28 },
  ];
  const exportBounds = { x: 9_000, y: -500, width: 1_000, height: 500 };
  const href = "https://ashtadhyayi.com/sutraani/1/3/12";
  const result = await createBoardPdf({
    // Pixel resolution is deliberately unrelated to the source layout size.
    png: ONE_PIXEL_PNG,
    sourceWidth: exportBounds.width,
    sourceHeight: exportBounds.height,
    exportBounds,
    sourceWords,
    links: [{ href, bounds: {
      x: exportBounds.x + sourceWords[0].x,
      y: exportBounds.y + sourceWords[0].y,
      width: sourceWords[0].width,
      height: sourceWords[0].height,
    } }],
  });
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = getDocument({ data: new Uint8Array(await result.blob.arrayBuffer()) });
  try {
    const document = await task.promise;
    assert.equal(document.numPages, 1);
    const page = await document.getPage(1);
    const items = (await page.getTextContent()).items.filter(item => "str" in item);
    assert.equal(items.map(item => item.str).join(" ").replace(/\s+/gu, " ").trim(),
      sourceWords.map(word => word.text).join(" "));
    for (const word of sourceWords) {
      const matches = items.filter(item => item.str === word.text);
      assert.equal(matches.length, 1, "each source word is present once");
      const item = matches[0];
      assertNear(item.transform[4], word.x * 0.75, "word x");
      assertNear(item.transform[5], result.pageHeight - (word.y + word.height * 0.8) * 0.75, "word baseline");
      assertNear(item.height, word.height * 0.75, "word height");
    }
    const links = (await page.getAnnotations()).filter(annotation => annotation.subtype === "Link");
    assert.equal(result.linkAnnotationCount, 1);
    assert.equal(links.length, 1);
    assert.equal(links[0].url, href);
    assertNear(links[0].rect[0], sourceWords[0].x * 0.75, "link x");
    assertNear(links[0].rect[3], result.pageHeight - sourceWords[0].y * 0.75, "link top");
  } finally {
    await task.destroy();
  }
});

for (const paperSize of ["letter", "a4"] as const) {
  test(`folded ${paperSize} PDF preserves page-specific Unicode, header copies, margins, and links`, async () => {
    const labels = ["अनुदात्तङित", "कर्त्रभिप्राये"];
    const pages = [
      { sourceWidth: 1_600, sourceHeight: 900, x: -400, y: 800 },
      { sourceWidth: 700, sourceHeight: 1_200, x: 8_000, y: -2_000 },
    ].map((geometry, index) => ({
      png: ONE_PIXEL_PNG,
      sourceWidth: geometry.sourceWidth,
      sourceHeight: geometry.sourceHeight,
      exportBounds: { x: geometry.x, y: geometry.y, width: geometry.sourceWidth, height: geometry.sourceHeight },
      sourceWords: [
        { text: "व्याकरणम्", x: 20, y: 20, width: 160, height: 30 },
        { text: labels[index], x: 100, y: 140, width: 340, height: 24 },
      ],
      links: [{
        href: `https://ashtadhyayi.com/sutraani/1/3/${index === 0 ? 12 : 72}`,
        bounds: { x: geometry.x + 100, y: geometry.y + 140, width: 340, height: 24 },
      }],
    }));
    const margin = 36;
    const result = await createMultiPageBoardPdf({ pages, paperSize, orientation: "auto", margin });
    const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const task = getDocument({ data: new Uint8Array(await result.blob.arrayBuffer()) });
    try {
      const document = await task.promise;
      assert.equal(result.pageCount, 2);
      assert.equal(document.numPages, 2);
      assert.equal(result.linkAnnotationCount, 2);
      for (const [index, source] of pages.entries()) {
        const page = await document.getPage(index + 1);
        const view = page.getViewport({ scale: 1 });
        assert.equal(view.width > view.height, index === 0, "each fold uses its own orientation");
        const scale = Math.min((view.width - margin * 2) / source.sourceWidth,
          (view.height - margin * 2) / source.sourceHeight);
        const imageX = (view.width - source.sourceWidth * scale) / 2;
        const imageY = (view.height - source.sourceHeight * scale) / 2;
        const items = (await page.getTextContent()).items.filter(item => "str" in item);
        assert.equal(items.map(item => item.str).join(" ").replace(/\s+/gu, " ").trim(),
          source.sourceWords.map(word => word.text).join(" "));
        for (const word of source.sourceWords) {
          const matches = items.filter(item => item.str === word.text);
          assert.equal(matches.length, 1, "repeated headers occur once on each page");
          const item = matches[0];
          assertNear(item.transform[4], imageX + word.x * scale, "placed word x");
          assertNear(item.transform[5], view.height - imageY - (word.y + word.height * 0.8) * scale, "placed word baseline");
          assertNear(item.height, word.height * scale, "placed word height");
        }
        const links = (await page.getAnnotations()).filter(annotation => annotation.subtype === "Link");
        assert.equal(links.length, 1);
        assert.equal(links[0].url, source.links[0].href);
        assertNear(links[0].rect[0], imageX + 100 * scale, "placed link x");
        assertNear(links[0].rect[3], view.height - imageY - 140 * scale, "placed link top");
      }
    } finally {
      await task.destroy();
    }
  });
}
