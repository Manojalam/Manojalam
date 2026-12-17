import assert from "node:assert/strict";
import test from "node:test";
import { customExportFilename } from "./filename";

test("use the existing automatic name if there is no usable custom name", () => {
  for (const value of [undefined, "", "  ", " .. ", ".pdf", "/?*"]) {
    assert.equal(customExportFilename(value, "pdf"), undefined);
  }
});

test("keep spaces, Devanagari and numbered sections while using the chosen extension once", () => {
  assert.equal(customExportFilename("  गृहकार्यम् १.३.१.PDF  ", "pdf"), "गृहकार्यम् १.३.१.pdf");
  assert.equal(customExportFilename("Lesson.pdf", "png"), "Lesson.png");
  assert.equal(customExportFilename("Photo.JPEG", "jpg"), "Photo.jpg");
  assert.equal(customExportFilename("Slides.pptx.pptx", "pptx"), "Slides.pptx");
  assert.equal(customExportFilename("Draft.vidyamap.json", "vidyamap.json"), "Draft.vidyamap.json");
  assert.equal(customExportFilename("Draft.json", "vidyamap.json"), "Draft.vidyamap.json");
});

test("custom file names cannot supply a path or a reserved device name", () => {
  assert.equal(customExportFilename("1:2/3?", "html"), "1-2-3-.html");
  assert.equal(customExportFilename("A\\B*", "txt"), "A-B-.txt");
  assert.equal(customExportFilename("NUL", "md"), "_NUL.md");
});
