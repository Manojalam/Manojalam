import assert from "node:assert/strict";
import test from "node:test";
import { sutraMeaningFontSize } from "./sutra-meaning-size";

test("new meanings inherit 80% instead of freezing the old object size", () => {
  assert.equal(sutraMeaningFontSize(undefined), "80%");
  assert.equal(sutraMeaningFontSize(null), "80%");
  assert.equal(sutraMeaningFontSize(""), "80%");
});

test("explicit and relative sūtra sizes retain their units and ratio", () => {
  for (const [input, expected] of [["24px", "19.2px"], ["125%", "100%"], ["1.5em", "1.2em"], ["2rem", "1.6rem"], ["20pt", "16pt"]]) {
    assert.equal(sutraMeaningFontSize(input), expected);
  }
  assert.equal(sutraMeaningFontSize("20px", 70), "14px");
});
