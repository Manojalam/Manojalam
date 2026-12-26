import type { BoardCardTemplate, CardFieldValues, CardSection, CardTemplateField } from "../types";
import { expandedSectionRows, extraRowIndex, fieldEntries, repeatCardSectionRow, rowInstanceId, syncCardSectionLinks } from "./card-templates";
import { decodeValueKey, insertOccurrence, occurrenceIds, removeOccurrence, valueKey, type OccurrenceTarget } from "./field-occurrences";

export function inlineRows(template: BoardCardTemplate, sections: CardSection[]) {
  const destinations = new Set(template.fieldLinks?.filter(link => link.mode === "live").map(link => link.to));
  let number = 0;
  return sections.flatMap(section => expandedSectionRows(template, section).map(entry => {
    const entries = fieldEntries(entry.row, entry.values);
    const fields = entries.map(entry => entry.field);
    return {
      ...entry, fields, entries, sectionId: section.id, number: ++number,
      key: JSON.stringify([section.id, entry.row.id, entry.repeatId]),
      inputs: fields.filter(field => field.kind !== "constant" && !destinations.has(decodeValueKey(field.id).fieldId)),
    };
  }));
}

export type InlineRow = ReturnType<typeof inlineRows>[number];
export type RowFocus = { key: string; fieldId?: string; sectionId?: string; extraIndex?: number };

type HistoryPosition = { history: readonly unknown[]; historyIndex: number };

/** The board owns undo data. Keep only focus destinations and verify that
 * the current history branch still belongs to this editor's row repeats. */
export class InlineRepeatHistory {
  private position?: HistoryPosition & { restored: boolean };
  private steps: { source: RowFocus; copy: RowFocus }[] = [];
  private cursor = 0;

  clear() {
    this.position = undefined;
    this.steps.length = 0;
    this.cursor = 0;
  }

  private matches(state: HistoryPosition) {
    return this.position?.history === state.history && this.position.historyIndex === state.historyIndex;
  }

  record(before: HistoryPosition, after: HistoryPosition, source: RowFocus, copy: RowFocus) {
    if (!this.matches(before)) this.clear();
    // A rejected write must never give us permission to undo a previous edit.
    if (before.history === after.history || after.historyIndex < 0) return this.clear();
    this.steps.length = this.cursor;
    this.steps.push({ source, copy });
    if (this.steps.length > after.history.length) this.steps.shift();
    this.cursor = this.steps.length;
    this.position = { history: after.history, historyIndex: after.historyIndex, restored: false };
  }

  restore(command: "undo" | "redo", rowKey: string, getState: () => HistoryPosition & {
    undo(): void; undoRestoredStep(position: HistoryPosition): void; redo(): void;
  }) {
    const before = getState();
    const undo = command === "undo";
    const step = this.steps[undo ? this.cursor - 1 : this.cursor];
    if (!step || !this.position || !this.matches(before) || rowKey !== (undo ? step.copy.key : step.source.key)) return;
    // A new edit pushes its pre-edit snapshot. After undo or redo the index
    // instead points at the displayed snapshot, even if layout has changed.
    const undoIndex = this.position.restored ? before.historyIndex - 1 : before.historyIndex;
    const targetIndex = undo ? undoIndex : before.historyIndex + 1;
    if (undo && this.position.restored) before.undoRestoredStep(this.position);
    else before[command]();
    const { history, historyIndex } = getState();
    if (historyIndex !== targetIndex || this.matches({ history, historyIndex })) return this.clear();
    this.position = { history, historyIndex, restored: true };
    this.cursor += undo ? -1 : 1;
    return undo ? step.source : step.copy;
  }
}

export function rowFocus(row: InlineRow, field?: CardTemplateField): RowFocus {
  return { key: row.key, fieldId: field?.id ?? row.inputs[0]?.id };
}

export function entryFocus(rows: InlineRow[], instance?: string): RowFocus {
  if (instance) {
    try {
      const [section, repeat, field] = JSON.parse(instance);
      if (typeof section === "string" && typeof field === "string") {
        const extraIndex = extraRowIndex(field);
        if (extraIndex !== undefined) return { key: "", sectionId: section, extraIndex };
        const local = rows.filter(row => row.sectionId === section);
        const row = local.find(item => item.repeatId === repeat && item.fields.some(f => f.id === field));
        if (row?.inputs.length) return rowFocus(row, row.inputs.find(f => f.id === field));
        // A section command or a click on a linked heading should skip
        // display-only rows without jumping into a different section.
        const first = local.find(item => item.inputs.length) ?? local[0];
        if (first) return rowFocus(first);
        if (!field) return { key: "", sectionId: section };
      }
    } catch { /* A legacy text run has no field identity. */ }
  }
  const first = rows.find(row => row.inputs.length) ?? rows[0];
  return first ? rowFocus(first) : { key: "" };
}

