import assert from "node:assert/strict";
import { test } from "node:test";
import { nextSearchIndex, searchOccurrenceText, orderSearchResults, searchScopeIds, selectedSearchCells } from "./search-navigation";
import { searchTextOffsets } from "./search-highlight";

test("cell scope follows a single selected table and expands each merged cell just once", () => {
  const node = { id: "t", type: "table", position: { x: 0, y: 0 }, data: { table: {
    columns: [{ id: "a", name: "A" }, { id: "b", name: "B" }],
    rows: [{ id: "r", cells: ["1", "2"] }, { id: "s", cells: ["3", "4"] }],
    merges: [{ rowIds: ["r"], columnIds: ["a", "b"] }],
  } } };
  const first = { nodeId: "t", rowId: "r", columnId: "a" };
  const second = { ...first, columnId: "b" };
  const third = { ...first, rowId: "s" };
  const ui = { wholeTableNodeId: null, selectedTableCell: null, selectedTableCells: [first, second, third] };
  const scope = selectedSearchCells(node, ui);
  assert.deepEqual(scope, { nodeId: "t", count: 2, cells: [
    { rowId: "r", columnId: "a" }, { rowId: "r", columnId: "b" }, { rowId: "s", columnId: "a" },
  ] });
  assert.equal(selectedSearchCells(node, { ...ui, selectedTableCell: second })?.count, 1);
  assert.deepEqual(selectedSearchCells(node, { ...ui, selectedTableCell: { ...first, rowId: "deleted" } })?.cells, []);
  assert.equal(selectedSearchCells(node, { ...ui, wholeTableNodeId: "t" }), undefined);
  assert.equal(selectedSearchCells({ ...node, id: "other" }, ui), undefined);
  assert.equal(selectedSearchCells(undefined, ui), undefined);
});

test("next and previous wrap, including one or no matches", () => {
  assert.equal(nextSearchIndex(2, 1, 3), 0);
  assert.equal(nextSearchIndex(0, -1, 3), 2);
  assert.equal(nextSearchIndex(0, 1, 1), 0);
  assert.equal(nextSearchIndex(0, -1, 1), 0);
  assert.equal(nextSearchIndex(0, 1, 0), -1);
});
test("count rendered occurrences, not duplicate rich/plain caches", () => {
  const shape = { text: "word word", richText: "<p>word <strong>word</strong></p>" };
  assert.equal(searchTextOffsets(searchOccurrenceText(shape), "word").length, 2);
  const table = { text: "word word", table: { columns: [{ id: "c", name: "Heading" }], rows: [{ id: "r", cells: ["word word"], richCells: { c: "<p>word word</p>" } }] } };
  assert.equal(searchTextOffsets(searchOccurrenceText(table), "word").length, 2);
});

test("matches follow top-to-bottom then left-to-right order, not creation order", () => {
  const nodes = [
    { id: "bottom", position: { x: 0, y: 500 }, data: {} },
    { id: "right", position: { x: 500, y: 100 }, data: {} },
    { id: "left", position: { x: 0, y: 100 }, data: {} },
    { id: "top", position: { x: 800, y: 0 }, data: {} },
  ];
  const ids = nodes.map(node => node.id);
  assert.deepEqual(orderSearchResults(ids, nodes, []), ["top", "left", "right", "bottom"]);
  assert.deepEqual(orderSearchResults([...ids].reverse(), [...nodes].reverse(), []), ["top", "left", "right", "bottom"]);
  assert.deepEqual(ids, ["bottom", "right", "left", "top"]);
});
test("uses board coordinates for nested nodes and non-default origins", () => {
  const nodes = [
    { id: "group", position: { x: 100, y: 1000 }, data: {} },
    { id: "nested", parentId: "group", position: { x: 0, y: 0 }, data: {} },
    { id: "visible-first", position: { x: 0, y: 500 }, data: {} },
    { id: "centered", position: { x: 0, y: 600 }, width: 100, height: 400, origin: [0.5, 0.5] as [number, number], data: {} },
  ];
  assert.deepEqual(orderSearchResults(["nested", "visible-first", "centered"], nodes, []), ["centered", "visible-first", "nested"]);
});

test("finishes each matrix/section before the adjacent section", () => {
  const nodes = [
    { id: "left", position: { x: 0, y: 0 }, data: {} },
    { id: "right", position: { x: 600, y: 0 }, data: {} },
    { id: "left-lower", position: { x: 0, y: 500 }, data: { parentId: "left" } },
    { id: "right-upper", position: { x: 600, y: 100 }, data: { parentId: "right" } },
    { id: "left-upper", position: { x: 0, y: 100 }, data: { parentId: "left" } },
    { id: "right-lower", position: { x: 600, y: 500 }, data: { parentId: "right" } },
  ];
  const matches = ["right-upper", "left-lower", "right-lower", "left-upper"];
  assert.deepEqual(orderSearchResults(matches, nodes, []), ["left-upper", "left-lower", "right-upper", "right-lower"]);
  assert.deepEqual([...searchScopeIds(["left"], nodes)].sort(), ["left", "left-lower", "left-upper"]);
  assert.deepEqual([...searchScopeIds(["left-lower"], nodes)], ["left-lower"]);
});
test("selection scope includes nested children and linked notes without escaping into other sections", () => {
  const nodes = [
    { id: "frame", position: { x: 0, y: 0 }, data: {} },
    { id: "image", parentId: "frame", position: { x: 0, y: 0 }, data: {} },
    { id: "note", position: { x: 200, y: 0 }, data: { noteForNodeId: "image" } },
    { id: "elsewhere", position: { x: 300, y: 0 }, data: {} },
  ];
  assert.deepEqual([...searchScopeIds(["frame"], nodes)].sort(), ["frame", "image", "note"]);
});
