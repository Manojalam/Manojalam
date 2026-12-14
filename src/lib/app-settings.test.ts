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

test("live template sync defaults on for older preferences and remembers opting out independently of autosave", () => {
  assert.equal(normalizeAppSettings({}).liveTemplateSync, true);
  assert.equal(normalizeAppSettings({ liveTemplateSync: "false" }).liveTemplateSync, true);
  const saved = normalizeAppSettings({ liveTemplateSync: false });
  assert.equal(normalizeAppSettings(JSON.parse(JSON.stringify(saved))).liveTemplateSync, false);
  assert.equal(saved.autosaveEnabled, true);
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
