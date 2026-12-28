import assert from "node:assert/strict";
import { test } from "node:test";
import { parseHTML } from "linkedom";
import { boardSearchMatches, countSearchMatches, type SearchOptions } from "./board-search";
import { highlightBoardSearch, searchTextOffsets } from "./search-highlight";

test("maps Sanskrit matches and repeated words to original text", () => {
 const text = "गुणत्वम् तथा गुणत्वम्";
 assert.deepEqual(searchTextOffsets(text, "गुणत्वम्").map(([a,b]) => text.slice(a,b)), ["गुणत्वम्", "गुणत्वम्"]);
});
test("preserves offsets through Unicode normalization and collapsed spaces", () => {
 const text = "prefix s\u0301āstra   text suffix";
 const matches = searchTextOffsets(text, " ŚĀSTRA text ");
 assert.equal(matches.length, 1);
 assert.equal(text.slice(...matches[0]), "s\u0301āstra   text");
 assert.deepEqual(searchTextOffsets(text, "  "), []);
});

test("Sanskrit substring highlights exclude unsearched suffixes", () => {
 const text = "कृतिः प्रकृतिः";
 assert.deepEqual(searchTextOffsets(text, "कृति").map(([a,b]) => text.slice(a,b)), ["कृति", "कृति"]);
});

test("whole words respect Devanagari signs, punctuation, joiners and Unicode letters", () => {
  const text = "कृति, प्रकृति कृतिः कृतिं कृति् कृतिम् (कृति) [कृति]। कृति१ कृति_ कृति\u200dक कृति\u200cक 𐐀कृति कृति𐐀";
  const options = { wholeWord: true };
  assert.deepEqual(searchTextOffsets(text, "कृति", options).map(pair => text.slice(...pair)), ["कृति", "कृति", "कृति"]);
  assert.equal(countSearchMatches(text, "कृति", options), 3);
  assert.equal(boardSearchMatches("तिप् इति ति॑", "ति", options), false);
  assert.equal(boardSearchMatches("धातु + ति [ १.२.५ ]", "ति", options), true);
  assert.equal(boardSearchMatches("१.२.५४", "१.२.५", options), false);
  assert.equal(boardSearchMatches("क्\u200dष", "ष", options), false);
  assert.equal(boardSearchMatches("क्\u200dष", "क्", options), false);
});

test("whole phrases and case filters agree across counts, object search and original offsets", () => {
  const text = "Śāstra   Text! śāstra text s\u0301āstra\tText śāstra textbook";
  const cases: [SearchOptions, number][] = [[{}, 4], [{ wholeWord: true }, 3], [{ matchCase: true }, 1],
    [{ wholeWord: true, matchCase: true }, 1]];
  for (const [options, count] of cases) {
    assert.equal(countSearchMatches(text, "śāstra Text", options), count);
    assert.equal(searchTextOffsets(text, "śāstra Text", options).length, count);
    assert.equal(boardSearchMatches(text, "ŚĀSTRA TEXT", options), !options.matchCase);
  }
  assert.deepEqual(searchTextOffsets("xa a a", "a a", { wholeWord: true }), [[3, 6]]);
  assert.deepEqual(searchTextOffsets("abc", " ", { wholeWord: true }), []);
});

test("cell highlights respect exact addresses, rendered order and field scope", () => {
  const { document } = parseHTML(`<html><body><table>
    <tr><th data-cell-row="$table-header" data-cell-column="one">पठ्</th></tr>
    <tr><td data-cell-row="a" data-cell-column="b:c">पठ्</td>
        <td data-cell-row="a:b" data-cell-column="c">
          <div role="group" data-row="a:b" data-column="c">
            <span data-field-owner="card:lesson" data-field-label="root"><b>प</b>ठ्</span>
            <span data-field-owner="card:lesson" data-field-label="other">पठ्</span>
          </div>
          <div role="group" data-row="a:b" data-column="merged">पठ्</div>
        </td></tr>
  </table></body></html>`);
  // linkedom supplies the text nodes but has no browser range geometry.
  Object.assign(document, { createRange: () => ({
    startContainer: null as Text | null,
    endContainer: null as Text | null,
    setStart(node: Text) { this.startContainer = node; },
    setEnd(node: Text) { this.endContainer = node; },
    getClientRects: () => [{ width: 10, height: 10 }],
  }) });
  Object.assign(globalThis, { document, NodeFilter: { SHOW_TEXT: 4 } });
  const first = { rowId: "a:b", columnId: "c" };
  const cells = [first, { ...first, columnId: "merged" }, { rowId: "$table-header", columnId: "one" }];
  const matches = highlightBoardSearch(document.body, "पठ्", 0, undefined, cells);
  assert.deepEqual(matches.map(match => match.startContainer.parentElement?.tagName), ["TH", "B", "SPAN", "DIV"]);
  const field = highlightBoardSearch(document.body, "पठ्", 0, { templateId: "lesson", fieldId: "root" }, cells);
  assert.equal(field.length, 1);
  assert.equal(field[0].endContainer.parentElement?.getAttribute("data-field-label"), "root");
  assert.equal(highlightBoardSearch(document.body, "पठ्", 0, undefined, [first]).length, 2);
  assert.equal(highlightBoardSearch(document.body, "पठ्", 0, undefined, []).length, 0);
  assert.equal(highlightBoardSearch(document.body, "पठ्पठ्पठ्", 0, undefined, cells).length, 0);
});
