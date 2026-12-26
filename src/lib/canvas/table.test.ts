import { convertTableLayout } from "./table-transform";
import { fitTableRows } from "./table-resize";
import { removeCellTemplate, clearTableCells, tableRowOrder, moveTableColumn, moveTableRow, addTableFooter, readTable, canMoveTableAxis, insertTableColumn, setTableRowLabels, hasTableCell } from "./table";
import { newHomeworkTemplate } from "./card-templates";
import { planTableRowDeletion } from "./table-template-rows";
import { removeAppliedTemplateData, templatedCellCount } from "./remove-applied-template";
import assert from "node:assert/strict";
import test from "node:test";
import { addTableHeading, tableDisplayRows, TABLE_HEADER, TABLE_LABEL, mergeTableCells, splitTableCells, tableMergeAt, tableRange, applyCellTemplate, cellSections, updateCellSections, tableTemplateDesign, addTableColumn, addTableRow, createTable, MAX_TABLE_COLUMNS, MAX_TABLE_ROWS, normalizeTable, parseTablePaste, pasteTableCells, removeTableColumn, removeTableRow, tablePlainText } from "./table";
import { normalizePersistedNode } from "./node-persistence";
import { editableNodeText } from "../export/powerpoint-layout";
import { clearNodeContent } from "./clipboard";
import { buildOutlineDocument, serializeOutlineText } from "../export/outline";

test("fit all rows releases visible minimums without changing contents, merges or widths", () => {
  const table = addTableFooter(addTableHeading(createTable(2, 2)));
  table.columns[0].width = 250;
  table.rows[0].cells[0] = "अभ्यासः";
  table.headerMinHeight = 86;
  table.rows.forEach((row, i) => { row.minHeight = 100 + i; });
  const fitted = fitTableRows(table);
  assert.equal(fitted.headerMinHeight, undefined);
  assert.ok(fitted.rows.every(row => row.minHeight === undefined));
  assert.equal(fitted.columns, table.columns);
  assert.equal(fitted.merges, table.merges);
  assert.equal(tablePlainText(fitted), tablePlainText(table));
  assert.equal(table.headerMinHeight, 86);
  assert.deepEqual(table.rows.map(row => row.minHeight), [100, 101, 102, 103]);
  assert.equal(fitTableRows(fitted), fitted);
  const hidden = fitTableRows({ ...table, showHeaderRow: false });
  assert.equal(hidden.headerMinHeight, 86);
  assert.equal(fitTableRows(hidden), hidden);
});

test("selection spans header and body while merging still respects sections", () => {
  const table = createTable(2, 3);
  const columnId = table.columns[1].id;
  const start = { rowId: TABLE_HEADER, columnId };
  const end = { rowId: table.rows.at(-1)!.id, columnId };
  assert.deepEqual(tableRange(table, start, end, "select"), {
    rowIds: [TABLE_HEADER, ...table.rows.map(row => row.id)], columnIds: [columnId],
  });
  assert.equal(tableRange(table, start, end), undefined);
  assert.equal(mergeTableCells(table, start, end), table);
});

test("column selection includes vertically merged cells without adjacent columns", () => {
  const table = createTable(2, 3);
  const columnId = table.columns[1].id;
  const start = { rowId: table.rows[0].id, columnId };
  const end = { rowId: table.rows.at(-1)!.id, columnId };
  const merged = mergeTableCells(table, start, { rowId: table.rows[1].id, columnId });
  assert.deepEqual(tableRange(merged, start, end, "select"), {
    rowIds: table.rows.map(row => row.id), columnIds: [columnId],
  });
});

test("clear selected cells preserves other cells and template design", () => {
  const table = createTable(2, 2);
  const [a, b] = table.columns.map(column => column.id);
  table.rows[0].cells = ["Clear", "Keep"];
  table.rows[1].cells = ["Other row", "Keep too"];
  table.rows[0].richCells = { [a]: "<p>Clear</p>" };
  const template = newHomeworkTemplate("clear-cell");
  table.rows[0].templates = { [a]: { template, sections: [{ id: "one", values: { question: { text: "Answer" } }, extraRows: [] }], independent: true } };
  const cleared = clearTableCells(table, { rowIds: [table.rows[0].id], columnIds: [a] });
  assert.deepEqual(cleared.rows[0].cells, ["", "Keep"]);
  assert.equal(cleared.rows[0].richCells?.[a], undefined);
  assert.deepEqual(cleared.rows[1], table.rows[1]);
  assert.deepEqual(cleared.rows[0].templates?.[a].template, template);
  assert.deepEqual(cleared.rows[0].templates?.[a].sections[0].values, {});
  assert.equal(table.rows[0].cells[0], "Clear");
  const sized = normalizeTable({ ...table, rows: [{ ...table.rows[0], minHeight: 120, cellAlign: { [a]: "right", [b]: "left" } }] });
  assert.equal(sized.rows[0].minHeight, 120);
  assert.equal(sized.rows[0].cellAlign?.[a], "right");
});
import type { VidyaBoard } from "../types";

test("row/column changes retain cell alignment and identities without mutating previous history", () => {
  const original = pasteTableCells(createTable(2, 2), 0, 0, [["a", "b"], ["c", "d"]]);
  const added = addTableRow(addTableColumn(original), 0);
  assert.deepEqual(added.rows.map(row => row.cells), [["a", "b", ""], ["", "", ""], ["c", "d", ""]]);
  assert.equal(added.rows[2].id, original.rows[1].id);
  const removed = removeTableColumn(removeTableRow(added, added.rows[1].id), added.columns[0].id);
  assert.deepEqual(removed.rows.map(row => row.cells), [["b", ""], ["d", ""]]);
  assert.deepEqual(original.rows.map(row => row.cells), [["a", "b"], ["c", "d"]]);
  assert.equal(removeTableColumn(createTable(1, 1), "missing").columns.length, 1);
  const smallest = createTable(1, 1);
  assert.equal(removeTableRow(smallest, smallest.rows[0].id), smallest);
  assert.equal(removeTableColumn(smallest, smallest.columns[0].id), smallest);
});

