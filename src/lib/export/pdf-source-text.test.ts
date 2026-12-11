import assert from "node:assert/strict";
import test from "node:test";
import { PDFArray, PDFDocument, PDFRawStream, PDFString, decodePDFRawStream } from "pdf-lib";
import { addPdfSourceText, addPdfSourceTextPages } from "./pdf-source-text";
import { PDFDict, PDFName } from "pdf-lib";

test("Chrome gets a standard-font source layer and neutralized native ActualText", async () => {
  const original = await PDFDocument.create(); const page = original.addPage();
  page.node.addContentStream(original.context.register(original.context.flateStream('/Span << /ActualText <FEFF09150903> >> BDC EMC')));
  const result = await PDFDocument.load(await addPdfSourceText(await original.save(), [
    { text: "कः धातुः", x: 10, y: 10, width: 100, height: 20 },
  ]));
  const objects = result.context.enumerateIndirectObjects().map(([, value]) => value);
  assert.ok(objects.some(object => object instanceof PDFDict && object.get(PDFName.of("Subtype")) === PDFName.of("Type1")));
  const streams = objects.filter((object): object is PDFRawStream => object instanceof PDFRawStream)
    .map(stream => Buffer.from(decodePDFRawStream(stream).decode()).toString());
  assert.ok(streams.some(stream => stream.includes('/ActualText <FEFF0020>')));
  assert.ok(!streams.some(stream => stream.includes('/ActualText <FEFF09150903>')));
});

test("source Unicode survives conjuncts without changing page geometry", async () => {
  const original = await PDFDocument.create();
  original.addPage([600, 14400]);
  const text = "विधिनिर्णयः क्षत्रियः ज्ञानम्";
  const result = await PDFDocument.load(await addPdfSourceText(await original.save(), [
    { text, x: 20, y: 40, width: 300, height: 24 },
  ]));
  assert.equal(result.getPageCount(), 1);
  assert.deepEqual(result.getPage(0).getSize(), { width: 600, height: 14400 });
  const streams = result.context.enumerateIndirectObjects().map(([, object]) => object)
    .filter((object): object is PDFRawStream => object instanceof PDFRawStream)
    .map(stream => Buffer.from(decodePDFRawStream(stream).decode()).toString());
  for (const character of text) assert.ok(streams.some(stream => stream.includes(Buffer.from(character, "utf16le").swap16().toString("hex"))));
  assert.ok(streams.some(stream => stream.includes("3 Tr")));
});

test("broken native mappings are suppressed, including ranged mappings", async () => {
  const original = await PDFDocument.create(); original.addPage();
  const map = original.context.register(original.context.flateStream("1 beginbfchar <01> <0000> endbfchar 1 beginbfrange <02> <04> <0900> endbfrange"));
  const font = original.context.register(original.context.obj({ Type: "Font", ToUnicode: map }));
  original.getPage(0).node.newFontDictionary("Native", font);
  const result = await PDFDocument.load(await addPdfSourceText(await original.save(), []));
  const streams = result.context.enumerateIndirectObjects().map(([, object]) => object)
    .filter((object): object is PDFRawStream => object instanceof PDFRawStream)
    .map(stream => Buffer.from(decodePDFRawStream(stream).decode()).toString());
  assert.ok(streams.some(stream => stream.includes("<01> <0020>") && stream.includes("[<0020> <0020> <0020> ]")));
});

test("rejects unexpected pagination rather than hiding additional pages", async () => {
  const original = await PDFDocument.create(); original.addPage(); original.addPage();
  await assert.rejects(addPdfSourceText(await original.save(), []), /one PDF page/);
});

test("native multipage source mapping requires the exact planned page count", async () => {
  const original = await PDFDocument.create();
  original.addPage([792, 612]); original.addPage([612, 792]);
  const bytes = await original.save();
  await assert.rejects(addPdfSourceTextPages(bytes, [{ pageIndex: 0, words: [] }], { expectedPageCount: 1 }), /expected 1 PDF page/);
  await assert.rejects(addPdfSourceTextPages(bytes, [], { expectedPageCount: 3 }), /expected 3 PDF page/);
  const result = await PDFDocument.load(await addPdfSourceTextPages(bytes, [{ pageIndex: 0, words: [] }, { pageIndex: 1, words: [] }], { expectedPageCount: 2, neutralizeExistingText: true }));
  assert.deepEqual(result.getPages().map(page => page.getSize()), [{ width: 792, height: 612 }, { width: 612, height: 792 }]);
});

