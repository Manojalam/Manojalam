import { changedBoardParts, joinBoardPart, type BoardPart } from "./board-parts";
import { retryBoardSave } from "./save-retry";
import { backupKey, readBoardBackup, writeBoardBackup, acknowledgeBoardBackup, type BoardBackup } from "./board-backup";
import { storeBoardImages, loadBoardImages } from "./board-images";
import { BOARD_CONTENT_VERSION } from "@/lib/config";
import { DEFAULT_BOARD_SETTINGS } from "@/lib/types";
import type { BoardAccessRole, BoardContent, VidyaBoard } from "@/lib/types";
import { instantiateTemplate } from "@/lib/templates";
import { ensureTemplateBoardContent } from "@/lib/templates/persistence";
import { createClient, requireSupabaseClient } from "@/lib/supabase/client";
import { getVerifiedUser } from "@/lib/supabase/verified-user";
import { addLocalBoard, getLocalBoard, listLocalBoards, updateLocalBoard, deleteLocalBoard, isLocalBoardId } from "./local-boards";
import { generateId } from "@/lib/utils";
import { normalizePersistedEdges, normalizePersistedNodes } from "@/lib/canvas/node-persistence";
import {
  normalizeCanvasLayerMembership,
  normalizeCanvasLayers,
} from "@/lib/canvas/layers";
import {
  insertCrossBoardDiagram,
  type CrossBoardDiagramPayload,
} from "@/lib/canvas/cross-board-copy";

export interface BoardRow {
  id: string;
  user_id: string | null;
  title: string;
  description: string | null;
  content: BoardContent;
  thumbnail_url: string | null;
  created_at: string;
  updated_at: string;
}

// Only acknowledged cloud revisions are used as delta baselines. Recovery drafts
// never become baselines until their save succeeds.
const saveBaselines = new Map<string, VidyaBoard>();
interface BoardSaveRequest {
  target_board_id: string;
  expected_updated_at: string;
  board_metadata: Omit<BoardContent, "nodes">;
  node_order: string[];
  changed_parts: ReturnType<typeof changedBoardParts>;
  board_fields: Partial<Pick<VidyaBoard, "title" | "description">>;
}
interface PendingBoardSave {
  id: string;
  initialRevision: string;
  request: BoardSaveRequest;
  submittedBoard: VidyaBoard;
  acknowledged?: VidyaBoard;
}
const pendingMutations = new Map<string, PendingBoardSave>();
const boardSaveQueues = new Map<string, Promise<unknown>>();
const ownSaveMutations = new Map<string, Set<string>>();
const rejectedSaveRevisions = new Map<string, Set<string>>();
interface PendingBoardDuplicate {
  destinationId: string;
  original?: VidyaBoard;
  initialContent?: BoardContent;
  creationAttempted?: boolean;
  destination?: VidyaBoard;
  backup?: BoardBackup;
  saved?: VidyaBoard;
  inFlight?: Promise<VidyaBoard | null>;
}
const pendingDuplicates = new Map<string, PendingBoardDuplicate>();
const MAX_PENDING_DUPLICATES = 8;

/** A user ID is shared by other tabs/devices; only our request IDs are echoes. */
export function isOwnBoardSaveMutation(boardId: string, mutationId: unknown): boolean {
  return typeof mutationId === "string" && ownSaveMutations.get(boardId)?.has(mutationId) === true;
}

function rememberOwnSaveMutation(boardId: string, mutationId: string): void {
  const ids = ownSaveMutations.get(boardId) ?? new Set<string>();
  ids.add(mutationId);
  while (ids.size > 32) ids.delete(ids.values().next().value!);
  ownSaveMutations.delete(boardId);
  ownSaveMutations.set(boardId, ids);
  while (ownSaveMutations.size > 8) ownSaveMutations.delete(ownSaveMutations.keys().next().value!);
}

function rememberRejectedSave(id: string, pending: PendingBoardSave): void {
  const revisions = rejectedSaveRevisions.get(id) ?? new Set<string>();
  revisions.add(pending.initialRevision);
  revisions.add(pending.request.expected_updated_at);
  while (revisions.size > 32) revisions.delete(revisions.values().next().value!);
  rejectedSaveRevisions.delete(id);
  rejectedSaveRevisions.set(id, revisions);
  while (rejectedSaveRevisions.size > 8) rejectedSaveRevisions.delete(rejectedSaveRevisions.keys().next().value!);
}

