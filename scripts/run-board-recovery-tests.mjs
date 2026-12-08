import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

const exports = {};
const source = readFileSync("src/lib/storage/board-backup.ts", "utf8");
new Function("exports", ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText)(exports);
const { canRetryBoardBackup } = exports;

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
