import type { VidyaBoard } from "../types";

export interface BoardBackup {
  id: string;
  revision: string;
  savedAt: string;
  pending: boolean;
  board: VidyaBoard;
  /** Last acknowledged cloud revision on which this local draft was based. */
  baseUpdatedAt?: string | null;
}

export function canRetryBoardBackup(
  backup: Pick<BoardBackup, "baseUpdatedAt">,
  board: Pick<VidyaBoard, "id" | "storageMode" | "updatedAt">,
): boolean {
  if (board.storageMode === "local" || board.id.startsWith("guest-")) return true;
  // Do not infer a legacy draft's base from board.updatedAt: older clients did
  // not advance that field after every acknowledged save. Keep the full cloud
  // timestamp; Date conversion would discard PostgreSQL microseconds.
  return typeof backup.baseUpdatedAt === "string" && backup.baseUpdatedAt.length > 0
    && backup.baseUpdatedAt === board.updatedAt;
}
const DATABASE = "manojalam-board-recovery";

interface OwnBackupWrite {
  id: string;
  revision: string;
  sequence: number;
  baseUpdatedAt?: string | null;
}

// These identities are deliberately local to this runtime. IndexedDB is shared
// by tabs, so a cloud acknowledgement must not rebase an unrelated tab's draft.
const ownBackupWrites = new WeakMap<BoardBackup, OwnBackupWrite>();
const latestOwnBackupWrites = new Map<string, OwnBackupWrite>();
const acknowledgedBases = new Map<string, { sequence: number; revisions: Map<string, string> }>();
const MAX_TRACKED_BOARDS = 32;
const MAX_BASE_TRANSITIONS = 64;
let writeSequence = 0;

function rememberBoard<T>(records: Map<string, T>, id: string, value: T): void {
  records.delete(id);
  records.set(id, value);
  if (records.size > MAX_TRACKED_BOARDS) records.delete(records.keys().next().value!);
}

function acknowledgedBase(id: string, baseUpdatedAt: string | null | undefined): string | null | undefined {
  const revisions = acknowledgedBases.get(id)?.revisions;
  if (!revisions || !baseUpdatedAt) return baseUpdatedAt;
  let current = baseUpdatedAt;
  const visited = new Set<string>();
  while (revisions.has(current) && !visited.has(current)) {
    visited.add(current);
    current = revisions.get(current)!;
  }
  return current;
}

async function transact<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore, done: (value: T) => void) => void): Promise<T> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore("backups", { keyPath: "id" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction("backups", mode);
    let result: T;
    tx.oncomplete = () => { db.close(); resolve(result); };
    tx.onabort = () => { db.close(); reject(tx.error ?? new Error("Local backup could not be saved.")); };
    try { run(tx.objectStore("backups"), value => { result = value; }); }
    catch (error) { tx.abort(); reject(error); }
  });
}
export function backupKey(userId: string | null, boardId: string): string {
  if (!userId && !boardId.startsWith("guest-")) {
    throw new Error("Sign in to access this board's local backup.");
  }
  return `${userId ?? "guest"}:${boardId}`;
}
export function readBoardBackup(id: string): Promise<BoardBackup | null> {
  return transact("readonly", (store, done) => {
    const request = store.get(id);
    request.onsuccess = () => done(request.result ?? null);
  });
}
export async function writeBoardBackup(id: string, board: VidyaBoard, baseUpdatedAt?: string | null): Promise<BoardBackup> {
  const backup: BoardBackup = { id, board, pending: true, revision: crypto.randomUUID(), savedAt: new Date().toISOString(),
    ...(baseUpdatedAt !== undefined && { baseUpdatedAt }) };
  const ownWrite: OwnBackupWrite = { id, revision: backup.revision, sequence: ++writeSequence, baseUpdatedAt };
  await transact("readwrite", (store, done) => {
    // A debounced/queued snapshot can still carry the base from before our own
    // successful save. Advance it only along this runtime's confirmed chain.
    const acceptedBase = acknowledgedBase(id, baseUpdatedAt);
    if (acceptedBase !== undefined) backup.baseUpdatedAt = acceptedBase;
    ownWrite.baseUpdatedAt = acceptedBase;
    store.put(backup);
    done(undefined);
  });
  ownBackupWrites.set(backup, ownWrite);
  rememberBoard(latestOwnBackupWrites, id, ownWrite);
  return backup;
}
export function acknowledgeBoardBackup(
  id: string,
  revision: string,
  acceptedSave?: { backup: BoardBackup; updatedAt: string },
): Promise<void> {
  const source = acceptedSave && ownBackupWrites.get(acceptedSave.backup);
  const previousBase = source && acknowledgedBase(id, source.baseUpdatedAt);
  const knownSource = source?.id === id && source.revision === revision
    && typeof previousBase === "string" && previousBase.length > 0
    && typeof acceptedSave?.updatedAt === "string" && acceptedSave.updatedAt.length > 0
    && source.sequence >= (acknowledgedBases.get(id)?.sequence ?? 0);
  if (knownSource) {
    const chain = acknowledgedBases.get(id) ?? { sequence: 0, revisions: new Map<string, string>() };
    if (previousBase !== acceptedSave.updatedAt) chain.revisions.set(previousBase, acceptedSave.updatedAt);
    // Forgetting old proof is safe: an unusually delayed draft retains its old
    // base and recovery pauses it instead of assuming an unverified revision.
    if (chain.revisions.size > MAX_BASE_TRANSITIONS) chain.revisions.delete(chain.revisions.keys().next().value!);
    chain.sequence = source.sequence;
    rememberBoard(acknowledgedBases, id, chain);
  }
  return transact("readwrite", (store, done) => {
    const request = store.get(id);
    request.onsuccess = () => {
      const backup = request.result as BoardBackup | undefined;
      // A completed old upload must never acknowledge newer edits or another tab.
      if (backup?.revision === revision) store.put({ ...backup, pending: false });
      else if (knownSource && backup?.pending) {
        const ownWrite = latestOwnBackupWrites.get(id);
        if (ownWrite?.revision === backup.revision && ownWrite.sequence > source.sequence
          && acknowledgedBase(id, backup.baseUpdatedAt) === acceptedSave.updatedAt) {
          // Keep the later draft and its pending status. Only its proven cloud
          // base changes; it now descends from the upload that just succeeded.
          store.put({ ...backup, baseUpdatedAt: acceptedSave.updatedAt });
        }
      }
      done(undefined);
    };
  });
}
export function saveErrorMessage(error: unknown): string {
  if (error && typeof error === "object") {
    const detail = error as { message?: string; details?: string; hint?: string; code?: string };
    // Only the editor knows whether its local write succeeded. Older conflict
    // responses also include an unconditional backup promise in their message.
    if (detail.code === "57014") return "The database timed out (57014). Please retry.";
    if (detail.code === "40001" || detail.code === "PT409") return "The cloud board changed since it was loaded.";
    if (/failed to fetch|networkerror|network request failed|fetch failed/i.test(detail.message ?? "")) {
      return "The connection was interrupted before confirmation. Check your connection and retry.";
    }
    return [detail.message, detail.details, detail.hint, detail.code && `(${detail.code})`].filter(Boolean).join(" · ") || "Unknown save error.";
  }
  return String(error || "Unknown save error.");
}