test("insert left or right keeps each column's content, template and alignment with its ID", () => {
  const source = createTable(2, 2);
  const [a, b] = source.columns.map(column => column.id);
  const row = source.rows[0];
  source.showRowLabels = true;
  source.labelWidth = 148;
  source.columns[1] = { id: b, name: "द्विवचनम्", width: 175, richText: "<b>द्विवचनम्</b>", textAlign: "center" };
  source.cellVerticalAlign = { [row.id]: { [b]: "middle" } };
  row.label = "मध्यमपुरुषः";
  row.cells = ["पठसि", "पठथः"];
  row.richCells = { [b]: "<strong>पठथः</strong>" };
  row.cellAlign = { [b]: "right" };
  row.cellHeaders = [a];
  const template = newHomeworkTemplate("forms");
  const original = applyCellTemplate(applyCellTemplate(source, template, b, row.id), template, b, TABLE_HEADER);
  const snapshot = structuredClone(original);
  for (const next of [insertTableColumn(original, a, "right"), insertTableColumn(original, b, "left")]) {
    assert.deepEqual(next.rows.map(item => item.cells), [["पठसि", "", "पठथः"], ["", "", ""]]);
    assert.equal(next.columns[0].id, a);
    assert.deepEqual(next.columns[2], source.columns[1]);
    assert.equal(next.rows[0].templates?.[b], original.rows[0].templates?.[b]);
    assert.deepEqual(removeTableColumn(next, next.columns[1].id), normalizeTable(original));
  }
  assert.deepEqual(original, snapshot);
  assert.equal(insertTableColumn(original, "missing", "right"), original);
  assert.equal(insertTableColumn(original, TABLE_LABEL, "left"), original);
  const next = insertTableColumn(original, TABLE_LABEL, "right");
  assert.deepEqual(next.rows[0].cells, ["", "पठसि", "पठथः"]);
  assert.equal(next.rows[0].label, row.label);
  assert.equal(next.columns[1].id, a);
});

test("column insertion extends only crossed spans and full-width headings and footers", () => {
  const original = createTable(2, 3);
  const [a, b, c] = original.columns.map(column => column.id);
  const [top, bottom] = original.rows.map(row => row.id);
  original.rows[0].cells = ["one", "two", "three"];
  let table = mergeTableCells(original, { rowId: top, columnId: a }, { rowId: bottom, columnId: b });
  table = mergeTableCells(table, { rowId: TABLE_HEADER, columnId: a }, { rowId: TABLE_HEADER, columnId: b });
  table = addTableFooter(addTableHeading(table));
  const address = { rowId: top, columnId: a };
  const inserted = insertTableColumn(table, a, "right");
  const added = inserted.columns[1].id;
  assert.deepEqual(tableMergeAt(inserted, address), { rowIds: [top, bottom], columnIds: [a, added, b] });
  assert.equal(tableDisplayRows(inserted)[1][0].text, "Column 1\nColumn 2");
  assert.equal(tableDisplayRows(inserted)[2][0].text, "one\ntwo");
  assert.deepEqual(splitTableCells(inserted, address).rows[1].cells, ["one", "", "two", "three"]);
  for (const next of [insertTableColumn(table, a, "left"), insertTableColumn(table, c, "left"), addTableColumn(table)]) {
    assert.deepEqual(tableMergeAt(next, address), { rowIds: [top, bottom], columnIds: [a, b] });
    const display = tableDisplayRows(normalizeTable(next));
    assert.equal(display[0][0].colspan, 4);
    assert.equal(display.at(-1)![0].colspan, 4);
  }
  const single = addTableHeading(addTableFooter(createTable(1, 1)));
  assert.equal(insertTableColumn(single, TABLE_LABEL, "right"), single);
  assert.deepEqual(tableDisplayRows(addTableColumn(single)).map(row => row.length), [1, 2, 2, 1]);
});

test("header visibility survives save and reload without losing merged headers or formatting", () => {
  const source = addTableFooter(addTableHeading(createTable(1, 2)));
  const [a, b] = source.columns.map(column => column.id);
  source.headerMinHeight = 86;
  source.cellVerticalAlign = { [TABLE_HEADER]: { [b]: "bottom" } };
  source.rows[0].cells[0] = "Title";
  source.rows[1].cells[0] = "Body";
  source.rows[2].cells[0] = "Footer";
  const merged = mergeTableCells(source, { rowId: TABLE_HEADER, columnId: a }, { rowId: TABLE_HEADER, columnId: b });
  const table = applyCellTemplate(merged, newHomeworkTemplate("labels"), b, TABLE_HEADER);
  const hidden = readTable(JSON.parse(JSON.stringify({ ...table, showHeaderRow: false })));
  assert.equal(hidden.showHeaderRow, false);
  assert.deepEqual(tableRowOrder(hidden), source.rows.map(row => row.id));
  assert.equal(hasTableCell(hidden, a, TABLE_HEADER), false);
  assert.equal(tableMergeAt(hidden, { rowId: TABLE_HEADER, columnId: a }), undefined);
  assert.deepEqual(tableDisplayRows(hidden).map(row => row[0].text), ["Title", "Body", "Footer"]);
  assert.doesNotMatch(tablePlainText(hidden), /Column 1/);
  assert.deepEqual(normalizeTable({ ...hidden, showHeaderRow: true }), normalizeTable(table));
});

test("label toggles keep full-width headings and footer content in view and restore hidden spans", () => {
  const source = addTableHeading(addTableFooter(createTable(1, 2)));
  const [a, b] = source.columns.map(column => column.id);
  const [title, body, footer] = source.rows;
  title.cells[0] = "Heading";
  body.label = "Hidden row label";
  footer.label = "Footer";
  footer.labelRichText = "<b>Footer</b>";
  const visible = setTableRowLabels(source, true);
  const merged = mergeTableCells(visible, { rowId: body.id, columnId: TABLE_LABEL }, { rowId: body.id, columnId: b });
  assert.deepEqual(tableDisplayRows(merged).map(row => row[0].colspan), [3, 1, 3, 3]);
  const hidden = normalizeTable(setTableRowLabels(merged, false));
  const display = tableDisplayRows(hidden);
  assert.deepEqual(display.map(row => row[0].colspan), [2, 1, 2, 2]);
  assert.equal(display[0][0].text, "Heading");
  assert.equal(display[3][0].text, "Footer");
  assert.equal(hidden.rows[2].richCells?.[a], "<b>Footer</b>");
  assert.doesNotMatch(tablePlainText(hidden), /Hidden row label/);
  const address = { rowId: body.id, columnId: a };
  assert.equal(tableMergeAt(hidden, address), tableMergeAt(hidden, { rowId: body.id, columnId: b }));
  assert.deepEqual(tableRange(hidden, address, address), { rowIds: [body.id], columnIds: [a, b] });
  assert.equal(tableMergeAt(splitTableCells(hidden, address), address), undefined);
  assert.deepEqual(tableDisplayRows(setTableRowLabels(hidden, true)), tableDisplayRows(merged));
  assert.equal(footer.label, "Footer");
  assert.equal(footer.cells[0], "");
});

