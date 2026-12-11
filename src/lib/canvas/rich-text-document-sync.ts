import type { Node as ProseMirrorNode } from "@tiptap/pm/model";

// Only normalize forms whose equivalence is independent of the surrounding DOM.
// In particular, an inherited color or a generic font is not an explicit value.
function rgbColor(value: string): string | null {
  const hex = value.trim().match(/^#([\da-f]{3}|[\da-f]{6})$/i);
  if (hex) {
    const digits = hex[1].length === 3 ? [...hex[1]].map(digit => digit + digit).join("") : hex[1];
    return [0, 2, 4].map(start => Number.parseInt(digits.slice(start, start + 2), 16)).join(",");
  }
  const rgb = value.trim().match(/^rgba?\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)(?:\s*,\s*(\d*(?:\.\d+)?))?\s*\)$/i);
  if (!rgb || (value.trim().toLowerCase().startsWith("rgba(") ? rgb[4] === undefined : rgb[4] !== undefined)) return null;
  const channels = rgb.slice(1, 4).map(Number);
  if (!channels.every(channel => channel >= 0 && channel <= 255) || (rgb[4] !== undefined && Number(rgb[4]) !== 1)) return null;
  return channels.join(",");
}

const FONT_KEYWORDS = new Set([
  "serif", "sans-serif", "monospace", "cursive", "fantasy", "system-ui", "ui-serif",
  "ui-sans-serif", "ui-monospace", "ui-rounded", "emoji", "math", "fangsong",
  "inherit", "initial", "unset", "revert", "revert-layer", "default",
]);

function fontFamilies(value: string): string | null {
  // Escaped names and quoted commas are intentionally left for exact comparison.
  if (/[\\\r\n]/.test(value)) return null;
  const families: string[] = [];
  for (const part of value.split(",")) {
    const family = part.trim();
    const quoted = family.match(/^(["'])([^"']+)\1$/);
    if (quoted) {
      families.push(`name:${quoted[2]}`);
    } else if (/^[_a-z\u0080-\uffff][-_a-z\d\u0080-\uffff]*(?:[ \t]+[_a-z\u0080-\uffff][-_a-z\d\u0080-\uffff]*)*$/i.test(family)) {
      families.push(FONT_KEYWORDS.has(family.toLowerCase())
        ? `keyword:${family.toLowerCase()}` : `name:${family.replace(/[ \t]+/g, " ")}`);
    } else return null;
  }
  return JSON.stringify(families);
}

function sameJsonValue(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (!left || !right || typeof left !== "object" || typeof right !== "object") return false;
  if (Array.isArray(left) || Array.isArray(right)) {
    return Array.isArray(left) && Array.isArray(right) && left.length === right.length
      && left.every((value, index) => sameJsonValue(value, right[index]));
  }
  const leftKeys = Object.keys(left);
  const rightKeys = Object.keys(right);
  return leftKeys.length === rightKeys.length && leftKeys.every(key => Object.prototype.hasOwnProperty.call(right, key)
    && sameJsonValue((left as Record<string, unknown>)[key], (right as Record<string, unknown>)[key]));
}

function sameAttributes(left: Record<string, unknown>, right: Record<string, unknown>, textStyle = false, templateParagraph = false): boolean {
  const keys = Object.keys(left);
  if (keys.length !== Object.keys(right).length) return false;
  return keys.every(key => {
    if (!Object.prototype.hasOwnProperty.call(right, key)) return false;
    const before = left[key];
    const after = right[key];
    if (sameJsonValue(before, after)) return true;
    // Template rows explicitly own zero indent; ordinary paragraphs may inherit.
    if (templateParagraph && key === "firstLineIndent"
      && ((before === null && after === 0) || (before === 0 && after === null))) return true;
    if (textStyle && typeof before === "string" && typeof after === "string") {
      const normalize = key === "color" ? rgbColor : key === "fontFamily" ? fontFamilies : undefined;
      if (normalize) {
        const normalized = normalize(before);
        return normalized !== null && normalized === normalize(after);
      }
    }
    return false;
  });
}

/** Ignore harmless HTML serialization echoes without resetting selection/stored marks. */
export function sameRichTextDocument(left: ProseMirrorNode, right: ProseMirrorNode): boolean {
  if (left === right) return true;
  if (left.type !== right.type || left.text !== right.text || left.childCount !== right.childCount
    || left.marks.length !== right.marks.length) return false;
  const templateParagraph = left.type.name === "paragraph" && typeof left.attrs.templateRow === "string"
    && left.attrs.templateRow.length > 0 && left.attrs.templateRow === right.attrs.templateRow;
  if (!sameAttributes(left.attrs, right.attrs, false, templateParagraph)) return false;
  for (let index = 0; index < left.marks.length; index++) {
    const before = left.marks[index];
    const after = right.marks[index];
    if (before.type !== after.type || !sameAttributes(before.attrs, after.attrs, before.type.name === "textStyle")) return false;
  }
  for (let index = 0; index < left.childCount; index++) {
    if (!sameRichTextDocument(left.child(index), right.child(index))) return false;
  }
  return true;
}
