import assert from "node:assert/strict";
import test from "node:test";
import { newHomeworkTemplate } from "./card-templates";
import { createTable, mergeTableCells, normalizeTable, TABLE_HEADER, TABLE_LABEL } from "./table";
import { copyTableCell, pasteTableCell, type CopiedTableCell } from "./table-cell-clipboard";

function example(): CopiedTableCell {
  return {
    text: "पठति",
    richText: '<p><a href="https://example.org"><strong>पठति</strong></a></p>',
    template: {
      independent: true, template: newHomeworkTemplate("prakriya"),
      sections: [{ id: "first", values: { question: { text: "पठ्", richText: "<strong>पठ्</strong>" } },
        extraRows: ["An extra row"], rowRepeats: [{ id: "copy", rowId: "answer_row", values: { answer: { text: "ति" } } }] }],
    },
    align: "right", verticalAlign: "middle", header: true,
  };
}

test("copy snapshots a filled template, notes, links and cell styles, with independent pastes", () => {
  const original = createTable(2, 2);
  const a = { rowId: original.rows[0].id, columnId: original.columns[0].id };
  const b = { rowId: original.rows[1].id, columnId: original.columns[1].id };
  const source = pasteTableCell(original, a, example());
  const snapshot = copyTableCell(source, a)!;
  assert.deepEqual(snapshot, example());
  const next = pasteTableCell(source, b, snapshot);
  const another = pasteTableCell(source, b, snapshot);
  assert.equal(next.rows[0], source.rows[0]);
  assert.equal(next.columns, source.columns);
  assert.equal(source.rows[1].cells[1], "");
  assert.deepEqual(copyTableCell(next, b), snapshot);
  next.rows[1].templates![b.columnId].sections[0].values.question.text = "edited";
  source.rows[0].templates![a.columnId].template.name = "changed";
  assert.deepEqual(snapshot, example());
  assert.deepEqual(copyTableCell(another, b), snapshot);
  const saved = copyTableCell(normalizeTable(another), b)!;
  assert.equal(saved.richText, snapshot.richText);
  assert.equal(saved.template?.sections[0].values.question.text, "पठ्");
  assert.equal(saved.template?.sections[0].rowRepeats?.[0].values.answer.text, "ति");
  assert.equal(saved.verticalAlign, "middle");
  assert.equal(saved.align, "right");
  assert.equal(saved.header, true);
});

test("pasting plain text clears prior rich content and styling at the destination only", () => {
  const original = createTable(1, 2);
  const rowId = original.rows[0].id;
  const a = { rowId, columnId: original.columns[0].id };
  const b = { rowId, columnId: original.columns[1].id };
  const before = pasteTableCell(pasteTableCell(original, a, example()), b, example());
  const next = pasteTableCell(before, a, { text: "plain" });
  const result = copyTableCell(next, a)!;
  assert.equal(result.text, "plain");
  assert.equal(result.header, false);
  assert.equal(result.template, undefined);
  assert.equal(result.richText, undefined);
  assert.equal(result.align, undefined);
  assert.equal(result.verticalAlign, undefined);
  assert.deepEqual(copyTableCell(next, b), example());
  assert.deepEqual(copyTableCell(before, a), example());
});

test("column headers, row labels and the corner accept and return independent cell contents", () => {
  const original = createTable(2, 2);
  original.showRowLabels = true;
  original.columns[0].width = 220;
  const rowId = original.rows[0].id, columnId = original.columns[0].id;
  for (const address of [{ rowId: TABLE_HEADER, columnId }, { rowId, columnId: TABLE_LABEL },
    { rowId: TABLE_HEADER, columnId: TABLE_LABEL }]) {
    const saved = normalizeTable(pasteTableCell(original, address, example()));
    const snapshot = copyTableCell(saved, address)!;
    assert.equal(snapshot.text, example().text);
    assert.equal(snapshot.richText, example().richText);
    assert.equal(snapshot.verticalAlign, "middle");
    assert.equal(snapshot.template?.sections[0].values.question.text, "पठ्");
    assert.equal(saved.columns[0].width, 220);
    assert.equal(saved.rows[0].cells[0], "");
    const next = pasteTableCell(saved, address, { text: "" });
    assert.equal(copyTableCell(next, address)?.template, undefined);
    assert.equal(copyTableCell(next, address)?.richText, undefined);
    assert.equal(copyTableCell(next, address)?.text, "");
    assert.equal(copyTableCell(pasteTableCell(next, { rowId, columnId }, snapshot),
      { rowId, columnId })?.richText, example().richText);
  }
});

test("merged, missing and hidden addresses never edit another cell", () => {
  const original = createTable(2, 2);
  const a = { rowId: original.rows[0].id, columnId: original.columns[0].id };
  const b = { ...a, columnId: original.columns[1].id };
  const table = mergeTableCells(original, a, b);
  for (const address of [a, b, { ...a, rowId: "missing" }, { ...a, columnId: "missing" },
    { ...a, columnId: TABLE_LABEL }]) {
    assert.equal(copyTableCell(table, address), null);
    assert.equal(pasteTableCell(table, address, example()), table);
  }
  assert.deepEqual(pasteTableCell(table, { ...a, rowId: original.rows[1].id }, example()).merges, table.merges);
});
