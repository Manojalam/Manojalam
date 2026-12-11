import assert from "node:assert/strict";
import test from "node:test";
import { DOMParser, parseHTML } from "linkedom";
import { createBrowserPdfDocument, createBrowserPdfPagesDocument } from "./browser-pdf";

function withDom(run: () => void) {
  const previousDocument = Object.getOwnPropertyDescriptor(globalThis, "document");
  const previousParser = Object.getOwnPropertyDescriptor(globalThis, "DOMParser");
  const { document } = parseHTML("<!doctype html><html><head></head><body></body></html>");
  Object.defineProperty(document, "implementation", { value: { createHTMLDocument: (title: string) => {
    const result = parseHTML("<!doctype html><html><head></head><body></body></html>").document;
    const heading = result.createElement("title"); heading.textContent = title; result.head.append(heading); return result;
  } } });
  Object.defineProperty(globalThis, "document", { configurable: true, value: document });
  Object.defineProperty(globalThis, "DOMParser", { configurable: true, value: DOMParser });
  try { run(); } finally {
    if (previousDocument) Object.defineProperty(globalThis, "document", previousDocument); else Reflect.deleteProperty(globalThis, "document");
    if (previousParser) Object.defineProperty(globalThis, "DOMParser", previousParser); else Reflect.deleteProperty(globalThis, "DOMParser");
  }
}

const source = '<svg xmlns="http://www.w3.org/2000/svg"><foreignObject><div xmlns="http://www.w3.org/1999/xhtml"><style>@font-face{font-family:Test;src:url(data:font/woff2;base64,AAAA)}</style><p contenteditable="true" onclick="bad()">क्षत्रियः ज्ञानम् <a href="https://example.com">३.४.८९</a></p><svg><path d="M0 0L10 10"/></svg><script>bad()</script></div></foreignObject></svg>';