test("restoring row labels keeps separate vertical merges beside custom heading rows", () => {
  const table = normalizeTable({
    showRowLabels: true,
    columns: [{ id: "a", name: "A" }, { id: "b", name: "B" }],
    rows: [
      { id: "first", aboveHeader: true, label: "Topic", cells: ["Title", ""] },
      { id: "second", aboveHeader: true, label: "", cells: ["Subtitle", ""] },
    ],
    merges: [
      { rowIds: ["first"], columnIds: ["a", "b"] },
      { rowIds: ["second"], columnIds: ["a", "b"] },
      { rowIds: ["first", "second"], columnIds: [TABLE_LABEL] },
    ],
  });
  const hidden = normalizeTable(setTableRowLabels(table, false));
  assert.deepEqual(normalizeTable(setTableRowLabels(hidden, true)), table);
});

test("spreadsheet paste expands from the active cell and preserves surrounding content", () => {
  const original = pasteTableCells(createTable(2, 2), 0, 0, [["keep", "other"], ["left", "replace"]]);
  const next = pasteTableCells(original, 1, 1, parseTablePaste('एक\t"two\nlines"\r\nthree\t"say ""yes"""\r\n'));
  assert.equal(next.columns.length, 3);
  assert.deepEqual(next.rows.map(row => row.cells), [["keep", "other", ""], ["left", "एक", "two\nlines"], ["", "three", 'say "yes"']]);
  assert.equal(original.rows.length, 2);
  assert.deepEqual(parseTablePaste("a\tb\t\nc\td\t\n"), [["a", "b", ""], ["c", "d", ""]]);
});

test("persisted tables repair malformed cells and duplicate IDs deterministically", () => {
  const input = { columns: [{ id: "same", name: "Sūtra" }, { id: "same", name: "Meaning" }], rows: [{ id: "same", cells: ["3.4.89", "मेर्निः", "extra"] }, null, { cells: [42] }] };
  const table = normalizeTable(input);
  assert.deepEqual(normalizeTable(input), table);
  assert.equal(new Set([...table.columns, ...table.rows].map(item => item.id)).size, 5);
  assert.deepEqual(table.rows.map(row => row.cells), [["3.4.89", "मेर्निः"], ["", ""], ["", ""]]);
  const node = { id: "table", type: "table", position: { x: 0, y: 0 }, data: { table }, style: { width: 600 }, selected: true, measured: { width: 600, height: 240 } };
  const restored = JSON.parse(JSON.stringify(normalizePersistedNode(node)));
  assert.deepEqual(restored.data.table, table);
  assert.equal(restored.selected, undefined);
  assert.equal(editableNodeText(restored), tablePlainText(table));
});

test("table growth stops at supported bounds", () => {
  const full = createTable(MAX_TABLE_ROWS, MAX_TABLE_COLUMNS);
  assert.equal(addTableRow(full), full);
  assert.equal(addTableColumn(full), full);
  assert.equal(insertTableColumn(full, full.columns[0].id, "left"), full);
  const pasted = pasteTableCells(full, MAX_TABLE_ROWS - 1, MAX_TABLE_COLUMNS - 1, [["last", "overflow"], ["overflow"]]);
  assert.equal(pasted.rows.length, MAX_TABLE_ROWS);
  assert.equal(pasted.columns.length, MAX_TABLE_COLUMNS);
  assert.equal(pasted.rows.at(-1)?.cells.at(-1), "last");
});

test("clearing a table keeps its reusable column pattern and outline export retains every value", () => {
  const table = pasteTableCells(createTable(2, 2), 0, 0, [["मेर्निः", "Meaning one"], ["3.4.89", "Meaning two"]]);
  const cleared = clearNodeContent({ table, text: tablePlainText(table) }).table as typeof table;
  assert.deepEqual(cleared.columns, table.columns);
  assert.deepEqual(cleared.rows.map(row => row.cells), [["", ""], ["", ""]]);
  assert.equal(cleared.rows[1].id, table.rows[1].id);
  assert.equal(table.rows[0].cells[0], "मेर्निः");
  const board = { title: "Table", content: { nodes: [{ id: "table", type: "table", position: { x: 0, y: 0 }, data: { table } }], edges: [] } } as unknown as VidyaBoard;
  const outline = serializeOutlineText(buildOutlineDocument(board));
  assert.match(outline, /मेर्निः/);
  assert.match(outline, /Meaning two/);
});


test("table readers share unchanged cells while edits, undo and mutable copies stay independent", () => {
  const source = createTable(1, 2);
  const row = source.rows[0].id;
  const [a, b] = source.columns.map(column => column.id);
  const template = newHomeworkTemplate("shared-view");
  const field = template.rows[0].fields[0].id;
  const filled = (text: string) => [{ id: "first", values: { [field]: { text } }, extraRows: [] }];
  const original = updateCellSections(applyCellTemplate(applyCellTemplate(source, template, a, row), template, b, row), b, row, filled("महे"));
  const before = readTable(original);
  assert.equal(readTable(original), before);
  assert.deepEqual(before, normalizeTable(original));
  const oldText = tablePlainText(before);
  const edited = updateCellSections(before, a, row, filled("खाद्"));
  const after = readTable(edited);
  assert.notEqual(after.rows[0].templates![a], before.rows[0].templates![a]);
  assert.equal(after.rows[0].templates![b], before.rows[0].templates![b]);
  assert.match(tablePlainText(after), /खाद्[\s\S]*महे/);
  assert.equal(tablePlainText(after), tablePlainText(normalizeTable(edited)));
  const copy = normalizeTable(edited);
  copy.rows[0].templates![b].sections[0].values[field].text = "changed";
  assert.match(tablePlainText(copy), /changed/);
  assert.match(tablePlainText(after), /महे/);
  assert.equal(tablePlainText(readTable(original)), oldText);
  assert.doesNotMatch(oldText, /खाद्/);
});

