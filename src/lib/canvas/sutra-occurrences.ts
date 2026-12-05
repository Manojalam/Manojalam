import type { Node as ProseMirrorNode } from "@tiptap/pm/model";

export interface SutraOccurrence {
  from: number; to: number; text: string; number: string;
  meaning?: { to: number; text: string; position: "below" | "beside"; scale?: number };
}
const digits = (text: string) => text.replace(/[०-९]/g, char => String(char.charCodeAt(0) - 0x966));

/** Locate individual occurrences, including repeated links and numbered plain text. */
export function sutraOccurrences(doc: ProseMirrorNode): SutraOccurrence[] {
  const result: SutraOccurrence[] = [];
  doc.descendants((block, blockPos) => {
    if (!block.isTextblock) return;
    const parts: { node: ProseMirrorNode; from: number; to: number }[] = [];
    block.forEach((node, offset) => parts.push({ node, from: blockPos + 1 + offset, to: blockPos + 1 + offset + node.nodeSize }));
    const entries: SutraOccurrence[] = [];
    for (const part of parts) {
      const href = part.node.marks.find(mark => mark.type.name === "link")?.attrs.href;
      const match = typeof href === "string" && href.match(/^https?:\/\/ashtadhyayi\.com\/sutraani\/(\d)\/(\d)\/(\d+)(?:\/|$)/);
      if (!match || !part.node.isText) continue;
      const number = match.slice(1).join(".");
      const previous = entries.at(-1);
      if (previous?.to === part.from && previous.number === number) { previous.to = part.to; previous.text += part.node.text; }
      else entries.push({ from: part.from, to: part.to, text: part.node.text!, number });
    }
    let line = "", lineStart = blockPos + 1;
    const finishLine = () => {
      for (const match of line.matchAll(/(?<![0-9०-९])[1-8१-८]\.[1-4१-४]\.[0-9०-९]{1,3}(?![0-9०-९])/g)) {
        const numberFrom = lineStart + match.index!;
        const to = numberFrom + match[0].length;
        if (entries.some(entry => numberFrom >= entry.from && numberFrom < entry.to)) continue;
        // Never mistake a reference inside an already marked meaning for a sūtra.
        if (parts.some(part => numberFrom >= part.from && numberFrom < part.to && part.node.marks.some(mark => mark.attrs.sutraMeaning))) continue;
        entries.push({ from: lineStart, to, number: digits(match[0]), text: doc.textBetween(lineStart, to) });
      }
      line = "";
    };
    for (const part of parts) {
      if (part.node.isText) line += part.node.text;
      else { finishLine(); lineStart = part.to; }
    }
    finishLine();
    for (const entry of entries) {
      const index = parts.findIndex(part => part.from === entry.to);
      if (index < 0) continue;
      const separator = parts[index];
      const position = separator.node.type.name === "hardBreak" ? "below" : separator.node.text === " — " ? "beside" : null;
      if (!position) continue;
      let text = "", end = separator.to, scale: number | undefined;
      for (let i = index + 1; i < parts.length; i++) {
        const part = parts[i];
        const style = part.node.marks.find(mark => mark.type.name === "textStyle")?.attrs;
        const legacy = style?.fontSize && parts[i + 1]?.node.type.name === "hardBreak";
        if (!part.node.isText || part.node.marks.some(mark => mark.type.name === "link") || (!style?.sutraMeaning && !legacy)) break;
        text += part.node.text; end = part.to;
        if (typeof style?.sutraMeaningScale === "number") scale = style.sutraMeaningScale;
        if (parts[i + 1]?.node.type.name === "hardBreak") { end = parts[i + 1].to; break; }
      }
      if (text) entry.meaning = { to: end, text, position, scale };
    }
    result.push(...entries);
    return false;
  });
  return result.sort((a, b) => a.from - b.from);
}
