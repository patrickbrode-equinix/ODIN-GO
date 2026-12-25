/* ------------------------------------------------ */
/* READING THE CHANGE LOGS                          */
/* Shared by the settings, shift and Operations log. */
/* ------------------------------------------------ */

/**
 * Newest first. Changes of one save share the same moment, so the id decides
 * between them; otherwise a page could repeat or skip entries.
 */
export const NEWEST_FIRST = "ORDER BY created_at DESC, id DESC";

/** "" and undefined mean "no limit"; everything else must be a readable moment. */
export function hasValidPeriod({ start, end } = {}) {
  return [start, end].every((value) => value === undefined || value === "" || !Number.isNaN(Date.parse(String(value))));
}

export const INVALID_PERIOD = { code: "INVALID_PERIOD", message: "Der Zeitraum ist ungültig. Bitte ein gültiges Datum angeben." };

/** Page size and start within safe borders, whatever the address contains. */
export function pageOf({ limit, offset } = {}, { fallback = 100, max = 1000 } = {}) {
  const size = Number.parseInt(limit, 10);
  const from = Number.parseInt(offset, 10);
  return {
    limit: Number.isFinite(size) ? Math.min(Math.max(size, 1), max) : fallback,
    offset: Number.isFinite(from) ? Math.max(from, 0) : 0,
  };
}
