import assert from "node:assert/strict";
import test from "node:test";
import { sourceSutraMeanings, SUTRA_MEANING_SOURCE } from "./sutra-meanings";

test("only labelled Siddhānta Kaumudī openings become source meanings", () => {
  assert.deepEqual(sourceSutraMeanings({
    data: { "1.3.1": "क्रियावाचिनो भ्वादयो धातुसंज्ञाः स्युः ॥", "1.3.3": "Old Kāśikā", "1.3.5": "Full commentary" },
    sources: { "1.3.1": SUTRA_MEANING_SOURCE, "1.3.3": "kashika-first-sentence", "1.3.5": "kaumudi" },
  }), { "1.3.1": "क्रियावाचिनो भ्वादयो धातुसंज्ञाः स्युः ॥" });
});

test("missing, empty, malformed and uncredited entries are omitted", () => {
  assert.deepEqual(sourceSutraMeanings({
    data: { "1.3.1": "uncredited", "1.3.2": " ", "1.3.3": null, "1.3.4": 42, bad: "wrong number" },
    sources: Object.fromEntries(["1.3.2", "1.3.3", "1.3.4", "bad"].map(key => [key, SUTRA_MEANING_SOURCE])),
  }), {});
});

test("invalid payloads report a load error instead of pretending a source was found", () => {
  for (const payload of [null, [], {}, { data: {} }, { data: [], sources: {} }]) {
    assert.throws(() => sourceSutraMeanings(payload), /Invalid/);
  }
});
