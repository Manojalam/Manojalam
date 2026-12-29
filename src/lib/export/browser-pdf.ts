import { prepareReactFlowDomSvg, DOM_EXPORT_EDITOR_UI_SELECTORS, type PrepareDomExportSvgOptions } from "./dom-renderer";
import { resolvePdfPageSize, resolvePrintPdfPagePlacement, type PdfPageOrientation, type PdfPaperSize } from "./pdf";
import { createExportFontCache, documentFontFaces } from "./resources";
import { customExportFilename } from "./filename";
import { firstFontFamily } from "./portable-fonts";
import { readLocalPdfFonts, type LocalFontData } from "./local-fonts";
import { NativePdfPageCache, renderNativePdfPages, requestNativePdfHtml } from "./pdf-page-requests";
import type { PdfObjectLayoutOptions } from "./pdf-object-layout";
import type { ExportBounds } from "./types";

export interface DownloadBoardPdfPage {
  bounds: ExportBounds;
  nodeIds: readonly string[];
  edgeIds: readonly string[];
}

export interface DownloadBoardPdfOptions extends PrepareDomExportSvgOptions {
  filename?: string;
  /** Omit for the existing continuous, naturally sized page. */
  pages?: readonly DownloadBoardPdfPage[];
  pdfPaperSize?: PdfPaperSize;
  pdfOrientation?: PdfPageOrientation;
  pdfLayout?: PdfObjectLayoutOptions;
  onProgress?: (completed: number, total: number) => void;
}

export interface BrowserPdfPageSource { source: string; width: number; height: number }

// Drop all rendered sheets with the board. Hash the actual printable snapshot,
// including embedded assets, so editing a cell, link, style or font invalidates
// that object. Page order, layout and trim margins are applied after printing.
const boardCaches = new WeakMap<HTMLElement, NativePdfPageCache>();
async function printKey(page: BrowserPdfPageSource, options: DownloadBoardPdfOptions) {
  if (!globalThis.crypto?.subtle) return undefined;
  const geometry = JSON.stringify([page.width, page.height, options.pdfPaperSize, options.pdfOrientation]);
  const data = await new Blob([geometry, page.source]).arrayBuffer();
  const hash = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, "0")).join("");
}

function printableContent(doc: Document, source: string) {
  const parsed = new DOMParser().parseFromString(source, "image/svg+xml");
  const wrapper = parsed.querySelector("svg > foreignObject > div");
  if (!wrapper || parsed.querySelector("parsererror")) throw new Error("The printable board could not be prepared.");
  const content = doc.createElement("div");
  content.append(doc.importNode(wrapper, true));
  // Exported user content must remain inert even in a same-origin print frame.
  content.querySelectorAll("script,iframe,object,embed,base,meta,link").forEach(node => node.remove());
  content.querySelectorAll("*").forEach(element => {
    for (const attribute of Array.from(element.attributes)) {
      if (/^on/i.test(attribute.name) || attribute.name === "contenteditable" || attribute.name === "autofocus") element.removeAttribute(attribute.name);
    }
  });
  return content;
}

function printDocument(title: string) {
  const doc = document.implementation.createHTMLDocument(title);
  const charset = doc.createElement("meta");
  charset.setAttribute("charset", "utf-8");
  doc.head.append(charset);
  return doc;
}

function printStyleSheet(doc: Document, css: string): CSSStyleSheet {
  const parsingStyle = doc.createElement("style");
  parsingStyle.textContent = css;
  const sheet = typeof CSSStyleSheet !== "undefined" && typeof CSSStyleSheet.prototype.replaceSync === "function"
    ? new CSSStyleSheet() : parsingStyle.sheet;
  if (!sheet) throw new Error("The styles could not be prepared for PDF export.");
  if (typeof sheet.replaceSync === "function") sheet.replaceSync(css);
  return sheet;
}