function verticalInput(current: InlineRow, target: InlineRow, source?: CardTemplateField) {
  if (!source) return;
  const exact = target.inputs.find(input => input.id === source.id);
  if (exact) return exact;

  // Independently added repeats have different keys. Follow their visible order
  // and use the last available occurrence if the next row has fewer copies.
  const byOrder = (matches: (field: CardTemplateField) => boolean) => {
    const candidates = target.inputs.filter(matches);
    if (candidates.length < 2) return candidates[0];
    const index = current.inputs.filter(matches).indexOf(source);
    return candidates[index] ?? candidates.at(-1);
  };
  const base = decodeValueKey(source.id).fieldId;
  const sameField = byOrder(input => decodeValueKey(input.id).fieldId === base);
  if (sameField) return sameField;

  // Separately defined template rows have their own field IDs.
  const label = (field: CardTemplateField) => field.label.trim().replace(/\s+/g, " ").normalize().toLowerCase();
  const name = label(source);
  if (name) return byOrder(input => input.kind === source.kind && label(input) === name);
}

export function moveField(rows: InlineRow[], current: InlineRow, fieldId: string,
  move: "next" | "back" | "up" | "down" | "nextDefined" | "previousMatch" | "nextMatch"): RowFocus | "repeat" | undefined {
  const index = rows.indexOf(current);
  const field = current.inputs.findIndex(input => input.id === fieldId);
  if (move === "next") {
    return current.inputs[field + 1] ? rowFocus(current, current.inputs[field + 1]) : "repeat";
  }
  if (move === "back" && field > 0) return rowFocus(current, current.inputs[field - 1]);
  const backward = move === "back" || move === "up" || move === "previousMatch";
  for (let i = index + (backward ? -1 : 1); rows[i]; i += backward ? -1 : 1) {
    const target = rows[i];
    if (!target.inputs.length) continue;
    if (move === "nextDefined") {
      if (target.repeatId || (target.sectionId === current.sectionId && target.row.id === current.row.id)) continue;
      return rowFocus(target);
    }
    if (move === "back") return rowFocus(target, target.inputs.at(-1));
    const match = verticalInput(current, target, current.inputs[field]);
    if (match || move === "up" || move === "down") return rowFocus(target, match);
  }
}

function changeValues(section: CardSection, row: InlineRow, change: (values: CardFieldValues) => CardFieldValues) {
  if (!row.repeatId) return { ...section, values: change(section.values) };
  return { ...section, rowRepeats: section.rowRepeats?.map(copy => copy.id === row.repeatId
    ? { ...copy, values: change(copy.values) } : copy) };
}

export function changeField(section: CardSection, row: InlineRow, id: string, value: CardFieldValues[string]) {
  return changeValues(section, row, values => {
    const ids = values[id]?.occurrenceIds;
    return { ...values, [id]: ids ? { ...value, occurrenceIds: ids } : value };
  });
}

export function occurrenceTarget(row: InlineRow, key: string, group: boolean): OccurrenceTarget | undefined {
  const { fieldId, groupId, occurrenceId } = decodeValueKey(key);
  const parent = row.row.fields.find(field => field.kind === "multipart" && field.parts?.some(part => part.id === fieldId));
  if (group) return parent && { field: parent, groupId: "", occurrenceId: groupId };
  const field = (parent?.parts ?? row.row.fields).find(field => field.id === fieldId);
  if (!field || field.kind === "constant" || field.kind === "sutra" || !row.inputs.some(input => input.id === key)) return;
  return { field, groupId, occurrenceId };
}

export function editOccurrence(section: CardSection, row: InlineRow, target: OccurrenceTarget, newId?: string, side: "before" | "after" = "after") {
  return changeValues(section, row, values => newId
    ? insertOccurrence(values, target, newId, side)
    : removeOccurrence(values, target));
}

/** Select the newly inserted answer or the closest remaining neighbour. */
export function occurrenceFocus(row: InlineRow, target: OccurrenceTarget, newId?: string) {
  const { field, groupId, occurrenceId } = target;
  const ids = occurrenceIds(row.values, field.id, groupId);
  const index = ids.indexOf(occurrenceId);
  const next = newId ?? (!occurrenceId ? "" : ids[index + 1] ?? ids[index - 1]);
  if (field.kind !== "multipart") return { key: row.key, fieldId: valueKey(field.id, groupId, next) };
  const first = field.parts?.find(part => row.inputs.some(input => decodeValueKey(input.id).fieldId === part.id));
  return { key: row.key, fieldId: first && valueKey(first.id, next) };
}