test("browser PDF unwraps real text and shapes instead of printing a foreignObject image", () => withDom(() => {
  const result = createBrowserPdfDocument(source, 800, 5000, "Sanskrit <board>");
  assert.equal(result.width, 600);
  assert.equal(result.height, 3750);
  assert.match(result.html, /@page \{ size: 600pt 3750pt; margin: 0;/);
  assert.match(result.html, /क्षत्रियः ज्ञानम्/);
  assert.match(result.html, /<path/);
  assert.match(result.html, /@font-face/);
  assert.match(result.html, /href="https:\/\/example.com"/);
  assert.doesNotMatch(result.html, /foreignObject|<script|onclick=|contenteditable=/);
}));

test("very long print boards keep their aspect ratio on one bounded custom page", () => withDom(() => {
  const result = createBrowserPdfDocument(source, 1000, 40000);
  assert.equal(result.height, 14400);
  assert.equal(result.width / result.height, 1000 / 40000);
  assert.match(result.html, /scale\(0.48\)/);
  assert.throws(() => createBrowserPdfDocument("<svg/>", 800, 1000));
  assert.throws(() => createBrowserPdfDocument(source, 0, 1000));
}));

test("object pages retain ordered native text and links on independent landscape/portrait sheets", () => withDom(() => {
  const result = createBrowserPdfPagesDocument([
    { source, width: 1000, height: 400 },
    { source: source.replace("क्षत्रियः ज्ञानम्", "विधिनिर्णयः"), width: 400, height: 1000 },
  ], "Ordered board", "a4", "auto");
  const doc = new DOMParser().parseFromString(result.html, "text/html") as unknown as Document;
  const sheets = Array.from(doc.querySelectorAll("[data-board-print-page]"));
  assert.equal(sheets.length, 2);
  assert.deepEqual(sheets.map(sheet => sheet.getAttribute("data-board-print-page")), ["0", "1"]);
  assert.ok(sheets[0].textContent?.includes("क्षत्रियः ज्ञानम्"));
  assert.ok(sheets[1].textContent?.includes("विधिनिर्णयः"));
  assert.equal(sheets[0].querySelector("a")?.getAttribute("href"), "https://example.com");
  assert.ok(sheets.every(sheet => !!sheet.querySelector("svg path")));
  assert.equal(result.placements[0].pageWidth, 841.89);
  assert.equal(result.placements[1].pageWidth, 595.28);
  assert.match(result.html, /@page boardPage0 \{ size: 841.89pt 595.28pt/);
  assert.match(result.html, /@page boardPage1 \{ size: 595.28pt 841.89pt/);
  assert.match(result.html, /break-after: auto/);
  assert.doesNotMatch(result.html, /foreignObject|<script|onclick=|contenteditable=/);
  for (const [index, sheet] of sheets.entries()) {
    const placement = result.placements[index];
    const content = sheet.querySelector(".board-print-page-content")!;
    assert.match(content.getAttribute("style")!, new RegExp(`left:${placement.imageX / .75}px`));
    assert.ok(placement.imageX >= 24 && placement.imageY >= 24);
  }
}));

test("forced page orientation applies to every object and invalid page plans fail", () => withDom(() => {
  const pages = [{ source, width: 200, height: 1000 }, { source, width: 1200, height: 200 }];
  for (const orientation of ["portrait", "landscape"] as const) {
    const result = createBrowserPdfPagesDocument(pages, "Board", "letter", orientation);
    assert.ok(result.placements.every(page => (page.pageWidth > page.pageHeight) === (orientation === "landscape")));
  }
  assert.throws(() => createBrowserPdfPagesDocument([]), /at least one/);
  assert.throws(() => createBrowserPdfPagesDocument([{ source, width: 0, height: 50 }]), /positive finite/);
  assert.throws(() => createBrowserPdfPagesDocument([{ source: "<svg/>", width: 100, height: 50 }]), /could not be prepared/);
}));

test("repeated SVG paint servers stay local to their own page", () => withDom(() => {
  const painted = source.replace('<path d="M0 0L10 10"/>', '<defs><linearGradient id="paint"><stop stop-color="red"/></linearGradient><path id="symbol" d="M0 0L10 10"/></defs><style>.painted,#symbol{fill:url(#paint)!important}@media print{.painted{stroke:blue}}</style><path fill="url(#paint)"/><use href="#symbol"/>');
  const result = createBrowserPdfPagesDocument([{ source: painted, width: 500, height: 500 }, { source: painted, width: 500, height: 500 }]);
  const doc = new DOMParser().parseFromString(result.html, "text/html") as unknown as Document;
  for (const [index, sheet] of Array.from(doc.querySelectorAll("[data-board-print-page]")).entries()) {
    assert.ok(sheet.querySelector(`[id="pdf-page-${index}-paint"]`));
    assert.equal(sheet.querySelector("path[fill]")?.getAttribute("fill"), `url(#pdf-page-${index}-paint)`);
    assert.match(sheet.querySelector("svg style")?.textContent ?? "", new RegExp(`url\\(#pdf-page-${index}-paint\\)`));
    assert.ok(sheet.querySelector("svg style")?.textContent?.includes(`:where([data-board-print-page="${index}"]) :is(.painted,#pdf-page-${index}-symbol)`));
    assert.ok(sheet.querySelector("svg style")?.textContent?.includes(`:where([data-board-print-page="${index}"]) :is(.painted)`));
  }
}));

test("many object pages share exact embedded font declarations without losing distinct weights", () => withDom(() => {
  const first = source.replace("</style>", '*{animation:none!important}</style>');
  const bold = source.replace("</style>", '@font-face{font-family:Test;font-weight:700;src:url(data:font/woff2;base64,BBBB)}*{animation:none!important}</style>');
  const result = createBrowserPdfPagesDocument(Array.from({ length: 100 }, (_, index) => ({ source: index % 2 ? bold : first, width: 500, height: 500 })));
  assert.equal(result.html.match(/data:font\/woff2;base64,AAAA/g)?.length, 1);
  assert.equal(result.html.match(/data:font\/woff2;base64,BBBB/g)?.length, 1);
  assert.equal(result.html.match(/data-board-print-page="\d+"/g)?.length, 100);
  assert.match(result.html, /font-weight:\s*700/);
}));
