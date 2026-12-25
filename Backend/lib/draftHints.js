/* ================================================ */
/* Hints in the draft                                */
/* They point out what a person should look at: a      */
/* shift with too few or too many people, Colo gaps,     */
/* holidays that are still open, and people who work a    */
/* shift clearly more often than the team. Nothing here    */
/* changes the plan. Pure functions.                        */
/* ================================================ */

import { getColoTaskRequirements } from './coloPlanning.js';
import { openHolidaysOf } from './holidayPlanning.js';
import { addDays, dateKeyOf, daysInMonthOf, weekdayOf } from './planningCalendar.js';

/** Smallest difference to the average that is worth a hint: roughly one block of that shift. */
const ONE_BLOCK = { early: 5, late: 5, night: 7, weekend: 2, colo: 3 };
export const HINT_TYPES = Object.freeze(Object.keys(ONE_BLOCK));
const codeKey = (value) => String(value ?? '').trim().toUpperCase();

/** [{ day, difference }] -> neighbouring days with the same difference become one line. */
function groupDays(entries) {
  const groups = [];
  for (const entry of [...entries].sort((left, right) => left.day - right.day)) {
    const last = groups.at(-1);
    if (last && last.to + 1 === entry.day && last.difference === entry.difference) last.to = entry.day;
    else groups.push({ from: entry.day, to: entry.day, difference: entry.difference });
  }
  return groups;
}

function countShifts(plans, typeOf, coloAssignments) {
  const counts = new Map();
  const of = (employee) => {
    if (!counts.has(employee)) counts.set(employee, { early: 0, late: 0, night: 0, weekend: new Set(), colo: 0, total: 0 });
    return counts.get(employee);
  };
  for (const { month, shifts } of plans) {
    for (const shift of shifts || []) {
      const type = typeOf(shift.shift_code);
      if (!type) continue;
      const entry = of(shift.employee_name);
      entry.total += 1;
      if (type in ONE_BLOCK && type !== 'weekend' && type !== 'colo') entry[type] += 1;
      const dateKey = dateKeyOf(month, Number(shift.day));
      const weekday = weekdayOf(dateKey);
      if (weekday === 6) entry.weekend.add(dateKey);
      if (weekday === 0) entry.weekend.add(addDays(dateKey, -1));
    }
  }
  for (const assignment of coloAssignments) of(assignment.employee_name).colo += 1;
  return counts;
}

/**
 * @param month       'YYYY-MM' of the draft
 * @param shifts      current cells of the draft
 * @param snapshot    config_snapshot of the draft
 * @param issues      result of checkDraft for the same cells
 * @param history     [{ month, shifts }] of the months before, at most window_months - 1
 * @param settings    section "hints" of the optimisation settings
 * @param excluded    names that are never compared (fixed rules, not planned regularly)
 * @param wishes      { employee: Set(type) } shifts somebody asked for: being above the average is intended there
 */
export function buildDraftHints({ month, shifts, snapshot = {}, issues = [], history = [], settings, excluded = [], wishes = {}, holidays = {} }) {
  const result = { enabled: settings.enabled, tooFew: [], tooMany: [], people: [], holidays: [], months: history.length + 1, wished: 0 };
  if (!settings.enabled) return result;
  const types = new Map((snapshot.shiftDefinitions || []).map((definition) => [codeKey(definition.code), String(definition.type || '').toLowerCase()]));
  const typeOf = (code) => types.get(codeKey(code)) || null;
  const openHolidays = openHolidaysOf(holidays, snapshot.optimization?.holidays);
  const assignments = Array.isArray(snapshot.coloAssignments) ? snapshot.coloAssignments : [];

  /* staffing */
  const few = { early: [], late: [], night: [], colo: [] };
  const many = { early: [], late: [], night: [], colo: [] };
  for (const issue of issues) {
    if (issue.rule === 'understaffed') few[issue.type]?.push({ day: issue.day, difference: issue.limit - issue.count });
    if (issue.rule === 'overstaffed' && issue.count - issue.limit >= settings.overstaffed_from) many[issue.type]?.push({ day: issue.day, difference: issue.count - issue.limit });
  }
  const openColo = {};
  const colo = snapshot.coloPlanningConfig;
  if (colo?.enabled && (colo.employeePool || []).length > 0) {
    const period = snapshot.planningPeriod || {};
    for (let day = Number(period.startDay) || 1; day <= (Number(period.endDay) || daysInMonthOf(month)); day++) {
      const dateKey = dateKeyOf(month, day);
      const required = getColoTaskRequirements(weekdayOf(dateKey), colo).reduce((sum, task) => sum + task.required, 0);
      if (required === 0) continue;
      const actual = assignments.filter((entry) => String(entry.date).slice(0, 10) === dateKey).length;
      if (actual < required) { if (openHolidays[dateKey]) openColo[dateKey] = required - actual; else few.colo.push({ day, difference: required - actual }); }
      if (actual - required >= settings.overstaffed_from) many.colo.push({ day, difference: actual - required });
    }
  }
  for (const type of Object.keys(few)) {
    if (settings.understaffed && few[type].length > 0) result.tooFew.push({ type, days: few[type].length, groups: groupDays(few[type]) });
    if (settings.overstaffed && many[type].length > 0) result.tooMany.push({ type, days: many[type].length, groups: groupDays(many[type]) });
  }

  /* holidays the supervisors still plan */
  for (const [dateKey, name] of Object.entries(openHolidays).sort()) {
    if (!dateKey.startsWith(month)) continue;
    const day = Number(dateKey.slice(8));
    const open = issues.filter((issue) => issue.rule === 'holiday_open' && issue.day === day).map((issue) => ({ type: issue.type, missing: issue.limit - issue.count }));
    if (openColo[dateKey]) open.push({ type: 'colo', missing: openColo[dateKey] });
    result.holidays.push({ day, name, open });
  }

  /* people far above the average of the team */
  if (settings.frequency) {
    const left = new Set(excluded);
    const counts = countShifts([...history, { month, shifts }], typeOf, assignments);
    const present = new Set(shifts.filter((shift) => typeOf(shift.shift_code)).map((shift) => shift.employee_name));
    const pool = new Set((colo?.employeePool || []).map((name) => String(name).toLocaleLowerCase('de-DE')));
    for (const type of HINT_TYPES) {
      if (!settings[type]) continue;
      const team = [...present].filter((employee) => !left.has(employee) && (type !== 'colo' || pool.has(employee.toLocaleLowerCase('de-DE'))));
      if (team.length < 4) continue; // an average of three people says nothing
      const amount = (employee) => (type === 'weekend' ? counts.get(employee).weekend.size : counts.get(employee)[type]);
      const average = team.reduce((sum, employee) => sum + amount(employee), 0) / team.length;
      for (const employee of team) {
        const count = amount(employee);
        if (count - average < Math.max(average * settings.percent / 100, ONE_BLOCK[type])) continue;
        if (wishes[employee]?.has(type)) { result.wished += 1; continue; }
        result.people.push({ employee, type, count, average: Number(average.toFixed(1)) });
      }
    }
    result.people.sort((a, b) => (b.count / Math.max(b.average, 1)) - (a.count / Math.max(a.average, 1)) || a.employee.localeCompare(b.employee, 'de'));
  }
  return result;
}
