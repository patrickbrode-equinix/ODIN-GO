/* ================================================ */
/* Employee wish input                              */
/* Normalises the wishes an administrator edits for */
/* an employee. Only fields that are present in the */
/* body are changed; everything else keeps its      */
/* stored value.                                    */
/* ================================================ */

import { currentShiftCode } from './legacyShiftCodes.js';

const EXCLUDED_CODES = new Set(['HE1', 'HE2', 'HL1', 'HL2']);
// Wishes refer to the base shift: weekend variants are mapped.
const BASE_CODES = { E1SA: 'E1', E1WE: 'E1', E2SA: 'E2', E2WE: 'E2', L1WE: 'L1', NS: 'N' };

export function sanitizeShiftCodes(value) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value
    .map((code) => currentShiftCode(String(code || '').trim().toUpperCase()))
    .map((code) => BASE_CODES[code] || code)
    .filter((code) => code && !EXCLUDED_CODES.has(code)))].slice(0, 20);
}

function limit(value, max) {
  const parsed = Number.parseInt(String(value ?? ''), 10);
  return Number.isInteger(parsed) && parsed > 0 ? Math.min(parsed, max) : null;
}

/** Returns { error } or { values } where values only contains the fields that were sent. */
export function parseAdminPreferenceInput(body = {}, { userId = null } = {}) {
  const values = {};
  if ('preferred_shifts' in body) values.preferred_shifts = sanitizeShiftCodes(body.preferred_shifts);
  if ('unwanted_shifts' in body) values.unwanted_shifts = sanitizeShiftCodes(body.unwanted_shifts);
  if ('blocked_days' in body) {
    values.blocked_days = Array.isArray(body.blocked_days)
      ? [...new Set(body.blocked_days.map((day) => Number.parseInt(String(day), 10)).filter((day) => Number.isInteger(day) && day >= 0 && day <= 6))]
      : [];
  }
  if ('preferred_holidays' in body) values.preferred_holidays = Array.isArray(body.preferred_holidays) ? body.preferred_holidays.map(String).slice(0, 30) : [];
  if ('max_nights_per_month' in body) values.max_nights_per_month = limit(body.max_nights_per_month, 21);
  if ('max_weekends_per_month' in body) values.max_weekends_per_month = limit(body.max_weekends_per_month, 3);
  if ('preferred_colleagues' in body) {
    const ids = Array.isArray(body.preferred_colleagues)
      ? [...new Set(body.preferred_colleagues.map((id) => Number.parseInt(String(id), 10)).filter((id) => Number.isInteger(id) && id > 0 && id !== userId))]
      : [];
    if (ids.length > 4) return { error: 'Es können maximal vier Wunschkollegen ausgewählt werden.' };
    values.preferred_colleagues = ids;
  }
  if ('monthly_preferences' in body) {
    const source = body.monthly_preferences && typeof body.monthly_preferences === 'object' && !Array.isArray(body.monthly_preferences) ? body.monthly_preferences : {};
    values.monthly_preferences = Object.fromEntries(Object.entries(source)
      .filter(([key, value]) => /^\d{4}-(0[1-9]|1[0-2])$/.test(key) && value && typeof value === 'object')
      .map(([key, value]) => [key, { preferred_shifts: sanitizeShiftCodes(value.preferred_shifts), unwanted_shifts: sanitizeShiftCodes(value.unwanted_shifts) }]));
  }
  return { values };
}

/** True when a stored row contains at least one wish. A row alone is not enough: it may only hold notes. */
export function hasSubmittedEmployeePreferences(preferenceRow) {
  if (!preferenceRow || typeof preferenceRow !== 'object') return false;

  const hasEntries = (value) => Array.isArray(value) && value.some((entry) => String(entry ?? '').trim());
  // Wishes entered for a single month (monthly_preferences: { "YYYY-MM": { preferred_shifts, unwanted_shifts, ... } })
  // count as well, otherwise an employee who only wished for one month shows up as "keine Wünsche".
  const monthly = preferenceRow.monthly_preferences && typeof preferenceRow.monthly_preferences === 'object'
    ? Object.values(preferenceRow.monthly_preferences)
    : [];
  const hasMonthlyWish = monthly.some((entry) => entry && typeof entry === 'object' && (
    hasEntries(entry.preferred_shifts) || hasEntries(entry.unwanted_shifts) || hasEntries(entry.preferred_holidays)
    || hasEntries(entry.preferred_days) || hasEntries(entry.blocked_days)
  ));

  return (
    hasEntries(preferenceRow.preferred_shifts)
    || hasEntries(preferenceRow.unwanted_shifts)
    || hasEntries(preferenceRow.preferred_holidays)
    || hasEntries(preferenceRow.preferred_days)
    || hasEntries(preferenceRow.blocked_days)
    || hasEntries(preferenceRow.preferred_colleagues)
    || hasEntries(preferenceRow.avoid_colleagues)
    || hasMonthlyWish
    || Object.keys(preferenceRow.shift_quotas || {}).length > 0
    || Object.keys(preferenceRow.week_preferences || {}).length > 0
    || preferenceRow.weekend_late_preferred === true
    || (preferenceRow.max_nights_per_month !== null && preferenceRow.max_nights_per_month !== undefined && Number.isInteger(Number(preferenceRow.max_nights_per_month)))
    || (preferenceRow.max_weekends_per_month !== null && preferenceRow.max_weekends_per_month !== undefined && Number.isInteger(Number(preferenceRow.max_weekends_per_month)))
  );
}
