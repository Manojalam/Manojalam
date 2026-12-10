/** The immutable canvas references captured for one complete recovery copy. */
export interface BoardBackupSnapshot {
  board: unknown;
  nodes: unknown;
  edges: unknown;
  relationships: unknown;
  relationshipFans: unknown;
  layers: unknown;
  viewport: unknown;
  settings: unknown;
  saveBaseUpdatedAt: string | null;
}

function sameSnapshot(a: BoardBackupSnapshot, b: BoardBackupSnapshot): boolean {
  return a.board === b.board
    && a.nodes === b.nodes && a.edges === b.edges
    && a.relationships === b.relationships && a.relationshipFans === b.relationshipFans
    && a.layers === b.layers && a.viewport === b.viewport && a.settings === b.settings
    && a.saveBaseUpdatedAt === b.saveBaseUpdatedAt;
}

/**
 * Serialize recovery writes and share adjacent requests for the same snapshot.
 * Only pending work is reused: A -> B -> A must still write all three drafts,
 * and a later explicit write gets its own revision after an acknowledgement.
 */
export class BoardBackupQueue<T> {
  private previous: Promise<unknown> = Promise.resolve();
  private pending: { snapshot: BoardBackupSnapshot; promise: Promise<T> } | null = null;

  enqueue(snapshot: BoardBackupSnapshot, write: () => Promise<T>): Promise<T> {
    if (this.pending && sameSnapshot(this.pending.snapshot, snapshot)) return this.pending.promise;
    const promise = this.previous.catch(() => undefined).then(write);
    const entry = { snapshot, promise };
    this.previous = promise;
    this.pending = entry;
    const release = () => {
      if (this.pending !== entry) return;
      this.pending = null;
      this.previous = Promise.resolve();
    };
    void promise.then(release, release);
    return promise;
  }
}
