import assert from "node:assert/strict";
import test from "node:test";
import { PendingTemplateEdits, RichTextContentSync, TextEditingSessions } from "./text-editing-session";

test("rapid edits commit only the latest document after a pause or editor change", t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const edits = new PendingTemplateEdits();
  const a = {}, b = {};
  const commits: string[] = [];
  const type = (owner: object, value: string) => edits.schedule(owner, () => commits.push(value), () => false);
  type(a, "भ");
  t.mock.timers.tick(200);
  type(a, "भू");
  t.mock.timers.tick(200);
  assert.deepEqual(commits, []);
  t.mock.timers.tick(150);
  assert.deepEqual(commits, ["भू"]);
  type(a, "भूवादयो");
  type(b, "धातवः");
  edits.flush(a);
  assert.deepEqual(commits, ["भू", "भूवादयो"]);
  edits.flush();
  t.mock.timers.tick(3000);
  assert.deepEqual(commits, ["भू", "भूवादयो", "धातवः"]);
});

test("continuous input reaches autosave, and a composition waits for the keyboard", t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const edits = new PendingTemplateEdits();
  const owner = {};
  const commits: number[] = [];
  for (let i = 0; i < 10; i++) {
    edits.schedule(owner, () => commits.push(i), () => false);
    t.mock.timers.tick(200);
  }
  assert.deepEqual(commits, [9]);
  let composing = true;
  edits.schedule(owner, () => commits.push(10), () => composing);
  t.mock.timers.tick(350);
  assert.deepEqual(commits, [9]);
  composing = false;
  t.mock.timers.tick(100);
  assert.deepEqual(commits, [9, 10]);
});

test("matrix reflows coalesce until the last editor in that matrix closes", () => {
  const sessions = new TextEditingSessions();
  const closeA = sessions.begin("a");
  const closeB = sessions.begin("b");
  let reflows = 0;
  for (let i = 0; i < 50; i++) {
    assert.equal(sessions.defer("root", ["root", "a", "b"], () => reflows++), true);
  }
  assert.equal(sessions.defer("other", ["other"], () => reflows++), false);
  assert.equal(reflows, 0);
  closeA();
  assert.equal(reflows, 0);
  closeB();
  assert.equal(reflows, 1);
  closeB();
  assert.equal(reflows, 1);
  assert.equal(sessions.defer("root", ["root", "a"], () => reflows++), false);
});

test("duplicate editor mounts release independently", () => {
  const sessions = new TextEditingSessions();
  const first = sessions.begin("cell");
  const second = sessions.begin("cell");
  let reflows = 0;
  sessions.defer("root", ["cell"], () => reflows++);
  first();
  assert.equal(reflows, 0);
  second();
  assert.equal(reflows, 1);
});

test("delayed parent echoes cannot replace newer typed words", () => {
  const sync = new RichTextContentSync("<p>Start</p>");
  sync.emitted("<p>Start one</p>");
  sync.emitted("<p>Start one two</p>");
  assert.equal(sync.shouldApply("<p>Start</p>", "<p>Start one two</p>", false), false);
  assert.equal(sync.shouldApply("<p>Start one</p>", "<p>Start one two</p>", false), false);
  assert.equal(sync.shouldApply("<p>Start one two</p>", "<p>Start one two three</p>", false), false);
});

test("IME drafts survive echoes and external changes wait for composition", () => {
  const sync = new RichTextContentSync("");
  sync.emitted("<p>??</p>");
  assert.equal(sync.shouldApply("<p>??</p>", "<p>??????</p>", true), false);
  assert.equal(sync.shouldApply("<p>??</p>", "<p>??????</p>", false), false);
  assert.equal(sync.shouldApply("<p>External</p>", "<p>??????</p>", true), false);
  assert.equal(sync.shouldApply("<p>External</p>", "<p>??????</p>", false), true);
});

test("external undo, redo, clearing, and formatting still update the editor", () => {
  const sync = new RichTextContentSync("<p>one</p>");
  sync.emitted("<p>two</p>");
  assert.equal(sync.shouldApply("<p>two</p>", "<p>two</p>", false), false);
  assert.equal(sync.shouldApply("<p>one</p>", "<p>two</p>", false), true);
  assert.equal(sync.shouldApply("<p>two</p>", "<p>one</p>", false), true);
  assert.equal(sync.shouldApply("<p><strong>two</strong></p>", "<p>two</p>", false), true);
  assert.equal(sync.shouldApply("", "<p><strong>two</strong></p>", false), true);
});

test("typing echoes and IME drafts avoid serializing the editor again", () => {
  const sync = new RichTextContentSync("<p>Start</p>");
  let serializations = 0;
  const current = () => { serializations++; return "<p>Start one</p>"; };
  sync.emitted("<p>Start one</p>");
  assert.equal(sync.shouldApply("<p>Start</p>", current, false), false);
  assert.equal(sync.shouldApply("<p>Start one</p>", current, false), false);
  assert.equal(sync.shouldApply("<p>External</p>", current, true), false);
  assert.equal(serializations, 0);
  assert.equal(sync.shouldApply("<p>External</p>", current, false), true);
  assert.equal(serializations, 1);
});