function boardRevisionConflict(): Error & { code: string } {
  return Object.assign(new Error("The cloud board changed since it was loaded. Your local recovery copy is preserved."), { code: "PT409" });
}
export function getBoardSaveBaseline(id: string): VidyaBoard | undefined {
  return saveBaselines.get(id);
}
function rememberSavedBoard(board: VidyaBoard): VidyaBoard {
  saveBaselines.delete(board.id);
  saveBaselines.set(board.id, structuredClone(board));
  while (saveBaselines.size > 4) saveBaselines.delete(saveBaselines.keys().next().value!);
  return board;
}

function normalizeBoardContent(content: BoardContent): BoardContent {
  const layers = normalizeCanvasLayers(content.layers);
  const membership = normalizeCanvasLayerMembership(
    normalizePersistedNodes(content.nodes),
    normalizePersistedEdges(content.edges),
    layers
  );
  return {
    ...content,
    version: BOARD_CONTENT_VERSION,
    nodes: membership.nodes as BoardContent["nodes"],
    edges: membership.edges as BoardContent["edges"],
    relationships: Array.isArray(content.relationships) ? content.relationships : [],
    relationshipFans: Array.isArray(content.relationshipFans) ? content.relationshipFans : [],
    layers,
  };
}

export async function rowToBoard(
  row: BoardRow,
  accessRole: BoardAccessRole = "owner",
  cachedContent?: BoardContent
): Promise<VidyaBoard> {
  if ((row.content as unknown as { storage?: string }).storage === "parts-v1") {
    // One database statement reads the manifest and parts at the same revision.
    const { data, error } = await requireSupabaseClient().rpc("read_board_parts", { target_board_id: row.id });
    if (error) throw error;
    if (!data?.board) throw new Error("Board could not be loaded.");
    row = data.board as BoardRow;
    const manifest = row.content as unknown as { nodeIds: string[]; metadata: Omit<BoardContent, "nodes"> };
    const parts = new Map((data.parts as BoardPart[]).map(part => [part.id, part]));
    row = { ...row, content: { ...manifest.metadata, nodes: manifest.nodeIds.map(id => {
      const part = parts.get(id);
      if (!part) throw new Error("A saved object could not be loaded. Your recovery copy is unchanged.");
      return joinBoardPart(part);
    }) } as BoardContent };
  }
  return rememberSavedBoard({
    id: row.id,
    userId: row.user_id,
    accessRole,
    title: row.title,
    description: row.description,
    content: normalizeBoardContent(await loadBoardImages(row.content, cachedContent)),
    thumbnailUrl: row.thumbnail_url,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    storageMode: "supabase",
  });
}

function createEmptyContent(title = "Untitled Board"): BoardContent {
  return {
    version: BOARD_CONTENT_VERSION,
    nodes: [
      {
        id: generateId(),
        type: "shape",
        position: { x: 400, y: 300 },
        data: {
          shapeType: "rounded",
          text: title === "Untitled Board" ? "Central Topic" : title,
          scriptMode: "plain",
          color: DEFAULT_BOARD_SETTINGS.defaultNodeColor,
          tags: [],
        },
        style: { width: 180 },
      },
    ],
    edges: [],
    relationships: [],
    relationshipFans: [],
    layers: [],
    viewport: { x: 0, y: 0, zoom: 1 },
    settings: { ...DEFAULT_BOARD_SETTINGS },
  };
}

/** Device-only recovery must work when the network is unavailable. This identity
 * scopes local data only; cloud access still verifies the user and uses RLS. */
export async function getRecoveryUserId(): Promise<string | null> {
  const client = createClient();
  if (!client) return null;
  const { data: { session }, error } = await client.auth.getSession();
  if (error) throw error;
  return session?.user.id ?? null;
}

/** Verification errors must not silently switch cloud accounts to device storage. */
export async function getStorageUserId(): Promise<string | null> {
  const client = createClient();
  if (!client) return null;
  const { data: { session }, error } = await client.auth.getSession();
  if (error) throw error;
  if (!session) return null;
  const { data: { user }, error: userError } = await getVerifiedUser(client);
  if (userError) throw userError;
  if (!user) throw new Error("Please sign in again to access your cloud boards.");
  return user.id;
}