test("move controls agree with actual moves without reading cell answers", () => {
  const source = createTable(4, 4);
  const merged = mergeTableCells(source,
    { rowId: source.rows[1].id, columnId: source.columns[1].id },
    { rowId: source.rows[2].id, columnId: source.columns[2].id });
  const withoutContent = { ...merged, rows: merged.rows.map(row => ({
    ...row, get cells(): string[] { throw new Error("Control read cell text"); },
    get templates(): never { throw new Error("Control copied templates"); },
  })) };
  for (const { id: rowId } of merged.rows) for (const { id: columnId } of merged.columns) {
    for (const direction of [-1, 1] as const) {
      const cell = { rowId, columnId };
      assert.equal(canMoveTableAxis(withoutContent, "row", cell, direction), moveTableRow(merged, rowId, direction, columnId) !== merged);
      assert.equal(canMoveTableAxis(withoutContent, "column", cell, direction), moveTableColumn(merged, columnId, direction) !== merged);
    }
  }
});

test("cell templates preserve headings and labels with independent, portable answers", () => {
  const source = createTable(2, 2);
  source.showRowLabels = true;
  source.rows[0].label = "Step 1";
  source.rows[0].cells[0] = "Keep existing";
  const template = newHomeworkTemplate("steps");
  let table = applyCellTemplate(source, template, source.columns[0].id, source.rows[0].id);
  const field = template.rows[0].fields[0].id;
  const sections = cellSections(table, table.columns[0].id, table.rows[0].id);
  sections[0].values[field] = { text: "Column one", href: "https://ashtadhyayi.com/sutraani/1.3.1" };
  table = updateCellSections(table, table.columns[0].id, table.rows[0].id, sections);
  assert.equal(cellSections(table, table.columns[1].id, table.rows[0].id)[0].values[field], undefined);
  assert.equal(table.columns[0].name, source.columns[0].name);
  assert.equal(table.rows[0].label, "Step 1");
  assert.equal(table.rows[0].cells[0], "Keep existing");
  assert.deepEqual(normalizeTable(JSON.parse(JSON.stringify(table))), table);
  assert.match(tablePlainText(table), /Column one/);
  const saved = tableTemplateDesign(table);
  assert.equal(saved.rows[0].templates?.[saved.columns[0].id]?.template.id, template.id);
  assert.deepEqual(saved.rows[0].templates?.[saved.columns[0].id]?.sections[0].values, {});
  assert.equal(saved.rows[0].cells[0], "");
});

test("sections are independent of table rows and other columns, including reorder and reload", () => {
  const source = createTable(3, 3);
  let table = applyCellTemplate(source, newHomeworkTemplate("steps"), source.columns[0].id, source.rows[0].id);
  const column = table.columns[0].id;
  assert.equal(cellSections(table, column, table.rows[0].id).length, 1);
  const originalRows = structuredClone(table.rows);
  const otherColumn = structuredClone(table.columns[1]);
  const sections = [...cellSections(table, column, table.rows[0].id), { id: "second", values: {}, extraRows: ["Second step"] }, { id: "third", values: {}, extraRows: [] }, { id: "fourth", values: {}, extraRows: ["Fourth step"] }];
  table = updateCellSections(table, column, table.rows[0].id, sections);
  assert.deepEqual(table.rows.map(row => row.cells), originalRows.map(row => row.cells));
  assert.deepEqual(table.rows.slice(1), originalRows.slice(1));
  assert.deepEqual(table.columns[1], otherColumn);
  assert.deepEqual(cellSections(table, column, table.rows[0].id), sections);
  table = updateCellSections(table, column, table.rows[0].id, [...sections].reverse());
  assert.equal(cellSections(table, column, table.rows[0].id)[0].id, "fourth");
  table = removeTableRow(addTableRow(table, 0), table.rows[1].id);
  assert.deepEqual(cellSections(table, column, table.rows[0].id), [...sections].reverse());
  assert.deepEqual(normalizeTable(JSON.parse(JSON.stringify(table))), table);
  assert.equal(cellSections(table, table.columns[1].id, table.rows[0].id).length, 1);
  assert.equal(tablePlainText(table).split("Second step").length, 2);
  const cleared = clearNodeContent({ table });
  assert.ok(!tablePlainText(normalizeTable(cleared.table)).includes("Second step"));
});

test("legacy row-bound columns keep authored values and remove generated empty sections once", () => {
  const table = createTable(3, 2);
  table.columns[0].card = { template: newHomeworkTemplate("legacy"), sections: table.rows.map(row => ({ id: row.id, values: {}, extraRows: [] })) };
  table.columns[0].card.sections[1].extraRows = ["Keep this"];
  const migrated = normalizeTable(table);
  assert.equal(cellSections(migrated, migrated.columns[0].id, migrated.rows[1].id).length, 1);
  assert.equal(cellSections(migrated, migrated.columns[0].id, migrated.rows[1].id)[0].extraRows[0], "Keep this");
  assert.equal(migrated.columns[0].card, undefined);
  assert.deepEqual(normalizeTable(migrated), migrated);
});

test("legacy column migration keeps handwritten content in its original cell even without field answers", () => {
  const table = createTable(3, 1);
  const column = table.columns[0];
  const note = { html: "<p><strong>खाद्</strong> + महे</p>", baseline: "" };
  column.card = { template: newHomeworkTemplate("legacy-note"), sections: table.rows.map((row, index) => ({
    id: row.id, values: {}, extraRows: [], editedText: index === 1 ? note : { html: "<p><br></p>", baseline: "" },
  })) };
  const migrated = readTable(table);
  assert.equal(migrated.rows[0].templates, undefined);
  assert.equal(migrated.rows[2].templates, undefined);
  const [section] = cellSections(migrated, column.id, table.rows[1].id);
  assert.deepEqual(section.editedText, note);
  assert.equal(section.id, table.rows[1].id);
  assert.match(tablePlainText(migrated), /खाद् \+ महे/);
  assert.deepEqual(normalizeTable(JSON.parse(JSON.stringify(migrated))), migrated);
});


