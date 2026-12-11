import { TextSelection, type EditorState, type Transaction } from "@tiptap/pm/state";
import { closeHistory } from "@tiptap/pm/history";
import type { BoardCardTemplate, CardSection, CardTemplateField } from "../types";

export const TEMPLATE_FIELD_ASSIGN_EVENT = "vidya:assign-template-field";

export interface TemplateFieldAssignDetail {
  nodeId: string;
  editorId: string;
  templateId: string;
  sectionId: string;
  repeatId: string;
  fieldId: string;
  fieldName: string;
  mode: "selection" | "caret";
  /** Table cell coordinates, distinct from the template's row identity. */
  rowId?: string;
  columnId?: string;
  onResult: (error?: string) => void;
}

type FieldTarget = Pick<TemplateFieldAssignDetail, "templateId" | "sectionId" | "repeatId" | "fieldId" | "mode">;
type AssignmentResult = { transaction: Transaction; error?: never } | { error: string; transaction?: never };

const leafFields = (fields: CardTemplateField[]): CardTemplateField[] => fields.flatMap(field => field.kind === "multipart" ? field.parts ?? [] : [field]);
const identity = (value: unknown): string[] | undefined => {
  if (typeof value !== "string") return;
  try {
    const parsed: unknown = JSON.parse(value);
    if (Array.isArray(parsed) && parsed.length === 3 && parsed.every(item => typeof item === "string")) return parsed;
  } catch { /* Unrecognized pasted metadata is not an assignable field. */ }
};

/** Explicitly label an existing run, or direct subsequent typing to an empty field.
 * Only identity attributes change: authored text and every visual mark survive. */
export function assignTemplateField(
  state: EditorState,
  template: BoardCardTemplate | undefined,
  sections: CardSection[],
  target: FieldTarget,
): AssignmentResult {
  if (!template || template.id !== target.templateId) return { error: "This template changed. Select its field again." };
  const section = sections.find(item => item.id === target.sectionId);
  const row = template.rows.find(item => leafFields(item.fields).some(field => field.id === target.fieldId && field.kind !== "constant"));
  const field = row && leafFields(row.fields).find(item => item.id === target.fieldId);
  if (!section || !row || !field || section.deletedRowIds?.includes(target.repeatId || row.id)) return { error: "This field is no longer available in this section." };
  if (target.repeatId && !section.rowRepeats?.some(repeat => repeat.id === target.repeatId && repeat.rowId === row.id)) return { error: "This repeated row is no longer available." };
  const { selection } = state;
  if (!(selection instanceof TextSelection)) return { error: "Select text inside the object first." };
  if (target.mode === "selection" ? selection.empty : !selection.empty) return { error: target.mode === "selection" ? "Select the text to use for this field." : "Place the text cursor where you want to type." };
  if (!selection.$from.sameParent(selection.$to) || selection.$from.parent.type.name !== "paragraph") return { error: "Choose text within one template row." };
  const paragraph = selection.$from.parent;
  if (paragraph.attrs.templateRow && paragraph.attrs.templateRow !== JSON.stringify([section.id, row.id])) return { error: "Choose text in this field's template row." };
  const fieldIds = new Set(leafFields(row.fields).map(item => item.id));
  const contextMatches = (attrs: Record<string, unknown>) => {
    const parts = identity(attrs.fieldInstance);
    return !!parts && parts[0] === section.id && parts[1] === target.repeatId && fieldIds.has(parts[2])
      && (!attrs.fieldOwner || attrs.fieldOwner === `card:${template.id}`);
  };
  const start = selection.$from.start();
  const marked: { from: number; to: number; attrs: Record<string, unknown> }[] = [];
  paragraph.forEach((node, offset) => {
    const attrs = node.marks.find(mark => mark.type.name === "textStyle")?.attrs;
    if (attrs?.fieldInstance) marked.push({ from: start + offset, to: start + offset + node.nodeSize, attrs });
  });
  const intersecting = marked.filter(run => run.from < selection.to && run.to > selection.from);
  // For an unlabelled gap/caret use its immediate labelled neighbours. A
  // boundary between two inline repeats is intentionally not guessed.
  const context = intersecting.length ? intersecting : [
    marked.filter(run => run.to <= selection.from).at(-1),
    marked.find(run => run.from >= selection.to),
    marked.find(run => run.from < selection.from && run.to > selection.from),
  ].filter((run): run is typeof marked[number] => !!run);
  if (context.some(run => !contextMatches(run.attrs))) return { error: "Choose text in the same section and repeated row as this field." };
  if (!context.length && (!paragraph.attrs.templateRow || target.repeatId || section.rowRepeats?.some(repeat => repeat.rowId === row.id))) return { error: "The row is ambiguous. Place the cursor beside another field in this row." };
  const markType = state.schema.marks.textStyle;
  if (!markType) return { error: "This text editor does not support template fields." };
  const attrs = { fieldInstance: JSON.stringify([section.id, target.repeatId, field.id]), fieldLabel: field.id, fieldOwner: `card:${template.id}`, fieldName: field.label };
  const transaction = state.tr;
  if (target.mode === "caret") {
    const marks = state.storedMarks ?? selection.$from.marks();
    const previous = marks.find(mark => mark.type === markType);
    transaction.setStoredMarks(markType.create({ ...previous?.attrs, ...attrs }).addToSet(marks));
  } else {
    let hasText = false;
    state.doc.nodesBetween(selection.from, selection.to, (node, pos) => {
      if (!node.isText && node.type.name !== "hardBreak") return;
      if (node.isText) hasText = true;
      const previous = node.marks.find(mark => mark.type === markType);
      transaction.addMark(Math.max(pos, selection.from), Math.min(pos + node.nodeSize, selection.to), markType.create({ ...previous?.attrs, ...attrs }));
    });
    if (!hasText) return { error: "Select the text to use for this field." };
  }
  return { transaction: transaction.docChanged ? closeHistory(transaction) : transaction };
}
