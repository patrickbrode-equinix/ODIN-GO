/* ================================================ */
/* Employee wishes: one service for both sides       */
/* The wish page (own wishes) and the user            */
/* management (administrator) use the same parsing,    */
/* validation, conflict check and storage.             */
/* ================================================ */

import { parseAdminPreferenceInput } from '../lib/employeePreferenceInput.js';
import { parseWeekPreferences, readWeekPreferences } from '../lib/weekPreferences.js';
import { describeSpecialRule, nameFormsOf, resolveSpecialRules } from '../lib/specialRules.js';
import { findWishConflicts } from '../lib/wishConflicts.js';
import { MAX_NIGHT_WEEKS_PER_MONTH, QUOTA_LIMITS, evaluateQuota, parseShiftQuotas, readShiftQuotas, summarizeWeeks } from '../lib/wishQuotas.js';
import { OPTIMIZATION_KEY, readOptimizationSettings } from '../lib/optimizationSettings.js';
import { labelOf } from './planningContext.js';
import { logSettingsChange } from './settingsAudit.js';

export const PREFERENCE_AUDIT_DOMAIN = 'employee_preferences';

const JSON_COLUMNS = new Set(['preferred_shifts', 'unwanted_shifts', 'preferred_holidays', 'preferred_days', 'blocked_days', 'avoid_colleagues', 'monthly_preferences', 'preferred_colleagues', 'shift_quotas', 'week_preferences']);
const COLUMNS = new Set([...JSON_COLUMNS, 'max_nights_per_month', 'max_weekends_per_month', 'workload_preference', 'weekend_late_preferred']);

/** Only fields that are present in the body are returned. { error } or { values }. */
export function parsePreferenceInput(body = {}, { userId = null } = {}) {
  const parsed = parseAdminPreferenceInput(body, { userId });
  if (parsed.error) return parsed;
  const { values } = parsed;
  if ('shift_quotas' in body) {
    const quotas = parseShiftQuotas(body.shift_quotas);
    if (quotas.error) return quotas;
    values.shift_quotas = quotas.value;
  }
  if ('week_preferences' in body) {
    const weeks = parseWeekPreferences(body.week_preferences);
    if (weeks.error) return weeks;
    values.week_preferences = weeks.value;
  }
  if ('weekend_late_preferred' in body) values.weekend_late_preferred = body.weekend_late_preferred === true;
  return { values };
}

export async function loadPreferenceRow(query, userId) {
  const { rows } = await query('SELECT * FROM employee_preferences WHERE user_id = $1', [userId]);
  return rows[0] || null;
}

const comparable = (column, value) => {
  if (value === undefined || value === null) return column === 'weekend_late_preferred' ? 'false' : JSON_COLUMNS.has(column) ? (/^(monthly_preferences|shift_quotas|week_preferences)$/.test(column) ? '{}' : '[]') : null;
  if (!JSON_COLUMNS.has(column)) return String(value);
  // jsonb does not keep the order of the keys
  const sorted = (entry) => (Array.isArray(entry) ? entry.map(sorted) : entry && typeof entry === 'object' ? Object.fromEntries(Object.keys(entry).sort().map((key) => [key, sorted(entry[key])])) : entry);
  return JSON.stringify(sorted(typeof value === 'string' ? JSON.parse(value) : value));
};

/** Stores the given fields; everything else keeps its value. With an actor every changed field is written to the change log. */
export async function savePreferences({ query, userId, values, actor = null, note = null }) {
  const next = { ...values };
  if (Array.isArray(next.preferred_colleagues) && next.preferred_colleagues.length > 0) {
    const { rows } = await query('SELECT id FROM users WHERE id = ANY($1::int[]) AND is_root = FALSE', [next.preferred_colleagues]);
    const known = new Set(rows.map((row) => Number(row.id)));
    next.preferred_colleagues = next.preferred_colleagues.filter((id) => known.has(id));
  }
  const columns = Object.keys(next).filter((column) => COLUMNS.has(column));
  if (columns.length === 0) return { row: await loadPreferenceRow(query, userId), changed: [] };
  const before = actor ? await loadPreferenceRow(query, userId) : null;
  const placeholder = (column, index) => `$${index + 2}${JSON_COLUMNS.has(column) ? '::jsonb' : ''}`;
  const { rows } = await query(
    `INSERT INTO employee_preferences (user_id, ${columns.join(', ')}, updated_at)
     VALUES ($1, ${columns.map(placeholder).join(', ')}, NOW())
     ON CONFLICT (user_id) DO UPDATE SET ${columns.map((column) => `${column} = EXCLUDED.${column}`).join(', ')}, updated_at = NOW()
     RETURNING *`,
    [userId, ...columns.map((column) => (JSON_COLUMNS.has(column) ? JSON.stringify(next[column]) : next[column]))],
  );
  const changed = actor ? columns.filter((column) => comparable(column, before?.[column]) !== comparable(column, next[column])) : columns;
  if (actor) {
    for (const column of changed) await logSettingsChange(PREFERENCE_AUDIT_DOMAIN, `user:${userId}.${column}`, comparable(column, before?.[column]), comparable(column, next[column]), String(actor).slice(0, 120), note);
  }
  return { row: rows[0], changed };
}

/** Removes all wishes. Notes of the management are no wishes and stay. */
export async function deletePreferences({ query, userId, actor, note = null }) {
  if (!(await loadPreferenceRow(query, userId))) return { row: null, changed: [] };
  const values = {
    preferred_shifts: [], unwanted_shifts: [], preferred_holidays: [], preferred_days: [], blocked_days: [], avoid_colleagues: [], preferred_colleagues: [],
    max_nights_per_month: null, max_weekends_per_month: null, monthly_preferences: {}, shift_quotas: {}, week_preferences: {}, weekend_late_preferred: false,
  };
  return savePreferences({ query, userId, values, actor, note });
}