test("legacy spanned column migrates to one cell without merging rows or losing sections", () => {
  const source = createTable(3, 3);
  source.columns[0].card = { template: newHomeworkTemplate("old"), independent: true, sections: [{ id: "a", values: {}, extraRows: ["One"] }, { id: "b", values: {}, extraRows: ["Two"] }] };
  const table = normalizeTable(source);
  assert.equal(table.columns[0].card, undefined);
  assert.equal(table.rows[0].templates?.[table.columns[0].id].sections.length, 2);
  assert.equal(table.rows[1].templates, undefined);
  assert.deepEqual(table.rows.map(row => row.cells), source.rows.map(row => row.cells));
  assert.match(tablePlainText(table), /One/);
  assert.match(tablePlainText(table), /Two/);
  assert.deepEqual(normalizeTable(table), table);
});

test("cells in the same column hold unrelated template instances", () => {
  const source = createTable(3, 2);
  const column = source.columns[0].id;
  const first = source.rows[0].id, second = source.rows[1].id;
  let table = applyCellTemplate(source, newHomeworkTemplate("one"), column, first);
  table = applyCellTemplate(table, newHomeworkTemplate("two"), column, second);
  const other = structuredClone(table.rows[1]);
  table = updateCellSections(table, column, first, [{ id: "a", values: {}, extraRows: ["Only first"] }, { id: "b", values: {}, extraRows: [] }]);
  assert.deepEqual(table.rows[1], other);
  assert.equal(cellSections(table, column, second).length, 1);
  assert.equal(applyCellTemplate(table, newHomeworkTemplate("no target")), table);
});


test("explicit rectangle merges retain all values, templates and restore cells on split", () => {
  const original = createTable(3,3);
  original.rows[0].cells[0] = "भू";
  original.rows[1].cells[1] = "लट्";
  const table = applyCellTemplate(original, newHomeworkTemplate("sutra"), original.columns[1].id, original.rows[0].id);
  const start = { rowId: table.rows[0].id, columnId: table.columns[0].id };
  const end = { rowId: table.rows[1].id, columnId: table.columns[1].id };
  const merged = mergeTableCells(table,start,end);
  assert.deepEqual(merged.rows,table.rows);
  assert.deepEqual(merged.columns,table.columns);
  assert.equal(merged.merges?.[0].rowIds.length,2);
  assert.equal(merged.merges?.[0].columnIds.length,2);
  const display = tableDisplayRows(merged);
  assert.equal(display[1][0].rowspan,2);
  assert.equal(display[1][0].colspan,2);
  assert.match(display[1][0].text,/भू\nलट्/);
  assert.equal(display[2].length,1);
  assert.deepEqual(normalizeTable(JSON.parse(JSON.stringify(merged))),merged);
  const split = splitTableCells(merged,end);
  assert.deepEqual(split.rows,table.rows);
  assert.equal(split.merges?.length,0);
  assert.equal(tableDisplayRows(split)[2].length,3);
});

test("dynamic headings appear before column headers and survive save as design", () => {
  const table = createTable(2,3); table.showRowLabels = true;
  const next = addTableHeading(addTableHeading(table));
  const headings = next.rows.filter(row => row.aboveHeader);
  headings[0].label = "भू लट् परस्मैपदम्";
  headings[1].label = "Second heading";
  const display = tableDisplayRows(next);
  assert.equal(display[0][0].text,headings[0].label);
  assert.equal(display[0][0].colspan,4);
  assert.equal(display[1][0].text,"Second heading");
  assert.equal(display[2][1].text,"Column 1");
  assert.equal(tableTemplateDesign(next).rows[0].label,headings[0].label);
  assert.equal(tableRange(next,{rowId:headings[0].id,columnId:TABLE_LABEL},{rowId:table.rows[0].id,columnId:table.columns[0].id}),undefined);
});

test("span repair never drops contents and rejects overlaps or invalid rectangles", () => {
  let table = createTable(3,3);
  const address = {rowId:table.rows[0].id,columnId:table.columns[0].id};
  table = mergeTableCells(table,address,{rowId:table.rows[1].id,columnId:table.columns[1].id});
  const expanded = mergeTableCells(table,{rowId:table.rows[1].id,columnId:table.columns[1].id},{rowId:table.rows[2].id,columnId:table.columns[2].id});
  assert.equal(expanded.merges?.length,1);
  assert.equal(expanded.merges?.[0].rowIds.length,3);
  assert.equal(expanded.merges?.[0].columnIds.length,3);
  assert.equal(normalizeTable({...table,merges:[...table.merges!,...table.merges!]}).merges?.length,1);
  assert.equal(tableMergeAt(removeTableRow(table,table.rows[0].id),{rowId:table.rows[1].id,columnId:table.columns[0].id})?.rowIds.length,1);
  assert.equal(addTableRow(table,0).merges,undefined);
  const top = mergeTableCells(table,{rowId:TABLE_HEADER,columnId:table.columns[0].id},{rowId:TABLE_HEADER,columnId:table.columns[2].id});
  assert.equal(tableDisplayRows(top)[0][0].colspan,3);
});


test("column widths and order retain each cell's values and template identity", () => {
  const original = createTable(2, 3);
  original.columns[0].width = 90; original.columns[1].width = 310;
  original.rows[0].cells = ["one", "two", "three"];
  const moved = moveTableColumn(normalizeTable(original), original.columns[0].id, 1);
  assert.equal(moved.columns[1].id, original.columns[0].id);
  assert.equal(moved.columns[1].width, 90);
  assert.deepEqual(moved.rows[0].cells, ["two", "one", "three"]);
});

test("optional footer remains after the body and cannot merge across body rows", () => {
  const original = createTable(2, 3);
  const table = addTableFooter(original);
  const footer = table.rows.at(-1)!;
  assert.equal(footer.footer, true);
  assert.equal(tableRowOrder(table).at(-1), footer.id);
  assert.equal(normalizeTable(table).rows.at(-1)!.footer, true);
  assert.deepEqual(mergeTableCells(table, { rowId: table.rows[0].id, columnId: table.columns[0].id }, { rowId: footer.id, columnId: table.columns[0].id }), table);
});


