/** Retry only transient failures; revision and permission errors need attention. */
export function isTransientSaveError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const { code, message, status } = error as { code?: string; message?: string; status?: number };
  if (code === "40001" || code === "PT409" || code === "42501" || code === "PGRST202") return false;
  return code === "57014" || [502, 503, 504].includes(status ?? 0)
    || /upstream request timeout|gateway timeout|failed to fetch|networkerror|network request failed|fetch failed/i.test(message ?? "");
}

/** The caller must reuse the exact mutation ID and payload for every attempt. */
export async function retryBoardSave<T>(
  attempt: () => PromiseLike<T>,
  wait: (ms: number) => Promise<void> = ms => new Promise(resolve => setTimeout(resolve, ms)),
): Promise<T> {
  for (let retry = 0; ; retry++) {
    try {
      return await attempt();
    } catch (error) {
      if (retry >= 2 || !isTransientSaveError(error)) throw error;
      await wait(1000 * 2 ** retry);
    }
  }
}