/** Facts the wish editor needs besides the wishes: limits, admin settings, special rule, absences. */
export async function loadPreferenceContext(query, userId) {
  const soft = async (action, fallback) => { try { return await action(); } catch (error) { console.warn('[PREFERENCES]', error.message); return fallback; } };
  const settings = readOptimizationSettings(await soft(async () => (await query('SELECT value FROM app_settings WHERE key = $1', [OPTIMIZATION_KEY])).rows[0]?.value, null));
  const gap = await soft(async () => Number((await query('SELECT value FROM app_settings WHERE key = $1', ['shiftplan.min_weekend_gap_weeks'])).rows[0]?.value), NaN);
  const rotation = await soft(async () => (await query('SELECT max_nights_per_month, max_weekends_per_month FROM shift_rotation_rules ORDER BY id LIMIT 1')).rows[0] || {}, {});
  const user = await soft(async () => (await query('SELECT id, first_name, last_name, provisioned_employee_name FROM users WHERE id = $1', [userId])).rows[0], null);
  const names = user ? nameFormsOf(user) : [];
  const rules = await soft(async () => (await query('SELECT * FROM shiftplan_special_rules ORDER BY is_system DESC, id')).rows, []);
  const own = user ? resolveSpecialRules(rules, names.slice(0, 1), new Map([[Number(userId), names[0]]])).get(names[0]) : null;
  const absences = await soft(async () => (await query(
    `SELECT to_char(start_date, 'YYYY-MM-DD') AS start_date, to_char(end_date, 'YYYY-MM-DD') AS end_date FROM absences
      WHERE end_date >= CURRENT_DATE AND (employee_id = $1 OR (employee_id IS NULL AND employee_name = ANY($2::text[])))`,
    [userId, names],
  )).rows, []);
  return {
    specialRule: own ? describeSpecialRule(own) : null,
    absences,
    minWeekendGapWeeks: Number.isFinite(gap) && gap > 0 ? gap : 3,
    rules: {
      quotaLimits: QUOTA_LIMITS,
      quotaUnit: 'week',
      maxNightWeeksPerMonth: MAX_NIGHT_WEEKS_PER_MONTH,
      nightQuotaBinding: settings.wishes.night_quota_binding,
      lateQuotaBinding: settings.wishes.late_quota_binding,
      weekExceptionBinding: settings.wishes.week_exception_binding,
      weekendLateCountsToQuota: settings.wishes.weekend_late_counts_to_quota,
      maxNightsPerMonth: Number(rotation.max_nights_per_month) || null,
      maxWeekendsPerMonth: Number(rotation.max_weekends_per_month) || null,
      minWeekendGapWeeks: Number.isFinite(gap) && gap > 0 ? gap : 3,
    },
  };
}

/**
 * How far the quantity wishes are met in the published plan (table shifts) of the current year and later.
 * A quarter that is only partly planned is marked with complete = false.
 */
export async function loadQuotaProgress(query, userId, storedQuotas, { weekendCounts = true } = {}) {
  const quotas = readShiftQuotas(storedQuotas);
  if (Object.keys(quotas).length === 0) return [];
  try {
    const user = (await query('SELECT id, first_name, last_name, provisioned_employee_name FROM users WHERE id = $1', [userId])).rows[0];
    if (!user) return [];
    // The plan stores "Januar 2027", older imports the key itself.
    const year = new Date().getFullYear();
    const monthKeys = new Map([year, year + 1].flatMap((entry) => Array.from({ length: 12 }, (_, index) => `${entry}-${String(index + 1).padStart(2, '0')}`)).flatMap((key) => [[key, key], [labelOf(key), key]]));
    const [{ rows }, { rows: definitions }] = await Promise.all([
      query('SELECT month, day, shift_code FROM shifts WHERE employee_name = ANY($1::text[]) AND month = ANY($2::text[])', [nameFormsOf(user), [...monthKeys.keys()]]),
      query('SELECT code, shift_type FROM shift_definitions'),
    ]);
    const types = new Map(definitions.map((entry) => [String(entry.code).toUpperCase(), String(entry.shift_type || '').toLowerCase()]));
    const typeOf = (raw) => {
      const code = String(raw || '').trim().toUpperCase();
      const type = types.get(code) || { E: 'early', L: 'late', N: 'night' }[code[0]];
      return ['early', 'late', 'night', 'special'].includes(type) ? type : null;
    };
    const row = new Map(rows.map((entry) => [`${monthKeys.get(entry.month)}-${String(entry.day).padStart(2, '0')}`, entry.shift_code]));
    const months = [...new Set(rows.map((entry) => monthKeys.get(entry.month)))].sort();
    if (months.length === 0) return [];
    const weeks = summarizeWeeks(row, typeOf);
    return Object.entries(quotas).flatMap(([type, quota]) => evaluateQuota({ type, quota, weeks, months, weekendCounts }));
  } catch (error) {
    console.warn('[PREFERENCES] Erfüllung der Schichtanzahl nicht lesbar:', error.message);
    return [];
  }
}

export { findWishConflicts as describePreferenceConflicts };

/** Stored row -> the new fields in a clean form (damaged entries are treated as "no wish"). */
export function readNewPreferenceFields(row) {
  return {
    shift_quotas: readShiftQuotas(row?.shift_quotas),
    week_preferences: readWeekPreferences(row?.week_preferences),
    weekend_late_preferred: row?.weekend_late_preferred === true,
  };
}