/** Browser printing must receive HTML, not an image containing foreignObject. */
export function createBrowserPdfDocument(source: string, width: number, height: number, title = "Board") {
  const page = resolvePdfPageSize(width, height);
  const doc = printDocument(title);
  const style = doc.createElement("style");
  const scale = page.pointsPerPixel / 0.75;
  style.textContent = `
    @page { size: ${page.width}pt ${page.height}pt; margin: 0; }
    html, body { margin: 0; padding: 0; width: ${page.width / 0.75}px; height: ${page.height / 0.75}px; overflow: hidden; }
    *, *::before, *::after { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    #board-print-sheet { position: absolute; inset: 0; width: ${page.width / 0.75}px; height: ${page.height / 0.75}px; overflow: hidden; }
    #board-print-content { transform-origin: 0 0; transform: scale(${scale}); }
  `;
  doc.head.append(style);
  const sheet = doc.createElement("div");
  sheet.id = "board-print-sheet";
  const content = printableContent(doc, source);
  content.id = "board-print-content";
  sheet.append(content);
  doc.body.append(sheet);
  return { html: "<!doctype html>" + doc.documentElement.outerHTML, ...page };
}

/** Each sheet remains real HTML/SVG so Chromium retains shaped vector text and links. */
export function createBrowserPdfPagesDocument(
  pages: readonly BrowserPdfPageSource[],
  title = "Board",
  paperSize: PdfPaperSize = "letter",
  orientation: PdfPageOrientation = "auto",
) {
  if (!pages.length) throw new RangeError("Select at least one object for PDF export.");
  const placements = pages.map(page => resolvePrintPdfPagePlacement(page.width, page.height, paperSize, orientation, 24));
  const doc = printDocument(title);
  const style = doc.createElement("style");
  style.textContent = `
    @page { margin: 0; }
    html, body { margin: 0; padding: 0; }
    *, *::before, *::after { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    /* Keep Chromium from paginating tall table rows at their unscaled height. */
    .board-print-page { position: relative; contain: strict; overflow: hidden; break-inside: avoid; break-after: page; }
    .board-print-page:last-child { break-after: auto; }
    .board-print-page-content { position: absolute; transform-origin: 0 0; }
    ${placements.map((page, index) => `@page boardPage${index} { size: ${page.pageWidth}pt ${page.pageHeight}pt; margin: 0; }`).join("\n")}
  `;
  doc.head.append(style);
  const sheets = doc.createElement("div");
  sheets.id = "board-print-sheet";
  const fontFaces = new Set<string>();
  pages.forEach((page, index) => {
    const placement = placements[index];
    const sheet = doc.createElement("section");
    sheet.className = "board-print-page";
    sheet.setAttribute("data-board-print-page", String(index));
    sheet.style.cssText = `page:boardPage${index};width:${placement.pageWidth / .75}px;height:${placement.pageHeight / .75}px;`;
    const content = printableContent(doc, page.source);
    content.className = "board-print-page-content";
    content.style.cssText = `left:${placement.imageX / .75}px;top:${placement.imageY / .75}px;width:${page.width}px;height:${page.height}px;transform:scale(${placement.pointsPerPixel / .75});`;
    // SVG paint-server IDs are document-wide. Repeated object decorations must
    // not accidentally reference the first page's gradient, clip or mask.
    const ids = new Map<string, string>();
    content.querySelectorAll("svg [id]").forEach(element => {
      const id = element.id;
      if (id) { const next = `pdf-page-${index}-${id}`; ids.set(id, next); element.id = next; }
    });
    const rewritePaintReferences = (value: string) => value.replace(/url\(\s*(["']?)#([^)'"\s]+)\1\s*\)/g, (original, quote: string, id: string) => ids.has(id) ? `url(${quote}#${ids.get(id)}${quote})` : original);
    content.querySelectorAll(ids.size ? "*" : "style").forEach(element => {
      for (const attribute of Array.from(element.attributes)) {
        const value = rewritePaintReferences(attribute.value);
        if (value !== attribute.value) element.setAttribute(attribute.name, value);
        else if ((attribute.name === "href" || attribute.name === "xlink:href") && element.namespaceURI === "http://www.w3.org/2000/svg" && ids.has(value.slice(1)) && value.startsWith("#")) element.setAttribute(attribute.name, `#${ids.get(value.slice(1))}`);
      }
      if (element.localName === "style") {
        const css = rewritePaintReferences(element.textContent ?? "");
        const sheet = printStyleSheet(doc, css);
        // Export font faces share a style block with editor-neutralizing rules.
        // Deduplicate individual exact declarations, including weight/range,
        // so one large embedded font is not sent once for every object page.
        for (let ruleIndex = sheet.cssRules.length - 1; ruleIndex >= 0; ruleIndex--) {
          const rule = sheet.cssRules[ruleIndex];
          if (rule.type !== 5 /* FONT_FACE_RULE */) continue;
          if (fontFaces.has(rule.cssText)) sheet.deleteRule(ruleIndex);
          else fontFaces.add(rule.cssText);
        }
        if (element.closest("svg")) {
          // Inline SVG style selectors are global in an HTML print document.
          // Keep page 2's .painted/!important rules from repainting page 1.
          const escapeId = (value: string) => typeof CSS !== "undefined" && CSS.escape ? CSS.escape(value) : value.replace(/([^a-zA-Z0-9_-])/g, "\\$1");
          const scopeRules = (rules: CSSRuleList) => {
            for (const rule of Array.from(rules)) {
              if ("selectorText" in rule) {
                const styleRule = rule as CSSStyleRule;
                let selector = styleRule.selectorText;
                for (const [id, next] of ids) {
                  const escaped = escapeId(id).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
                  selector = selector.replace(new RegExp(`#${escaped}(?![\\w-])`, "g"), `#${escapeId(next)}`);
                }
                styleRule.selectorText = `:where([data-board-print-page="${index}"]) :is(${selector})`;
              }
              if ("cssRules" in rule) scopeRules((rule as CSSGroupingRule).cssRules);
            }
          };
          scopeRules(sheet.cssRules);
        }
        element.textContent = Array.from(sheet.cssRules, rule => rule.cssText).join("\n");
      }
    });
    sheet.append(content);
    sheets.append(sheet);
  });
  doc.body.append(sheets);
  return { html: "<!doctype html>" + doc.documentElement.outerHTML, placements };
}