async function createLocalBoard(title: string, content: BoardContent): Promise<VidyaBoard> {
  const now = new Date().toISOString();
  return addLocalBoard({
    id: `guest-${generateId()}`, userId: null, accessRole: "owner", title,
    description: null, thumbnailUrl: null, content: normalizeBoardContent(content),
    createdAt: now, updatedAt: now, storageMode: "local",
  });
}

async function getCurrentUserId(): Promise<string> {
  const supabase = requireSupabaseClient();
  const {
    data: { user },
  } = await getVerifiedUser(supabase);
  if (!user) {
    throw new Error("You must be signed in to do that.");
  }
  return user.id;
}

async function rolesForBoards(
  rows: Pick<BoardRow, "id" | "user_id">[],
  currentUserId: string
): Promise<Map<string, BoardAccessRole>> {
  const roles = new Map<string, BoardAccessRole>();
  const sharedBoardIds = rows
    .filter((row) => row.user_id !== currentUserId)
    .map((row) => row.id);

  rows.forEach((row) => {
    if (row.user_id === currentUserId) roles.set(row.id, "owner");
  });
  if (!sharedBoardIds.length) return roles;

  const supabase = requireSupabaseClient();
  const { data, error } = await supabase
    .from("board_collaborators")
    .select("board_id, role")
    .eq("user_id", currentUserId)
    .in("board_id", sharedBoardIds);

  if (error) throw error;
  (data ?? []).forEach((row) => {
    if (row.role === "editor" || row.role === "viewer") {
      roles.set(row.board_id as string, row.role);
    }
  });
  return roles;
}

/** List entries deliberately cannot be used as editable board content. */
export type BoardSummary = Omit<VidyaBoard, "content"> & { nodeCount?: number };

