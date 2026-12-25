/* ================================================ */
/* Week exceptions of an employee                    */
/* Stored under the Monday of the week, so a week     */
/* that crosses two months exists only once and shows  */
/* the same content in both month views.              */
/* Order of precedence: week > month > general wish.  */
/* ================================================ */

import { sanitizeShiftCodes } from './employeePreferenceInput.js';
import { formatWeekLabel, isDateKey, mondayOf, weekdayOf } from './planningCalendar.js';
import { mergeMonthlyPreferences } from './understaffingSuggestions.js';

export const WEEKEND_CHOICES = Object.freeze(['prefer', 'avoid']);
const MAX_WEEKS = 160;

const isEmptyWeek = (entry) => entry.preferred_shifts.length === 0 && entry.unwanted_shifts.length === 0
  && entry.blocked_days.length === 0 && !entry.weekend;

function normalizeWeekEntry(value) {
  const unwanted = sanitizeShiftCodes(value?.unwanted_shifts);
  return {
    // A shift can not be wanted and unwanted in the same week; the exclusion wins.
    preferred_shifts: sanitizeShiftCodes(value?.preferred_shifts).filter((code) => !unwanted.includes(code)),
    unwanted_shifts: unwanted,
    blocked_days: Array.isArray(value?.blocked_days)
      ? [...new Set(value.blocked_days.map(Number).filter((day) => Number.isInteger(day) && day >= 0 && day <= 6))].sort((a, b) => a - b)
      : [],
    weekend: WEEKEND_CHOICES.includes(value?.weekend) ? value.weekend : null,
  };
}

/** Returns { error } or { value }. Weeks without any selection are dropped. */
export function parseWeekPreferences(input) {
  if (input === null || input === undefined) return { value: {} };
  if (typeof input !== 'object' || Array.isArray(input)) return { error: 'Ungültige Wochenausnahmen' };
  const value = {};
  for (const [key, raw] of Object.entries(input)) {
    if (!isDateKey(key) || weekdayOf(key) !== 1) return { error: `Wochenausnahme „${key}“: Die Woche muss mit ihrem Montag angegeben werden` };
    if (!raw || typeof raw !== 'object') continue;
    if (raw.weekend && !WEEKEND_CHOICES.includes(raw.weekend)) return { error: `${formatWeekLabel(key)}: ungültige Wochenendangabe` };
    const entry = normalizeWeekEntry(raw);
    if (!isEmptyWeek(entry)) value[key] = entry;
  }
  if (Object.keys(value).length > MAX_WEEKS) return { error: `Es sind höchstens ${MAX_WEEKS} Wochenausnahmen möglich` };
  return { value };
}

export function readWeekPreferences(stored) {
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return {};
  const value = {};
  for (const [key, raw] of Object.entries(stored)) {
    if (!isDateKey(key) || weekdayOf(key) !== 1) continue;
    const entry = normalizeWeekEntry(raw);
    if (!isEmptyWeek(entry)) value[key] = entry;
  }
  return value;
}

export function getWeekPreference(preferences, dateKey) {
  const weeks = preferences?.week_preferences;
  if (!weeks || typeof weeks !== 'object') return null;
  const raw = weeks[mondayOf(dateKey)];
  if (!raw) return null;
  const entry = normalizeWeekEntry(raw);
  return isEmptyWeek(entry) ? null : entry;
}

/**
 * Wishes that apply on one day: general wish, replaced by the month exception, replaced by the week exception.
 * binding = false (admin setting): the week exception is weighed like a general wish instead of being fixed.
 */
export function mergePreferencesForDate(base, dateKey, { weekBinding = true } = {}) {
  const monthly = mergeMonthlyPreferences(base, String(dateKey).slice(0, 7));
  const week = getWeekPreference(base, dateKey);
  if (!week) return monthly;
  const merged = { ...monthly, week_override: true, week_exception: week };
  if (week.preferred_shifts.length > 0 || week.unwanted_shifts.length > 0) {
    merged.preferred_shifts = week.preferred_shifts;
    merged.unwanted_shifts = week.unwanted_shifts;
    merged.monthly_override = weekBinding;
  }
  return merged;
}
