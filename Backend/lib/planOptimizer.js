/* ================================================ */
/* Global optimisation of a complete planning period  */
/*                                                   */
/* The generator plans day by day and decides each day  */
/* with what is known at that moment. This step looks at */
/* ALL months of the run plus the history at once. It    */
/* exchanges complete calendar weeks between two people,  */
/* so the staffing of every shift on every day stays       */
/* exactly as the generator (and its staffing rules)        */
/* planned it.                                               */
/*                                                            */
/* Hard rules are not weighted: they are counted per category  */
/* and an exchange that raises any category is refused.         */
/* Everything else is one traceable sum of weighted costs.      */
/* Deterministic: same input and seed = same plan.              */
/* ================================================ */

import {
  addDays, addMonths, fromDayNumber, mondayOf, monthOf, monthsOfQuarter, quarterOf, toDayNumber, weekdayOf, weekMonthOf,
} from './planningCalendar.js';
import { isNightStartForbiddenAfterRun } from './shiftplanGeneration.js';
import { collectWeekends, distributeExpected, weekendLoad, weekendMonths } from './weekendFairness.js';
import { MAX_NIGHT_WEEKS_PER_MONTH, isLateWeek, isNightWeek, splitQuarterAmount, summarizeWeeks } from './wishQuotas.js';

export const HARD_RULES = Object.freeze({
  rest: 'Ruhezeit bzw. verbotene Schichtfolge',
  run_length: 'Zu viele Arbeitstage in Folge',
  recovery: 'Zu wenig freie Tage nach Nacht-, Wochenend- oder Arbeitsserie',
  weekend_gap: 'Mindestabstand zwischen Wochenenddiensten',
  weekend_limit: 'Zu viele Wochenenden im Monat',
  night_limit: 'Zu viele Nachtdienste im Monat',
  night_weeks: 'Mehr als zwei Nachtschichtwochen im Monat',
  binding_limit: 'Verbindlicher Grenzwert',
  hours: 'Zu viele Stunden unter dem Monatssoll',
  half_weekend: 'Wochenende nur zur Hälfte (nur Samstag und Sonntag zusammen erlaubt)',
  not_allowed: 'Schicht für diese Person nicht zulässig',
});
const HARD_KEYS = Object.keys(HARD_RULES);
const HARD = Object.fromEntries(HARD_KEYS.map((key, index) => [key, index]));

export const COST_LABELS = Object.freeze({
  weekend_fairness: 'gerechtere Verteilung der Wochenenddienste',
  consecutive_weekends: 'weniger aufeinanderfolgende Wochenenden',
  free_weekends: 'mehr vollständig freie Wochenenden',
  holiday_fairness: 'gerechtere Verteilung der Feiertage',
  night_fairness: 'gerechtere Verteilung der Nachtschichten',
  late_fairness: 'gerechtere Verteilung der Spätschichten',
  workload: 'gleichmäßigere Arbeitszeit',
  general_wishes: 'bessere Erfüllung der Schichtwünsche',
  week_exceptions: 'bessere Erfüllung der Wochenausnahmen',
  quotas: 'bessere Erfüllung der Mengenwünsche (Nacht/Spät)',
  weekend_late: 'Spätschicht am Wochenende wie gewünscht',
  bad_changes: 'weniger ungünstige Schichtwechsel',
  blocks: 'bessere Schichtblöcke',
  limits: 'Einhaltung der Grenzwerte des Administrators',
  plan_stability: 'weniger Änderungen gegenüber dem bisherigen Plan',
});
const COST_KEYS = Object.keys(COST_LABELS);
const COST = Object.fromEntries(COST_KEYS.map((key, index) => [key, index]));

const MAX_SPAN = 5; // longest stretch of weeks two people exchange at once
const FREE = 0;
const TYPE_INDEX = { early: 1, late: 2, night: 3, special: 4 };
const TYPE_NAMES = [null, 'early', 'late', 'night', 'special'];