const conversionFixture = () => normalizeTable({ columns: [{ id: "a", name: "A" }, { id: "b", name: "B" }, { id: "c", name: "C" }], rows: [{ id: "r1", label: "One", cells: ["a1", "b1", "c1"] }, { id: "r2", label: "Two", cells: ["a2", "", "c2"] }], showRowLabels: true });
test("reshape stacks across rows or down columns without dropping empty cells", () => {
  const source = conversionFixture();
  const across = convertTableLayout(source, { kind: "reshape", columns: 1, order: "rows" }).table!;
  assert.deepEqual(across.rows.map(row => row.cells[0]), ["a1", "b1", "c1", "a2", "", "c2"]);
  assert.deepEqual(across.rows.map(row => row.label), ["One", "One", "One", "Two", "Two", "Two"]);
  assert.equal(across.columns[0].name, "A / B / C");
  const down = convertTableLayout(source, { kind: "reshape", columns: 2, order: "columns" }).table!;
  assert.deepEqual(down.rows.map(row => row.cells), [["a1", "a2"], ["b1", ""], ["c1", "c2"]]);
  assert.deepEqual(source, conversionFixture());
});
test("transpose swaps headings and row labels and roundtrips cell contents", () => {
  const source = conversionFixture();
  const transposed = convertTableLayout(source, { kind: "transpose" }).table!;
  assert.deepEqual(transposed.columns.map(column => column.name), ["One", "Two"]);
  assert.deepEqual(transposed.rows.map(row => row.label), ["A", "B", "C"]);
  assert.deepEqual(transposed.rows.map(row => row.cells), [["a1", "a2"], ["b1", ""], ["c1", "c2"]]);
  const restored = convertTableLayout(transposed, { kind: "transpose" }).table!;
  assert.deepEqual(restored.rows.map(row => row.cells), source.rows.map(row => row.cells));
  assert.deepEqual(restored.columns.map(column => column.name), source.columns.map(column => column.name));
});
test("conversion retains independent templates, local rich formatting, and header styling", () => {
  const source = conversionFixture();
  source.rows[0].header = true;
  source.rows[1].templates = { b: { template: newHomeworkTemplate("homework"), independent: true, sections: [{ id: "first", values: { question: { text: "भू", richText: "<strong>भू</strong>" } }, extraRows: [], editedText: { html: "<p>भू</p>", baseline: "<p>भू</p>" } }] } };
  const transposed = convertTableLayout(source, { kind: "transpose" }).table!;
  const content = transposed.rows[1].templates![transposed.columns[1].id];
  assert.deepEqual(content, source.rows[1].templates.b);
  assert.notEqual(content, source.rows[1].templates.b);
  assert.ok(transposed.rows.every(row => row.cellHeaders?.includes(transposed.columns[0].id)));
  assert.equal(tableDisplayRows(transposed)[1][1].header, true);
  assert.equal(tableDisplayRows(transposed)[1][2].header, false);
});
test("heading/footer text stays separate and merged body contents are retained", () => {
  const source = conversionFixture();
  source.rows.unshift({ id: "title", aboveHeader: true, header: true, cells: ["Title", "", ""] });
  source.rows.push({ id: "foot", footer: true, cells: ["Footer", "", ""] });
  source.merges = [{ rowIds: ["r1"], columnIds: ["a", "b"] }];
  const converted = convertTableLayout(source, { kind: "reshape", columns: 1, order: "rows" }).table!;
  assert.equal(converted.rows.length, 8);
  assert.equal(converted.rows[0].aboveHeader, true);
  assert.equal(converted.rows.at(-1)!.footer, true);
  assert.deepEqual(converted.rows.slice(1, 4).map(row => row.cells[0]), ["a1", "b1", "c1"]);
});
test("conversions reject oversized and invalid layouts rather than truncating values", () => {
  const source = createTable(500, 3);
  assert.match(convertTableLayout(source, { kind: "reshape", columns: 1, order: "rows" }).error!, /1500 rows/);
  assert.match(convertTableLayout(source, { kind: "transpose" }).error!, /30/);
  assert.ok(convertTableLayout(source, { kind: "reshape", columns: 0, order: "rows" }).error);
  assert.ok(convertTableLayout(source, { kind: "reshape", columns: 1.5, order: "rows" }).error);
});


test("cell rich text survives normalization and reshaping independently of templates", () => {
  const table = createTable(2, 2);
  const column = table.columns[1].id;
  table.rows[0].cells[1] = "भवति";
  table.rows[0].richCells = { [column]: "<p><strong>भवति</strong></p>" };
  table.columns[0].richText = "<p><em>Heading</em></p>";
  table.rows[0].labelRichText = "<p><u>Label</u></p>";
  const restored = normalizeTable(JSON.parse(JSON.stringify(table)));
  assert.equal(restored.rows[0].richCells?.[column], table.rows[0].richCells[column]);
  assert.equal(restored.columns[0].richText, table.columns[0].richText);
  assert.equal(restored.rows[0].labelRichText, table.rows[0].labelRichText);
  const stacked = convertTableLayout(restored, { kind: "reshape", columns: 1, order: "rows" }).table!;
  assert.equal(stacked.rows[1].richCells?.[stacked.columns[0].id], table.rows[0].richCells[column]);
});
test("custom row-label heading survives persistence, designs, layout conversion and exports", () => {
  const table = normalizeTable({ ...createTable(2, 2), showRowLabels: true, labelHeader: "Case", labelHeaderRichText: "<p><strong>Case</strong></p>" });
  const restored = normalizeTable(JSON.parse(JSON.stringify(table)));
  assert.equal(restored.labelHeader, "Case");
  assert.equal(restored.labelHeaderRichText, table.labelHeaderRichText);
  assert.equal(tableDisplayRows(restored)[0][0].text, "Case");
  assert.ok(tablePlainText(restored).startsWith("Case\t"));
  assert.equal(tableTemplateDesign(restored).labelHeader, "Case");
  assert.equal(convertTableLayout(restored, { kind: "transpose" }).table?.labelHeader, "Case");
  assert.equal(tableDisplayRows(normalizeTable({ ...table, labelHeader: "" }))[0][0].text, "");
  assert.equal(tableDisplayRows(normalizeTable({ ...createTable(1, 1), showRowLabels: true }))[0][0].text, "Row label");
});