export function copyInlineRow(template: BoardCardTemplate, section: CardSection, row: InlineRow, id: string, copyValues = true, anchorId = row.repeatId) {
  return repeatCardSectionRow(template, section, row.row.id, anchorId, "after", id, copyValues, row.repeatId);
}

export function removeSectionRows(section: CardSection, rows: Pick<InlineRow, "row" | "repeatId">[]): CardSection {
  const hidden = rows.filter(row => !row.repeatId).map(row => row.row.id);
  const removed = new Set(rows.map(row => row.repeatId).filter(Boolean));
  return {
    ...section,
    ...(hidden.length ? { deletedRowIds: [...(section.deletedRowIds ?? []), ...hidden] } : {}),
    ...(removed.size ? { rowRepeats: section.rowRepeats?.filter(copy => !removed.has(copy.id)) } : {}),
    ...(removed.size && section.rowOrder ? { rowOrder: section.rowOrder.filter(id => !removed.has(id)) } : {}),
  };
}

export function removeInlineRow(section: CardSection, row: InlineRow): CardSection {
  return removeSectionRows(section, [row]);
}

/** Linked answers belong to their own section. Never move a partial selection
 * across a section boundary or leave one selected row behind at the edge. */
export function rowMoveOptions(rows: InlineRow[], keys: ReadonlySet<string>) {
  const selected = rows.filter(row => keys.has(row.key));
  const first = selected[0], last = selected.at(-1);
  if (!first || !last || first.sectionId !== last.sectionId || selected.length !== keys.size) {
    return { earlier: false, later: false };
  }
  return {
    sectionId: first.sectionId,
    earlier: rows[first.number - 2]?.sectionId === first.sectionId,
    later: rows[last.number]?.sectionId === first.sectionId,
  };
}

export function moveInlineRows(template: BoardCardTemplate, sections: CardSection[], keys: ReadonlySet<string>,
  direction: "earlier" | "later"): CardSection[] {
  const rows = inlineRows(template, sections);
  const options = rowMoveOptions(rows, keys);
  if (!options[direction]) return sections;
  const local = rows.filter(row => row.sectionId === options.sectionId);
  const order = local.map(rowInstanceId);
  if (new Set(order).size !== order.length) return sections;
  // Swap in the direction of travel, keeping each selected run together.
  const delta = direction === "earlier" ? -1 : 1;
  for (let i = delta < 0 ? 0 : local.length - 1; local[i]; i -= delta) {
    if (keys.has(local[i].key)) [order[i], order[i + delta]] = [order[i + delta], order[i]];
  }
  return sections.map(section => {
    if (section.id !== options.sectionId) return section;
    const natural = expandedSectionRows(template, { ...section, rowOrder: undefined });
    // A hand-edited baseline may itself have been captured in a custom order.
    // Keep its explicit target even when moving back to the design order.
    if (!section.editedText && natural.every((entry, index) => rowInstanceId(entry) === order[index])) {
      const next = { ...section };
      delete next.rowOrder;
      return next;
    }
    return { ...section, rowOrder: order };
  });
}

/** Resolve stable keys against the current draft, in display order, for one undoable write. */
export function changeInlineRows(template: BoardCardTemplate, sections: CardSection[], selected: ReadonlySet<string>,
  action: "duplicate" | "delete", newId: () => string): CardSection[] {
  if (!selected.size) return sections;
  const bySection = new Map<string, InlineRow[]>();
  for (const row of inlineRows(template, sections)) {
    if (!selected.has(row.key)) continue;
    const rows = bySection.get(row.sectionId);
    if (rows) rows.push(row);
    else bySection.set(row.sectionId, [row]);
  }
  if (!bySection.size) return sections;
  return sections.map(section => {
    const rows = bySection.get(section.id);
    if (!rows) return section;
    if (action === "delete") return syncCardSectionLinks(template, removeSectionRows(section, rows));

    // Repeats belong to a definition. Insert a block after its last selected
    // occurrence, even when the selection straddles the original row.
    const anchors = new Map(rows.map(row => [row.row.id, row.repeatId]));
    let next = section;
    for (const row of rows) {
      const id = newId();
      next = copyInlineRow(template, next, row, id, true, anchors.get(row.row.id));
      anchors.set(row.row.id, id);
    }
    return next;
  });
}
