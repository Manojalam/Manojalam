import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { parseHTML } from "linkedom";
import ts from "typescript";

const require = createRequire(import.meta.url);
const { window } = parseHTML("<!doctype html><html><body><div id='root'></div></body></html>");
globalThis.window = window;
globalThis.document = window.document;
globalThis.HTMLElement = window.HTMLElement;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const React = await import("react");
const { createRoot } = await import("react-dom/client");
const { create } = await import("zustand");
const useCanvasStore = create(() => ({
  board: { id: "board-a", accessRole: "editor", userId: "owner" }, recoveryUserId: "user", saveStatus: "saved", saveError: null,
  saveConflict: false, backupStatus: "idle",
}));
let identityReads = 0;
const backupReads = [];
let pendingRead;
const backup = id => ({ id: `user:${id}`, pending: true, savedAt: "2026-12-10T00:00:00Z", board: { id, content: { nodes: [{ id: "kept" }] } } });
const exports = {};
const code = ts.transpileModule(readFileSync("src/components/canvas/BoardSaveRecovery.tsx", "utf8"), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText;
new Function("require", "exports", code)(name => {
  if (name === "@/store/canvas-store") return { useCanvasStore };
  if (name === "@/lib/storage/board-backup") return {
    backupKey: (user, id) => `${user}:${id}`,
    readBoardBackup: async key => {
      backupReads.push(key);
      return pendingRead ? pendingRead.promise : backup(key.split(":")[1]);
    },
    saveErrorMessage: error => error.message,
  };
  if (name === "@/lib/storage/board-store") return { getRecoveryUserId: async () => { identityReads++; throw new TypeError("Failed to fetch"); } };
  if (name === "@/lib/export") return { downloadJson() {} };
  if (name === "@/lib/config") return { BOARD_CONTENT_VERSION: 1 };
  return require(name);
}, exports);
const root = createRoot(document.getElementById("root"));
const update = async patch => React.act(async () => { useCanvasStore.setState(patch); });
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};
try {
  await React.act(async () => { root.render(React.createElement(exports.BoardSaveRecovery)); });
  const normalCycle = [
    { saveStatus: "unsaved", backupStatus: "pending" },
    { backupStatus: "saved" },
    { saveStatus: "saving" },
    { saveStatus: "saved" },
  ];
  for (let cycle = 0; cycle < 5; cycle++) for (const state of normalCycle) await update(state);
  assert.equal(identityReads, 0, "healthy editing and autosave need no recovery identity lookups");
  assert.deepEqual(backupReads, [], "healthy editing and autosave must not deserialize full-board backups");
  assert.equal(document.querySelector('[role="alert"]'), null);

  await update({ saveStatus: "error", saveError: "Network unavailable" });
  assert.deepEqual(backupReads, ["user:board-a"], "a shared board reads the editor's own recovery copy");
  assert.equal(identityReads, 0, "an offline recovery lookup must not need a token refresh");
  assert.match(document.body.textContent, /Unsynced local backup/);
  assert.match(document.body.textContent, /Download local backup/);
  await update({ backupStatus: "pending" });
  await update({ backupStatus: "saved" });
  assert.equal(backupReads.length, 3, "a changed recovery copy refreshes while an error remains visible");
  await update({ saveStatus: "saved", saveError: null });
  assert.equal(document.querySelector('[role="alert"]'), null, "successful saving clears the old recovery banner");
  assert.equal(backupReads.length, 3, "clearing a recovery problem performs no extra read");

  pendingRead = deferred();
  await update({ saveStatus: "unsaved", saveConflict: true });
  assert.equal(backupReads.length, 4, "a conflict loads recovery even before saveStatus is error");
  await update({ saveConflict: false, saveStatus: "saved" });
  await React.act(async () => { pendingRead.resolve(backup("board-a")); });
  assert.equal(document.querySelector('[role="alert"]'), null, "a late read cannot revive a resolved problem");

  pendingRead = deferred();
  await update({ saveStatus: "error", saveError: "Network unavailable" });
  const oldRead = pendingRead;
  pendingRead = null;
  await update({ board: { id: "board-b", accessRole: "owner" }, saveStatus: "saved", saveError: null });
  await React.act(async () => { oldRead.reject(new Error("Old board read failed")); });
  assert.equal(useCanvasStore.getState().saveError, null, "a late failure from an old board cannot damage the new board's status");
  assert.equal(document.querySelector('[role="alert"]'), null);

  pendingRead = deferred();
  await update({ saveStatus: "error", saveError: "Original save error", backupStatus: "saved" });
  const readCount = backupReads.length;
  await React.act(async () => { pendingRead.reject(new Error("IndexedDB unavailable")); });
  assert.equal(useCanvasStore.getState().saveError, "Original save error");
  assert.equal(useCanvasStore.getState().backupStatus, "saved", "lookup errors cannot rewrite the earlier write result");
  assert.match(document.body.textContent, /Original save error/);
  assert.match(document.body.textContent, /Could not read the local backup/);
  assert.doesNotMatch(document.body.textContent, /copy is saved|copy is preserved|Download local backup/);
  assert.equal(backupReads.length, readCount, "a failed read must not trigger another lookup by changing the write status");
  await update({ saveStatus: "saved", saveError: null });
  assert.equal(document.querySelector('[role="alert"]'), null);

  pendingRead = deferred();
  await update({ saveStatus: "error", saveError: "Offline", backupStatus: "saved" });
  await React.act(async () => { pendingRead.resolve(null); });
  assert.match(document.body.textContent, /Local backup is not confirmed/);
  assert.doesNotMatch(document.body.textContent, /copy is saved|Download local backup/);
  pendingRead = null;
  await update({ recoveryUserId: "other-user" });
  assert.equal(backupReads.at(-1), "other-user:board-b");
  assert.equal(identityReads, 0);
  console.log(`PASS: 20 healthy autosave transitions caused 0 recovery reads; save failures/conflicts still load and refresh backups; resolved and old-board requests stay cancelled (${backupReads.length} expected problem reads).`);
} finally {
  await React.act(async () => { root.unmount(); });
}
