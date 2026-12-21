import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { IDBFactory } from "fake-indexeddb";
import ts from "typescript";

const source = readFileSync("src/lib/storage/board-backup.ts", "utf8");
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
function loadRecovery() {
  const exports = {};
  new Function("exports", code)(exports);
  return exports;
}
const { backupKey, canRetryBoardBackup, saveErrorMessage } = loadRecovery();

assert.equal(backupKey(null, "guest-example"), "guest:guest-example");
assert.equal(backupKey("editor", "cloud-board"), "editor:cloud-board");
assert.throws(() => backupKey(null, "cloud-board"), /Sign in/, "never put private data under the guest account");
for (const error of [
  new TypeError("Failed to fetch"),
  { code: "57014" },
  { code: "PT409", message: "Your local recovery copy is preserved." },
  { code: "40001", message: "Your local recovery copy is preserved." },
]) {
  assert.doesNotMatch(saveErrorMessage(error), /preserved|copy is saved/, "a server response cannot verify a device backup");
}

const cloud = { id: "cloud-board", storageMode: "supabase", updatedAt: "2026-12-07T12:00:00.123456+00:00" };
assert.equal(canRetryBoardBackup({ baseUpdatedAt: cloud.updatedAt }, cloud), true,
  "a pending draft based on the currently loaded cloud revision can retry");
assert.equal(canRetryBoardBackup({ baseUpdatedAt: "2026-12-07T11:59:00+00:00" }, cloud), false,
  "a newer cloud revision must not silently become an older draft's save baseline");
assert.equal(canRetryBoardBackup({ baseUpdatedAt: "2026-12-07T12:00:00.123455+00:00" }, cloud), false,
  "different PostgreSQL microsecond revisions must not collapse to the same JavaScript millisecond");
for (const baseUpdatedAt of [undefined, null, ""]) {
  assert.equal(canRetryBoardBackup({ baseUpdatedAt }, cloud), false,
    "an unverified or legacy cloud draft remains paused");
}
assert.equal(canRetryBoardBackup({ board: { updatedAt: cloud.updatedAt } }, cloud), false,
  "a legacy backup's board timestamp does not prove its acknowledged save baseline");
assert.equal(canRetryBoardBackup({}, { ...cloud, storageMode: undefined }), false,
  "unknown storage mode does not bypass cloud conflict protection");
assert.equal(canRetryBoardBackup({}, { ...cloud, storageMode: "local" }), true,
  "existing device-only recovery continues to work without cloud revision metadata");
assert.equal(canRetryBoardBackup({}, { ...cloud, id: "guest-example", storageMode: undefined }), true,
  "legacy guest boards remain recoverable locally");

console.log("PASS board recovery guard: matching revision, newer cloud, microseconds, legacy/unknown drafts, and local boards.");

const R1 = "2026-12-09T12:00:00.123456+00:00";
const R2 = "2026-12-09T12:00:01.123456+00:00";
const R3 = "2026-12-09T12:00:02.123456+00:00";
const key = "user:cloud-board";
const board = text => ({ ...cloud, title: text, updatedAt: R1, content: { nodes: [{ id: "note", data: { text } }], edges: [] } });
const reset = () => { globalThis.indexedDB = new IDBFactory(); return loadRecovery(); };

{
  const recovery = reset();
  const uploading = await recovery.writeBoardBackup(key, board("A: uploaded snapshot"), R1);
  const later = await recovery.writeBoardBackup(key, board("B: edited during upload"), R1);
  await recovery.acknowledgeBoardBackup(key, uploading.revision, { backup: uploading, updatedAt: R2 });
  const stored = await recovery.readBoardBackup(key);
  assert.deepEqual(stored, { ...later, baseUpdatedAt: R2 }, "own acknowledgement advances only the later draft's base, preserving all content, revision, time and pending status");
  assert.equal(canRetryBoardBackup(stored, { ...cloud, updatedAt: R2 }), true, "reload can safely recover B after A is accepted");
  assert.equal(canRetryBoardBackup(stored, { ...cloud, updatedAt: R3 }), false, "another cloud revision still pauses the pending draft");
  await recovery.acknowledgeBoardBackup(key, later.revision, { backup: later, updatedAt: R3 });
  assert.equal((await recovery.readBoardBackup(key)).pending, false, "the later draft is acknowledged only once its own upload succeeds");
}

{
  const firstTab = reset();
  const otherTab = loadRecovery();
  const uploading = await firstTab.writeBoardBackup(key, board("A: first tab upload"), R1);
  const otherDraft = await otherTab.writeBoardBackup(key, board("B: other tab edits"), R1);
  await firstTab.acknowledgeBoardBackup(key, uploading.revision, { backup: uploading, updatedAt: R2 });
  assert.deepEqual(await firstTab.readBoardBackup(key), otherDraft, "an acknowledgement must not rebase or acknowledge another tab's draft, even on the same base");
}

{
  const recovery = reset();
  const uploading = await recovery.writeBoardBackup(key, board("A: old runtime upload"), R1);
  const later = await recovery.writeBoardBackup(key, board("B: current pending draft"), R1);
  await loadRecovery().acknowledgeBoardBackup(key, uploading.revision, { backup: uploading, updatedAt: R2 });
  assert.deepEqual(await recovery.readBoardBackup(key), later, "a different runtime cannot claim an unknown upload as its own acknowledged chain");
  await recovery.acknowledgeBoardBackup(key, uploading.revision, { backup: structuredClone(uploading), updatedAt: R2 });
  assert.deepEqual(await recovery.readBoardBackup(key), later, "deserialized or legacy upload metadata alone does not prove ownership");
}

