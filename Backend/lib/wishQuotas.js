/* ================================================ */
/* Quantity wishes for night and late shifts         */
/*                                                   */
/* The generator plans night and late shifts as      */
/* Monday-anchored week blocks, so the unit of both   */
/* wishes is a WEEK (night week / late week).        */
/* One entry per type: { period, amount }. A person   */
/* therefore has either a monthly or a quarterly      */
/* wish, never both at once.                          */
/* ================================================ */

import { mondayOf, monthsOfQuarter, quarterOf, weekMonthOf, weekdayOf } from './planningCalendar.js';

export const QUOTA_TYPES = Object.freeze(['night', 'late']);
export const QUOTA_PERIODS = Object.freeze(['month', 'quarter']);
/** Absolute upper limit, independent of every wish and every setting. */
export const MAX_NIGHT_WEEKS_PER_MONTH = 2;
/** A calendar month always contains four or five week blocks; four late weeks is the largest amount that fits every month. */
export const MAX_LATE_WEEKS_PER_MONTH = 4;

export const QUOTA_LIMITS = Object.freeze({
  night: Object.freeze({ month: MAX_NIGHT_WEEKS_PER_MONTH, quarter: MAX_NIGHT_WEEKS_PER_MONTH * 3 }),
  late: Object.freeze({ month: MAX_LATE_WEEKS_PER_MONTH, quarter: MAX_LATE_WEEKS_PER_MONTH * 3 }),
});

const TYPE_LABELS = { night: 'Nachtschicht', late: 'Spätschicht' };
const PERIOD_LABELS = { month: 'Monat', quarter: 'Quartal' };

/** "Nachtschicht: 3 Wochen pro Quartal" */
export function formatQuota(type, quota) {
  if (!quota) return `${TYPE_LABELS[type]}: keine Vorgabe`;
  return `${TYPE_LABELS[type]}: ${quota.amount} ${quota.amount === 1 ? 'Woche' : 'Wochen'} pro ${PERIOD_LABELS[quota.period]}`;
}

/** Strict check of the input. Returns { error } or { value } (null entries = wish removed). */
export function parseShiftQuotas(input) {
  if (input === null || input === undefined) return { value: {} };
  if (typeof input !== 'object' || Array.isArray(input)) return { error: 'Ungültige Angabe zur Schichtanzahl' };
  const value = {};
  for (const [type, quota] of Object.entries(input)) {
    if (!QUOTA_TYPES.includes(type)) return { error: `Unbekannte Schichtart „${type}“` };
    if (quota === null || quota === undefined) continue;
    if (!QUOTA_PERIODS.includes(quota.period)) return { error: `${TYPE_LABELS[type]}: Bezugszeitraum muss Monat oder Quartal sein` };
    const amount = Number(quota.amount);
    const max = QUOTA_LIMITS[type][quota.period];
    if (!Number.isInteger(amount) || amount < 0 || amount > max) {
      return { error: `${TYPE_LABELS[type]}: pro ${PERIOD_LABELS[quota.period]} sind 0 bis ${max} Wochen möglich` };
    }
    value[type] = { period: quota.period, amount };
  }
  return { value };
}

/** Tolerant variant for stored data: invalid parts are treated as "no wish". */
export function readShiftQuotas(stored) {
  const value = {};
  for (const type of QUOTA_TYPES) {
    const parsed = parseShiftQuotas({ [type]: stored && typeof stored === 'object' ? stored[type] : null });
    if (parsed.value?.[type]) value[type] = parsed.value[type];
  }
  return value;
}

/** Stable small number from a name: spreads the extra weeks of different people over different months of a quarter. */
function nameHash(name) {
  let hash = 0;
  for (const char of String(name || '')) hash = (hash * 31 + char.codePointAt(0)) % 9973;
  return hash;
}

/**
 * Even split of a quarterly amount over its three months, e.g. 4 -> [1, 2, 1].
 * Never more than the monthly maximum, extra weeks start in a month that differs per employee.
 */
export function splitQuarterAmount(type, amount, employeeName = '') {
  const cap = QUOTA_LIMITS[type].month;
  const total = Math.min(Math.max(Number(amount) || 0, 0), cap * 3);
  const base = Math.floor(total / 3);
  const extra = total - base * 3;
  const shift = nameHash(employeeName) % 3;
  return [0, 1, 2].map((index) => base + ((index - shift + 3) % 3 < extra ? 1 : 0));
}

