/* ================================================ */
/* Changes of draft cells and the check afterwards   */
/* Pure functions. Everybody may edit a draft, so the  */
/* rules are checked again with the cells as they are   */
/* now: a warning at once, a stop before activation.     */
/* ================================================ */

import { addDays, dateKeyOf, daysInMonthOf, weekdayOf } from './planningCalendar.js';
import { resolveStaffingDayContext } from './staffingLimits.js';
import { MAX_NIGHT_WEEKS_PER_MONTH, isNightWeek, summarizeWeeks } from './wishQuotas.js';
import { normalizePlanningShiftTypeKey } from './shiftplanGeneration.js';
import { openHolidaysOf } from './holidayPlanning.js';

/** Codes that mean "not working" and are never part of the shift definitions. */
export const FREE_CODES = Object.freeze(['FS', 'S', 'ABW', 'SEMINAR']);
export const MAX_CELLS_PER_CHANGE = 400;
const MAX_WORKDAYS_IN_A_ROW = 7; // a night block lasts seven days
const LEGAL_REST_HOURS = 11;

const codeKey = (value) => String(value ?? '').trim().toUpperCase();
const cellKey = (employee, day) => `${employee}|${Number(day)}`;

export function draftEmployees(draft) {
  return new Set([
    ...Object.keys(draft?.fairness || {}),
    ...(Array.isArray(draft?.shifts_json) ? draft.shifts_json : []).map((shift) => shift.employee_name),
  ].filter(Boolean));
}

export function allowedCodes(draft) {
  const definitions = Array.isArray(draft?.config_snapshot?.shiftDefinitions) ? draft.config_snapshot.shiftDefinitions : [];
  return new Set([...definitions.map((definition) => codeKey(definition.code)), ...FREE_CODES].filter(Boolean));
}

/** Request body -> clean list, or { error }. The last entry wins when a cell is named twice. */
export function parseCellChanges(input, draft, { extraEmployees = [] } = {}) {
  if (!Array.isArray(input) || input.length === 0) return { error: 'Es wurden keine Tage ausgewählt.' };
  if (input.length > MAX_CELLS_PER_CHANGE) return { error: `Höchstens ${MAX_CELLS_PER_CHANGE} Tage auf einmal.` };
  const employees = new Set([...draftEmployees(draft), ...extraEmployees]);
  const codes = allowedCodes(draft);
  const days = daysInMonthOf(draft.month);
  const cells = new Map();
  for (const entry of input) {
    const employeeName = String(entry?.employeeName || '').trim();
    const day = Number(entry?.day);
    const code = codeKey(entry?.shiftCode);
    if (!employees.has(employeeName)) return { error: `${employeeName || 'Diese Person'} gehört nicht zu diesem Entwurf.` };
    if (!Number.isInteger(day) || day < 1 || day > days) return { error: 'Diesen Tag gibt es in dem Monat nicht.' };
    if (code && !codes.has(code)) return { error: `Die Schicht „${code}“ gibt es nicht.` };
    cells.set(cellKey(employeeName, day), { employeeName, day, code, expected: entry?.previous === undefined ? null : codeKey(entry.previous) });
  }
  return { cells: [...cells.values()] };
}

/**
 * Applies the cells. `outdated` lists cells that somebody else has changed in the meantime
 * (the caller must not save then); `changes` holds only the cells that really differ.
 */
export function applyCellChanges(shifts, cells) {
  const current = new Map((Array.isArray(shifts) ? shifts : []).map((shift) => [cellKey(shift.employee_name, shift.day), shift]));
  const outdated = [];
  const changes = [];
  for (const cell of cells) {
    const key = cellKey(cell.employeeName, cell.day);
    const before = codeKey(current.get(key)?.shift_code);
    if (cell.expected !== null && cell.expected !== before) { outdated.push({ employeeName: cell.employeeName, day: cell.day, code: before }); continue; }
    if (before === cell.code) continue;
    changes.push({ employeeName: cell.employeeName, day: cell.day, before, after: cell.code });
    if (cell.code) current.set(key, { employee_name: cell.employeeName, day: cell.day, shift_code: cell.code, manual_override: true });
    else current.delete(key);
  }
  return { shifts: [...current.values()], changes, outdated };
}

