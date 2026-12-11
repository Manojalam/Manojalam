import { PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber, PDFRawStream, decodePDFRawStream } from "pdf-lib";

export interface PdfSourceWord { text: string; x: number; y: number; width: number; height: number }

export interface PdfSourceTextPage {
  /** Zero-based PDF page index. Word rectangles are in points, from its top left. */
  pageIndex: number;
  words: readonly PdfSourceWord[];
}

export interface PdfSourceTextOptions {
  /** Replace native extraction mappings throughout the document. Use for shaped
   * Chromium artwork, not raster PDFs or documents with other searchable text. */
  neutralizeExistingText?: boolean;
  /** Fail closed if CSS printing created an unexpected blank or overflow page. */
  expectedPageCount?: number;
}

// TextDecoder("latin1") uses Windows-1252, which changes binary content-stream
// bytes. Preserve every byte while editing the ASCII PDF operators around them.
function binaryString(bytes: Uint8Array): string {
  const chunks: string[] = [];
  for (let index = 0; index < bytes.length; index += 8192) {
    chunks.push(String.fromCharCode(...bytes.subarray(index, index + 8192)));
  }
  return chunks.join("");
}

function binaryBytes(text: string): Uint8Array {
  return Uint8Array.from(text, character => character.charCodeAt(0));
}

function utf16Hex(text: string): string {
  let result = "";
  // A supplementary code point contributes both UTF-16 surrogate code units.
  for (let index = 0; index < text.length; index++) result += text.charCodeAt(index).toString(16).padStart(4, "0");
  return result;
}

function neutralizeNativeText(doc: PDFDocument) {
  const context = doc.context;
  // Chrome reads Skia's ActualText spans before consulting ToUnicode. Neutralize
  // both representations; retaining old ActualText corrupts copied Indic text.
  const paintStreams = new Set<PDFRawStream>();
  for (const page of doc.getPages()) {
    const contents = page.node.Contents();
    if (contents instanceof PDFArray) for (const entry of contents.asArray()) {
      const stream = context.lookup(entry); if (stream instanceof PDFRawStream) paintStreams.add(stream);
    }
    else if (contents instanceof PDFRawStream) paintStreams.add(contents);
  }
  for (const [ref, object] of context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFRawStream)) continue;
    if (!paintStreams.has(object) && object.dict.get(PDFName.of("Subtype")) !== PDFName.of("Form")) continue;
    const source = binaryString(decodePDFRawStream(object).decode());
    const cleaned = source.replace(/\/ActualText\s*<[^>]*>/g, "/ActualText <FEFF0020>");
    if (cleaned === source) continue;
    const replacement = context.flateStream(binaryBytes(cleaned));
    for (const [key, value] of object.dict.entries()) {
      if (!["Length", "Filter", "DecodeParms"].includes(key.decodeText())) replacement.dict.set(key, value);
    }
    context.assign(ref, replacement);
  }
  // Suppress duplicate, incorrectly mapped text without changing glyph painting.
  // Empty mappings trigger fallback; zero-width characters pollute Chrome copy.
  for (const [, object] of context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFDict) || object.get(PDFName.of("Type")) !== PDFName.of("Font")) continue;
    const map = object.lookup(PDFName.of("ToUnicode"));
    if (!(map instanceof PDFRawStream)) continue;
    let source = binaryString(decodePDFRawStream(map).decode());
    source = source.replace(/beginbfchar([\s\S]*?)endbfchar/g, (_, body: string) =>
      "beginbfchar" + body.replace(/(<[\da-f]+>)\s*<[\da-f]+>/gi, "$1 <0020>") + "endbfchar");
    source = source.replace(/beginbfrange([\s\S]*?)endbfrange/g, (_, body: string) =>
      "beginbfrange" + body.replace(/<([\da-f]+)>\s*<([\da-f]+)>\s*(?:<[\da-f]+>|\[[^\]]*\])/gi,
        (_, first: string, last: string) => {
          const count = parseInt(last, 16) - parseInt(first, 16) + 1;
          if (count < 1 || count > 65536) throw new Error("Invalid PDF font mapping.");
          return `<${first}> <${last}> [${"<0020> ".repeat(count)}]`;
        }) + "endbfrange");
    object.set(PDFName.of("ToUnicode"), context.register(context.flateStream(binaryBytes(source))));
  }
}

function validWord(word: PdfSourceWord): boolean {
  return typeof word?.text === "string" && word.text.trim().length > 0
    && [word.x, word.y, word.width, word.height].every(Number.isFinite)
    && word.width > 0 && word.height > 0
    && Number.isFinite(word.width / word.height)
    && Number.isFinite(-word.y - word.height * .8);
}

