import assert from "node:assert/strict";
import test from "node:test";
import { customExportFilename, exportNameOverride } from "./filename";
import { visualExportTitle } from "./selection-title";

const selection = { kind: "selection" as const, nodeIds: ["one"] };
const node = (data: Record<string, unknown>, type = "shape") => ({ id: "one", type, data, position: { x: 0, y: 0 } });

test("only use a table's authored heading or title, never the column names, answers or footer", () => {
  const columns = [{ id: "a", name: "Column name" }];
  const rows = [
    { id: "h", header: true, cells: ["Body styled as heading"] },
    { id: "f", footer: true, cells: ["Footer"] },
  ];
  const table = { columns, rows, showRowLabels: true };
  const data = { table, text: "Column name\nBody styled as heading\nFooter" };
  const name = (row: Record<string, unknown>) => visualExportTitle(selection,
    [node({ ...data, table: { ...table, rows: [{ id: "title", aboveHeader: true, ...row }, ...rows] } }, "table")], "Board title");
  assert.equal(name({ label: "कौमुदी ४६४", cells: ["Other"] }), "कौमुदी ४६४");
  assert.equal(name({ cells: ["अभ्यास\nDetails"] }), "अभ्यास");
  assert.equal(visualExportTitle(selection, [node(data, "table")], "Board title"), "Board title");
  assert.equal(visualExportTitle(selection, [node({ ...data, title: "Title" }, "table")], "Board title"), "Title");
});

test("use a short title or first line for one object, a branch or frame, with a board fallback", () => {
  const title = (data: Record<string, unknown>) => visualExportTitle(selection, [node(data)], "My board");
  assert.equal(title({ title: "My heading", text: "Many lines\nMore lines" }), "My heading");
  assert.equal(title({ title: " ", text: "\n पठति \nTwo\nThree" }), "पठति");
  assert.equal(title({ richText: "<p>My &amp; your <b>work</b></p><p>Notes</p>" }), "My & your work");
  assert.equal(title({ text: "This is a paragraph. ".repeat(20) }), "My board");
  assert.equal(title({ title: "अभ्यास ".repeat(12) }), "अभ्यास ".repeat(8).trim());
  const nodes = [node({ text: "Root\nMore", layoutMode: "matrix" })];
  assert.equal(visualExportTitle({ kind: "subtree", rootId: "one" }, nodes, "My board"), "Root");
  assert.equal(visualExportTitle({ kind: "frame", frameId: "one" }, nodes, "My board"), "Root");
  assert.equal(visualExportTitle({ kind: "board" }, nodes, "My board"), "My board");
  assert.equal(visualExportTitle({ kind: "selection", nodeIds: ["one", "two"] }, nodes, "My board"), "My board");
});

test("only edits to the suggested title override automatic naming", () => {
  const title = "कौमुदी ४६४ - अभ्यास - रूपाणि";
  assert.equal(exportNameOverride(title, title), undefined);
  assert.equal(exportNameOverride("   ", title), undefined);
  assert.equal(exportNameOverride("", title), undefined);
  assert.equal(exportNameOverride(title.replace(" - अभ्यास", ""), title), "कौमुदी ४६४ - रूपाणि");
});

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
