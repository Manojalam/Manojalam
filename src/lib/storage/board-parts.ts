// Geometry lives separately from the large text/template body in cloud storage.
export const layoutKeys = ["position", "style", "zIndex", "parentId", "extent", "expandParent"] as const;
export const dataLayoutKeys = ["userSize", "autoSizeMode", "intrinsicContentSize", "layoutSizeOverride", "tableMinHeight"] as const;
type JsonObject = Record<string, unknown>;
export interface BoardPart { id: string; body: JsonObject; layout: JsonObject }
export interface BoardPartChange { id: string; body?: JsonObject; layout?: JsonObject }

function omittedJsonValue(value: unknown): boolean {
  return value === undefined || typeof value === "function" || typeof value === "symbol";
}

/** Compare persisted JSON without allocating copies of every text/image string. */
function sameJsonValue(first: unknown, second: unknown): boolean {
  const a = typeof first === "number" && !Number.isFinite(first) ? null : first;
  const b = typeof second === "number" && !Number.isFinite(second) ? null : second;
  if (a === b) return true;
  if (omittedJsonValue(a) || omittedJsonValue(b)) return omittedJsonValue(a) && omittedJsonValue(b);
  const plain = (value: object) => (Array.isArray(value)
    || Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)
    && !("toJSON" in value);
  // JSON-compatible canvas data uses plain objects/arrays. Preserve historical
  // serialization behavior for imported values such as Date/toJSON objects.
  if ((a && typeof a === "object" && !plain(a)) || (b && typeof b === "object" && !plain(b))) {
    return JSON.stringify(a) === JSON.stringify(b);
  }
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let index = 0; index < a.length; index++) {
      if (!sameJsonValue(
        omittedJsonValue(a[index]) ? null : a[index],
        omittedJsonValue(b[index]) ? null : b[index]
      )) return false;
    }
    return true;
  }
  const left = a as JsonObject;
  const right = b as JsonObject;
  const keys = Object.keys(left).filter(key => !omittedJsonValue(left[key]));
  const otherKeys = Object.keys(right).filter(key => !omittedJsonValue(right[key]));
  return keys.length === otherKeys.length && keys.every(key =>
    Object.hasOwn(right, key) && sameJsonValue(left[key], right[key])
  );
}

export function splitBoardNode(node: JsonObject): BoardPart {
  const body = { ...node, data: { ...(node.data as JsonObject) } };
  const layout: JsonObject = {};
  for (const key of layoutKeys) {
    if (Object.hasOwn(body, key)) layout[key] = body[key as keyof typeof body];
    delete (body as JsonObject)[key];
  }
  const data: JsonObject = {};
  for (const key of dataLayoutKeys) {
    if (Object.hasOwn(body.data, key)) data[key] = body.data[key];
    delete body.data[key];
  }
  layout.data = data;
  return { id: String(node.id), body, layout };
}

export function joinBoardPart(part: BoardPart): JsonObject {
  return { ...part.body, ...part.layout, data: { ...(part.body.data as JsonObject), ...(part.layout.data as JsonObject) } };
}

export function changedBoardParts(previous: JsonObject[], next: JsonObject[]): BoardPartChange[] {
  const old = new Map(previous.map(node => [String(node.id), splitBoardNode(node)]));
  return next.flatMap(node => {
    const part = splitBoardNode(node);
    const before = old.get(part.id);
    const bodyChanged = !before || !sameJsonValue(before.body, part.body);
    const layoutChanged = !before || !sameJsonValue(before.layout, part.layout);
    return bodyChanged || layoutChanged ? [{ id: part.id, ...(bodyChanged && { body: part.body }), ...(layoutChanged && { layout: part.layout }) }] : [];
  });
}
