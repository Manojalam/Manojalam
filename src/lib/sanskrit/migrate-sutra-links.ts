/** Upgrade number-first sūtra links and their plain-text mirrors on board load. */
export function migrateSutraLinks<T>(content: T): { content: T; changed: boolean } {
  if (typeof DOMParser === "undefined") return { content, changed: false };
  const labels = new Map<string, string>();
  const cache = new Map<string, string>();
  const legacyLabel = (text: string, href: string) => {
    let url: URL;
    try { url = new URL(href); } catch { return null; }
    if (!/^https?:$/.test(url.protocol) || url.hostname !== "ashtadhyayi.com") return null;
    const path = url.pathname.match(/^\/sutraani\/(\d+)\/(\d+)\/(\d+)\/?$/);
    const prefix = text.match(/^([0-9०-९]+\.[0-9०-९]+\.[0-9०-९]+)(\s+)(\S[\s\S]*)$/);
    if (!path || !prefix || prefix[1].replace(/[०-९]/g, d => String(d.charCodeAt(0) - 0x966)) !== path.slice(1).join(".")) return null;
    return { prefix: prefix[1] + prefix[2], label: prefix[3] + " " + prefix[1] };
  };
  const migrateHtml = (html: string) => {
    if (cache.has(html)) return cache.get(html)!;
    if (!/<a\b/i.test(html) || !html.includes("ashtadhyayi.com")) return html;
    const doc = new DOMParser().parseFromString(html, "text/html");
    let changed = false;
    for (const anchor of doc.querySelectorAll("a[href]")) {
      const original = anchor.textContent ?? "";
      const match = legacyLabel(original, anchor.getAttribute("href")!);
      if (!match) continue;
      // Move the prefix fragment so inline marks and link attributes survive.
      const walker = doc.createTreeWalker(anchor, NodeFilter.SHOW_TEXT);
      let remaining = match.prefix.length;
      let end: Node | null;
      while ((end = walker.nextNode())) {
        if (remaining <= (end.textContent?.length ?? 0)) break;
        remaining -= end.textContent?.length ?? 0;
      }
      if (!end) continue;
      const range = doc.createRange(); range.setStart(anchor, 0); range.setEnd(end, remaining);
      const fragment = range.extractContents();
      const trailing = doc.createTreeWalker(fragment, NodeFilter.SHOW_TEXT);
      const texts: Node[] = []; let item: Node | null;
      while ((item = trailing.nextNode())) texts.push(item);
      for (let i = texts.length - 1; i >= 0; i--) {
        texts[i].textContent = (texts[i].textContent ?? "").replace(/\s+$/, "");
        if (texts[i].textContent) break;
      }
      anchor.append(doc.createTextNode(" "), fragment);
      labels.set(original, match.label); changed = true;
    }
    const result = changed ? doc.body.innerHTML : html;
    cache.set(html, result); return result;
  };
  const collect = (value: unknown): void => {
    if (typeof value === "string") { migrateHtml(value); return; }
    if (!value || typeof value !== "object") return;
    const record = value as Record<string, unknown>;
    if (typeof record.text === "string" && typeof record.href === "string") {
      const match = legacyLabel(record.text, record.href);
      if (match) {
        labels.set(record.text, match.label);
        if (typeof record.richText === "string" && !/<a\b/i.test(record.richText)) {
          const doc = new DOMParser().parseFromString(record.richText, "text/html");
          if (doc.body.textContent === record.text) {
            const anchor = doc.createElement("a"); anchor.setAttribute("href", record.href);
            anchor.append(...Array.from(doc.body.childNodes));
            const updated = new DOMParser().parseFromString(migrateHtml(anchor.outerHTML), "text/html");
            cache.set(record.richText, updated.querySelector("a")!.innerHTML);
          }
        }
      }
    }
    Object.values(record).forEach(collect);
  };
  collect(content);
  const oldLabels = [...labels.keys()].sort((a, b) => b.length - a.length);
  const pattern = oldLabels.length ? new RegExp(oldLabels.map(label => label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "g") : null;
  const visit = (value: unknown, key = ""): unknown => {
    if (typeof value === "string") {
      const html = migrateHtml(value);
      if (html !== value || /<[^>]+>/.test(value)) return html;
      return pattern && ["text", "cells"].includes(key) ? value.replace(pattern, label => labels.get(label)!) : value;
    }
    if (!value || typeof value !== "object") return value;
    if (Array.isArray(value)) { const next = value.map(item => visit(item, key)); return next.some((item, i) => item !== value[i]) ? next : value; }
    const record = value as Record<string, unknown>;
    const entries = Object.entries(record);
    const next = entries.map(([k, v]) => [k, k === "text" && typeof v === "string" && typeof record.href === "string" && !legacyLabel(v, record.href) ? v : visit(v, k)] as const);
    return next.some(([, v], i) => v !== entries[i][1]) ? Object.fromEntries(next) : value;
  };
  const next = visit(content) as T;
  return { content: next, changed: next !== content };
}