test("removing a cell template empties only that cell and preserves design and layout", () => {
  let table = createTable(2, 2);
  const template = newHomeworkTemplate("remove-test");
  const column = table.columns[0].id, row = table.rows[0].id;
  table = applyCellTemplate(table, template, column, row);
  table = applyCellTemplate(table, template, table.columns[1].id, row);
  table.rows[0].cells[0] = "extra text";
  table.rows[0].richCells = { [column]: "<p>extra text</p>" };
  table.rows[1].cells[0] = "Keep neighbor";
  const original = structuredClone(table);
  const result = removeCellTemplate(table, column, row);
  assert.equal(result.rows[0].templates?.[column], undefined);
  assert.equal(result.rows[0].cells[0], "");
  assert.equal(result.rows[0].richCells?.[column], undefined);
  assert.deepEqual(result.rows[0].templates?.[table.columns[1].id], original.rows[0].templates?.[table.columns[1].id]);
  assert.deepEqual(result.rows[1], original.rows[1]);
  assert.deepEqual(result.columns, original.columns);
  assert.deepEqual(table, original);
  assert.equal(removeCellTemplate(result, column, row), result);
});

test("delete template lines by displayed position in each merged source, preserving notes and shorter cells", () => {
  const table = createTable(2, 3);
  const [a, b, c] = table.columns.map(col => col.id);
  const [row, plain] = table.rows;
  const template = newHomeworkTemplate("linked");
  template.fieldLinks = [{ from: "answer", to: "question", mode: "live" }];
  row.cells[0] = "Cell note";
  plain.cells[0] = "Plain cell";
  row.templates = {
    [a]: { template, independent: true, sections: [{ id: "one", extraRows: ["Section note"],
      values: { question: { text: "Old" }, answer: { text: "Old" }, explanation: { text: "Keep A" } } }] },
    [b]: { template: newHomeworkTemplate("different"), independent: true, sections: [{ id: "two", extraRows: [],
      values: { answer: { text: "Keep B" }, explanation: { text: "Remove explanation" } },
      rowRepeats: [{ id: "copy", rowId: "answer_row", values: { answer: { text: "Remove copy" } } }],
      rowOrder: ["question_row", "copy", "answer_row", "explanation_row"] }] },
    [c]: { template, independent: true, sections: [{ id: "short", values: {}, extraRows: [],
      deletedRowIds: ["answer_row", "explanation_row"] }] },
  };
  const merged = mergeTableCells(table, { rowId: row.id, columnId: a }, { rowId: row.id, columnId: b });
  const snapshot = structuredClone(merged);
  const { table: next, cellCount, rowCount } = planTableRowDeletion(merged, new Set([2, 4]));
  assert.equal(cellCount, 2);
  assert.equal(rowCount, 3);
  assert.deepEqual(merged, snapshot);
  assert.deepEqual(next.merges, merged.merges);
  assert.deepEqual(next.rows[1], plain);
  const cells = next.rows[0].templates!;
  assert.deepEqual(cells[c], row.templates[c]);
  assert.deepEqual(cells[a].template, template);
  assert.deepEqual(cells[a].sections[0].deletedRowIds, ["answer_row"]);
  assert.equal(cells[a].sections[0].values.question.text, "");
  assert.deepEqual(cells[b].sections[0].rowRepeats, []);
  assert.deepEqual(cells[b].sections[0].deletedRowIds, ["explanation_row"]);
  const text = tablePlainText(readTable(JSON.parse(JSON.stringify(next))));
  assert.match(text, /Cell note[\s\S]*Keep A[\s\S]*Section note[\s\S]*Keep B[\s\S]*Plain cell/);
  assert.doesNotMatch(text, /Old|Remove copy|Remove explanation/);
});

test("table-wide deletion uses the active board design when a cell snapshot has an older row order", () => {
  const table = createTable(1, 1);
  const column = table.columns[0].id;
  const template = newHomeworkTemplate("live");
  const library = structuredClone(template);
  library.rows.reverse();
  table.rows[0].templates = { [column]: { template, independent: true, sections: [{
    id: "step", values: { question: { text: "Keep" }, explanation: { text: "Remove" } }, extraRows: [],
  }] } };
  const plan = planTableRowDeletion(table, new Set([1]), [library]);
  const cell = plan.table.rows[0].templates![column];
  assert.deepEqual(cell.sections[0].deletedRowIds, [library.rows[0].id]);
  assert.equal(cell.template.rows[0].id, library.rows[0].id);
  assert.match(tablePlainText(plan.table), /Keep/);
  assert.doesNotMatch(tablePlainText(plan.table), /Remove/);
});

test("template row numbers span sections and skip hidden headers and labels", () => {
  const table = createTable(1, 1);
  const column = table.columns[0].id;
  const card = { template: newHomeworkTemplate("sections"), independent: true as const, sections: [
    { id: "first", values: {}, deletedRowIds: ["question_row", "answer_row"], extraRows: ["Unnumbered"] },
    { id: "second", values: {}, extraRows: [] },
  ] };
  table.headerTemplates = { [column]: card, [TABLE_LABEL]: card };
  table.rows[0].templates = { [column]: card, [TABLE_LABEL]: card };
  const visible = planTableRowDeletion({ ...table, showRowLabels: true }, new Set([2]));
  assert.equal(visible.cellCount, 4);
  const hidden = planTableRowDeletion({ ...table, showHeaderRow: false, showRowLabels: false }, new Set([2]));
  assert.equal(hidden.cellCount, 1);
  assert.deepEqual(hidden.table.headerTemplates, table.headerTemplates);
  assert.deepEqual(hidden.table.rows[0].templates![TABLE_LABEL], card);
  const sections = hidden.table.rows[0].templates![column].sections;
  assert.deepEqual(sections[0], card.sections[0]);
  assert.deepEqual(sections[1].deletedRowIds, ["question_row"]);
  for (const numbers of [new Set<number>(), new Set([5])]) {
    const noop = planTableRowDeletion(table, numbers);
    assert.equal(noop.table, table);
    assert.equal(noop.cellCount, 0);
    assert.equal(noop.rowCount, 0);
  }
});