test("PDF.js extracts intact searchable Sanskrit from multiple source fonts", async () => {
  const original = await PDFDocument.create(); original.addPage([600, 14400]);
  const words = Array.from({ length: 260 }, (_, index) => ({
    text: "क्षत्रियः ज्ञानम् विधिनिर्णयः ", x: 20, y: 20 + index * 28, width: 250, height: 24,
  }));
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = getDocument({ data: await addPdfSourceText(await original.save(), words) });
  const pdf = await task.promise;
  try {
    const content = await (await pdf.getPage(1)).getTextContent();
    const text = content.items.map(item => "str" in item ? item.str + (item.hasEOL ? " " : "") : "").join("").replace(/\s+/g, " ");
    assert.equal(text.includes("\u0000"), false);
    assert.equal(text.match(/क्षत्रियः ज्ञानम् विधिनिर्णयः/g)?.length, 260);
  } finally { await task.destroy(); }
});

test("multiple pages retain artwork and links while exposing positioned Unicode source text", async () => {
  const original = await PDFDocument.create();
  const first = original.addPage([612, 792]);
  const second = original.addPage([792, 612]);
  const image = await original.embedPng(Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64"));
  first.drawImage(image, { x: 20, y: 40, width: 500, height: 600 });
  second.drawRectangle({ x: 10, y: 10, width: 700, height: 500 });
  const uri = "https://ashtadhyayi.com/sutraani/1/3/5";
  const annotation = original.context.register(original.context.obj({
    Type: "Annot", Subtype: "Link", Rect: [30, 720, 200, 740],
    A: { Type: "Action", S: "URI", URI: PDFString.of(uri) }, Border: [0, 0, 0],
  }));
  first.node.set(PDFName.of("Annots"), original.context.obj([annotation]));
  const originalBytes = await original.save();
  const resultBytes = await addPdfSourceTextPages(originalBytes, [
    { pageIndex: 0, words: [{ text: "ज्ञानम् क्षत्रियः", x: 30, y: 40, width: 170, height: 20 }] },
    { pageIndex: 1, words: [{ text: "विधिनिर्णयः 𑀓 😀", x: 50, y: 80, width: 200, height: 24 }] },
  ]);
  const result = await PDFDocument.load(resultBytes);
  assert.deepEqual(result.getPages().map(page => page.getSize()), [{ width: 612, height: 792 }, { width: 792, height: 612 }]);
  // Existing artwork streams remain byte-for-byte. pdf-lib may additionally
  // bracket them with q/Q while registering the added font resources.
  const loadedOriginal = await PDFDocument.load(originalBytes);
  for (let index = 0; index < 2; index++) {
    const oldStreams = loadedOriginal.getPage(index).node.Contents() as PDFArray;
    const newStreams = result.getPage(index).node.Contents() as PDFArray;
    const newContents = newStreams.asArray().map(entry => (result.context.lookup(entry) as PDFRawStream).getContents());
    for (let streamIndex = 0; streamIndex < oldStreams.size(); streamIndex++) {
      const oldStream = oldStreams.lookup(streamIndex) as PDFRawStream;
      assert.ok(newContents.some(content => Buffer.from(content).equals(Buffer.from(oldStream.getContents()))));
    }
  }
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = getDocument({ data: resultBytes });
  try {
    const pdf = await task.promise;
    const firstPage = await pdf.getPage(1), secondPage = await pdf.getPage(2);
    const textOn = async (page: typeof firstPage) => (await page.getTextContent()).items
      .filter(item => "str" in item);
    const firstItems = await textOn(firstPage), secondItems = await textOn(secondPage);
    assert.equal(firstItems.map(item => item.str).join(""), "ज्ञानम् क्षत्रियः");
    assert.equal(secondItems.map(item => item.str).join(""), "विधिनिर्णयः 𑀓 😀");
    assert.equal(firstItems[0].transform[4], 30);
    assert.equal(firstItems[0].transform[5], 792 - 40 - 20 * .8);
    assert.equal(secondItems[0].transform[4], 50);
    assert.equal(secondItems[0].transform[5], 612 - 80 - 24 * .8);
    const links = await firstPage.getAnnotations();
    assert.equal(links.length, 1);
    assert.equal(links[0].url, uri);
    assert.deepEqual(links[0].rect, [30, 720, 200, 740]);
  } finally { await task.destroy(); }
});

test("browser API works without Buffer and preserves existing searchable text by default", async () => {
  const original = await PDFDocument.create();
  original.addPage([400, 400]).drawText("Existing title", { x: 20, y: 350, size: 20 });
  const bytes = await original.save();
  const savedBuffer = globalThis.Buffer;
  let result: Uint8Array;
  try {
    Object.defineProperty(globalThis, "Buffer", { value: undefined, configurable: true, writable: true });
    result = await addPdfSourceTextPages(bytes, [
      { pageIndex: 0, words: [{ text: "कः धातुः", x: 20, y: 100, width: 100, height: 20 }] },
    ]);
  } finally {
    Object.defineProperty(globalThis, "Buffer", { value: savedBuffer, configurable: true, writable: true });
  }
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = getDocument({ data: result! });
  try {
    const text = (await (await (await task.promise).getPage(1)).getTextContent()).items
      .map(item => "str" in item ? item.str : "").join(" ").replace(/\s+/g, " ");
    assert.match(text, /Existing title/);
    assert.match(text, /कः धातुः/);
  } finally { await task.destroy(); }
});

test("invalid and blank rectangles are skipped without damaging usable source text", async () => {
  const original = await PDFDocument.create(); original.addPage([400, 400]); original.addPage([400, 400]);
  const word = { text: "भवति", x: 20, y: 30, width: 90, height: 20 };
  const result = await addPdfSourceTextPages(await original.save(), [{ pageIndex: 1, words: [
    word, { ...word, text: "" }, { ...word, text: " \n\t" }, { ...word, width: 0 },
    { ...word, height: -1 }, { ...word, x: Number.NaN }, { ...word, y: Infinity },
    { ...word, height: Number.MIN_VALUE, width: Number.MAX_VALUE },
  ] }]);
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = getDocument({ data: result });
  try {
    const pdf = await task.promise;
    assert.equal((await (await pdf.getPage(1)).getTextContent()).items.length, 0);
    const items = (await (await pdf.getPage(2)).getTextContent()).items;
    assert.equal(items.map(item => "str" in item ? item.str : "").join(""), word.text);
  } finally { await task.destroy(); }
});

test("Unicode mappings span several source fonts without losing supplementary characters", async () => {
  const original = await PDFDocument.create(); original.addPage([1000, 1000]);
  // More than 200 distinct code points forces the word to switch fonts mid-run.
  const text = Array.from({ length: 205 }, (_, index) => String.fromCodePoint(0x4e00 + index)).join("") + "क्षत्रियः𑀓😀";
  const bytes = await addPdfSourceTextPages(await original.save(), [{ pageIndex: 0,
    words: [{ text, x: 10, y: 20, width: 900, height: 20 }],
  }]);
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = getDocument({ data: bytes });
  try {
    const items = (await (await (await task.promise).getPage(1)).getTextContent({ disableNormalization: true })).items;
    assert.equal(items.map(item => "str" in item ? item.str : "").join(""), text);
  } finally { await task.destroy(); }
});

test("explicit neutralization works across pages and preserves binary stream bytes", async () => {
  const original = await PDFDocument.create(); original.addPage(); original.addPage();
  const before = Uint8Array.from([...Buffer.from('/Span << /ActualText <FEFF0915> >> BDC EMC\n%'), 0x80, 0xff]);
  original.getPage(1).node.addContentStream(original.context.register(original.context.flateStream(before)));
  const result = await PDFDocument.load(await addPdfSourceTextPages(await original.save(), [], { neutralizeExistingText: true }));
  const streams = result.context.enumerateIndirectObjects().map(([, object]) => object)
    .filter((object): object is PDFRawStream => object instanceof PDFRawStream)
    .map(stream => decodePDFRawStream(stream).decode());
  const cleaned = streams.find(stream => Buffer.from(stream).toString().includes('/ActualText <FEFF0020>'));
  assert.ok(cleaned);
  assert.deepEqual(Array.from(cleaned.slice(-2)), [0x80, 0xff]);
});