function createRandom(seed) {
  let state = (seed >>> 0) || 1;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function toHours(value) {
  const [hours, minutes] = String(value || '').slice(0, 5).split(':').map(Number);
  return Number.isFinite(hours) ? hours + (Number.isFinite(minutes) ? minutes : 0) / 60 : null;
}

/**
 * Prepares the arrays for one uninterrupted stretch of months.
 * plans: [{ month, result }] in calendar order, result.runtime comes from the generator.
 */
export function buildPlanModel(plans) {
  const runtimes = plans.map((plan) => plan.result.runtime);
  const first = runtimes[0];
  const last = runtimes.at(-1);
  const settings = first.planningSettings;
  const start = `${plans[0].month}-01`;
  const end = `${plans.at(-1).month}-${String(last.numDays).padStart(2, '0')}`;
  const firstMonday = mondayOf(start);
  const origin = addDays(firstMonday, -21); // three weeks of the past are visible for rest and distance rules
  const base = toDayNumber(origin);
  const lead = toDayNumber(start) - base;
  const length = toDayNumber(end) - base + 1;

  const dates = Array.from({ length }, (_, index) => fromDayNumber(base + index));
  const weekdays = Uint8Array.from(dates, weekdayOf);
  const runtimeAt = dates.map((dateKey, index) => (index < lead ? null : runtimes[plans.findIndex((plan) => plan.month === monthOf(dateKey))]));

  const codes = [''];
  const codeIndex = new Map([['', 0]]);
  const codeType = [FREE];
  const addCode = (code, type) => {
    if (codeIndex.has(code)) return codeIndex.get(code);
    codeIndex.set(code, codes.length);
    codes.push(code);
    codeType.push(type);
    return codes.length - 1;
  };
  for (const runtime of runtimes) for (const code of runtime.codes) addCode(code, TYPE_INDEX[runtime.typeOf(code)] || 4);
  const indexOf = (value) => {
    const code = String(value || '').trim().toUpperCase();
    // Codes without a shift definition (absence marks, FS) are no work; they keep their cell but never move.
    return codeIndex.has(code) ? codeIndex.get(code) : addCode(code, FREE);
  };

  const employees = [...new Set(runtimes.flatMap((runtime) => runtime.employees))].sort((left, right) => left.localeCompare(right, 'de'));
  const employeeIndex = new Map(employees.map((employee, index) => [employee, index]));
  const rows = employees.map(() => new Uint8Array(length));
  for (const [employee, history] of first.historyRows) {
    const row = rows[employeeIndex.get(employee)];
    if (!row) continue;
    for (const [dateKey, code] of history) {
      const position = toDayNumber(dateKey) - base;
      if (position >= 0 && position < lead) row[position] = indexOf(code);
    }
  }
  for (const plan of plans) {
    for (const shift of plan.result.shifts) {
      const row = rows[employeeIndex.get(shift.employee_name)];
      if (row) row[toDayNumber(`${plan.month}-01`) - base + Number(shift.day) - 1] = indexOf(shift.shift_code);
    }
  }
  if (codes.length > 250) throw new Error('Zu viele verschiedene Schichtcodes für die Optimierung');

  /* Months: 0 = month before, 1..n = planned months, n+1 = month after (weeks across the end). */
  const monthKeys = [addMonths(plans[0].month, -1), ...plans.map((plan) => plan.month), addMonths(plans.at(-1).month, 1)];
  const monthIndex = new Map(monthKeys.map((key, index) => [key, index]));
  const monthAt = Int16Array.from(dates, (dateKey) => monthIndex.get(monthOf(dateKey)) ?? -1);
  const quarterKeys = [...new Set(plans.map((plan) => quarterOf(plan.month)))];
  const weeks = [];
  for (let position = 0; position < length; position += 7) {
    const monday = dates[position];
    const saturday = monthOf(addDays(monday, 5));
    weeks.push({ position, end: Math.min(position + 7, length), monday, month: monthIndex.get(weekMonthOf(monday)) ?? -1, weekendMonth: monthIndex.get(saturday) ?? -1 });
  }
  const firstPlannedWeek = weeks.findIndex((week) => week.position >= lead);

  /* Rest between two consecutive days, from the times of the definitions and the forbidden changes. */
  const rotation = first.rotation;
  const minimumRest = Number(rotation.min_hours_between_shifts) || 0;
  const span = (code) => {
    const definition = first.definitions.get(code);
    const from = toHours(definition?.start_time);
    let to = toHours(definition?.end_time);
    if (from === null || to === null) return null;
    to += 24 * (Number(definition?.end_day_offset) || 0);
    if (to <= from) to += 24;
    return { from, to };
  };
  const badStep = codes.map((before, beforeIndex) => codes.map((after, afterIndex) => {
    const [left, right] = [codeType[beforeIndex], codeType[afterIndex]];
    if (left === FREE || right === FREE || left === 4 || right === 4) return false;
    if (left === 3 && right === 1 && rotation.night_to_early_forbidden) return true;
    if (left === 2 && right === 1 && rotation.late_to_early_forbidden) return true;
    const own = span(after);
    const previous = span(before);
    return Boolean(minimumRest > 0 && own && previous && 24 + own.from - previous.to < minimumRest);
  }));
  const ownRecovery = codes.map((code) => {
    const value = first.definitions.get(code)?.free_days_after;
    return value === null || value === undefined ? null : Math.max(0, Math.min(14, Number(value) || 0));
  });
  const nightAnchor = Math.max(0, Math.min(6, Number.parseInt(rotation.night_next_workday, 10) || 0));

  const hoursOfCode = new Float32Array(length * codes.length);
  for (let position = lead; position < length; position++) {
    for (let code = 1; code < codes.length; code++) if (codeType[code] !== FREE) hoursOfCode[position * codes.length + code] = runtimeAt[position].shiftHours(codes[code], dates[position]);
  }
  const freeHours = employees.map((employee) => {
    const values = new Float32Array(length);
    for (let position = lead; position < length; position++) values[position] = runtimeAt[position].freeDayHours(employee, dates[position]);
    return values;
  });
  const isHoliday = Uint8Array.from(dates, (dateKey, index) => (runtimeAt[index]?.bankHolidays[dateKey] ? 1 : 0));

  const model = {
    plans, runtimes, settings, employees, employeeIndex, rows, dates, weekdays, weeks, firstPlannedWeek, lead, length, base, codes, codeType, codeIndex,
    monthKeys, monthIndex, monthAt, quarterKeys, runtimeAt, badStep, ownRecovery, nightAnchor, hoursOfCode, freeHours, isHoliday, rotation,
  };
  model.people = employees.map((employee, index) => buildPerson(model, employee, index));
  updateExpectations(model);
  return model;
}

function buildPerson(model, employee, index) {
  const { runtimes, settings, monthKeys, weeks, lead, length, dates, codes, codeType, runtimeAt, rows } = model;
  const first = runtimes[0];
  const activeIn = (runtime) => runtime.employees.includes(employee);
  const history = first.historyRows.get(employee) || new Map();
  const firstMonday = weeks.find((week) => week.position + 7 > lead).monday;
  const quotas = first.quotasOf(employee);
  const lateOptions = { weekendCounts: settings.wishes.weekend_late_counts_to_quota };

  // Weeks completely before the period are constant: counted once for quarterly wishes, limits and fairness.
  const pastWeeks = [...summarizeWeeks(history, first.typeOf).values()].filter((week) => week.monday < firstMonday);
  const pastNightWeeks = new Map();
  const pastLateWeeks = new Map();
  for (const week of pastWeeks) {
    if (isNightWeek(week)) pastNightWeeks.set(week.month, (pastNightWeeks.get(week.month) || 0) + 1);
    if (isLateWeek(week, lateOptions)) pastLateWeeks.set(week.month, (pastLateWeeks.get(week.month) || 0) + 1);
  }
  const pastWeekends = collectWeekends(history, (code) => Boolean(first.typeOf(code))).filter((weekend) => weekend.monday < firstMonday);
  const pastDays = new Map();
  for (const [dateKey, code] of history) {
    const type = first.typeOf(code);
    if (!type || dateKey >= dates[lead]) continue;
    const key = monthOf(dateKey);
    const entry = pastDays.get(key) || { total: 0, early: 0, late: 0 };
    entry.total += 1;
    if (type === 'early' || type === 'late') entry[type] += 1;
    pastDays.set(key, entry);
  }

  const locked = new Uint8Array(weeks.length);
  weeks.forEach((week, weekIndex) => {
    if (week.position < lead) { locked[weekIndex] = 1; return; }
    for (let position = week.position; position < week.end; position++) {
      const runtime = runtimeAt[position];
      const code = rows[index][position];
      if (!activeIn(runtime) || runtime.fixedEmployees.has(employee) || codeType[code] === 4 || (code !== 0 && codeType[code] === FREE)
        || runtime.lockedCells.has(`${employee}|${Number(dates[position].slice(8))}`)) { locked[weekIndex] = 1; return; }
    }
  });

  const comparable = runtimes.some((runtime) => runtime.comparableForWeekends.has(employee));
  const available = new Float32Array(weeks.length);
  weeks.forEach((week, weekIndex) => {
    for (const offset of [5, 6]) {
      const position = week.position + offset;
      if (position < lead || position >= length) continue;
      const runtime = runtimeAt[position];
      if (activeIn(runtime) && !runtime.isAbsent(employee, dates[position])) available[weekIndex] += 0.5;
    }
  });
  const historyFactor = settings.weights.history / 100;
  const countedPast = pastWeekends.filter((weekend) => first.historyWindow.has(weekendMonths(weekend, settings.weekend)[0]));
  const limits = Object.entries(first.limitsOf(employee)).map(([key, limit]) => {
    const [metric, period] = key.split('.');
    const groups = period === 'month' ? monthKeys.slice(1, -1).map((month) => [month]) : model.quarterKeys.map(monthsOfQuarter);
    return { metric, period, limit, groups };
  });
  const base = first.preferences.get(employee);
  const flexible = !(base?.preferred_shifts?.length > 0) && !(base?.unwanted_shifts?.length > 0);
  const quotaPlans = [];
  for (const [type, quota] of Object.entries(quotas)) {
    if (quota.period === 'month') {
      for (const month of monthKeys.slice(1, -1)) quotaPlans.push({ type, period: 'month', months: [month], target: quota.amount, binding: settings.wishes[`${type}_quota_binding`] });
    } else {
      for (const quarter of model.quarterKeys) {
        const months = monthsOfQuarter(quarter);
        const split = splitQuarterAmount(type, quota.amount, employee);
        // Months after the end of this run are still open: only the share up to the last planned month is due.
        const due = months.reduce((sum, month, monthPosition) => (month <= monthKeys[monthKeys.length - 2] ? sum + split[monthPosition] : sum), 0);
        quotaPlans.push({ type, period: 'quarter', quarter, months, split, target: due, amount: quota.amount, binding: settings.wishes[`${type}_quota_binding`] });
      }
    }
  }
  return {
    employee, index, quotas, quotaPlans, locked, comparable, available, limits, pastNightWeeks, pastLateWeeks, pastDays, pastWeekends,
    pastWeekendLoad: countedPast.reduce((sum, weekend) => sum + weekendLoad(weekend, settings.weekend), 0) * historyFactor,
    pastWeekendAvailable: countHistoryWeekends(first) * historyFactor,
    lateOptions,
    active: runtimes.map(activeIn),
    fixed: runtimes[0].fixedEmployees.has(employee),
    nightComparable: comparable && !quotas.night && flexible,
    lateComparable: comparable && !quotas.late && flexible,
    weekendLate: base?.weekend_late_preferred === true,
    fullWeekend: first.fullWeekend.has(employee),
    weekExceptions: weeks.map((week) => (week.position + 6 >= lead && base ? runtimeAt[Math.max(week.position, lead)]?.preferencesForDate(employee, week.monday)?.week_exception || null : null)),
    hasPreferredList: (base?.preferred_shifts || []).some((code) => code !== 'COLO') || Object.keys(base?.monthly_preferences || {}).length > 0,
    allowed: new Int8Array(length * codes.length).fill(-1),
    wish: new Float32Array(length * codes.length).fill(-1),
    maxOwnWeekends: Number.parseInt(String(base?.max_weekends_per_month ?? ''), 10),
    expected: { weekend: null, night: null, late: null, holiday: null, weekendByQuarter: null },
  };
}

/** Weekends of the history window for which plans exist (the same number for everybody). */
function countHistoryWeekends(runtime) {
  if (runtime.historyWeekendTotal !== undefined) return runtime.historyWeekendTotal;
  const mondays = new Set();
  for (const row of runtime.historyRows.values()) {
    for (const dateKey of row.keys()) if (runtime.historyWindow.has(monthOf(dateKey)) && weekdayOf(dateKey) === 6) mondays.add(dateKey);
  }
  Object.defineProperty(runtime, 'historyWeekendTotal', { value: mondays.size });
  return mondays.size;
}

function mayWork(model, person, position, code) {
  const key = position * model.codes.length + code;
  if (person.allowed[key] === -1) {
    const runtime = model.runtimeAt[position];
    person.allowed[key] = runtime && runtime.employees.includes(person.employee) && runtime.canWork(person.employee, model.dates[position], model.codes[code]) ? 1 : 0;
  }
  return person.allowed[key] === 1;
}

function wishCost(model, person, position, code) {
  const key = position * model.codes.length + code;
  if (person.wish[key] === -1) {
    const runtime = model.runtimeAt[position];
    const dateKey = model.dates[position];
    let cost = runtime.wishPenalty(person.employee, dateKey, model.codes[code]) * 3;
    if (!mayWork(model, person, position, code)) cost += 3;
    if (person.hasPreferredList && !runtime.prefersShift(person.employee, dateKey, model.codes[code])) cost += 1;
    person.wish[key] = cost;
  }
  return person.wish[key];
}

const weekendLoadOf = (settings, saturday, sunday) => (saturday || sunday ? weekendLoad({ saturday, sunday }, settings.weekend) : 0);

/** Totals of the current rows -> fair share per person. Called again after every round because exchanges can move load between groups. */
export function updateExpectations(model) {
  const { people, weeks, rows, codeType, lead, length, settings, isHoliday, weekdays } = model;
  const totals = people.map((person) => {
    const row = rows[person.index];
    const total = { weekend: person.pastWeekendLoad, night: 0, late: 0, holiday: model.runtimes[0].holidayLoadBefore.get(person.employee) || 0, availableWeekends: person.pastWeekendAvailable, days: 0, quarters: new Map() };
    weeks.forEach((week, weekIndex) => {
      if (week.position + 7 <= lead) return;
      let night = 0;
      let late = 0;
      let worked = 0;
      for (let position = Math.max(week.position, lead); position < week.end; position++) {
        const type = codeType[row[position]];
        if (type === 3) night += 1;
        if (type === 2) late += 1;
        if (type !== FREE) worked += 1;
      }
      if (night > 0) total.night += 1;
      if (late > 0 && late * 2 >= worked) total.late += 1;
      total.availableWeekends += person.available[weekIndex];
      const load = weekendLoadOf(settings, week.position + 5 >= lead && week.position + 5 < length && codeType[row[week.position + 5]] !== FREE,
        week.position + 6 >= lead && week.position + 6 < length && codeType[row[week.position + 6]] !== FREE);
      total.weekend += load;
      const quarter = quarterOf(model.monthKeys[Math.max(week.weekendMonth, 0)]);
      const entry = total.quarters.get(quarter) || { load: 0, available: 0 };
      entry.load += load;
      entry.available += person.available[weekIndex];
      total.quarters.set(quarter, entry);
    });
    for (let position = lead; position < length; position++) {
      const present = !model.runtimeAt[position].isAbsent(person.employee, model.dates[position]);
      if (present && weekdays[position] >= 1 && weekdays[position] <= 5) total.days += 1;
      if (isHoliday[position] && codeType[row[position]] !== FREE) total.holiday += 1;
    }
    return total;
  });
  const share = (name, comparable, load, available, factor = () => 1) => {
    const result = distributeExpected(people.map((person, index) => ({ employee: person.employee, load: load(totals[index]), available: available(totals[index]) * factor(person), comparable: comparable(person) })));
    for (const person of people) person.expected[name] = result.get(person.employee).expected;
  };
  const [first] = model.runtimes;
  share('weekend', (person) => person.comparable, (total) => total.weekend, (total) => total.availableWeekends);
  share('night', (person) => person.nightComparable, (total) => total.night, (total) => total.days, (person) => (first.nightFavored.has(person.employee) ? 1.5 : 1));
  share('late', (person) => person.lateComparable, (total) => total.late, (total) => total.days);
  share('holiday', (person) => person.comparable, (total) => total.holiday, (total) => total.days);
  for (const person of people) {
    if (person.expected.holiday !== null && first.holidayFavored.has(person.employee)) person.expected.holiday += 1.25;
    person.expected.weekendByQuarter = new Map();
  }
  for (const quarter of new Set(totals.flatMap((total) => [...total.quarters.keys()]))) {
    const result = distributeExpected(people.map((person, index) => ({ employee: person.employee, load: totals[index].quarters.get(quarter)?.load || 0, available: totals[index].quarters.get(quarter)?.available || 0, comparable: person.comparable })));
    for (const person of people) {
      const { expected } = result.get(person.employee);
      if (expected !== null) person.expected.weekendByQuarter.set(quarter, expected);
    }
  }
  return totals;
}

/**
 * Complete rating of one person. hard: counts per HARD_RULES, cost: sums per COST_LABELS.
 * details (optional): receives { rule, date } for every broken hard rule.
 */
export function ratePerson(model, person, hard, cost, details = null) {
  const { settings, weekdays, codeType, lead, length, weeks, monthKeys, monthAt, rotation, badStep, ownRecovery, runtimes, isHoliday, hoursOfCode, codes } = model;
  const row = model.rows[person.index];
  const [runtime] = runtimes;
  const { weights, weekend: weekendSettings, blocks } = settings;
  hard.fill(0);
  cost.fill(0);
  if (person.fixed) return; // special rules, holiday-only people and the DBS pool follow their own plan
  const broken = (rule, position) => {
    hard[HARD[rule]] += 1;
    if (details && !details.some((entry) => entry.rule === rule && entry.date === model.dates[position])) details.push({ rule, date: model.dates[position] });
  };
  const wishFactor = 1.6 - weekendSettings.fairness_vs_wishes / 100;
  const fairFactor = 0.4 + weekendSettings.fairness_vs_wishes / 100;
  const months = monthKeys.length;
  const nights = person.nights || (person.nights = new Int16Array(months));
  const nightWeeks = person.nightWeeks || (person.nightWeeks = new Int16Array(months));
  const lateWeeks = person.lateWeeks || (person.lateWeeks = new Int16Array(months));
  const weekendCount = person.weekendCount || (person.weekendCount = new Int16Array(months));
  const hours = person.hours || (person.hours = new Float64Array(months));
  const days = person.days || (person.days = new Int16Array(months));
  const earlyDays = person.earlyDays || (person.earlyDays = new Int16Array(months));
  const lateDays = person.lateDays || (person.lateDays = new Int16Array(months));
  for (const values of [nights, nightWeeks, lateWeeks, weekendCount, hours, days, earlyDays, lateDays]) values.fill(0);

  /* --- day sequence: rest, runs, recovery --- */
  const maximumRun = Math.max(Number(rotation.max_consecutive_workdays) || 6, 5);
  let runStart = -1;
  let runLength = 0;
  let sameTypeRun = 0;
  let lastPosition = -1;
  let lastCode = 0;
  let holidays = 0;
  let wishes = 0;
  let changes = 0;
  for (let position = 0; position < length; position++) {
    const code = row[position];
    const type = codeType[code];
    const planned = position >= lead;
    const month = monthAt[position];
    if (type === FREE) {
      if (planned) hours[month] += model.freeHours[person.index][position];
      continue;
    }
    if (lastPosition === position - 1 && lastPosition >= 0) {
      if (planned && badStep[lastCode][code]) broken('rest', position);
      const previousType = codeType[lastCode];
      if (planned && type === 3 && previousType !== 3 && isNightStartForbiddenAfterRun({ previousType: TYPE_NAMES[previousType], previousRunDays: sameTypeRun })) broken('rest', position);
      sameTypeRun = previousType === type ? sameTypeRun + 1 : 1;
      runLength += 1;
    } else {
      if (lastPosition >= 0 && planned) {
        const previousType = codeType[lastCode];
        const lastWeekday = weekdays[lastPosition];
        let needed = 0;
        if (previousType === 3) {
          needed = Math.max(Number(rotation.free_days_after_night) || 0, (((model.nightAnchor - lastWeekday + 7) % 7) || 7) - 1);
        } else if (lastWeekday === 6 || lastWeekday === 0) needed = Number(rotation.free_days_after_weekend) || 0;
        if (runLength >= maximumRun) needed = Math.max(needed, Number(rotation.min_free_after_streak) || 0);
        if (ownRecovery[lastCode] !== null) needed = ownRecovery[lastCode];
        const free = position - lastPosition - 1;
        // Every missing day counts: one free day instead of two is less bad than none, and an exchange must not make it worse.
        for (let missing = free; missing < needed; missing++) broken('recovery', position);
        if (free <= 2 && ((previousType === 3 && type !== 3) || (previousType === 2 && type === 1))) changes += 1;
      }
      runStart = position;
      runLength = 1;
      sameTypeRun = 1;
    }
    if (planned && runLength > maximumRun && !(runLength === 7 && weekdays[position] === 0 && weekdays[runStart] === 1)) broken('run_length', position);
    lastPosition = position;
    lastCode = code;
    if (!planned) continue;
    hours[month] += hoursOfCode[position * codes.length + code];
    days[month] += 1;
    if (type === 1) earlyDays[month] += 1;
    if (type === 2) lateDays[month] += 1;
    if (type === 3) nights[month] += 1;
    if (isHoliday[position]) holidays += 1;
    const wish = wishCost(model, person, position, code);
    if (wish > 0) wishes += wish;
    if (!mayWork(model, person, position, code)) broken('not_allowed', position);
  }

  /* --- weeks: night / late weeks, weekends --- */
  let previousWeekend = -99;
  let consecutiveRun = 0;
  let consecutive = 0;
  let load = person.pastWeekendLoad;
  let singleDays = 0;
  let lastNightWeek = -99;
  let nightGap = 0;
  let previousType = FREE;
  let sameBlocks = 0;
  let tooManySame = 0;
  let exceptionCost = 0;
  let weekendEarly = 0;
  let nightTotal = 0;
  let lateTotal = 0;
  const minimumGap = runtime.minWeekendGapWeeks;
  const quarterLoads = new Map();
  for (let weekIndex = 0; weekIndex < weeks.length; weekIndex++) {
    const week = weeks[weekIndex];
    let early = 0;
    let late = 0;
    let night = 0;
    let worked = 0;
    for (let position = week.position; position < week.end; position++) {
      const type = codeType[row[position]];
      if (type === FREE) continue;
      worked += 1;
      if (type === 1) early += 1; else if (type === 2) late += 1; else if (type === 3) night += 1;
    }
    const saturday = week.position + 5 < length ? codeType[row[week.position + 5]] : FREE;
    const sunday = week.position + 6 < length ? codeType[row[week.position + 6]] : FREE;
    const inPeriod = week.position + 7 > lead;
    const isLate = late > 0 && late * 2 >= worked && (person.lateOptions.weekendCounts || (saturday !== 2 && sunday !== 2));
    if (night > 0) {
      const gap = weekIndex - lastNightWeek - 1;
      if (inPeriod && gap < blocks.min_weeks_between_nights) {
        nightGap += blocks.min_weeks_between_nights - gap;
        if (blocks.min_weeks_between_nights_binding) broken('binding_limit', Math.max(week.position, lead));
      }
      lastNightWeek = weekIndex;
    }
    if (inPeriod && week.month >= 0) {
      if (night > 0) { nightWeeks[week.month] += 1; nightTotal += 1; }
      if (isLate) { lateWeeks[week.month] += 1; lateTotal += 1; }
    }
    const mainType = night > 0 ? 3 : late > early ? 2 : early > 0 ? 1 : FREE;
    if (mainType !== FREE) {
      sameBlocks = mainType === previousType ? sameBlocks + 1 : 1;
      previousType = mainType;
      if (inPeriod && blocks.max_same_blocks !== null && sameBlocks > blocks.max_same_blocks) {
        tooManySame += 1;
        if (blocks.max_same_blocks_binding) broken('binding_limit', Math.max(week.position, lead));
      }
    }
    if (saturday !== FREE || sunday !== FREE) {
      const distance = weekIndex - previousWeekend;
      consecutiveRun = distance === 1 ? consecutiveRun + 1 : 1;
      const weekendPosition = Math.min(week.position + (saturday !== FREE ? 5 : 6), length - 1);
      if (weekendPosition >= lead) {
        if (distance === 1) consecutive += 1;
        if (consecutiveRun > weekendSettings.max_consecutive) {
          consecutive += 1.5;
          if (weekendSettings.max_consecutive_binding) broken('binding_limit', weekendPosition);
        }
        // Two weekends in a row weigh more than a gap that is one week too short.
        if (distance < minimumGap) { broken('weekend_gap', weekendPosition); hard[HARD.weekend_gap] += (minimumGap - distance) ** 2 - 1; }
        if ((saturday === FREE) !== (sunday === FREE) && week.position + 6 < length) {
          singleDays += 1;
          if (person.fullWeekend) broken('half_weekend', weekendPosition);
        }
        const value = weekendLoadOf(settings, saturday !== FREE, sunday !== FREE);
        load += value;
        if (week.weekendMonth >= 0) {
          weekendCount[week.weekendMonth] += 1;
          const quarter = quarterOf(monthKeys[week.weekendMonth]);
          quarterLoads.set(quarter, (quarterLoads.get(quarter) || 0) + value);
        }
        if (person.weekendLate && (saturday === 1 || sunday === 1)) weekendEarly += 1;
      }
      previousWeekend = weekIndex;
    }
    const exception = person.weekExceptions[weekIndex];
    if (exception && week.position >= lead - 6) {
      let days = 0;
      let match = 0;
      for (let position = Math.max(week.position, lead); position < week.end; position++) {
        if (codeType[row[position]] === FREE) continue;
        days += 1;
        if (exception.preferred_shifts.length > 0 && model.runtimeAt[position].prefersShift(person.employee, model.dates[position], codes[row[position]])) match += 1;
        if (exception.blocked_days.includes(weekdays[position])) exceptionCost += 0.5;
      }
      if (exception.preferred_shifts.length > 0) exceptionCost += days > 0 ? 1 - match / days : 0.5;
      const worksWeekend = saturday !== FREE || sunday !== FREE;
      if (exception.weekend === 'prefer' && !worksWeekend) exceptionCost += 1;
      if (exception.weekend === 'avoid' && worksWeekend) exceptionCost += 1;
    }
  }

  /* --- monthly rules --- */
  const nightLimit = runtime.nightLimitOf(person.employee);
  const weekendLimit = Number(rotation.max_weekends_per_month) || 0;
  const minimumFree = Math.max(Number(rotation.min_free_weekends_per_month) || 0, 0);
  let missingFreeWeekends = 0;
  let workload = 0;
  let balance = Number(runtime.carriedHourBalance[person.employee]) || 0;
  for (let index = 1; index < months - 1; index++) {
    const own = runtimes[index - 1];
    const position = Math.max(toDayNumber(`${monthKeys[index]}-01`) - model.base, 0);
    if (nightLimit > 0 && nights[index] > nightLimit) broken('night_limit', position);
    const nightWeekCount = nightWeeks[index] + (person.pastNightWeeks.get(monthKeys[index]) || 0);
    for (let extra = MAX_NIGHT_WEEKS_PER_MONTH; extra < nightWeekCount; extra++) broken('night_weeks', position);
    if (weekendLimit > 0 && weekendCount[index] > weekendLimit) for (let extra = weekendLimit; extra < weekendCount[index]; extra++) broken('weekend_limit', position);
    if (Number.isInteger(person.maxOwnWeekends) && Number(own.strengths.max_weekends) >= 100 && weekendCount[index] > person.maxOwnWeekends) broken('weekend_limit', position);
    if (!person.active[index - 1]) continue;
    const saturdays = own.saturdayCount || (own.saturdayCount = countSaturdays(monthKeys[index], own.numDays));
    missingFreeWeekends += Math.max(minimumFree - (saturdays - weekendCount[index]), 0);
    const target = Number(own.targetHours[person.employee]) || 0;
    if (hours[index] < target - own.maxHoursBelowTarget) broken('hours', position);
    const difference = hours[index] - (Number(own.planningTargetHours[person.employee]) || target);
    // Hours below the target weigh more than hours above it.
    workload += (difference / 8) ** 2 * (difference < 0 ? 1.5 : 0.8);
    balance += hours[index] - target;
  }
  workload += (balance / 8) ** 2 * (balance < 0 ? 0.6 : 0.3);

  /* --- limits of the administrator --- */
  let limitCost = 0;
  for (const { metric, limit, groups } of person.limits) {
    for (const group of groups) {
      let value = 0;
      for (const key of group) {
        const index = model.monthIndex.get(key);
        const inside = index !== undefined && index >= 1 && index < months - 1;
        const past = inside ? null : person.pastDays.get(key);
        if (metric === 'total_days') value += inside ? days[index] : past?.total || 0;
        if (metric === 'early_days') value += inside ? earlyDays[index] : past?.early || 0;
        if (metric === 'late_days') value += inside ? lateDays[index] : past?.late || 0;
        if (metric === 'night_weeks') value += (index !== undefined ? nightWeeks[index] : 0) + (person.pastNightWeeks.get(key) || 0);
        if (metric === 'weekends') value += (index !== undefined ? weekendCount[index] : 0) + person.pastWeekends.filter((weekend) => weekendMonths(weekend, weekendSettings).includes(key)).length;
      }
      const over = limit.max !== null ? Math.max(value - limit.max, 0) : 0;
      const under = limit.min !== null ? Math.max(limit.min - value, 0) : 0;
      if (over + under === 0) continue;
      const scale = metric.endsWith('_days') ? 0.2 : 1;
      limitCost += (over + under) ** 2 * scale;
      if (limit.binding) {
        hard[HARD.binding_limit] += over + under;
        if (details) details.push({ rule: 'binding_limit', date: `${group[0]}-01`, metric, value, limit });
      }
    }
  }
  if (weekendSettings.max_per_quarter !== null) {
    for (const quarter of model.quarterKeys) {
      let value = 0;
      for (const key of monthsOfQuarter(quarter)) {
        const index = model.monthIndex.get(key);
        value += (index !== undefined ? weekendCount[index] : 0) + person.pastWeekends.filter((weekend) => weekendMonths(weekend, weekendSettings).includes(key)).length;
      }
      const over = Math.max(value - weekendSettings.max_per_quarter, 0);
      if (over > 0) {
        limitCost += over ** 2;
        if (weekendSettings.max_per_quarter_binding) hard[HARD.binding_limit] += over;
      }
    }
  }

  /* --- quantity wishes --- */
  let quotaCost = 0;
  for (const plan of person.quotaPlans) {
    const values = plan.type === 'night' ? nightWeeks : lateWeeks;
    const past = plan.type === 'night' ? person.pastNightWeeks : person.pastLateWeeks;
    let actual = 0;
    plan.months.forEach((key, index) => {
      const monthPosition = model.monthIndex.get(key);
      const value = (monthPosition !== undefined && monthPosition < months - 1 ? values[monthPosition] : 0) + (past.get(key) || 0);
      actual += value;
      if (plan.split && monthPosition !== undefined && monthPosition >= 1 && monthPosition < months - 1) quotaCost += 0.15 * (value - plan.split[index]) ** 2;
    });
    const difference = actual - plan.target;
    quotaCost += difference ** 2;
    if (plan.binding && actual > (plan.amount ?? plan.target)) hard[HARD.binding_limit] += actual - (plan.amount ?? plan.target);
  }

  /* --- fair shares --- */
  let weekendCost = 0;
  if (person.expected.weekend !== null) {
    const deviation = load - person.expected.weekend;
    weekendCost += deviation ** 2 + 2 * Math.max(Math.abs(deviation) - weekendSettings.max_deviation, 0) ** 2;
    for (const [quarter, expected] of person.expected.weekendByQuarter) weekendCost += 0.3 * ((quarterLoads.get(quarter) || 0) - expected) ** 2;
  }
  cost[COST.weekend_fairness] = 12 * fairFactor * (weights.weekend_fairness / 100) * weekendCost;
  cost[COST.consecutive_weekends] = 25 * fairFactor * (weights.consecutive_weekends / 100) * consecutive;
  cost[COST.free_weekends] = (weekendSettings.prefer_free_weekends ? 8 : 0) * missingFreeWeekends + (weekendSettings.prefer_full_blocks ? 2 : 0) * singleDays;
  if (person.expected.holiday !== null) cost[COST.holiday_fairness] = 5 * (weights.holiday_fairness / 100) * (holidays + (runtime.holidayLoadBefore.get(person.employee) || 0) - person.expected.holiday) ** 2;
  if (person.expected.night !== null) cost[COST.night_fairness] = 6 * (weights.night_fairness / 100) * (nightTotal - person.expected.night) ** 2;
  if (person.expected.late !== null) cost[COST.late_fairness] = 3 * (weights.late_fairness / 100) * (lateTotal - person.expected.late) ** 2;
  cost[COST.workload] = 1.5 * (weights.workload / 100) * workload;
  cost[COST.general_wishes] = 3 * wishFactor * (weights.general_wishes / 100) * wishes;
  cost[COST.week_exceptions] = 25 * wishFactor * (weights.week_exceptions / 100) * exceptionCost;
  cost[COST.quotas] = 22 * wishFactor * (weights.general_wishes / 100) * quotaCost;
  cost[COST.weekend_late] = 10 * wishFactor * (weights.general_wishes / 100) * weekendEarly;
  cost[COST.bad_changes] = 5 * (weights.bad_changes / 100) * changes;
  cost[COST.blocks] = 6 * (weights.blocks / 100) * (nightGap + tooManySame);
  cost[COST.limits] = 12 * limitCost;
  if (weights.plan_stability > 0) cost[COST.plan_stability] = 2 * (weights.plan_stability / 100) * countPlanChanges(model, person);
}

function countSaturdays(month, days) {
  let count = 0;
  for (let day = 1; day <= days; day++) if (weekdayOf(`${month}-${String(day).padStart(2, '0')}`) === 6) count += 1;
  return count;
}

function countPlanChanges(model, person) {
  if (!person.previousRow) {
    person.previousRow = new Uint8Array(model.length).fill(255);
    for (let position = model.lead; position < model.length; position++) {
      const previous = model.runtimeAt[position].previousRows.get(person.employee);
      if (previous) person.previousRow[position] = model.codeIndex.get(String(previous.get(model.dates[position]) || '')) ?? 255;
    }
  }
  const row = model.rows[person.index];
  let changes = 0;
  for (let position = model.lead; position < model.length; position++) if (person.previousRow[position] !== 255 && person.previousRow[position] !== row[position]) changes += 1;
  return changes;
}

/* Rules between people. Only the exchanged days of the two people can change, so only those are counted. */
function buildRelations(model) {
  const [runtime] = model.runtimes;
  const index = (employee) => model.employeeIndex.get(employee);
  const partners = model.people.map(() => ({ never: [], shared: [] }));
  for (const [employee, list] of runtime.neverTogether) for (const { partner, rule } of list) if (index(employee) !== undefined && index(partner) !== undefined) partners[index(employee)].never.push({ partner: index(partner), rule });
  const strength = Math.max(Number(runtime.strengths.colleagues) || 0, 0) / 100;
  for (const [employee, colleagues] of runtime.colleagues) for (const colleague of colleagues) if (index(employee) !== undefined && index(colleague) !== undefined) partners[index(employee)].shared.push({ partner: index(colleague), types: null, value: 1.2 * strength });
  for (const [employee, list] of runtime.together) for (const { partner, shiftTypes } of list) if (index(employee) !== undefined && index(partner) !== undefined) partners[index(employee)].shared.push({ partner: index(partner), types: shiftTypes, value: 1.2 });
  const inexperienced = model.people.map((person) => runtime.inexperienced.has(person.employee));
  return { partners, inexperienced, anyInexperienced: inexperienced.some(Boolean) };
}

/** [hard conflicts, soft benefit] of the relations of a and b on the given days. */
function rateRelations(model, relations, a, b, from, to) {
  let conflicts = 0;
  let benefit = 0;
  const { rows, codeType, weekdays } = model;
  for (const own of [a, b]) {
    const { never, shared } = relations.partners[own];
    for (const { partner, rule } of never) {
      for (let position = from; position < to; position++) {
        const left = codeType[rows[own][position]];
        const right = codeType[rows[partner][position]];
        if (left === FREE || right === FREE) continue;
        if ((rule.nightShifts && left === 3 && right === 3) || (rule.weekendDays && (weekdays[position] === 0 || weekdays[position] === 6))) conflicts += 1;
      }
    }
    for (const { partner, types, value } of shared) {
      for (let position = from; position < to; position++) {
        const type = codeType[rows[own][position]];
        if (type !== FREE && type === codeType[rows[partner][position]] && (!types || types.includes(TYPE_NAMES[type]))) benefit += value;
      }
    }
  }
  if (relations.anyInexperienced && relations.inexperienced[a] !== relations.inexperienced[b]) {
    for (let position = from; position < to; position++) {
      for (const type of [2, 3]) {
        let newcomers = 0;
        let experienced = 0;
        for (let person = 0; person < rows.length; person++) {
          if (codeType[rows[person][position]] !== type) continue;
          if (relations.inexperienced[person]) newcomers += 1; else experienced += 1;
        }
        if (newcomers > 1) conflicts += newcomers - 1;
        if (newcomers > 0 && experienced === 0) conflicts += 1;
      }
    }
  }
  return [conflicts, benefit];
}

function exchange(rows, a, b, from, to) {
  const left = rows[a];
  const right = rows[b];
  for (let position = from; position < to; position++) {
    const code = left[position];
    left[position] = right[position];
    right[position] = code;
  }
}

const sum = (values) => { let total = 0; for (const value of values) total += value; return total; };
const pause = () => new Promise((resolve) => { setImmediate(resolve); });

/**
 * Improves the rows of the model in place. Returns the statistics of the run.
 * effort scales the number of attempts (1 = default); the result never depends on the speed of the computer.
 */
export async function optimizePlanModel(model, { seed = 1, effort = 1 } = {}) {
  const { people, weeks, rows, lead } = model;
  const random = createRandom(seed);
  const relations = buildRelations(model);
  const hard = people.map(() => new Float64Array(HARD_KEYS.length));
  const cost = people.map(() => new Float64Array(COST_KEYS.length));
  const totalCost = new Float64Array(people.length);
  const rate = (index) => { ratePerson(model, people[index], hard[index], cost[index]); totalCost[index] = sum(cost[index]); };
  const rateAll = () => people.forEach((_, index) => rate(index));
  rateAll();
  const snapshot = () => ({
    cost: Number(sum(totalCost).toFixed(2)),
    byGoal: Object.fromEntries(COST_KEYS.map((key, index) => [key, Number(people.reduce((total, _, person) => total + cost[person][index], 0).toFixed(2))])),
    hard: Object.fromEntries(HARD_KEYS.map((key, index) => [key, people.reduce((total, _, person) => total + hard[person][index], 0)])),
  });
  const before = snapshot();
  const costBefore = cost.map((values) => Float64Array.from(values));
  const movable = people.filter((person) => !person.fixed && person.locked.some((value) => value === 0)).map((person) => person.index);
  const firstWeek = weeks.findIndex((week) => week.position >= lead);
  const statistics = { attempts: 0, accepted: 0, rounds: 0, before, after: before };
  if (movable.length < 2 || firstWeek < 0) return { ...statistics, costBefore, cost };

  const nextHard = [new Float64Array(HARD_KEYS.length), new Float64Array(HARD_KEYS.length)];
  const nextCost = [new Float64Array(COST_KEYS.length), new Float64Array(COST_KEYS.length)];
  const codeCount = model.codes.length;
  /** Tries one exchange; temperature > 0 also accepts a slightly worse plan (to leave a local optimum). */
  const attempt = (a, b, weekIndex, span, temperature) => {
    const lastWeek = weekIndex + span - 1;
    if (lastWeek >= weeks.length) return false;
    for (let week = weekIndex; week <= lastWeek; week++) if (people[a].locked[week] || people[b].locked[week]) return false;
    const from = weeks[weekIndex].position;
    const to = weeks[lastWeek].end;
    const [left, right] = [rows[a], rows[b]];
    let different = false;
    for (let position = from; position < to; position++) {
      const own = left[position];
      const other = right[position];
      if (own === other) continue;
      different = true;
      if (other !== 0 && people[a].allowed[position * codeCount + other] !== 1 && !mayWork(model, people[a], position, other)) return false;
      if (own !== 0 && people[b].allowed[position * codeCount + own] !== 1 && !mayWork(model, people[b], position, own)) return false;
    }
    if (!different) return false;
    statistics.attempts += 1;
    const [conflictsBefore, benefitBefore] = rateRelations(model, relations, a, b, from, to);
    exchange(rows, a, b, from, to);
    ratePerson(model, people[a], nextHard[0], nextCost[0]);
    ratePerson(model, people[b], nextHard[1], nextCost[1]);
    let relief = 0;
    let possible = true;
    for (let index = 0; index < HARD_KEYS.length; index++) {
      const change = nextHard[0][index] + nextHard[1][index] - hard[a][index] - hard[b][index];
      if (change > 0) { possible = false; break; }
      relief -= change;
    }
    if (possible) {
      const [conflictsAfter, benefitAfter] = rateRelations(model, relations, a, b, from, to);
      if (conflictsAfter > conflictsBefore) possible = false;
      else {
        const change = sum(nextCost[0]) + sum(nextCost[1]) - totalCost[a] - totalCost[b] - (benefitAfter - benefitBefore)
          - 500 * (relief + conflictsBefore - conflictsAfter);
        if (!(change < -1e-6) && !(temperature > 0 && random() < Math.exp(-change / temperature))) possible = false;
      }
    }
    if (!possible) {
      exchange(rows, a, b, from, to);
      return false;
    }
    hard[a].set(nextHard[0]);
    hard[b].set(nextHard[1]);
    cost[a].set(nextCost[0]);
    cost[b].set(nextCost[1]);
    totalCost[a] = sum(cost[a]);
    totalCost[b] = sum(cost[b]);
    statistics.accepted += 1;
    return true;
  };

  let sinceBreak = 0;
  const breathe = async () => { sinceBreak += 1; if (sinceBreak >= 400) { sinceBreak = 0; await pause(); } };
  const sweep = async (spans) => {
    let improved = 0;
    for (const span of spans) {
      for (let week = firstWeek; week + span <= weeks.length; week++) {
        for (let left = 0; left < movable.length; left++) {
          for (let right = left + 1; right < movable.length; right++) if (attempt(movable[left], movable[right], week, span, 0)) improved += 1;
          await breathe();
        }
      }
    }
    statistics.rounds += 1;
    return improved;
  };
  const goal = () => sum(totalCost) + 500 * hard.reduce((total, values) => total + sum(values), 0);
  const climb = async (rounds) => {
    for (let round = 0; round < rounds; round++) {
      updateExpectations(model);
      rateAll();
      if (await sweep([1, 2]) === 0) break;
    }
  };
  await climb(4);
  let bestGoal = goal();
  let best = rows.map((row) => Uint8Array.from(row));
  // Controlled disturbance: random exchanges with falling tolerance, then improvement again. The best plan is kept.
  const plannedWeeks = weeks.length - firstWeek;
  const attempts = Math.round(Math.min(movable.length * plannedWeeks * 14, 30_000) * effort);
  for (let cycle = 0; cycle < 2; cycle++) {
    for (let step = 0; step < attempts; step++) {
      const a = movable[Math.floor(random() * movable.length)];
      const b = movable[Math.floor(random() * movable.length)];
      if (a !== b) attempt(a, b, firstWeek + Math.floor(random() * plannedWeeks), 1 + Math.floor(random() * MAX_SPAN), 14 * (1 - step / attempts) + 0.2);
      if (step % 50 === 49) await breathe();
    }
    await climb(2);
    const reached = goal();
    if (reached < bestGoal - 1e-6) {
      bestGoal = reached;
      best = rows.map((row) => Uint8Array.from(row));
    } else rows.forEach((row, index) => row.set(best[index]));
    updateExpectations(model);
    rateAll();
  }
  rows.forEach((row, index) => row.set(best[index]));
  updateExpectations(model);
  rateAll();
  return { ...statistics, after: snapshot(), costBefore, cost };
}

/** Broken hard rules of the current rows: [{ employee, rule, date }]. */
export function auditPlanModel(model) {
  const hard = new Float64Array(HARD_KEYS.length);
  const cost = new Float64Array(COST_KEYS.length);
  return model.people.flatMap((person) => {
    const details = [];
    ratePerson(model, person, hard, cost, details);
    return details.map((detail) => ({ employee: person.employee, ...detail }));
  });
}

/** The strongest improvements of one person, in words. */
export function describeImprovements(before, after, limit = 2) {
  return COST_KEYS
    .map((key, index) => ({ key, gain: before[index] - after[index] }))
    .filter((entry) => entry.gain > 1)
    .sort((left, right) => right.gain - left.gain)
    .slice(0, limit)
    .map((entry) => COST_LABELS[entry.key]);
}