function abortable<T>(work: Promise<T>, signal?: AbortSignal, timeout = 30_000): Promise<T> {
  return new Promise((resolve, reject) => {
    const stop = () => finish(() => reject(new DOMException("Export cancelled", "AbortError")));
    const timer = setTimeout(() => finish(() => reject(new Error("PDF resources timed out. Try the image PDF download instead."))), timeout);
    function finish(action: () => void) { clearTimeout(timer); signal?.removeEventListener("abort", stop); action(); }
    signal?.addEventListener("abort", stop, { once: true });
    if (signal?.aborted) { stop(); return; }
    work.then(value => finish(() => resolve(value)), error => finish(() => reject(error)));
  });
}

/** Wait in the destination document too: embedded font faces load independently. */
export async function waitForBrowserPdfResources(doc: Document, signal?: AbortSignal, root: ParentNode = doc) {
  void doc.body.offsetHeight;
  await abortable(doc.fonts.ready, signal);
  await abortable(Promise.all(Array.from(root.querySelectorAll("img"), async image => {
    image.loading = "eager";
    await image.decode();
    if (!image.naturalWidth) throw new Error("An image could not be loaded for PDF export.");
  })), signal);
  const images = new Set<string>();
  root.querySelectorAll("*").forEach(element => {
    const background = doc.defaultView?.getComputedStyle(element).backgroundImage ?? "";
    for (const match of background.matchAll(/url\(["']?(.+?)["']?\)/g)) images.add(match[1]);
    if (element.localName === "image") {
      const href = element.getAttribute("href") ?? element.getAttribute("xlink:href");
      if (href && !href.startsWith("#")) images.add(href);
    }
  });
  await abortable(Promise.all(Array.from(images, async src => {
    const image = doc.createElement("img"); image.src = src; await image.decode();
  })), signal);
  const failedFonts = Array.from(doc.fonts).filter(font => font.status === "error");
  if (failedFonts.length) throw new Error("A required font could not be loaded. Retry before exporting Sanskrit text.");
}

export async function downloadBoardPdf(options: DownloadBoardPdfOptions) {
  if (options.pages?.length === 0) throw new RangeError("Select at least one object for PDF export.");
  const pages = options.pages?.map(page => ({ ...page, bounds: { ...page.bounds }, nodeIds: [...page.nodeIds], edgeIds: [...page.edgeIds] }));
  const nodeIds = pages ? [...new Set(pages.flatMap(page => page.nodeIds))] : options.nodeIds ? Array.from(options.nodeIds) : undefined;
  const edgeIds = pages ? new Set(pages.flatMap(page => page.edgeIds)) : options.edgeIds ? new Set(options.edgeIds) : undefined;
  const webFonts = new Set(documentFontFaces([]).map(face => face.family));
  const needed = new Set<string>();
  const walker = document.createTreeWalker(options.viewport, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const element = walker.currentNode.parentElement;
    if (!element || !walker.currentNode.textContent?.trim() || element.closest(`style,script,noscript,${DOM_EXPORT_EDITOR_UI_SELECTORS}`)) continue;
    const node = element.closest(".react-flow__node[data-id]");
    if (nodeIds && node && !nodeIds.includes(node.getAttribute("data-id")!)) continue;
    const edge = element.closest(".react-flow__edge[data-id]");
    if (edgeIds && edge && !edgeIds.has(edge.getAttribute("data-id")!)) continue;
    const style = getComputedStyle(element);
    if (style.visibility !== "visible" || style.display === "none" || !element.getClientRects().length) continue;
    const family = firstFontFamily(style.fontFamily);
    if (!webFonts.has(family.toLowerCase())) needed.add(family);
  }
  // Call before any await: Chrome requires the Export click's user activation.
  const fontWindow = window as Window & { queryLocalFonts?: () => Promise<LocalFontData[]> };
  const localFontFaces = await readLocalPdfFonts(needed, fontWindow.queryLocalFonts?.bind(window));
  await waitForBrowserPdfResources(document, options.signal, options.viewport);
  const fontCache = createExportFontCache();
  const preparePage = async (target: { bounds: ExportBounds; nodeIds?: readonly string[]; edgeIds?: readonly string[] }) => {
    options.signal?.throwIfAborted();
    // Only the final HTML and PDF use the title. The outer SVG is discarded.
    const prepared = await prepareReactFlowDomSvg({ ...options, ...target, title: undefined,
      localFontFaces, fontCache, preserveNativeEffects: true, portableFonts: true, strictFontEmbedding: true });
    if (target.nodeIds?.some(id => !prepared.includedNodeIds.includes(id))) throw new Error("Some board objects are still rendering. Retry in a moment.");
    if (prepared.assets.warnings.length) throw new Error("Some board fonts or images could not be prepared. Retry or use the image PDF fallback.");
    return prepared;
  };
  let bytes: Uint8Array;
  if (pages) {
    const sourceSizes: { width: number; height: number }[] = [];
    const cache = boardCaches.get(options.viewport) ?? new NativePdfPageCache();
    boardCaches.set(options.viewport, cache);
    bytes = await renderNativePdfPages<BrowserPdfPageSource>({
      pageCount: pages.length, title: options.title, signal: options.signal, onProgress: options.onProgress,
      cache, cacheKey: page => printKey(page, options),
      sourceLength: page => page.source.length,
      placement: page => resolvePrintPdfPagePlacement(page.width, page.height, options.pdfPaperSize, options.pdfOrientation, 24),
      preparePage: async index => {
        const { source, width, height } = await preparePage(pages[index]);
        sourceSizes[index] = { width, height };
        return { source, width, height };
      },
      createDocument: group => createBrowserPdfPagesDocument(group, options.title, options.pdfPaperSize, options.pdfOrientation).html,
    });
    if (options.pdfLayout) {
      const { arrangeBoardPdfObjects } = await import("./pdf-object-composition");
      bytes = await arrangeBoardPdfObjects(bytes, sourceSizes, {
        ...options.pdfLayout, paperSize: options.pdfPaperSize, orientation: options.pdfOrientation,
        signal: options.signal, title: options.title,
      });
    }
  } else {
    const prepared = await preparePage({ bounds: options.bounds, nodeIds, edgeIds: edgeIds ? [...edgeIds] : undefined });
    const output = createBrowserPdfDocument(prepared.source, prepared.width, prepared.height, options.title);
    bytes = await requestNativePdfHtml(output.html, options.signal);
    options.onProgress?.(1, 1);
  }
  options.signal?.throwIfAborted();
  const blob = new Blob([new Uint8Array(bytes)], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = customExportFilename(options.filename, "pdf")
    ?? (options.title || "Board").replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_") + ".pdf";
  document.body.append(anchor); anchor.click(); anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