test("whole-table removal empties only templated cells and preserves merged layout and plain text for export", () => {
  const source = createTable(3, 3);
  const [a, b, c] = source.columns.map(column => column.id);
  const [first, second, third] = source.rows;
  source.columns[0].name = "एकवचनम्";
  source.columns[1].width = 400;
  source.showRowLabels = true;
  first.label = "प्रथमपुरुषः";
  first.cells = ["Extra text", "Keep notes", ""];
  first.richCells = { [a]: "<p>Extra text</p>", [b]: "<p><strong>Keep notes</strong></p>" };
  second.cells[0] = "Plain cell";
  third.footer = true;
  third.cells[0] = "Footer";
  const template = newHomeworkTemplate("one");
  const merged = mergeTableCells(source, { rowId: second.id, columnId: b }, { rowId: second.id, columnId: c });
  let table = applyCellTemplate(merged, template, a, first.id);
  table = updateCellSections(table, a, first.id, [{ id: "one", values: {}, extraRows: ["Remove answer"] }]);
  table = applyCellTemplate(table, newHomeworkTemplate("two"), c, second.id);
  const data = { table, text: tablePlainText(table), borderWidth: 2 };
  const original = structuredClone(data);
  const entireTable = readTable(table);
  assert.equal(templatedCellCount(entireTable), 2);
  const result = removeAppliedTemplateData(data, { entireTable });
  const cleared = readTable(result.table);
  assert.equal(templatedCellCount(cleared), 0);
  assert.deepEqual(cleared.rows[0].cells, ["", "Keep notes", ""]);
  assert.deepEqual(cleared.rows[0].richCells, { [b]: first.richCells[b] });
  assert.equal(cleared.rows[0].label, first.label);
  assert.deepEqual(cleared.columns, entireTable.columns);
  assert.deepEqual(cleared.merges, entireTable.merges);
  assert.deepEqual(cleared.rows[2], entireTable.rows[2]);
  assert.equal(result.borderWidth, 2);
  assert.equal(result.text, tablePlainText(cleared));
  assert.match(String(result.text), /Keep notes[\s\S]*Plain cell[\s\S]*Footer/);
  assert.doesNotMatch(String(result.text), /Extra text|Remove answer/);
  assert.deepEqual(data, original);
  assert.equal(removeAppliedTemplateData(result, { entireTable: cleared }), result);
});

test("headers, row labels and the corner have portable independent templates and clear together", () => {
  let table = createTable(2, 2);
  table.showRowLabels = true;
  table.rows[0].label = "Keep until cleared";
  const template = newHomeworkTemplate("headings");
  const column = table.columns[0].id, row = table.rows[0].id;
  const targets = [[TABLE_LABEL, TABLE_HEADER, "Corner"], [column, TABLE_HEADER, "Heading"], [TABLE_LABEL, row, "Row label answer"]];
  for (const [c, r, text] of targets) {
    table = applyCellTemplate(table, template, c, r);
    table = updateCellSections(table, c, r, [{ id: "first", values: { question: { text } }, extraRows: [] }]);
  }
  const saved = readTable(JSON.parse(JSON.stringify(table)));
  const design = tableTemplateDesign(saved);
  assert.equal(templatedCellCount(saved), 3);
  const transposed = convertTableLayout(saved, { kind: "transpose" }).table!;
  assert.equal(cellSections(transposed, TABLE_LABEL, transposed.rows[0].id)[0].values.question.text, "Heading");
  assert.equal(cellSections(transposed, transposed.columns[0].id, TABLE_HEADER)[0].values.question.text, "Row label answer");
  assert.equal(cellSections(transposed, TABLE_LABEL, TABLE_HEADER)[0].values.question.text, "Corner");
  for (const [c, r, text] of targets) {
    assert.equal(cellSections(saved, c, r)[0].values.question.text, text);
    assert.ok(tablePlainText(saved).includes(text));
    assert.deepEqual(cellSections(design, c, r)[0].values, {});
  }
  const single = removeCellTemplate(saved, column, TABLE_HEADER);
  assert.equal(templatedCellCount(single), 2);
  assert.equal(single.columns[0].name, "");
  assert.equal(single.rows[0].label, "Keep until cleared");
  const data = { table: saved };
  const cleared = normalizeTable(removeAppliedTemplateData(data, { entireTable: readTable(saved) }).table);
  assert.equal(templatedCellCount(cleared), 0);
  assert.equal(cleared.rows[0].label, "");
  assert.equal(cleared.columns[1].name, "Column 2");
});

test("whole-table confirmation is specific to the reviewed snapshot, including legacy column templates", () => {
  const table = createTable(2, 2);
  table.columns[0].card = { template: newHomeworkTemplate("legacy"), independent: true,
    sections: [{ id: "legacy", values: {}, extraRows: ["Old answer"] }] };
  const entireTable = readTable(table);
  const changed = { table: structuredClone(table) };
  changed.table.rows[0].cells[0] = "Later edit";
  assert.equal(removeAppliedTemplateData(changed, { entireTable }), changed);
  assert.equal(templatedCellCount(entireTable), 1);
  const result = removeAppliedTemplateData({ table }, { entireTable });
  const reloaded = readTable(JSON.parse(JSON.stringify(result.table)));
  assert.equal(templatedCellCount(reloaded), 0);
  assert.equal(reloaded.columns[0].card, undefined);
  assert.doesNotMatch(tablePlainText(reloaded), /Old answer/);
});

test("cell vertical alignment survives normalization for labels, headers and body cells", () => {
  const table = createTable(2, 2);
  table.showRowLabels = true;
  const row = table.rows[0].id, column = table.columns[0].id;
  table.cellVerticalAlign = { [row]: { [TABLE_LABEL]: "middle", [column]: "bottom" }, [TABLE_HEADER]: { [column]: "middle" }, missing: { [column]: "bottom" } };
  const normalized = normalizeTable(JSON.parse(JSON.stringify(table)));
  assert.equal(normalized.cellVerticalAlign?.[row]?.[TABLE_LABEL], "middle");
  assert.equal(normalized.cellVerticalAlign?.[row]?.[column], "bottom");
  assert.equal(normalized.cellVerticalAlign?.[TABLE_HEADER]?.[column], "middle");
  assert.equal(normalized.cellVerticalAlign?.missing, undefined);
  assert.equal(normalized.cellVerticalAlign?.[table.rows[1].id], undefined);
});