function toHours(value) {
  const [hours, minutes] = String(value || '').slice(0, 5).split(':').map(Number);
  return Number.isFinite(hours) ? hours + (Number.isFinite(minutes) ? minutes : 0) / 60 : null;
}

/**
 * Checks the whole month with its current cells.
 * Returns [{ rule, severity, employee, day, type, count, limit, message }], critical entries first.
 * holidays: { 'YYYY-MM-DD': name }, absences: [{ employee_name, start_date, end_date }]
 */
export function checkDraft({ month, shifts, snapshot = {}, absences = [], holidays = {} }) {
  const definitions = new Map((Array.isArray(snapshot?.shiftDefinitions) ? snapshot.shiftDefinitions : []).map((definition) => {
    const from = toHours(definition.startTime);
    let to = toHours(definition.endTime);
    if (to !== null) {
      to += 24 * (Number(definition.endDayOffset) || 0);
      if (from !== null && to <= from) to += 24;
    }
    return [codeKey(definition.code), { type: normalizePlanningShiftTypeKey(definition.type), from, to }];
  }));
  const typeOf = (code) => definitions.get(codeKey(code))?.type || null;
  const rotation = snapshot?.rotationRules || {};
  const minimumRest = Math.max(Number(rotation.min_hours_between_shifts) || 0, LEGAL_REST_HOURS);
  const days = daysInMonthOf(month);
  const rows = new Map();
  for (const shift of Array.isArray(shifts) ? shifts : []) {
    if (!typeOf(shift.shift_code)) continue;
    if (!rows.has(shift.employee_name)) rows.set(shift.employee_name, new Map());
    rows.get(shift.employee_name).set(Number(shift.day), codeKey(shift.shift_code));
  }
  const issues = [];
  const add = (issue) => issues.push({ employee: null, type: null, count: null, limit: null, ...issue });
  const date = (day) => `${String(day).padStart(2, '0')}.${month.slice(5, 7)}.`;

  for (const [employee, row] of rows) {
    const own = absences.filter((absence) => absence.employee_name === employee);
    let run = 0;
    for (let day = 1; day <= days; day++) {
      const code = row.get(day);
      if (!code) { run = 0; continue; }
      run += 1;
      const dateKey = dateKeyOf(month, day);
      if (own.some((absence) => String(absence.start_date).slice(0, 10) <= dateKey && dateKey <= String(absence.end_date).slice(0, 10))) {
        add({ rule: 'absence', severity: 'critical', employee, day, message: `${employee}: am ${date(day)} trotz Abwesenheit eingeplant.` });
      }
      const previous = definitions.get(row.get(day - 1));
      const own_ = definitions.get(code);
      if (previous) {
        const rest = previous.to !== null && own_.from !== null ? 24 + own_.from - previous.to : null;
        const forbidden = own_.type === 'early' && ((previous.type === 'late' && rotation.late_to_early_forbidden) || (previous.type === 'night' && rotation.night_to_early_forbidden));
        if (forbidden || (rest !== null && rest < minimumRest)) {
          add({ rule: 'rest', severity: 'critical', employee, day, count: rest === null ? null : Number(rest.toFixed(1)), limit: minimumRest, message: `${employee}: zu wenig Ruhezeit vor der Schicht am ${date(day)}${rest === null ? '' : ` (${Math.max(0, Number(rest.toFixed(1))).toLocaleString('de-DE')} statt mindestens ${minimumRest} Stunden)`}.` });
        }
      }
      if (run === MAX_WORKDAYS_IN_A_ROW + 1) {
        let length = run;
        while (row.has(day + 1 + length - run)) length += 1;
        add({ rule: 'run_length', severity: 'critical', employee, day, count: length, limit: MAX_WORKDAYS_IN_A_ROW, message: `${employee}: ${length} Arbeitstage am Stück (höchstens ${MAX_WORKDAYS_IN_A_ROW}), Grenze am ${date(day)} überschritten.` });
      }
    }
    const weeks = summarizeWeeks(new Map([...row].map(([day, code]) => [dateKeyOf(month, day), code])), typeOf);
    const nights = [...weeks.values()].filter((week) => week.month === month && isNightWeek(week)).sort((left, right) => left.monday.localeCompare(right.monday));
    if (nights.length > MAX_NIGHT_WEEKS_PER_MONTH) {
      const extra = nights[MAX_NIGHT_WEEKS_PER_MONTH];
      const first = [0, 1, 2, 3, 4, 5, 6].map((offset) => addDays(extra.monday, offset)).find((key) => key.startsWith(month) && typeOf(row.get(Number(key.slice(8)))) === 'night');
      add({ rule: 'night_weeks', severity: 'critical', employee, day: Number((first || dateKeyOf(month, 1)).slice(8)), count: nights.length, limit: MAX_NIGHT_WEEKS_PER_MONTH, message: `${employee}: ${nights.length} Nachtschichtwochen im Monat (höchstens ${MAX_NIGHT_WEEKS_PER_MONTH}).` });
    }
  }

  /* staffing of every day */
  const staffing = snapshot?.planningSettings?.staffing;
  if (staffing) {
    const period = snapshot.planningPeriod || {};
    // Holidays that stay free for the supervisors: a missing person there is open work, not a mistake.
    const openHolidays = openHolidaysOf(holidays, snapshot.optimization?.holidays);
    const names = { early: 'Frühschicht', late: 'Spätschicht', night: 'Nachtschicht' };
    for (let day = Number(period.startDay) || 1; day <= (Number(period.endDay) || days); day++) {
      const dateKey = dateKeyOf(month, day);
      const limits = staffing[resolveStaffingDayContext({ dayOfWeek: weekdayOf(dateKey), holidayName: holidays[dateKey] || null })] || {};
      const counts = { early: 0, late: 0, night: 0 };
      for (const row of rows.values()) { const type = typeOf(row.get(day)); if (type in counts) counts[type] += 1; }
      for (const type of Object.keys(counts)) {
        const { min, max, overflow } = limits[type] || {};
        if (Number.isFinite(min) && min !== null && counts[type] < min) add({ rule: openHolidays[dateKey] ? 'holiday_open' : 'understaffed', severity: openHolidays[dateKey] ? 'info' : 'critical', day, type, count: counts[type], limit: min, message: `${names[type]} am ${date(day)}: ${counts[type]} von mindestens ${min} Personen.${openHolidays[dateKey] ? ` ${openHolidays[dateKey]}: planen die Vorgesetzten.` : ''}` });
        else if (Number.isFinite(max) && max !== null && !overflow && counts[type] > max) add({ rule: 'overstaffed', severity: 'warning', day, type, count: counts[type], limit: max, message: `${names[type]} am ${date(day)}: ${counts[type]} Personen, vorgesehen sind höchstens ${max}.` });
      }
    }
  }
  const order = { critical: 0, warning: 1, info: 2 };
  return issues.sort((left, right) => order[left.severity] - order[right.severity] || left.day - right.day);
}

const issueKey = (issue) => [issue.rule, issue.employee, issue.day, issue.type].join('|');

/** Problems a change has caused or made worse (a gap that was there before is not blamed on the editor). */
export function newIssues(before, after) {
  const known = new Map(before.map((issue) => [issueKey(issue), issue]));
  return after.filter((issue) => {
    const old = known.get(issueKey(issue));
    return !old || (issue.count !== null && old.count !== null && Math.abs(issue.count - (issue.limit ?? 0)) > Math.abs(old.count - (old.limit ?? 0)));
  });
}

/** Conflict types of the generator whose current state checkDraft knows better once a draft was edited. */
export const RECHECKED_CONFLICTS = new Set(['understaffed', 'series_understaffed', 'no_eligible_candidate', 'night_staffing_zero', 'max_staff_reached', 'night_staffing_cap', 'plan_rule_violation']);
