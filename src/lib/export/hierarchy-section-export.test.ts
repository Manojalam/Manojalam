import assert from "node:assert/strict";
import test from "node:test";

import { hierarchySectionDownloadFilename } from "./hierarchy-section-export";

test("creates ordered and filesystem-safe hierarchy section filenames", () => {
  assert.equal(
    hierarchySectionDownloadFilename(
      "Sandhi chart.png",
      { index: 1, label: "Second / branch: vowels?" },
      3,
      "png"
    ),
    "Sandhi-chart-02-Second-branch-vowels.png"
  );
});

test("a custom export name keeps the section number and label for each file", () => {
  const name = (index: number, filename: string) =>
    hierarchySectionDownloadFilename("My board", { index, label: "Lesson 1" }, 2, "png", filename);
  assert.equal(name(0, "पाठ १.png"), "पाठ १-01-Lesson-1.png");
  assert.equal(name(1, "पाठ १.png"), "पाठ १-02-Lesson-1.png");
  assert.equal(name(1, "   "), "My-board-02-Lesson-1.png");
});
