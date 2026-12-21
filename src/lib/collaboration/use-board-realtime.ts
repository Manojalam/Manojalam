"use client";

import { useEffect, useRef } from "react";
import { toast } from "sonner";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import {
  rowToBoard,
  isOwnBoardSaveMutation,
  type BoardRow,
} from "@/lib/storage/board-store";
import { useCanvasStore } from "@/store/canvas-store";

type RealtimeBoardRow = BoardRow & {
  updated_by?: string | null;
};

/**
 * Applies saves from other tabs/devices while the local board is clean.
 * Unsaved local work stays visible; revision checks protect both versions.
 */
export function useBoardRealtime(boardId: string) {
  const lastRemoteUpdateRef = useRef<string | null>(null);

  useEffect(() => {
    lastRemoteUpdateRef.current = null;
    const supabase = createClient();
    if (!supabase) return;

    let active = true;
    let channel: RealtimeChannel | null = null;

    void supabase.auth.getUser().then(({ data }) => {
      if (!active) return;
      if (!data.user) return;
      channel = supabase
        .channel(`board-updates:${boardId}`)
        .on(
          "postgres_changes",
          {
            event: "UPDATE",
            schema: "public",
            table: "boards",
            filter: `id=eq.${boardId}`,
          },
          async (payload) => {
            if (!active) return;
            const row = payload.new as RealtimeBoardRow;
            if (!row.id || row.id !== boardId) return;

            const state = useCanvasStore.getState();
            if (!state.board || state.board.id !== boardId) return;

            // Another tab/device can use the very same account. Only a known
            // mutation ID proves this is an echo of this client's own save.
            const mutationId = (row.content as unknown as { mutationId?: string })?.mutationId;
            if (isOwnBoardSaveMutation(boardId, mutationId)) return;
            if (row.updated_at === state.board.updatedAt) return;

            if (lastRemoteUpdateRef.current === row.updated_at) return;
            lastRemoteUpdateRef.current = row.updated_at;

            if (state.saveStatus !== "saved" || state.saveConflict) {
              toast.warning(
                "Another tab or device saved this board. Your local edits are kept; a conflicting cloud save will be paused."
              );
              return;
            }

            let nextBoard;
            try { nextBoard = await rowToBoard(row, state.board.accessRole); }
            catch { toast.error("Could not load the newer board. Your current board was kept."); return; }
            const latest = useCanvasStore.getState();
            if (!active || latest.board?.id !== boardId || latest.saveStatus !== "saved" || latest.saveConflict
              || latest.saveBaseUpdatedAt !== state.saveBaseUpdatedAt
              || lastRemoteUpdateRef.current !== row.updated_at) return;
            state.setBoard(nextBoard, latest.recoveryUserId);
            useCanvasStore.getState().pushHistory();
            toast.info("Loaded the board saved by another tab or device.");
          }
        )
        .subscribe();
    });

    return () => {
      active = false;
      if (channel) void supabase.removeChannel(channel);
    };
  }, [boardId]);
}
