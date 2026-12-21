"use client";

import { useEffect, useRef, useState } from "react";
import { useCanvasStore } from "@/store/canvas-store";
import { backupKey, readBoardBackup, saveErrorMessage, type BoardBackup } from "@/lib/storage/board-backup";
import { createBoardFromContent, getBoard } from "@/lib/storage/board-store";
import { downloadJson } from "@/lib/export";
import type { BoardContent, VidyaBoard } from "@/lib/types";
import { BOARD_CONTENT_VERSION } from "@/lib/config";

function currentBoardSnapshot(): VidyaBoard | null {
  const state = useCanvasStore.getState();
  if (!state.board) return null;
  return structuredClone({ ...state.board, content: { ...state.board.content, version: BOARD_CONTENT_VERSION,
    nodes: state.nodes, edges: state.edges, relationships: state.relationships, relationshipFans: state.relationshipFans,
    layers: state.layers, viewport: state.viewport, settings: state.settings } as BoardContent });
}

export function BoardSaveRecovery() {
  const readOnly = useCanvasStore(s => s.board?.accessRole === "viewer");
  const boardId = useCanvasStore(s => s.board?.id);
  const error = useCanvasStore(s => s.saveError);
  const status = useCanvasStore(s => s.saveStatus);
  const conflict = useCanvasStore(s => s.saveConflict);
  const backupStatus = useCanvasStore(s => s.backupStatus);
  const recoveryUserId = useCanvasStore(s => s.recoveryUserId);
  const [lookup, setLookup] = useState<{
    boardId: string; userId: string | null; backup: BoardBackup | null; failed: boolean;
  } | null>(null);
  const [action, setAction] = useState<"copy" | "cloud" | null>(null);
  const actionRef = useRef(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [savedCopy, setSavedCopy] = useState<Pick<VidyaBoard, "id" | "storageMode"> | null>(null);
  const needsRecovery = status === "error" || conflict;
  if (lookup && (!needsRecovery || lookup.boardId !== boardId || lookup.userId !== recoveryUserId)) setLookup(null);
  const recovery = lookup?.backup?.pending ? lookup.backup : null;
  useEffect(() => {
    // Healthy autosave status changes do not need to deserialize a full board
    // from IndexedDB just to discard it. Read recovery data only for a problem.
    if (!boardId || !needsRecovery) return;
    let active = true;
    const readRecovery = async () => {
      try {
        const backup = await readBoardBackup(backupKey(recoveryUserId, boardId));
        if (active) setLookup({ boardId, userId: recoveryUserId, backup, failed: false });
      } catch {
        // Reading the optional download must never replace the original save
        // error or change the result of the local write.
        if (active) setLookup({ boardId, userId: recoveryUserId, backup: null, failed: true });
      }
    };
    void readRecovery();
    return () => { active = false; };
  }, [boardId, recoveryUserId, needsRecovery, backupStatus]);
  const currentBackup = () => {
    try {
      const snapshot = currentBoardSnapshot();
      if (snapshot) downloadJson(snapshot);
    } catch (error) { setActionError(`Could not download the current board: ${saveErrorMessage(error)}`); }
  };
  const saveSeparateBoard = async () => {
    if (actionRef.current) return;
    actionRef.current = true;
    setAction("copy");
    setActionError(null);
    setActionMessage(null);
    setSavedCopy(null);
    try {
      const snapshot = currentBoardSnapshot();
      if (!snapshot) throw new Error("The current board is no longer open.");
      const copy = await createBoardFromContent(`${snapshot.title} (Recovered copy)`, snapshot.content);
      // Do not navigate, acknowledge the original draft, or replace its state:
      // the user may have continued editing while the separate board saved.
      setSavedCopy({ id: copy.id, storageMode: copy.storageMode });
      setActionMessage(copy.storageMode === "local"
        ? "A separate board was saved on this device. Later edits here remain in the original draft."
        : "A separate board was saved to your account. Later edits here remain in the original draft.");
    } catch (error) {
      setActionError(`Could not save a separate board: ${saveErrorMessage(error)}`);
    } finally {
      actionRef.current = false;
      setAction(null);
    }
  };
  const downloadCloudVersion = async () => {
    if (!boardId || actionRef.current) return;
    actionRef.current = true;
    setAction("cloud");
    setActionError(null);
    setActionMessage(null);
    try {
      const cloud = await getBoard(boardId);
      if (!cloud) throw new Error("The cloud board could not be found or accessed.");
      downloadJson(cloud);
      setActionMessage("The current cloud version was downloaded. Your local draft is still open.");
    } catch (error) {
      setActionError(`Could not download the cloud version: ${saveErrorMessage(error)}`);
    } finally {
      actionRef.current = false;
      setAction(null);
    }
  };
  if (!error && status !== "error" && !recovery && !conflict) return null;
  return <div role="alert" className="flex shrink-0 flex-wrap items-center gap-3 border-b bg-amber-50 px-3 py-2 text-xs text-amber-950 dark:bg-amber-950 dark:text-amber-100">
    {recovery && <>
      <span>Unsynced local backup from {new Date(recovery.savedAt).toLocaleString()} ({recovery.board.content.nodes.length} objects).</span>
      <button className="underline" onClick={() => downloadJson(recovery.board)}>Download local backup</button>
    </>}
    {error && <span className="break-words">{status === "saved" ? "Backup warning" : "Save failed"}: {error}</span>}
    {(status === "error" || error || conflict) && <>
      <span>{lookup?.failed
        ? "Could not read the local backup. Download the current board before leaving."
        : backupStatus === "saved" && (!lookup || lookup.backup) ? "A recovery copy is saved on this device." : "Local backup is not confirmed. Download the current board before leaving."}</span>
      {conflict && !readOnly ? <>
        <span>Saving to the original board is paused. Save your draft as a separate board to keep both versions.</span>
        <button className="underline disabled:opacity-50" disabled={action !== null} onClick={() => void saveSeparateBoard()}>
          {action === "copy" ? "Saving separate board…" : "Save as separate board"}
        </button>
        <button className="underline disabled:opacity-50" disabled={action !== null} onClick={() => void downloadCloudVersion()}>
          {action === "cloud" ? "Loading cloud version…" : "Download cloud version"}
        </button>
      </> : <button className="underline" onClick={() => {
        if (readOnly) { window.location.reload(); return; }
        if (useCanvasStore.getState().saveConflict) return;
        useCanvasStore.setState({ saveStatus: "unsaved", hasUserChangedBoard: true });
        window.dispatchEvent(new Event("vidya:retry-save"));
      }}>{readOnly ? "Retry loading board" : "Retry save"}</button>}
      <button className="underline" onClick={currentBackup}>Download current board</button>
    </>}
    {actionError && <span className="break-words">{actionError}</span>}
    {actionMessage && <span role="status">{actionMessage}</span>}
    {savedCopy && <a className="underline" href={`/app/boards/${encodeURIComponent(savedCopy.id)}`} target="_blank" rel="noopener noreferrer">Open saved copy</a>}
  </div>;
}
