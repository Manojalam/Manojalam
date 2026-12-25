import assert from "node:assert/strict";
import test from "node:test";
import { appendSutra } from "./append-sutra";
import { newHomeworkTemplate } from "./card-templates";
import { valueKey } from "./field-occurrences";
import { inlineRows } from "./inline-template";
import { createTable } from "./table";
import { planTableRowDeletion, rowSutraChoices } from "./table-template-rows";

const delimiter = " / ";
const target = "भूवादयो धातवः १.३.१";
const other = "परोक्षे लिट् ३.२.११५";

test("sūtra choices follow repeated multipart fields, deduplicating individual numbers in both scripts", () => {
  const template = newHomeworkTemplate("multipart");
  const row = template.rows[1];
  row.fields = [{ id: "pair", kind: "multipart", label: "Pair", color: "", parts: row.fields }];
  const values = {
    pair: { text: "", occurrenceIds: ["second"] },
    sutram: { text: other + delimiter + target },
    [valueKey("sutram", "second")]: { text: "1.3.1, १.३.१०" },
    [valueKey("example", "second")]: { text: "2.3.4" },
  };
  assert.deepEqual(rowSutraChoices([{ row, values }], delimiter).map(choice => choice.label), [other, target, "१.३.१०"]);
});

test("sūtra deletion follows exact references across positions, repeated rows and sections and counts a row once", () => {
  const table = createTable(1, 3);
  const [a, b, c] = table.columns.map(column => column.id);
  const template = newHomeworkTemplate("practice");
  const first = { id: "first", values: { sutram: { text: other + delimiter + target + delimiter + target } }, extraRows: [target] };
  table.rows[0].templates = {
    [a]: { template, sections: [first] },
    [b]: { template, sections: [
      { id: "steps", values: { sutram: { text: other } }, extraRows: [], rowOrder: ["copy", "answer_row", "question_row"],
        rowRepeats: [{ id: "copy", rowId: "answer_row", values: { sutram: { text: "1.3.1" } } }] },
      { id: "last", values: { explanation_sutra: { text: "भूवादयो धातवः", href: "https://ashtadhyayi.com/sutraani/1/3/1" } }, extraRows: [] },
    ] },
    [c]: { template, sections: [{ id: "keep", values: {
      question: { text: target }, sutram: { text: "1.3.10" },
      explanation_sutra: appendSutra(undefined, { text: other, href: "https://ashtadhyayi.com/sutraani/3/2/115", meaning: target }),
    }, extraRows: [] }] },
  };
  const original = structuredClone(table);
  const [, choice] = rowSutraChoices(inlineRows(template, [first]), delimiter);
  const plan = planTableRowDeletion(table, new Set([2]), [], { key: choice.key, delimiter });
  assert.deepEqual([plan.cellCount, plan.rowCount, plan.templateCount], [2, 3, 1]);
  const cells = plan.table.rows[0].templates!;
  assert.deepEqual(cells[a].sections[0].deletedRowIds, ["answer_row"]);
  assert.deepEqual(cells[a].sections[0].extraRows, [target]);
  assert.deepEqual(cells[b].sections[0].rowRepeats, []);
  assert.deepEqual(cells[b].sections[0].rowOrder, ["answer_row", "question_row"]);
  assert.equal(cells[b].sections[0].deletedRowIds, undefined);
  assert.deepEqual(cells[b].sections[1].deletedRowIds, ["explanation_row"]);
  assert.equal(cells[c], table.rows[0].templates[c]);
  assert.deepEqual(table, original);
  assert.equal(planTableRowDeletion(plan.table, new Set([2]), [], { key: choice.key, delimiter }).table, plan.table);
});

test("unnumbered sūtra labels require a full match and work without row numbers", () => {
  const table = createTable(1, 1);
  const column = table.columns[0].id;
  const template = newHomeworkTemplate("plain");
  const section = { id: "one", values: { sutram: { text: "लिट्" }, explanation_sutra: { text: "परोक्षे लिट्" } }, extraRows: [] };
  table.rows[0].templates = { [column]: { template, sections: [section] } };
  const [choice] = rowSutraChoices(inlineRows(template, [section]), delimiter);
  const result = planTableRowDeletion(table, new Set(), [], { key: choice.key, delimiter });
  assert.deepEqual(result.table.rows[0].templates![column].sections[0].deletedRowIds, ["answer_row"]);
});
