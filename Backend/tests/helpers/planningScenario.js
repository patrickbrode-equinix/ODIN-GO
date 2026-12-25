/* ================================================ */
/* Complete planning run for tests                   */
/* Same steps as the routes: load the context, chain   */
/* the months, global optimisation, evaluation.        */
/* No database server: the in-memory stand-in answers. */
/* ================================================ */

import pool from '../../db.js';
import { addDays, addMonths, dateKeyOf, daysInMonthOf, mondayOf, weekdayOf } from '../../lib/planningCalendar.js';
import { isNightWeek, summarizeWeeks } from '../../lib/wishQuotas.js';
import { generateShiftPlan } from '../../routes/shiftplanControl.js';
import { loadPlanContext } from '../../services/planningContext.js';
import { finalizeGeneratedPlans } from '../../services/planFinalizer.js';
import { createFakePlanningDb } from './fakePlanningDb.js';

export const nameOf = (index) => `Test Person ${String(index).padStart(2, '0')}`;

/** Team without wishes; customize(db, names) changes whatever the test needs. */
export function buildTeam(count, customize) {
  const { db, query } = createFakePlanningDb();
  const names = Array.from({ length: count }, (_, index) => nameOf(index));
  db.employees = [...names];
  db.preferences = names.map((name, index) => ({
    user_id: 700 + index, first_name: 'Test', last_name: name, provisioned_employee_name: name,
    preferred_shifts: [], unwanted_shifts: [], blocked_days: [], preferred_holidays: [], preferred_days: [],
    max_nights_per_month: null, max_weekends_per_month: null, monthly_preferences: {}, preferred_colleagues: [],
    shift_quotas: {}, week_preferences: {}, weekend_late_preferred: false,
  }));
  // The DBS pool has its own tests.
  db.settings.set('shiftplan.dbs_enabled', 'false');
  db.definitions = db.definitions.filter((definition) => definition.code !== 'DBS');
  db.staffingRules = db.staffingRules.filter((rule) => rule.shift_type !== 'special');
  db.staffingDayLimits = db.staffingDayLimits.filter((rule) => rule.shift_type !== 'special');
  customize?.(db, names);
  return { db, query, names };
}

export const monthRange = (first, count) => Array.from({ length: count }, (_, index) => addMonths(first, index));

export const setOptimization = (db, settings) => db.settings.set('shiftplan.optimization', JSON.stringify(settings));

export const vacation = (employee, from, to, type = 'vacation') => ({ employee_name: employee, employee_id: null, start_date: from, end_date: to, type, source: 'manual' });

export async function runPlanning(team, months, { seed = 1, effort = 1, keepManual = false } = {}) {
  pool.query = team.query;
  const saved = { log: console.log, warn: console.warn };
  console.log = () => {};
  console.warn = () => {};
  try {
    const context = await loadPlanContext({ query: team.query, months, keepManual });
    const plans = [];
    let carryState = null;
    for (const month of months) {
      const result = await generateShiftPlan(Number(month.slice(0, 4)), Number(month.slice(5)), daysInMonthOf(month), 'test', { carryState, varietySeed: seed, planContext: context });
      carryState = result.carryState;
      context.history.set(month, result.shifts);
      plans.push({ month, result });
    }
    await finalizeGeneratedPlans(plans, { context, seed, effort });
    return describeRun(team, plans);
  } finally {
    Object.assign(console, saved);
  }
}

function describeRun(team, plans) {
  const types = new Map(team.db.definitions.map((definition) => [definition.code, definition.shift_type]));
  const typeOf = (code) => types.get(String(code || '').toUpperCase()) || null;
  const rows = new Map(team.names.map((name) => [name, new Map()]));
  for (const { month, result } of plans) for (const shift of result.shifts) rows.get(shift.employee_name)?.set(dateKeyOf(month, Number(shift.day)), shift.shift_code);
  const conflicts = plans.flatMap(({ result }) => result.conflicts);
  return {
    plans, rows, typeOf, conflicts,
    codeOn: (name, date) => rows.get(name).get(date) || null,
    codesInWeek: (name, date) => Array.from({ length: 7 }, (_, offset) => rows.get(name).get(addDays(mondayOf(date), offset)) || null),
    nightWeeks: (name, months) => [...summarizeWeeks(rows.get(name), typeOf).values()].filter((week) => isNightWeek(week) && (!months || months.includes(week.month))).length,
    weekends: (name) => [...new Set([...rows.get(name)].filter(([date]) => [0, 6].includes(weekdayOf(date))).map(([date]) => mondayOf(date)))].sort(),
  };
}

/** Largest number of night weeks anybody has in one month: must never exceed two. */
export function mostNightWeeksPerMonth(run, months) {
  let most = 0;
  for (const name of run.rows.keys()) for (const month of months) most = Math.max(most, run.nightWeeks(name, [month]));
  return most;
}
