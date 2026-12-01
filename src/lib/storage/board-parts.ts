// Geometry lives separately from the large text/template body in cloud storage.
export const layoutKeys = ["position", "style", "zIndex", "parentId", "extent", "expandParent"] as const;
export const dataLayoutKeys = ["userSize", "autoSizeMode", "intrinsicContentSize", "layoutSizeOverride", "tableMinHeight"] as const;
type JsonObject = Record<string, unknown>;
export interface BoardPart { id: string; body: JsonObject; layout: JsonObject }
export interface BoardPartChange { id: string; body?: JsonObject; layout?: JsonObject }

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
    const bodyChanged = !before || JSON.stringify(before.body) !== JSON.stringify(part.body);
    const layoutChanged = !before || JSON.stringify(before.layout) !== JSON.stringify(part.layout);
    return bodyChanged || layoutChanged ? [{ id: part.id, ...(bodyChanged && { body: part.body }), ...(layoutChanged && { layout: part.layout }) }] : [];
  });
}