for (const base of [undefined, null, "", "unrelated-cloud-revision"]) {
  const recovery = reset();
  const uploading = await recovery.writeBoardBackup(key, board("A: confirmed upload"), R1);
  const later = await recovery.writeBoardBackup(key, board("B: unknown or unrelated base"), base);
  await recovery.acknowledgeBoardBackup(key, uploading.revision, { backup: uploading, updatedAt: R2 });
  assert.deepEqual(await recovery.readBoardBackup(key), later, "a local draft on an unknown or unrelated base must remain paused");
}

{
  const recovery = reset();
  const uploading = await recovery.writeBoardBackup(key, board("A: uploaded snapshot"), R1);
  const captured = { board: board("B: queued before acknowledgement"), base: R1 };
  let release;
  const queue = new Promise(resolve => { release = resolve; });
  const pendingWrite = queue.then(() => recovery.writeBoardBackup(key, captured.board, captured.base));
  await recovery.acknowledgeBoardBackup(key, uploading.revision, { backup: uploading, updatedAt: R2 });
  release();
  const later = await pendingWrite;
  assert.equal(later.baseUpdatedAt, R2, "a delayed queued write must not put the old base back after an acknowledgement");
  assert.deepEqual((await recovery.readBoardBackup(key)).board, captured.board, "delayed recovery keeps the newer edit, not the uploaded snapshot");
  assert.equal(later.pending, true);
  await recovery.acknowledgeBoardBackup(key, later.revision, { backup: later, updatedAt: R3 });
  const newest = await recovery.writeBoardBackup(key, board("C: delayed across two own saves"), R1);
  assert.equal(newest.baseUpdatedAt, R3, "delayed writes follow the full confirmed own-save chain");
  await recovery.acknowledgeBoardBackup(key, uploading.revision, { backup: uploading, updatedAt: R2 });
  assert.deepEqual(await recovery.readBoardBackup(key), newest, "a late duplicate acknowledgement cannot rewind a newer accepted base");
  const anotherBoard = await recovery.writeBoardBackup("user:other-board", { ...board("other"), id: "other-board" }, R1);
  assert.equal(anotherBoard.baseUpdatedAt, R1, "own base transitions are scoped to one board and account");
}

{
  const recovery = reset();
  const uploading = await recovery.writeBoardBackup(key, board("A: uploaded snapshot"), R1);
  const factory = globalThis.indexedDB;
  const open = factory.open.bind(factory);
  let release;
  const paused = new Promise(resolve => { release = resolve; });
  let pauseNext = true;
  factory.open = (...args) => {
    const request = open(...args);
    if (!pauseNext) return request;
    pauseNext = false;
    // Hold the next writer while it is opening IndexedDB, before it creates
    // its transaction. The acknowledgement can finish through another open.
    return {
      get result() { return request.result; },
      get error() { return request.error; },
      set onupgradeneeded(handler) { request.onupgradeneeded = handler; },
      set onerror(handler) { request.onerror = handler; },
      set onsuccess(handler) { request.onsuccess = () => void paused.then(handler); },
    };
  };
  const pendingWrite = recovery.writeBoardBackup(key, board("B: waiting for IndexedDB"), R1);
  await recovery.acknowledgeBoardBackup(key, uploading.revision, { backup: uploading, updatedAt: R2 });
  release();
  const later = await pendingWrite;
  assert.equal(later.baseUpdatedAt, R2, "a write already started before the acknowledgement resolves the accepted base at transaction time");
  assert.deepEqual(await recovery.readBoardBackup(key), later);
}

console.log("PASS recovery acknowledgement races: own later edits, other-tab and unknown drafts, queued writes, consecutive acknowledgements, and delayed IndexedDB opens.");

{
  const recovery = reset();
  let base = R1;
  for (let index = 0; index < 66; index++) {
    const uploading = await recovery.writeBoardBackup(key, board(`save ${index}`), base);
    const updatedAt = `accepted-revision-${index}`;
    await recovery.acknowledgeBoardBackup(key, uploading.revision, { backup: uploading, updatedAt });
    base = updatedAt;
  }
  const stale = await recovery.writeBoardBackup(key, board("very old queued snapshot"), R1);
  assert.equal(canRetryBoardBackup(stale, { ...cloud, updatedAt: base }), false,
    "an exceptionally delayed write whose base proof was evicted remains blocked rather than acquiring an unverified base");
}

{
  const recovery = reset();
  const uploading = await recovery.writeBoardBackup(key, board("A: uploaded snapshot"), R1);
  const later = await recovery.writeBoardBackup(key, board("B: later edit"), R1);
  for (let index = 0; index < 33; index++) {
    await recovery.writeBoardBackup(`user:other-${index}`, board(`other ${index}`), R1);
  }
  await recovery.acknowledgeBoardBackup(key, uploading.revision, { backup: uploading, updatedAt: R2 });
  assert.deepEqual(await recovery.readBoardBackup(key), later,
    "evicted ownership proof cannot rebase a pending record");
  for (let index = 0; index < 33; index++) {
    const id = `user:other-${index}`;
    const backup = await recovery.writeBoardBackup(id, board(`other ${index}`), R1);
    await recovery.acknowledgeBoardBackup(id, backup.revision, { backup, updatedAt: R2 });
  }
  const delayed = await recovery.writeBoardBackup(key, board("old queued snapshot after many boards"), R1);
  assert.equal(canRetryBoardBackup(delayed, { ...cloud, updatedAt: R2 }), false,
    "evicted board history cannot silently advance an old queued draft");
}

console.log("PASS bounded recovery history: evicted revision and board ownership proof falls back to paused recovery.");