/** Fetch only listing metadata. Opening a board is the image-loading boundary. */
export async function listBoardSummaries(): Promise<BoardSummary[]> {
  const currentUserId = await getStorageUserId();
  const local: BoardSummary[] = (await listLocalBoards()).map(({ content, ...metadata }) => ({ ...metadata, nodeCount: content.nodes.length }));
  if (!currentUserId) return local.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const { data, error } = await requireSupabaseClient().from("boards")
    .select("id,user_id,title,description,thumbnail_url,created_at,updated_at")
    .eq("is_archived", false).order("updated_at", { ascending: false });
  if (error) throw error;
  const rows = (data ?? []) as Omit<BoardRow, "content">[];
  const roles = await rolesForBoards(rows, currentUserId);
  const summaries: BoardSummary[] = rows.map(row => ({
    id: row.id, userId: row.user_id, title: row.title, description: row.description,
    thumbnailUrl: row.thumbnail_url, createdAt: row.created_at, updatedAt: row.updated_at,
    storageMode: "supabase", accessRole: roles.get(row.id) ?? "viewer",
  }));
  return [...local, ...summaries].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/** All owned and shared boards for the current user, newest first. */
export async function listBoards(): Promise<VidyaBoard[]> {
  const currentUserId = await getStorageUserId();
  const local = await listLocalBoards();
  if (!currentUserId) return local.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const supabase = requireSupabaseClient();
  const { data, error } = await supabase
    .from("boards")
    .select("*")
    .eq("is_archived", false)
    .order("updated_at", { ascending: false });

  if (error) throw error;
  const rows = (data ?? []) as BoardRow[];
  const roles = await rolesForBoards(rows, currentUserId);
  return [...local, ...await Promise.all(rows.map((row) => rowToBoard(row, roles.get(row.id) ?? "viewer")))]
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/** Returns null when the board doesn't exist OR the user has no access (RLS). */
export async function getBoard(id: string): Promise<VidyaBoard | null> {
  if (isLocalBoardId(id)) {
    const board = await getLocalBoard(id);
    return board ? { ...board, content: normalizeBoardContent(board.content) } : null;
  }
  const supabase = requireSupabaseClient();
  const currentUserId = await getCurrentUserId();
  const { data, error } = await supabase
    .from("boards")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;
  const row = data as BoardRow;
  const roles = await rolesForBoards([row], currentUserId);
  const backup = await readBoardBackup(backupKey(currentUserId, id)).catch(() => null);
  return rowToBoard(row, roles.get(row.id) ?? "viewer", backup?.board.content);
}

async function createCloudBoard(options: {
  id: string;
  userId: string;
  title: string;
  content: BoardContent;
  resume?: boolean;
  requireInitialContent?: boolean;
}): Promise<VidyaBoard> {
  const { id, userId, title } = options;
  const content = normalizeBoardContent(options.content);
  const supabase = requireSupabaseClient();
  const readCreatedBoard = async (originalError?: unknown): Promise<VidyaBoard | null> => {
    const response = await supabase.from("boards").select("*").eq("id", id).maybeSingle()
      .then(result => result, (error: unknown) => { throw originalError ?? error; });
    const { data, error } = response;
    if (error) throw originalError ?? error;
    if (!data) return null;
    if (data.user_id !== userId) throw new Error("The new board could not be verified as belonging to your account.");
    const board = await rowToBoard(data as BoardRow, "owner");
    if (options.requireInitialContent && !sameBoardData(board, { ...board, title, description: null, content })) {
      throw new Error("The unfinished copy was edited after it was created. Open that copy to continue; its changes have not been overwritten.");
    }
    return board;
  };
  if (options.resume) {
    const existing = await readCreatedBoard();
    if (existing) return existing;
  }
  let insertError: unknown;
  try {
    // The collaboration SELECT policy cannot see the new row while INSERT
    // RETURNING is evaluating it. Commit a minimal insert, then read separately.
    const { error } = await supabase.from("boards").insert({ id, user_id: userId, title, content });
    if (error) insertError = error;
  } catch (error) { insertError = error; }
  // A lost insert response may still have committed. Its client-generated ID
  // lets us confirm that exact row without creating a second board.
  const board = await readCreatedBoard(insertError);
  if (board) return board;
  if (insertError) throw insertError;
  throw new Error("The new board was created but could not be loaded. Please retry.");
}

export async function createBoard(
  templateId?: string,
  title?: string
): Promise<VidyaBoard> {
  let content: BoardContent;
  let boardTitle = title ?? "Untitled Board";

  if (templateId) {
    const template = instantiateTemplate(templateId);
    if (template) {
      content = template.content;
      boardTitle = title ?? template.title;
    } else {
      content = createEmptyContent(boardTitle);
    }
  } else {
    content = createEmptyContent(boardTitle);
  }

  const userId = await getStorageUserId();
  if (!userId) return createLocalBoard(boardTitle, content);
  const supabase = requireSupabaseClient();
  const board = await createCloudBoard({ id: crypto.randomUUID(), userId, title: boardTitle, content });

  // A template must never navigate to a silently empty board. If an insert
  // response ever loses its JSON payload, repair it once and verify the row.
  return ensureTemplateBoardContent(templateId, content, board, async () => {
    const { data: repairedData, error: repairError } = await supabase
      .from("boards")
      .update({ content: normalizeBoardContent(content) })
      .eq("id", board.id)
      .select()
      .single();
    if (repairError) throw repairError;
    return rowToBoard(repairedData as BoardRow, "owner");
  });
}

/** Create a board and preserve its complete content before uploading it. */
export async function createBoardFromContent(
  title: string,
  content: BoardContent
): Promise<VidyaBoard> {
  const boardTitle = title.trim() || "Imported Board";
  const userId = await getStorageUserId();
  if (!userId) return createLocalBoard(boardTitle, content);
  const board = await createCloudBoard({ id: crypto.randomUUID(), userId, title: boardTitle, content: createEmptyContent(boardTitle) });
  const backup = await writeBoardBackup(backupKey(userId, board.id), { ...board, content }, board.updatedAt);
  const saved = await updateBoard(board.id, { content });
  if (!saved) throw new Error("Imported board could not be saved.");
  await acknowledgeBoardBackup(backup.id, backup.revision);
  return saved;
}

export async function updateBoard(
  id: string,
  partial: Partial<Pick<VidyaBoard, "title" | "description" | "content">>,
  sessionBaseline?: VidyaBoard
): Promise<VidyaBoard | null> {
  if (isLocalBoardId(id)) return updateLocalBoard(id, {
    ...partial,
    ...(partial.content && { content: normalizeBoardContent(partial.content) }),
  });
  // Capture the caller's intent before waiting. A second caller must never
  // replace the in-flight request or alter its exact retry payload.
  const snapshot = structuredClone(partial);
  const baseline = sessionBaseline?.id === id ? sessionBaseline : saveBaselines.get(id);
  // Start an uncached read now as well. Capture its error so a queued request
  // cannot reject early and release the queue while the preceding save runs.
  const baselineRead = Promise.resolve(baseline ?? getBoard(id)).then(
    board => ({ board }),
    (error: unknown) => ({ error }),
  );
  const previous = boardSaveQueues.get(id) ?? Promise.resolve();
  const job = previous.catch(() => undefined).then(async () => {
    const loaded = await baselineRead;
    if ("error" in loaded) throw loaded.error;
    return loaded.board ? updateCloudBoard(id, snapshot, loaded.board) : null;
  });
  boardSaveQueues.set(id, job);
  try { return await job; }
  finally { if (boardSaveQueues.get(id) === job) boardSaveQueues.delete(id); }
}

async function updateCloudBoard(
  id: string,
  partial: Partial<Pick<VidyaBoard, "title" | "description" | "content">>,
  originalBaseline: VidyaBoard
): Promise<VidyaBoard | null> {
  let baseline = originalBaseline;
  const initialRevision = baseline.updatedAt;
  // A rejected revision cannot later become a successful no-op merely because
  // the local edits were undone. Only an accepted newer load resolves it.
  if (rejectedSaveRevisions.get(id)?.has(initialRevision)) throw boardRevisionConflict();
  const pending = pendingMutations.get(id);
  if (pending) {
    // Resolve our exact previous request before constructing a different delta.
    // The server acknowledges a duplicate mutation ID only while that mutation
    // is still current. A genuine intervening save therefore remains a conflict.
    if (initialRevision !== pending.initialRevision
      && initialRevision !== pending.request.expected_updated_at
      && initialRevision !== pending.acknowledged?.updatedAt) {
      throw boardRevisionConflict();
    }
    baseline = await submitPendingBoardSave(id, pending);
  }
  const content = partial.content ? normalizeBoardContent(partial.content) : baseline.content;
  const changes = changedBoardParts(baseline.content.nodes, content.nodes);
  const { nodes, ...metadata } = content;
  const { nodes: previousNodes, ...previousMetadata } = baseline.content;
  const fields = {
    ...(partial.title !== undefined && partial.title !== baseline.title && { title: partial.title }),
    ...(partial.description !== undefined && partial.description !== baseline.description && { description: partial.description }),
  };
  const nodeOrder = nodes.map(node => node.id);
  if (!changes.length && !Object.keys(fields).length
    && JSON.stringify(metadata) === JSON.stringify(previousMetadata)
    && JSON.stringify(nodeOrder) === JSON.stringify(previousNodes.map(node => node.id))) {
    pendingMutations.delete(id);
    return baseline;
  }
  const request = {
    target_board_id: id,
    expected_updated_at: baseline.updatedAt,
    board_metadata: await storeBoardImages(id, metadata),
    node_order: nodeOrder,
    changed_parts: await storeBoardImages(id, changes),
    board_fields: fields,
  };
  const nextPending: PendingBoardSave = {
    id: crypto.randomUUID(), initialRevision, request,
    submittedBoard: structuredClone({ ...baseline, ...partial, content }),
  };
  pendingMutations.set(id, nextPending);
  const saved = await submitPendingBoardSave(id, nextPending);
  pendingMutations.delete(id);
  return saved;
}

async function submitPendingBoardSave(id: string, pending: PendingBoardSave): Promise<VidyaBoard> {
  // Keep this receipt until the caller's newer snapshot also saves. If image
  // upload or the next request fails, a retry still has its proven baseline.
  if (pending.acknowledged) return pending.acknowledged;
  const { request, id: mutationId } = pending;
  rememberOwnSaveMutation(id, mutationId);
  const started = performance.now();
  const bytes = new TextEncoder().encode(JSON.stringify(request)).byteLength;
  try {
    const data = await retryBoardSave(async () => {
      const result = await requireSupabaseClient().rpc("save_board_parts", { ...request, mutation_id: mutationId });
      if (result.error) throw Object.assign(result.error, { status: result.status });
      return result.data;
    });
    if (!data?.updated_at) throw new Error("The server did not acknowledge this save.");
    pending.acknowledged = rememberSavedBoard({ ...pending.submittedBoard, updatedAt: data.updated_at });
    return pending.acknowledged;
  } catch (error) {
    // No board text, credentials, or request body in diagnostics.
    const code = (error as { code?: string })?.code;
    // A revision rejection is definite, not an ambiguous transport failure.
    // Retaining it would prevent an explicitly reloaded editor from saving.
    if (code === "PT409" || code === "40001") {
      rememberRejectedSave(id, pending);
      pendingMutations.delete(id);
    }
    console.warn("Board save failed", { operation: "save_board_parts", mutationId, bytes,
      changedObjects: request.changed_parts.length, elapsedMs: Math.round(performance.now() - started),
      online: typeof navigator === "undefined" ? undefined : navigator.onLine, code });
    if (code === "PGRST202") throw new Error("The board-parts database migration is not installed. Your local recovery copy is preserved.");
    throw error;
  }
}

/** Convenience wrapper used by autosave. */
export async function saveBoardContent(
  id: string,
  content: BoardContent
): Promise<VidyaBoard | null> {
  return updateBoard(id, { content });
}

/** Insert a portable diagram selection into an editable destination board. */
export async function copyDiagramToBoard(
  destinationBoardId: string,
  payload: CrossBoardDiagramPayload
): Promise<VidyaBoard> {
  const destination = await getBoard(destinationBoardId);
  if (!destination) {
    throw new Error("The destination board could not be found.");
  }
  if (destination.accessRole === "viewer") {
    throw new Error("You only have view access to the destination board.");
  }
  const updated = await updateBoard(destinationBoardId, {
    content: insertCrossBoardDiagram(destination.content, payload),
  });
  if (!updated) {
    throw new Error("The diagram could not be copied to the destination board.");
  }
  return updated;
}

export async function deleteBoard(id: string): Promise<boolean> {
  if (isLocalBoardId(id)) return deleteLocalBoard(id);
  const supabase = requireSupabaseClient();
  const { error } = await supabase.from("boards").delete().eq("id", id);
  if (error) throw error;
  return true;
}

export async function duplicateBoard(id: string): Promise<VidyaBoard | null> {
  if (isLocalBoardId(id)) {
    const original = await getBoard(id);
    return original ? createLocalBoard(`${original.title} (Copy)`, structuredClone(original.content)) : null;
  }
  const userId = await getStorageUserId();
  if (!userId) throw new Error("Please sign in again to duplicate this cloud board.");
  const key = `${userId}:${id}`;
  let pending = pendingDuplicates.get(key);
  if (!pending) {
    // Keep unresolved destinations rather than evicting them and silently
    // creating another empty copy on the next retry.
    if (pendingDuplicates.size >= MAX_PENDING_DUPLICATES) {
      throw new Error("Several board copies are unfinished. Retry an earlier copy before starting another.");
    }
    pending = { destinationId: crypto.randomUUID() };
    pendingDuplicates.set(key, pending);
  }
  if (pending.inFlight) return pending.inFlight;
  const operation = pending;
  const job = (async () => {
    if (!operation.original) {
      const original = await getBoard(id);
      if (!original) return null;
      operation.original = structuredClone(original);
      operation.initialContent = createEmptyContent(`${original.title} (Copy)`);
    }
    if (!operation.destination) {
      const resume = operation.creationAttempted;
      operation.creationAttempted = true;
      operation.destination = await createCloudBoard({
        id: operation.destinationId, userId, title: `${operation.original.title} (Copy)`,
        content: operation.initialContent!, resume, requireInitialContent: true,
      });
    }
    if (!operation.backup) {
      operation.backup = await writeBoardBackup(backupKey(userId, operation.destinationId), {
        ...operation.destination, content: operation.original.content,
      }, operation.destination.updatedAt);
    }
    if (!operation.saved) {
      // Retain the first destination baseline. A retry must not adopt changes
      // made by another editor while the previous attempt was failing.
      const saved = await updateBoard(operation.destinationId, { content: operation.original.content }, operation.destination);
      if (!saved) throw new Error("The copied board could not be saved. Retry Duplicate to finish the same copy.");
      operation.saved = saved;
    }
    // If only the local acknowledgement fails, retry it without resubmitting a
    // successful cloud save against its now-outdated initial baseline.
    await acknowledgeBoardBackup(operation.backup.id, operation.backup.revision, {
      backup: operation.backup, updatedAt: operation.saved.updatedAt,
    });
    return operation.saved;
  })();
  operation.inFlight = job;
  try {
    const result = await job;
    if (pendingDuplicates.get(key) === operation) pendingDuplicates.delete(key);
    return result;
  } finally {
    operation.inFlight = undefined;
    // A failed source read has not created any destination to recover.
    if (!operation.creationAttempted && pendingDuplicates.get(key) === operation) pendingDuplicates.delete(key);
  }
}

export async function exportBoard(id: string): Promise<string | null> {
  const board = await getBoard(id);
  if (!board) return null;
  return JSON.stringify(
    { version: BOARD_CONTENT_VERSION, exportedAt: new Date().toISOString(), board },
    null,
    2
  );
}

export async function importBoard(json: string): Promise<VidyaBoard> {
  const parsed = JSON.parse(json);
  const boardData = parsed.board ?? parsed;
  const rawContent: BoardContent = boardData.content ?? parsed.content;
  const title = boardData.title ?? parsed.title ?? "Imported Board";

  if (!rawContent?.nodes || !Array.isArray(rawContent.nodes)) {
    throw new Error("Invalid board format: missing nodes array");
  }

  const content = normalizeBoardContent(rawContent);

  return createBoardFromContent(title, content);
}

export async function saveSnapshot(boardId: string, name?: string): Promise<void> {
  const board = await getBoard(boardId);
  if (!board) return;
  if (board.storageMode === "local") {
    throw new Error("Download a JSON backup for this device board. Cloud snapshots require an account.");
  }

  const supabase = requireSupabaseClient();
  const userId = await getCurrentUserId();

  const { error } = await supabase.from("board_snapshots").insert({
    board_id: boardId,
    user_id: userId,
    content: await storeBoardImages(boardId, board.content),
    snapshot_name: name ?? `Snapshot ${new Date().toLocaleString()}`,
  });
  if (error) throw error;
}

/** Stable upload IDs make retries safe without overwriting existing cloud boards. */
export async function moveGuestBoardToAccount(id: string): Promise<VidyaBoard> {
  if (!isLocalBoardId(id)) throw new Error("This board is already in the cloud.");
  const userId = await getCurrentUserId();
  const local = await getLocalBoard(id);
  if (!local) throw new Error("This device board was already moved or deleted. Refresh your boards.");
  const supabase = requireSupabaseClient();
  const cloudId = id.slice("guest-".length);
  const { error } = await supabase.from("boards").upsert({
    id: cloudId, user_id: userId, title: local.title, description: local.description,
    // A small resumable placeholder establishes storage authorization. The
    // device board is retained until every image and the final board verify.
    content: { ...createEmptyContent(local.title), nodes: [], deviceImportSource: id }, created_at: local.createdAt,
  }, { onConflict: "id", ignoreDuplicates: true });
  if (error) throw error;
  let cloud = await getBoard(cloudId);
  if (cloud?.userId === userId && (cloud.content as BoardContent & { deviceImportSource?: string }).deviceImportSource === id) {
    cloud = await updateBoard(cloudId, { title: local.title, description: local.description, content: local.content });
  }
  if (!cloud || cloud.userId !== userId || !sameBoardData(local, cloud)) {
    throw new Error("The cloud copy differs from this device board. Your device copy is safe; duplicate it to upload a separate copy.");
  }
  if (!(await deleteLocalBoard(id, local))) {
    throw new Error("The cloud copy was saved, but this device board changed during upload. Its newer edits are still on this device.");
  }
  return cloud;
}

function sameBoardData(a: VidyaBoard, b: VidyaBoard): boolean {
  const canonical = (value: unknown): string => {
    if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
    if (value && typeof value === "object") {
      const entries = Object.entries(value)
        .filter(([, item]) => item !== undefined)
        .sort(([a], [b]) => a.localeCompare(b));
      return "{" + entries.map(([key, item]) => JSON.stringify(key) + ":" + canonical(item)).join(",") + "}";
    }
    return JSON.stringify(value);
  };
  return a.title === b.title && a.description === b.description
    && canonical(normalizeBoardContent(a.content)) === canonical(normalizeBoardContent(b.content));
}
