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
    liveTemplateSync: typeof saved.liveTemplateSync === "boolean" ? saved.liveTemplateSync : DEFAULT_APP_SETTINGS.liveTemplateSync,
    sutraDelimiter: typeof saved.sutraDelimiter === "string" ? saved.sutraDelimiter.slice(0, 80) : DEFAULT_APP_SETTINGS.sutraDelimiter,
    sutraAdvance: saved.sutraAdvance === "across" || saved.sutraAdvance === "down" ? saved.sutraAdvance : "stay",
    sutraIncludeMeaning: saved.sutraIncludeMeaning === true,
    sutraMeaningPosition: saved.sutraMeaningPosition === "beside" ? "beside" : "below",
    sutraMeaningScale: typeof saved.sutraMeaningScale === "number" && Number.isFinite(saved.sutraMeaningScale) ? Math.max(50, Math.min(100, saved.sutraMeaningScale)) : 80,
    sutraCustomMeanings: isRecord(saved.sutraCustomMeanings) ? Object.fromEntries(Object.entries(saved.sutraCustomMeanings).filter(([number, meaning]) => /^\d\.\d\.\d{1,3}$/.test(number) && typeof meaning === "string").map(([number, meaning]) => [number, (meaning as string).slice(0, 5000)])) : {},
    customColors: normalizeCustomColors(saved.customColors),
  } as AppSettings;
}