/**
 * Target number of weeks for one month. For a quarterly wish the months already planned are taken into account:
 * what is missing (or was planned too much) moves to the remaining months, still at most the monthly maximum.
 * countInMonth(monthKey) returns the weeks already planned in that month.
 */
export function monthlyQuotaTarget({ type, quota, monthKey, employeeName, countInMonth = () => 0 }) {
  if (!quota) return null;
  const cap = QUOTA_LIMITS[type].month;
  if (quota.period === 'month') return Math.min(quota.amount, cap);
  const months = monthsOfQuarter(quarterOf(monthKey));
  const position = months.indexOf(monthKey);
  const plan = splitQuarterAmount(type, quota.amount, employeeName);
  const done = months.slice(0, position).reduce((sum, key) => sum + Number(countInMonth(key) || 0), 0);
  const plannedLater = plan.slice(position + 1).reduce((sum, value) => sum + value, 0);
  const laterCapacity = (2 - position) * cap;
  const open = Math.max(quota.amount - done, 0);
  // Keep the later share, but never less now than the later months can no longer absorb.
  return Math.min(Math.max(open - plannedLater, open - laterCapacity, 0), cap);
}

/**
 * Weekly totals of one person. row: Map(dateKey -> code), typeOf(code) -> early | late | night | special | null.
 * Returns Map(mondayKey -> { month, early, late, night, special, worked, saturday, sunday, lateWeekend }).
 */
export function summarizeWeeks(row, typeOf) {
  const weeks = new Map();
  for (const [dateKey, code] of row) {
    const type = typeOf(code);
    if (!type) continue;
    const monday = mondayOf(dateKey);
    const offset = (weekdayOf(dateKey) + 6) % 7;
    let week = weeks.get(monday);
    if (!week) {
      week = { monday, month: weekMonthOf(monday), early: 0, late: 0, night: 0, special: 0, worked: 0, saturday: null, sunday: null };
      weeks.set(monday, week);
    }
    week[type] = (week[type] || 0) + 1;
    week.worked += 1;
    if (offset === 5) week.saturday = type;
    if (offset === 6) week.sunday = type;
  }
  return weeks;
}

/** Night week: at least one night shift in the week (a seven-night block and a short block both count once). */
export const isNightWeek = (week) => week.night > 0;

/**
 * Late week: at least half of the worked days are late shifts. A week shortened by vacation or a holiday still counts.
 * weekendCounts = false: weeks with a late shift on Saturday or Sunday are not charged to the late quota (admin setting).
 */
export function isLateWeek(week, { weekendCounts = true } = {}) {
  if (week.late <= 0 || week.late * 2 < week.worked) return false;
  return weekendCounts || !(week.saturday === 'late' || week.sunday === 'late');
}

export function countQuotaWeeks(weeks, type, monthKeys, options = {}) {
  const wanted = new Set(Array.isArray(monthKeys) ? monthKeys : [monthKeys]);
  let count = 0;
  for (const week of weeks.values()) {
    if (!wanted.has(week.month)) continue;
    if (type === 'night' ? isNightWeek(week) : isLateWeek(week, options)) count += 1;
  }
  return count;
}

/**
 * Fulfilment of a quantity wish in the evaluated months: one entry per month (monthly wish) or per quarter.
 * complete = false: the evaluated period does not contain the whole quarter, the result is only an interim state.
 */
export function evaluateQuota({ type, quota, weeks, months, weekendCounts = true }) {
  if (!quota) return [];
  const periods = quota.period === 'month'
    ? months.map((key) => ({ key, monthKeys: [key], complete: true }))
    : [...new Set(months.map(quarterOf))].map((key) => ({ key, monthKeys: monthsOfQuarter(key), complete: monthsOfQuarter(key).every((month) => months.includes(month)) }));
  return periods.map((period) => {
    const actual = countQuotaWeeks(weeks, type, period.monthKeys, { weekendCounts });
    const target = quota.amount;
    return {
      type,
      period: quota.period,
      key: period.key,
      target,
      actual,
      complete: period.complete,
      difference: actual - target,
      fulfilment: target === 0 ? (actual === 0 ? 1 : 0) : Math.max(0, 1 - Math.abs(actual - target) / target),
    };
  });
}
