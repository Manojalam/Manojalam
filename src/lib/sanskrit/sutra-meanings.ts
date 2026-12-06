export const SUTRA_MEANINGS_URL = "/sanskrit/siddhanta-kaumudi-openings.json";
export const SUTRA_MEANING_SOURCE = "siddhanta-kaumudi-first-line";
export const SUTRA_MEANING_LABEL = "Siddhānta Kaumudī — first line";

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Keep source attribution strict so an older cached commentary cannot be
 * presented as a Siddhānta Kaumudī opening. */
export function sourceSutraMeanings(payload: unknown): Record<string, string> {
  if (!record(payload) || !record(payload.data) || !record(payload.sources)) {
    throw new Error("Invalid sūtrārtha source data");
  }
  const sources = payload.sources;
  return Object.fromEntries(Object.entries(payload.data).filter(([number, text]) =>
    /^\d\.\d\.\d{1,3}$/.test(number)
    && sources[number] === SUTRA_MEANING_SOURCE
    && typeof text === "string" && text.trim().length > 0
  )) as Record<string, string>;
}

export async function loadSourceSutraMeanings(): Promise<Record<string, string>> {
  const response = await fetch(SUTRA_MEANINGS_URL);
  if (!response.ok) throw new Error("Meaning lookup unavailable");
  return sourceSutraMeanings(await response.json());
}
