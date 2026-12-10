import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { IDBFactory } from "fake-indexeddb";
import ts from "typescript";

function load(file) {
  const exports = {};
  const code = ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  new Function("exports", code)(exports);
  return exports;
}
const { changedBoardParts, splitBoardNode } = load("src/lib/storage/board-parts.ts");
const { BoardBackupQueue } = load("src/lib/storage/board-backup-queue.ts");
const loadBackup = () => load("src/lib/storage/board-backup.ts");

const node = { id: "cell", position: { x: 10, y: 20 }, data: {
  text: "सूत्रम्", richText: "<p>सूत्रम् अर्थः</p>", fontSize: 24,
  cardSections: [{ values: { meaning: "अर्थः", examples: ["first", "second"] } }],
  userSize: { width: 300, height: 100 },
} };
const previous = [structuredClone(node)];
for (const mutate of [
  next => { next.data.text = "नवीनम्"; },
  next => { next.data.richText = ""; },
  next => { delete next.data.fontSize; },
  next => { delete next.data.cardSections[0].values.meaning; },
  next => { next.data.cardSections[0].values.examples.reverse(); },
  next => { next.data.cardSections[0].values.examples.pop(); },
  next => { next.data.cardSections = []; },
]) {
  const next = structuredClone(node); mutate(next);
  const changes = changedBoardParts(previous, [next]);
  assert.equal(changes.length, 1, "nested edits, clears, removals and array order must persist");
  assert.deepEqual(changes[0].body, splitBoardNode(next).body);
  assert.equal(changes[0].layout, undefined, "text edits must not resend geometry");
}
const moved = structuredClone(node); moved.position.x = 40; delete moved.data.userSize;
assert.deepEqual(changedBoardParts(previous, [moved]), [{ id: "cell", layout: splitBoardNode(moved).layout }]);
const reordered = { data: Object.fromEntries(Object.entries(node.data).reverse()), position: { y: 20, x: 10 }, id: "cell" };
assert.deepEqual(changedBoardParts(previous, [reordered]), [], "JSON object key order does not change board content");

for (const [before, after] of [
  [{ text: "a", absent: undefined }, { text: "a" }],
  [{ list: [undefined, , NaN, Infinity, -Infinity] }, { list: [null, null, null, null, null] }],
  [{ value: -0 }, { value: 0 }],
  [{ value: new Date("2026-12-10T00:00:00Z") }, { value: "2026-12-10T00:00:00.000Z" }],
  [{ value: { toJSON: () => null } }, { value: null }],
]) {
  assert.equal(JSON.stringify(before), JSON.stringify(after), "fixture must match historical JSON serialization");
  assert.deepEqual(changedBoardParts([{ id: "a", data: before }], [{ id: "a", data: after }]), []);
}
assert.equal(changedBoardParts([{ id: "a", data: { list: [, "x"] } }], [{ id: "a", data: { list: ["x", "x"] } }]).length, 1,
  "a populated array hole must not be skipped");
assert.equal(changedBoardParts([{ id: "a", data: { text: "value" } }], [{ id: "a", data: { text: null } }]).length, 1);
assert.deepEqual(changedBoardParts(previous, []), [], "removed nodes remain represented by the separate node-order payload");
const added = { id: "added", data: { text: "new" } };
assert.deepEqual(changedBoardParts(previous, [...previous, added]), [splitBoardNode(added)]);

// Reproduce immutable save snapshots containing large, unchanged media. This
// assertion checks work performed, not a machine-dependent timing threshold.
const media = Array.from({ length: 150 }, (_, i) => ({ id: String(i), data: {
  text: "सूत्रम्", image: `data:image/png;base64,${"A".repeat(32_768)}${i}`,
} }));
const editedMedia = structuredClone(media); editedMedia[149].data.text = "अर्थः";
let serialized = 0;
const stringify = JSON.stringify;
JSON.stringify = (...args) => { serialized++; return stringify(...args); };
let mediaChanges;
try { mediaChanges = changedBoardParts(media, editedMedia); }
finally { JSON.stringify = stringify; }
assert.equal(serialized, 0, "plain persisted data must not stringify every unchanged embedded image");
assert.equal(mediaChanges.length, 1);
assert.equal(mediaChanges[0].id, "149");

globalThis.indexedDB = new IDBFactory();
const recovery = loadBackup();
const board = { id: "board", title: "Draft", updatedAt: "R1", content: { nodes: [node], edges: [] } };
const snapshot = { board, nodes: board.content.nodes, edges: board.content.edges,
  relationships: [], relationshipFans: [], layers: [], viewport: { x: 0, y: 0, zoom: 1 }, settings: {}, saveBaseUpdatedAt: "R1" };
