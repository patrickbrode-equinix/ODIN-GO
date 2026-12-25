/* ================================================ */
/* Calendar helpers for period planning              */
/* Dates are 'YYYY-MM-DD' keys; the arithmetic runs  */
/* on UTC day numbers, so daylight saving changes    */
/* can never move a day.                             */
/* ================================================ */

const DAY_MS = 86_400_000;
const pad2 = (value) => String(value).padStart(2, '0');

export function toDayNumber(dateKey) {
  const [year, month, day] = String(dateKey).split('-').map(Number);
  return Math.round(Date.UTC(year, month - 1, day) / DAY_MS);
}

export function fromDayNumber(dayNumber) {
  const date = new Date(dayNumber * DAY_MS);
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
}

export function toDateKey(value) {
  if (value instanceof Date) return `${value.getFullYear()}-${pad2(value.getMonth() + 1)}-${pad2(value.getDate())}`;
  return String(value ?? '').slice(0, 10);
}

/** True for an existing calendar day in the form YYYY-MM-DD. */
export function isDateKey(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value ?? '')) && fromDayNumber(toDayNumber(value)) === value;
}

export const addDays = (dateKey, days) => fromDayNumber(toDayNumber(dateKey) + days);
/** 0 = Sunday ... 6 = Saturday (1970-01-01 was a Thursday). */
export const weekdayOf = (dateKey) => (((toDayNumber(dateKey) + 4) % 7) + 7) % 7;
export const mondayOf = (dateKey) => addDays(dateKey, -((weekdayOf(dateKey) + 6) % 7));
export const monthOf = (dateKey) => String(dateKey).slice(0, 7);
export const quarterOf = (monthKey) => `${String(monthKey).slice(0, 4)}-Q${Math.ceil(Number(String(monthKey).slice(5, 7)) / 3)}`;
export const dateKeyOf = (monthKey, day) => `${monthKey}-${pad2(day)}`;
export const daysInMonthOf = (monthKey) => new Date(Date.UTC(Number(monthKey.slice(0, 4)), Number(monthKey.slice(5, 7)), 0)).getUTCDate();

export function addMonths(monthKey, months) {
  const index = Number(monthKey.slice(0, 4)) * 12 + Number(monthKey.slice(5, 7)) - 1 + months;
  return `${Math.floor(index / 12)}-${pad2((index % 12) + 1)}`;
}

export function monthsOfQuarter(quarterKey) {
  const year = quarterKey.slice(0, 4);
  const first = (Number(quarterKey.slice(6)) - 1) * 3 + 1;
  return [0, 1, 2].map((offset) => `${year}-${pad2(first + offset)}`);
}

/**
 * The month a week belongs to for every weekly count (night weeks, late weeks): the month of its Thursday (ISO rule).
 * A week that crosses a month end is therefore counted exactly once, also across quarters and years.
 */
export const weekMonthOf = (mondayKey) => monthOf(addDays(mondayKey, 3));

/** ISO 8601 week number and week year. */
export function isoWeekOf(dateKey) {
  const thursday = toDayNumber(mondayOf(dateKey)) + 3;
  const year = Number(fromDayNumber(thursday).slice(0, 4));
  return { week: Math.floor((thursday - toDayNumber(`${year}-01-01`)) / 7) + 1, year };
}

const german = (dateKey) => `${dateKey.slice(8, 10)}.${dateKey.slice(5, 7)}.${dateKey.slice(0, 4)}`;

/** "KW 9 – 01.03.2027 bis 07.03.2027" */
export function formatWeekLabel(mondayKey) {
  return `KW ${isoWeekOf(mondayKey).week} – ${german(mondayKey)} bis ${german(addDays(mondayKey, 6))}`;
}

/** Mondays of all weeks that touch the month. */
export function weeksOfMonth(monthKey) {
  const mondays = [];
  const last = dateKeyOf(monthKey, daysInMonthOf(monthKey));
  for (let monday = mondayOf(dateKeyOf(monthKey, 1)); monday <= last; monday = addDays(monday, 7)) mondays.push(monday);
  return mondays;
}
