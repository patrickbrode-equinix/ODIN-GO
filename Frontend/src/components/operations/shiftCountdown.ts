/* ------------------------------------------------------------------ */
/* Shift countdown (pure, no React, no DOM)                           */
/*                                                                    */
/* Inputs are ABSOLUTE instants (ISO strings from the backend, which  */
/* computes them in the operational timezone, Europe/Berlin by        */
/* default). Only epoch milliseconds are compared here, so:           */
/*  - the result does not depend on the timezone of the TV browser,   */
/*  - DST changes need no special handling,                           */
/*  - night shifts that cross midnight work because endsAt simply     */
/*    lies on the next calendar day.                                  */
/*                                                                    */
/* Phases:                                                            */
/*  - upcoming: now < startsAt  -> remaining = time until the start   */
/*  - active:   startsAt <= now < endsAt -> remaining = time to end   */
/*  - ended:    now >= endsAt   -> remaining = 0                      */
/* Remaining time is rounded UP to whole seconds for display, so an   */
/* active shift never shows 00:00 before it is really over.          */
/* ------------------------------------------------------------------ */

export type ShiftPhase = "upcoming" | "active" | "ended";

export interface ShiftCountdown {
  phase: ShiftPhase;
  /** Milliseconds until the start (upcoming) or until the end (active); 0 when ended. */
  remainingMs: number;
  /** 0..1 share of the shift already elapsed (0 before start, 1 after end). */
  progress: number;
}

function toEpochMs(value: string | number | Date): number {
  if (value instanceof Date) return value.getTime();
  if (typeof value === "number") return value;
  return Date.parse(value);
}

/** Returns null when either timestamp is missing or invalid, so the UI can show a dash instead. */
export function getShiftCountdown(
  startsAt: string | number | Date,
  endsAt: string | number | Date,
  nowMs: number,
): ShiftCountdown | null {
  const startMs = toEpochMs(startsAt);
  const endMs = toEpochMs(endsAt);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || !Number.isFinite(nowMs)) return null;

  if (nowMs < startMs) {
    return { phase: "upcoming", remainingMs: startMs - nowMs, progress: 0 };
  }
  if (nowMs < endMs) {
    const length = endMs - startMs;
    const progress = length > 0 ? Math.min(1, (nowMs - startMs) / length) : 1;
    return { phase: "active", remainingMs: endMs - nowMs, progress };
  }
  return { phase: "ended", remainingMs: 0, progress: 1 };
}

/** Formats a duration as "H:MM:SS" (from one hour up) or "MM:SS" (below one hour). Rounds up to whole seconds. */
export function formatCountdown(ms: number): string {
  const totalSeconds = Number.isFinite(ms) && ms > 0 ? Math.ceil(ms / 1000) : 0;
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${pad(minutes)}:${pad(seconds)}`;
}

const DEFAULT_SHIFT_TIME_ZONE = "Europe/Berlin";
const dateKeyFormatters = new Map<string, Intl.DateTimeFormat>();
const clockFormatters = new Map<string, Intl.DateTimeFormat>();

function safeTimeZone(timeZone: string): string {
  try {
    new Intl.DateTimeFormat("de-DE", { timeZone });
    return timeZone;
  } catch {
    return DEFAULT_SHIFT_TIME_ZONE;
  }
}

function dateKeyIn(ms: number, timeZone: string): string {
  let formatter = dateKeyFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
    dateKeyFormatters.set(timeZone, formatter);
  }
  return formatter.format(new Date(ms)); // en-CA yields "YYYY-MM-DD"
}

function clockIn(ms: number, timeZone: string): string {
  let formatter = clockFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("de-DE", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    clockFormatters.set(timeZone, formatter);
  }
  return formatter.format(new Date(ms));
}

/**
 * Human-readable shift window in the operational timezone, e.g. "21:45" to "06:45" with crossesMidnight = true
 * for night shifts. Returns null for invalid timestamps.
 */
export function formatShiftWindow(
  startsAt: string | number | Date,
  endsAt: string | number | Date,
  timeZone: string = DEFAULT_SHIFT_TIME_ZONE,
): { from: string; to: string; crossesMidnight: boolean } | null {
  const startMs = toEpochMs(startsAt);
  const endMs = toEpochMs(endsAt);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) return null;
  const zone = safeTimeZone(timeZone);
  return {
    from: clockIn(startMs, zone),
    to: clockIn(endMs, zone),
    crossesMidnight: dateKeyIn(startMs, zone) !== dateKeyIn(endMs, zone),
  };
}
