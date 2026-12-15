/** Keep layout work outside a live keyboard/IME editing session. */
export class TextEditingSessions {
  private active = new Map<string, number>();
  private deferred = new Map<string, { nodeIds: Set<string>; resume: () => void }>();

  begin(nodeId: string): () => void {
    this.active.set(nodeId, (this.active.get(nodeId) ?? 0) + 1);
    let released = false;
    return () => {
      if (released) return;
      released = true;
      const remaining = (this.active.get(nodeId) ?? 1) - 1;
      if (remaining) this.active.set(nodeId, remaining);
      else this.active.delete(nodeId);
      for (const [key, work] of this.deferred) {
        if ([...work.nodeIds].some((id) => this.active.has(id))) continue;
        this.deferred.delete(key);
        work.resume();
      }
    };
  }

  defer(key: string, nodeIds: string[], resume: () => void): boolean {
    if (!nodeIds.some((id) => this.active.has(id))) return false;
    this.deferred.set(key, { nodeIds: new Set(nodeIds), resume });
    return true;
  }
}

export const textEditingSessions = new TextEditingSessions();

/** Only one editor owns the keyboard. Keep its latest immutable document
 * until typing pauses, without serializing the document on every key. */
export class PendingTemplateEdits {
  private pending?: { owner: object; commit: () => void; composing: () => boolean };
  private idle?: ReturnType<typeof setTimeout>;
  private deadline?: ReturnType<typeof setTimeout>;
  private readonly waitingSaves = new Set<() => void>();

  get hasPending(): boolean {
    return !!this.pending;
  }

  get composing(): boolean {
    return this.pending?.composing() ?? false;
  }

  /** A save coming due mid-word can reuse the editor's next commit. Continuous
   * typing still reaches the deadline, and an IME can finish composing first. */
  scheduleAutosave(delay: number, save: () => void) {
    const due = () => {
      if (this.pending) this.waitingSaves.add(resume);
      else save();
    };
    // A manual save or page hide can flush the draft and cancel the automatic
    // save in the same event. Recheck for a new draft after the event ends.
    const resume = () => { timer = setTimeout(due, 0); };
    let timer = setTimeout(due, delay);
    return () => {
      clearTimeout(timer);
      this.waitingSaves.delete(resume);
    };
  }

  schedule(owner: object, commit: () => void, composing: () => boolean): void {
    if (this.pending && this.pending.owner !== owner) this.flush();
    this.pending = { owner, commit, composing };
    clearTimeout(this.idle);
    this.idle = setTimeout(this.whenReady, 350);
    // Long uninterrupted typing should still reach the regular save pipeline.
    this.deadline ??= setTimeout(this.whenReady, 2000);
  }

  private whenReady = () => {
    if (this.composing) {
      clearTimeout(this.idle);
      this.idle = setTimeout(this.whenReady, 100);
      return;
    }
    this.flush();
  };

  flush(owner?: object): void {
    if (!this.pending || (owner && this.pending.owner !== owner)) return;
    const { commit } = this.pending;
    // A commit can synchronously trigger another edit or a history snapshot.
    this.pending = undefined;
    clearTimeout(this.idle);
    clearTimeout(this.deadline);
    this.idle = this.deadline = undefined;
    commit();
    for (const resume of this.waitingSaves) resume();
    this.waitingSaves.clear();
  }
}

export const pendingTemplateEdits = new PendingTemplateEdits();

/** Parent echoes must never replace newer editor content or an IME draft. */
export class RichTextContentSync {
  private incoming: string;
  private echoes: string[] = [];

  constructor(initialContent: string) {
    this.incoming = initialContent;
  }

  emitted(html: string): void {
    this.echoes.push(html);
  }

  shouldApply(html: string, currentHtml: string | (() => string), composing: boolean): boolean {
    if (composing) return false;
    if (html === this.incoming) return false;
    this.incoming = html;
    const echo = this.echoes.lastIndexOf(html);
    if (echo >= 0) {
      this.echoes.splice(0, echo + 1);
      return false;
    }
    this.echoes = [];
    // Serializing a long editor document is unnecessary for unchanged props,
    // known typing echoes, or an active IME draft.
    return html !== (typeof currentHtml === "function" ? currentHtml() : currentHtml);
  }
}