function addSourcePages(doc: PDFDocument, sourcePages: readonly PdfSourceTextPage[]) {
  const pages = sourcePages.map(({ pageIndex, words }) => {
    if (!Number.isInteger(pageIndex) || pageIndex < 0 || pageIndex >= doc.getPageCount()) {
      throw new RangeError("Invalid source-text PDF page index.");
    }
    return { pageIndex, words: words.filter(validWord) };
  });
  const context = doc.context;
  const uniqueCharacters = new Set<string>();
  for (const { words } of pages) for (const word of words) for (const character of word.text) uniqueCharacters.add(character);
  const characters = Array.from(uniqueCharacters);
  const glyphs = new Map<string, { fontIndex: number; code: string }>();
  const fonts = [];
  for (let start = 0; start < characters.length; start += 200) {
    const batch = characters.slice(start, start + 200);
    const mappings = batch.map((character, index) =>
      `<${(index + 1).toString(16).padStart(2, "0")}> <${utf16Hex(character)}>`);
    const cmap = context.register(context.flateStream(`/CIDInit /ProcSet findresource begin 12 dict begin begincmap
/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def
/CMapName /BoardSource def /CMapType 2 def
1 begincodespacerange <01> <c8> endcodespacerange
${mappings.slice(0, 100).length} beginbfchar ${mappings.slice(0, 100).join("\n")} endbfchar
${mappings.length > 100 ? `${mappings.length - 100} beginbfchar ${mappings.slice(100).join("\n")} endbfchar` : ""}
endcmap CMapName currentdict /CMap defineresource pop end end`));
    const font = context.register(context.obj({ Type: "Font", Subtype: "Type1", BaseFont: "Helvetica",
      Encoding: { Type: "Encoding", Differences: [1, ...batch.map(() => "M")] },
      FirstChar: 1, LastChar: batch.length, Widths: batch.map(() => 1000), ToUnicode: cmap,
    }));
    const fontIndex = fonts.length;
    fonts.push(font);
    batch.forEach((character, index) => glyphs.set(character, { fontIndex, code: (index + 1).toString(16).padStart(2, "0") }));
  }
  for (const { pageIndex, words } of pages) {
    if (!words.length) continue;
    const page = doc.getPage(pageIndex);
    const fontNames = fonts.map(font => page.node.newFontDictionary("BoardSource", font).toString());
    const operators = words.map(word => {
      const characters = Array.from(word.text);
      const y = page.getHeight() - word.y - word.height * .8;
      const runs: { fontIndex: number; codes: string }[] = [];
      for (const character of characters) {
        const glyph = glyphs.get(character)!;
        const previous = runs.at(-1);
        if (previous?.fontIndex === glyph.fontIndex) previous.codes += glyph.code;
        else runs.push({ fontIndex: glyph.fontIndex, codes: glyph.code });
      }
      // PDF numbers cannot use JavaScript's exponential notation.
      const number = (value: number) => PDFNumber.of(value).toString();
      return `BT 3 Tr ${number(word.width / word.height / characters.length)} 0 0 1 ${number(word.x)} ${number(y)} Tm ${runs.map(run => `${fontNames[run.fontIndex]} ${number(word.height)} Tf <${run.codes}> Tj`).join(" ")} ET`;
    });
    page.node.addContentStream(context.register(context.flateStream(`q\n${operators.join("\n")}\nQ`)));
  }
}

/** Add searchable, invisible source Unicode to any PDF page without changing
 * artwork or annotations. Coordinates are PDF points measured from the top left.
 * This module uses only browser-compatible typed arrays and PDF primitives. */
export async function addPdfSourceTextPages(
  bytes: Uint8Array,
  pages: readonly PdfSourceTextPage[],
  options: PdfSourceTextOptions = {},
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes);
  if (options.expectedPageCount !== undefined && doc.getPageCount() !== options.expectedPageCount) {
    throw new Error(`The board did not fit on the expected ${options.expectedPageCount} PDF page(s).`);
  }
  if (options.neutralizeExistingText) neutralizeNativeText(doc);
  addSourcePages(doc, pages);
  return doc.save();
}

/** Legacy Chromium single-page API: input rectangles are CSS pixels. Keep the
 * shaped vector artwork and replace its extraction mappings with source Unicode. */
export async function addPdfSourceText(bytes: Uint8Array, words: PdfSourceWord[]): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes);
  if (doc.getPageCount() !== 1) throw new Error("The board did not fit on one PDF page.");
  neutralizeNativeText(doc);
  addSourcePages(doc, [{ pageIndex: 0, words: words.filter(validWord).map(word => ({
    text: word.text, x: word.x * .75, y: word.y * .75, width: word.width * .75, height: word.height * .75,
  })) }]);
  return doc.save();
}
