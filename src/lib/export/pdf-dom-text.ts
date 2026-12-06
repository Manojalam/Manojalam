import type { PdfSourceWord } from "./pdf-source-text";

type TextRect = { left: number; top: number; right: number; bottom: number };

const NON_CONTENT = "style,script,noscript,title,desc,defs,metadata,iframe,object,embed,[data-export-ignore],[data-export-ui],.react-flow__controls,.react-flow__minimap,.react-flow__panel,.react-flow__handle,.react-flow__resize-control,.react-flow__node-toolbar,.react-flow__edge-toolbar,.react-flow__accessibility,.selection-toolbar";
const CLIPPED_OVERFLOW = new Set(["hidden", "clip", "scroll", "auto"]);

function intersect(a: TextRect, b: TextRect): TextRect | null {
  const box = { left: Math.max(a.left, b.left), top: Math.max(a.top, b.top), right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom) };
  return box.right > box.left && box.bottom > box.top ? box : null;
}

function union(a: TextRect, b: TextRect): TextRect {
  return { left: Math.min(a.left, b.left), top: Math.min(a.top, b.top), right: Math.max(a.right, b.right), bottom: Math.max(a.bottom, b.bottom) };
}

function transparent(color: string): boolean {
  return color === "transparent" || /^rgba\([^)]*,\s*0(?:\.0+)?\s*\)$/.test(color)
    || /\/\s*0(?:\.0+)?\s*\)$/.test(color);
}

function abortable<T>(work: PromiseLike<T>, signal?: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (action: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", stop);
      action();
    };
    const stop = () => finish(() => reject(new DOMException("Export cancelled", "AbortError")));
    const timer = setTimeout(() => finish(() => reject(new Error("PDF text fonts took too long to load."))), 30_000);
    signal?.addEventListener("abort", stop, { once: true });
    if (signal?.aborted) { stop(); return; }
    Promise.resolve(work).then(value => finish(() => resolve(value)), error => finish(() => reject(error)));
  });
}

