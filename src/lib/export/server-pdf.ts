import chromium from "@sparticuz/chromium";
import puppeteer from "puppeteer-core";
import { addPdfSourceTextPages } from "./pdf-source-text";

export class PdfFontError extends Error {}

/** No remote resources or user scripts are allowed in the rendering browser. */
export async function renderBoardPdf(html: string, signal?: AbortSignal) {
  const localPath = process.env.PDF_CHROMIUM_EXECUTABLE_PATH;
  const browser = await puppeteer.launch({
    executablePath: localPath || await chromium.executablePath(),
    args: localPath ? (/msedge(?:\.exe)?$/i.test(localPath)
      ? ["--edge-skip-compat-layer-relaunch", "--disable-features=msEdgeUpdateLaunchServicesPreferredVersion,AutoDeElevate"] : []) : chromium.args,
    headless: localPath ? true : "shell", timeout: 30_000,
  });
  const stop = () => { void browser.close(); };
  const timeout = setTimeout(stop, 60_000);
  signal?.addEventListener("abort", stop, { once: true });
  try {
    signal?.throwIfAborted();
    const page = await browser.newPage();
    await page.setJavaScriptEnabled(false);
    await page.setRequestInterception(true);
    let blockedResource = false;
    page.on("request", request => {
      if (request.url() === "https://board-pdf.invalid/" && request.isNavigationRequest() && request.frame() === page.mainFrame()) {
        void request.respond({ status: 200, contentType: "text/html; charset=utf-8", body: html, headers: {
          "content-security-policy": "default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'",
        } });
      } else if (/^(data:|about:blank$)/.test(request.url())) void request.continue();
      else { blockedResource = true; void request.abort(); }
    });
    await page.goto("https://board-pdf.invalid/", { waitUntil: "load", timeout: 30_000 });
    await page.emulateMediaType("print");
    const sourcePages = await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all(Array.from(document.images, image => image.decode()));
      if (Array.from(document.fonts).some(font => font.status === "error")) throw new Error("A PDF font failed to load.");
      const images = new Set<string>();
      document.querySelectorAll("*").forEach(element => {
        for (const match of getComputedStyle(element).backgroundImage.matchAll(/url\(["']?(.+?)["']?\)/g)) images.add(match[1]);
        if (element.localName === "image") {
          const href = element.getAttribute("href") ?? element.getAttribute("xlink:href");
          if (href && !href.startsWith("#")) images.add(href);
        }
      });
      await Promise.all(Array.from(images, async src => { const image = new Image(); image.src = src; await image.decode(); }));
      const sheets = Array.from(document.querySelectorAll<HTMLElement>("[data-board-print-page]"));
      if (sheets.some((sheet, index) => sheet.dataset.boardPrintPage !== String(index))) throw new Error("Invalid PDF page order.");
      const roots = sheets.length ? sheets : [document.body];
      let wordCount = 0;
      const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
      const fontTargets = new Set<Element>();
      const pages = roots.map((root, pageIndex) => {
        type Rect = { left: number; top: number; right: number; bottom: number };
        const pageBox = root.getBoundingClientRect();
        if (!pageBox.width || !pageBox.height) throw new Error("A PDF page has no visible bounds.");
        const words: { text: string; x: number; y: number; width: number; height: number }[] = [];
        const styleCache = new Map<Element, CSSStyleDeclaration>();
        const clipCache = new Map<Element, Rect | null>();
        const styleFor = (element: Element) => {
          let style = styleCache.get(element);
          if (!style) { style = getComputedStyle(element); styleCache.set(element, style); }
          return style;
        };
        const intersect = (a: Rect, b: Rect): Rect | null => {
          const result = { left: Math.max(a.left, b.left), top: Math.max(a.top, b.top), right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom) };
          return result.right > result.left && result.bottom > result.top ? result : null;
        };
        const clipFor = (element: Element): Rect | null => {
          if (clipCache.has(element)) return clipCache.get(element)!;
          const style = styleFor(element);
          let clip: Rect | null = element === root ? pageBox : element.parentElement ? clipFor(element.parentElement) : pageBox;
          if (style.display === "none" || Number(style.opacity) === 0 || style.contentVisibility === "hidden") clip = null;
          if (clip && element !== root) {
            const clipX = /^(hidden|clip|scroll|auto)$/.test(style.overflowX);
            const clipY = /^(hidden|clip|scroll|auto)$/.test(style.overflowY);
            if (clipX || clipY) {
              const box = element.getBoundingClientRect();
              const html = element as HTMLElement;
              const sx = html.offsetWidth ? box.width / html.offsetWidth : 1;
              const sy = html.offsetHeight ? box.height / html.offsetHeight : 1;
              clip = intersect(clip, {
                left: clipX ? box.left + (parseFloat(style.borderLeftWidth) || 0) * sx : clip.left,
                right: clipX ? box.right - (parseFloat(style.borderRightWidth) || 0) * sx : clip.right,
                top: clipY ? box.top + (parseFloat(style.borderTopWidth) || 0) * sy : clip.top,
                bottom: clipY ? box.bottom - (parseFloat(style.borderBottomWidth) || 0) * sy : clip.bottom,
              });
            }
          }
          clipCache.set(element, clip);
          return clip;
        };
        const push = (text: string, rect: Rect, parent: Element) => {
          if (!text.trim()) return;
          fontTargets.add(parent);
          words.push({ text: text.replace(/\s+/gu, " "), x: (rect.left - pageBox.left) * .75, y: (rect.top - pageBox.top) * .75, width: (rect.right - rect.left) * .75, height: (rect.bottom - rect.top) * .75 });
          if (++wordCount > 100_000) throw new Error("The board contains too much text for one PDF export.");
        };
        const range = document.createRange();
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) {
          const node = walker.currentNode;
          const parent = node.parentElement;
          if (!parent || parent.closest("style,script,noscript,title,desc,defs,metadata,[data-export-ignore],[data-export-ui]")) continue;
          const style = styleFor(parent);
          if (style.visibility !== "visible") continue;
          const clip = clipFor(parent);
          if (!clip) continue;
          for (const match of (node.textContent ?? "").matchAll(/\S+\s*/gu)) {
            const start = match.index!;
            const text = match[0];
            range.setStart(node, start); range.setEnd(node, start + text.trimEnd().length);
            const boxes = Array.from(range.getClientRects()).filter(rect => rect.width > 0 && rect.height > 0);
            if (!boxes.length) continue;
            if (boxes.length === 1) {
              const box = boxes[0];
              if (box.left >= clip.left && box.right <= clip.right && box.top >= clip.top && box.bottom <= clip.bottom) { push(text, box, parent); continue; }
            }
            // Wrapped Sanskrit conjuncts keep their graphemes together. Hidden
            // overflow contributes neither copied text nor font-check targets.
            let fragment: { text: string; rect: Rect; line: number } | null = null;
            const flush = () => { if (fragment) push(fragment.text, fragment.rect, parent); fragment = null; };
            for (const part of segmenter.segment(text)) {
              range.setStart(node, start + part.index); range.setEnd(node, start + part.index + part.segment.length);
              const rectangles = Array.from(range.getClientRects()).filter(rect => rect.width > 0 && rect.height > 0);
              const raw = rectangles.reduce<Rect | null>((total, rect) => total ? { left: Math.min(total.left, rect.left), top: Math.min(total.top, rect.top), right: Math.max(total.right, rect.right), bottom: Math.max(total.bottom, rect.bottom) } : rect, null);
              const visible = raw && intersect(raw, clip);
              if (!visible) { if (/^\s+$/u.test(part.segment) && fragment) fragment.text += part.segment; else flush(); continue; }
              let line = 0, distance = Infinity;
              boxes.forEach((box, index) => { const current = Math.abs(box.top + box.bottom - visible.top - visible.bottom); if (current < distance) { distance = current; line = index; } });
              if (fragment && fragment.line === line) {
                fragment.text += part.segment;
                fragment.rect = { left: Math.min(fragment.rect.left, visible.left), top: Math.min(fragment.rect.top, visible.top), right: Math.max(fragment.rect.right, visible.right), bottom: Math.max(fragment.rect.bottom, visible.bottom) };
              } else { flush(); fragment = { text: part.segment, rect: visible, line }; }
            }
            flush();
          }
        }
        return { pageIndex, words };
      });
      // Finish all layout reads before marking each text parent for inspection.
      for (const element of fontTargets) element.setAttribute("data-pdf-font-check", "");
      return pages;
    });
    if (blockedResource) throw new Error("The PDF contains a resource that was not embedded.");
    // Inspect the fonts actually used for glyphs, not merely declared CSS.
    // A loaded Latin font can still fall back to a different system Indic font.
    const session = await page.createCDPSession();
    await session.send("DOM.enable");
    await session.send("CSS.enable");
    const { root } = await session.send("DOM.getDocument");
    const { nodeIds } = await session.send("DOM.querySelectorAll", { nodeId: root.nodeId, selector: "[data-pdf-font-check]" });
    for (let offset = 0; offset < nodeIds.length; offset += 32) {
      const results = await Promise.all(nodeIds.slice(offset, offset + 32).map(nodeId => session.send("CSS.getPlatformFontsForNode", { nodeId })));
      if (results.some(result => result.fonts.some(font => font.glyphCount > 0 && !font.isCustomFont))) {
        throw new PdfFontError("Some text requires a font or glyph that was not embedded. PDF export stopped to avoid changing its appearance. Use image PDF to preserve the board exactly.");
      }
    }
    await session.detach();
    const bytes = await page.pdf({ preferCSSPageSize: true, printBackground: true, displayHeaderFooter: false, tagged: false, timeout: 30_000 });
    return await addPdfSourceTextPages(bytes, sourcePages, { neutralizeExistingText: true, expectedPageCount: sourcePages.length });
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", stop);
    await browser.close();
  }
}
