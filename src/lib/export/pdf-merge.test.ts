import assert from "node:assert/strict";
import test from "node:test";
import { PDFDocument, PDFName, PDFString, StandardFonts } from "pdf-lib";
import { addPdfSourceTextPages } from "./pdf-source-text";
import { mergeBoardPdfPages } from "./pdf-merge";

test("merging preserves page order, geometry, fonts, Unicode text and link annotations", async () => {
  const labels = ["ज्ञानम् क्षत्रियः", "भूवादयो धातवः"];
  const sizes: [number, number][] = [[792, 612], [612, 792]];
  const inputs = await Promise.all(labels.map(async (text, index) => {
    const doc = await PDFDocument.create();
    const page = doc.addPage(sizes[index]);
    const font = await doc.embedFont(index ? StandardFonts.TimesRoman : StandardFonts.Helvetica);
    page.drawText(`Page ${index + 1}`, { x: 30, y: 50, font, size: 20 });
    page.drawRectangle({ x: 20, y: 30, width: 100, height: 30 });
    const link = doc.context.register(doc.context.obj({
      Type: "Annot", Subtype: "Link", Rect: [30, 100, 200, 120],
      A: { Type: "Action", S: "URI", URI: PDFString.of(`https://ashtadhyayi.com/sutraani/1/3/${index + 1}`) },
      Border: [0, 0, 0],
    }));
    page.node.set(PDFName.of("Annots"), doc.context.obj([link]));
    return addPdfSourceTextPages(await doc.save(), [{ pageIndex: 0, words: [{ text, x: 30, y: 70, width: 190, height: 24 }] }]);
  }));
  const bytes = await mergeBoardPdfPages(inputs, { title: "Ordered Sanskrit pages" });
  const merged = await PDFDocument.load(bytes);
  assert.equal(merged.getTitle(), "Ordered Sanskrit pages");
  assert.equal(merged.getPageCount(), 2);
  for (const [index, page] of merged.getPages().entries()) {
    assert.deepEqual(page.getSize(), { width: sizes[index][0], height: sizes[index][1] });
    assert.ok(page.node.Resources()?.has(PDFName.of("Font")), "page retains its font resources");
    assert.ok(page.node.Contents(), "vector content streams survive");
  }
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = getDocument({ data: bytes });
  try {
    const pdf = await task.promise;
    for (let index = 0; index < labels.length; index++) {
      const page = await pdf.getPage(index + 1);
      const text = (await page.getTextContent()).items.map(item => "str" in item ? item.str : "").join(" ").replace(/\s+/gu, " ");
      assert.ok(text.includes(labels[index]), text);
      assert.ok(!text.includes(labels[1 - index]), "text does not leak across pages");
      const annotations = await page.getAnnotations();
      assert.equal(annotations.length, 1);
      assert.equal(annotations[0].url, `https://ashtadhyayi.com/sutraani/1/3/${index + 1}`);
      assert.deepEqual(annotations[0].rect, [30, 100, 200, 120]);
    }
  } finally { await task.destroy(); }
});

test("merge rejects empty or unexpectedly paginated input and honors cancellation", async () => {
  await assert.rejects(mergeBoardPdfPages([]), /No PDF pages/);
  const doc = await PDFDocument.create();
  doc.addPage(); doc.addPage();
  await assert.rejects(mergeBoardPdfPages([await doc.save()]), /page 1 returned an unexpected number/);
  doc.removePage(1);
  await assert.rejects(mergeBoardPdfPages([await doc.save(), new TextEncoder().encode("not a PDF")]), /PDF page 2 could not be read/);
  const controller = new AbortController(); controller.abort();
  await assert.rejects(mergeBoardPdfPages([new Uint8Array()], { signal: controller.signal }), { name: "AbortError" });
});
