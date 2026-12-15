import assert from "node:assert/strict";
import test from "node:test";

import { normalizeAppSettings } from "./app-settings";

test("hydrates old app preferences with a validated global color palette", () => {
  const settings = normalizeAppSettings({
    theme: "dark",
    customColors: ["#AABBCC", "invalid", "#aabbcc", "#123456"],
  });

  assert.equal(settings.theme, "dark");
  assert.equal(settings.autosaveEnabled, true);
  assert.deepEqual(settings.customColors, ["#aabbcc", "#123456"]);
});

test("retiring per-keystroke template previews leaves autosave and other preferences alone", () => {
  for (const liveTemplateSync of [true, false]) {
    const previous = { liveTemplateSync, autosaveEnabled: false, theme: "dark" };
    const saved = normalizeAppSettings(previous);
    assert.equal("liveTemplateSync" in saved, false);
    assert.equal(saved.autosaveEnabled, false);
    assert.equal(saved.theme, "dark");
    assert.equal(previous.liveTemplateSync, liveTemplateSync);
  }
});

test("meaning preferences default below at 80 percent and validate saved custom meanings", () => {
  const defaults = normalizeAppSettings({});
  assert.equal(defaults.sutraMeaningPosition, "below");
  assert.equal(defaults.sutraMeaningScale, 80);
  const saved = normalizeAppSettings({ sutraMeaningPosition: "beside", sutraMeaningScale: 70, sutraCustomMeanings: { "1.2.13": "My meaning", bad: "invalid", "1.1.1": 5 } });
  assert.equal(saved.sutraMeaningPosition, "beside");
  assert.equal(saved.sutraMeaningScale, 70);
  assert.deepEqual(saved.sutraCustomMeanings, { "1.2.13": "My meaning" });
  assert.equal(normalizeAppSettings({ sutraMeaningScale: NaN }).sutraMeaningScale, 80);
});