/** Measure the final export artwork, not the live canvas or its current zoom. */
export async function collectSvgPdfSourceText(
  svg: SVGSVGElement,
  width: number,
  height: number,
  signal?: AbortSignal
): Promise<PdfSourceWord[]> {
  signal?.throwIfAborted();
  if (![width, height].every(value => Number.isFinite(value) && value > 0)) throw new Error("Invalid PDF text measurement size.");
  const sourceDocument = svg.ownerDocument;
  const hostDocument = sourceDocument.defaultView ? sourceDocument : document;
  const frame = hostDocument.createElement("iframe");
  frame.setAttribute("sandbox", "allow-same-origin");
  frame.setAttribute("aria-hidden", "true");
  frame.setAttribute("data-pdf-text-measurement", "");
  frame.tabIndex = -1;
  frame.style.cssText = `position:fixed;left:-100000px;top:0;width:${width}px;height:${height}px;border:0;pointer-events:none;`;
  try {
    hostDocument.body.append(frame);
    const doc = frame.contentDocument;
    const view = frame.contentWindow;
    if (!doc || !view) throw new Error("PDF text measurement could not be opened.");
    doc.open();
    doc.write('<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; font-src data: blob:; img-src data: blob:; script-src \'none\'; frame-src \'none\'"></head><body></body></html>');
    doc.close();
    doc.documentElement.style.cssText = `margin:0;padding:0;width:${width}px;height:${height}px;overflow:hidden;`;
    doc.body.style.cssText = `margin:0;padding:0;width:${width}px;height:${height}px;overflow:hidden;`;
    const copy = doc.importNode(svg, true);
    copy.setAttribute("width", String(width));
    copy.setAttribute("height", String(height));
    copy.style.width = `${width}px`;
    copy.style.height = `${height}px`;
    copy.style.display = "block";
    copy.querySelectorAll("script,iframe,object,embed,base,meta,link").forEach(element => element.remove());
    for (const element of [copy, ...copy.querySelectorAll("*")]) {
      for (const attribute of Array.from(element.attributes)) {
        if (/^on/i.test(attribute.name) || attribute.name === "autofocus" || attribute.name === "contenteditable") element.removeAttribute(attribute.name);
      }
    }
    doc.body.append(copy);
    // FontFaceSet.ready starts waiting after layout discovers the used faces.
    void copy.getBoundingClientRect();
    await abortable(doc.fonts.ready, signal);
    if (Array.from(doc.fonts).some(face => face.status === "error")) throw new Error("A font could not be loaded for searchable PDF text.");
    signal?.throwIfAborted();
    const image = copy.getBoundingClientRect();
    if (!image.width || !image.height) throw new Error("PDF text measurement has no visible bounds.");
    const scaleX = width / image.width;
    const scaleY = height / image.height;
    const words: PdfSourceWord[] = [];
    const styleCache = new Map<Element, CSSStyleDeclaration>();
    const clipCache = new Map<Element, TextRect | null>();
    const styleFor = (element: Element) => {
      let style = styleCache.get(element);
      if (!style) { style = view.getComputedStyle(element); styleCache.set(element, style); }
      return style;
    };
    const clippingFor = (element: Element): TextRect | null => {
      if (clipCache.has(element)) return clipCache.get(element)!;
      const style = styleFor(element);
      let clip: TextRect | null = element === copy ? image
        : element.parentElement ? clippingFor(element.parentElement) : image;
      if (!clip || style.display === "none" || Number(style.opacity) === 0 || style.contentVisibility === "hidden") clip = null;
      else if (element !== copy) {
        const clipX = CLIPPED_OVERFLOW.has(style.overflowX);
        const clipY = CLIPPED_OVERFLOW.has(style.overflowY);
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
    const push = (text: string, rect: TextRect) => {
      if (!text) return;
      words.push({ text: text.replace(/\s+/gu, " "), x: (rect.left - image.left) * scaleX, y: (rect.top - image.top) * scaleY,
        width: (rect.right - rect.left) * scaleX, height: (rect.bottom - rect.top) * scaleY });
      if (words.length > 100_000) throw new Error("The board contains too much text for one PDF export.");
    };
    const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
    const walker = doc.createTreeWalker(copy, 4 /* SHOW_TEXT */);
    const range = doc.createRange();
    let processed = 0;
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const parent = node.parentElement;
      if (!parent || parent.closest(NON_CONTENT)) continue;
      const style = styleFor(parent);
      // aria-hidden marks some visible repeated Matrix labels, so visibility
      // is decided from painted styles and geometry, never accessibility flags.
      if (style.visibility !== "visible") continue;
      const svgText = parent.namespaceURI === "http://www.w3.org/2000/svg";
      const invisibleFill = svgText ? style.fill === "none" || transparent(style.fill) || Number(style.fillOpacity) === 0
        : transparent(style.getPropertyValue("-webkit-text-fill-color") || style.color);
      const invisibleStroke = svgText ? style.stroke === "none" || transparent(style.stroke) || Number(style.strokeOpacity) === 0 : true;
      if (invisibleFill && invisibleStroke && style.textShadow === "none") continue;
      const clip = clippingFor(parent);
      if (!clip) continue;
      for (const token of (node.textContent ?? "").matchAll(/\S+\s*|\s+/gu)) {
        if (++processed % 256 === 0) await abortable(new Promise<void>(resolve => setTimeout(resolve, 0)), signal);
        signal?.throwIfAborted();
        const start = token.index!;
        const text = token[0];
        range.setStart(node, start);
        range.setEnd(node, start + text.length);
        const rects = Array.from(range.getClientRects()).filter(rect => rect.width > 0 && rect.height > 0);
        if (!rects.length) continue;
        const rect = rects[0];
        if (rects.length === 1 && rect.left >= clip.left && rect.right <= clip.right && rect.top >= clip.top && rect.bottom <= clip.bottom) {
          push(text, rect);
          continue;
        }
        // A long Sanskrit word can wrap inside a cell. Measure graphemes only
        // for wrapped/clipped words, keeping conjuncts intact and each line local.
        let fragment: { text: string; rect: TextRect; line: number } | null = null;
        const flush = () => { if (fragment) push(fragment.text, fragment.rect); fragment = null; };
        for (const part of segmenter.segment(text)) {
          range.setStart(node, start + part.index);
          range.setEnd(node, start + part.index + part.segment.length);
          const partRects = Array.from(range.getClientRects()).filter(box => box.width > 0 && box.height > 0);
          const raw = partRects.reduce<TextRect | null>((box, item) => box ? union(box, item) : item, null);
          if (!raw) { if (fragment && /^\s+$/u.test(part.segment)) fragment.text += part.segment; continue; }
          const visible = intersect(raw, clip);
          if (!visible) { flush(); continue; }
          let line = 0;
          let distance = Infinity;
          rects.forEach((box, index) => {
            const candidate = Math.abs((box.top + box.bottom) - (raw.top + raw.bottom));
            if (candidate < distance) { line = index; distance = candidate; }
          });
          if (fragment && fragment.line === line) {
            fragment.text += part.segment;
            fragment.rect = union(fragment.rect, visible);
          } else { flush(); fragment = { text: part.segment, rect: visible, line }; }
        }
        flush();
      }
    }
    return words;
  } finally {
    frame.remove();
  }
}
