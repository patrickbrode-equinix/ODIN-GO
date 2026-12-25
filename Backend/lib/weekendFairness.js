/* ================================================ */
/* Weekend load and fairness                         */
/* One definition of "weekend duty" for the generator, */
/* the optimiser and the evaluation.                  */
/* Only comparable people are compared: whoever can    */
/* not or must not work weekends (admin exclusion,     */
/* special rule, own pool rotation, individual          */
/* exemption) is left out, and the expected load follows */
/* the weekends a person was really available.          */
/* ================================================ */

import { addDays, addMonths, mondayOf, monthOf, monthsOfQuarter, quarterOf, weekdayOf } from './planningCalendar.js';

const ROLLING = { rolling_3: 3, rolling_6: 6, rolling_12: 12 };

/** Months BEFORE the planned period that count as history. The planned months never appear here (no double counting). */
export function historyMonthsFor(window, firstMonth) {
  if (window === 'current_month') return [];
  if (window === 'current_quarter') return monthsOfQuarter(quarterOf(firstMonth)).filter((month) => month < firstMonth);
  if (window === 'calendar_year') {
    return Array.from({ length: Number(firstMonth.slice(5)) - 1 }, (_, index) => `${firstMonth.slice(0, 4)}-${String(index + 1).padStart(2, '0')}`);
  }
  const count = ROLLING[window] || 6;
  return Array.from({ length: count }, (_, index) => addMonths(firstMonth, index - count));
}

/** Worked weekends of one person: [{ monday, saturday, sunday }] in calendar order. row: Map(dateKey -> code). */
export function collectWeekends(row, isWorked) {
  const weekends = new Map();
  for (const [dateKey, code] of row) {
    const weekday = weekdayOf(dateKey);
    if ((weekday !== 6 && weekday !== 0) || !isWorked(code)) continue;
    const monday = mondayOf(dateKey);
    if (!weekends.has(monday)) weekends.set(monday, { monday, saturday: false, sunday: false });
    weekends.get(monday)[weekday === 6 ? 'saturday' : 'sunday'] = true;
  }
  return [...weekends.values()].sort((left, right) => left.monday.localeCompare(right.monday));
}

export function weekendLoad(weekend, settings) {
  const saturday = weekend.saturday ? Number(settings.saturday_weight) : 0;
  const sunday = weekend.sunday ? Number(settings.sunday_weight) : 0;
  return settings.count_mode === 'days' ? saturday + sunday : Math.max(saturday, sunday);
}

/** Months a worked weekend is charged to (monthly and quarterly limits). */
export function weekendMonths(weekend, settings) {
  const saturday = monthOf(addDays(weekend.monday, 5));
  const sunday = monthOf(addDays(weekend.monday, 6));
  if (settings.boundary_mode !== 'days' || saturday === sunday) return [saturday];
  return [...(weekend.saturday ? [saturday] : []), ...(weekend.sunday ? [sunday] : [])];
}

/** Number of worked weekends that directly follow another worked weekend, and the longest run. */
export function consecutiveWeekends(weekends) {
  let consecutive = 0;
  let longest = weekends.length > 0 ? 1 : 0;
  let run = 1;
  for (let index = 1; index < weekends.length; index++) {
    if (weekends[index].monday === addDays(weekends[index - 1].monday, 7)) {
      consecutive += 1;
      run += 1;
      longest = Math.max(longest, run);
    } else run = 1;
  }
  return { consecutive, longest };
}

/**
 * Expected load and deviation. entries: [{ employee, load, available, comparable }].
 * Everybody gets the same rate (load per available weekend); nobody is expected to catch up for weekends
 * on which vacation or another absence made duty impossible.
 */
export function distributeExpected(entries) {
  const comparable = entries.filter((entry) => entry.comparable && entry.available > 0);
  const totalLoad = comparable.reduce((sum, entry) => sum + entry.load, 0);
  const totalAvailable = comparable.reduce((sum, entry) => sum + entry.available, 0);
  const rate = totalAvailable > 0 ? totalLoad / totalAvailable : 0;
  return new Map(entries.map((entry) => {
    if (!entry.comparable || !(entry.available > 0)) return [entry.employee, { ...entry, expected: null, deviation: null, score: null }];
    const expected = rate * entry.available;
    const deviation = entry.load - expected;
    return [entry.employee, { ...entry, expected, deviation, score: fairnessScore(deviation, expected) }];
  }));
}

/** 100 = exactly the expected share, 0 = off by the complete expected share (at least two weekends). */
export function fairnessScore(deviation, expected) {
  return Math.round(100 * Math.max(0, 1 - Math.abs(deviation) / Math.max(2, expected)));
}