const queue = new BoardBackupQueue();
let writes = 0;
const persist = value => queue.enqueue(value, async () => {
  writes++;
  return recovery.writeBoardBackup("user:board", { ...value.board, content: { ...value.board.content, nodes: value.nodes, edges: value.edges } }, value.saveBaseUpdatedAt);
});
const first = persist(snapshot);
const duplicate = persist({ ...snapshot, backupStatus: "pending" });
assert.equal(first, duplicate, "flush plus upload backup must share the exact pending write");
const uploaded = await first;
assert.equal(writes, 1);
assert.equal(await duplicate, uploaded, "the same owned backup object/revision must reach acknowledgement");

const edited = { ...snapshot, nodes: [{ ...node, data: { text: "later edit" } }] };
const later = await persist(edited);
await recovery.acknowledgeBoardBackup(uploaded.id, uploaded.revision, { backup: uploaded, updatedAt: "R2" });
assert.deepEqual(await recovery.readBoardBackup("user:board"), { ...later, baseUpdatedAt: "R2" },
  "an older upload acknowledgement must preserve the later draft and advance only its proven base");
await recovery.acknowledgeBoardBackup(later.id, later.revision, { backup: later, updatedAt: "R3" });
assert.equal((await recovery.readBoardBackup("user:board")).pending, false);
const newAttempt = await persist(edited);
assert.notEqual(newAttempt.revision, later.revision, "completed/acknowledged writes must not be reused for a later save");
assert.equal(newAttempt.pending, true);

// Acknowledgement may arrive while the next (shared) write is awaiting its
// identity/storage turn. The original recovery layer must still rebase it.
const accepted = await persist({ ...snapshot, saveBaseUpdatedAt: "R3" });
let release;
const gate = new Promise(resolve => { release = resolve; });
const queuedSnapshot = { ...edited, saveBaseUpdatedAt: "R3" };
const queued = queue.enqueue(queuedSnapshot, async () => {
  await gate;
  return recovery.writeBoardBackup("user:board", { ...board, content: { nodes: queuedSnapshot.nodes, edges: [] } }, "R3");
});
const sharedQueued = queue.enqueue(queuedSnapshot, async () => { throw new Error("Duplicate write must not run"); });
assert.equal(queued, sharedQueued);
await recovery.acknowledgeBoardBackup(accepted.id, accepted.revision, { backup: accepted, updatedAt: "R4" });
release();
const rebased = await queued;
assert.equal(rebased.baseUpdatedAt, "R4", "a queued draft inherits our confirmed base even after its duplicate was coalesced");
assert.equal(rebased.pending, true);
assert.deepEqual(rebased.board.content.nodes, edited.nodes);

const orderStart = writes;
const a = persist(snapshot), b = persist(edited), again = persist(snapshot);
assert.notEqual(a, again, "A -> B -> A must preserve write ordering, not reuse the earlier A");
await Promise.all([a, b, again]);
assert.equal(writes, orderStart + 3);
assert.deepEqual((await recovery.readBoardBackup("user:board")).board.content.nodes, snapshot.nodes);

for (const changed of [
  { ...snapshot, board: { ...board, title: "Renamed" } },
  { ...snapshot, nodes: [] },
  { ...snapshot, edges: [] },
  { ...snapshot, viewport: { x: 10, y: 0, zoom: 1 } },
  { ...snapshot, saveBaseUpdatedAt: "R4" },
]) {
  const start = writes;
  const old = persist(snapshot), different = persist(changed);
  assert.notEqual(old, different);
  await Promise.all([old, different]);
  assert.equal(writes, start + 2, "changed content, title, viewport or cloud base gets its own write");
}

const failingQueue = new BoardBackupQueue();
const failed = failingQueue.enqueue(snapshot, async () => { throw new Error("Quota exceeded"); });
assert.equal(failingQueue.enqueue(snapshot, async () => "must not run"), failed);
await assert.rejects(failed, /Quota exceeded/);
assert.equal(await failingQueue.enqueue(snapshot, async () => "retried"), "retried", "a failed shared write remains retryable");
const blocker = failingQueue.enqueue(snapshot, async () => { throw new Error("Temporary failure"); });
const following = failingQueue.enqueue(edited, async () => "later draft");
await assert.rejects(blocker, /Temporary failure/);
assert.equal(await following, "later draft", "failure cannot stop later queued drafts");

const ours = await persist(snapshot);
const otherTab = loadBackup();
const theirs = await otherTab.writeBoardBackup("user:board", { ...board, title: "Other tab" }, "R1");
await recovery.acknowledgeBoardBackup(ours.id, ours.revision, { backup: ours, updatedAt: "R5" });
assert.deepEqual(await recovery.readBoardBackup("user:board"), theirs, "deduplication must not claim another tab's backup");
console.log("PASS: JSON deltas preserve nested edits/clear/removal/order without serializing unchanged media; backup coalescing preserves revisions, A-B-A order, retries, later edits and other-tab acknowledgement safety.");
