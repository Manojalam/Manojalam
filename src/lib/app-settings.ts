import {
  normalizeCustomColors,
} from "./canvas/custom-colors";
import {
  DEFAULT_APP_SETTINGS,
  type AppSettings,
} from "./types";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Restore defaults missing from older local preferences and validate saved colors. */
export function normalizeAppSettings(value: unknown): AppSettings {
  const saved = isRecord(value) ? value : {};
  return {
    ...DEFAULT_APP_SETTINGS,
    ...saved,
    sutraDelimiter: typeof saved.sutraDelimiter === "string" ? saved.sutraDelimiter.slice(0, 80) : DEFAULT_APP_SETTINGS.sutraDelimiter,
    sutraAdvance: saved.sutraAdvance === "across" || saved.sutraAdvance === "down" ? saved.sutraAdvance : "stay",
    sutraIncludeMeaning: saved.sutraIncludeMeaning === true,
    customColors: normalizeCustomColors(saved.customColors),
  } as AppSettings;
}
