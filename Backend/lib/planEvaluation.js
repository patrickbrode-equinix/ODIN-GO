/* ================================================ */
/* Evaluation of a generated plan                    */
/* Pure functions: the plan cells plus the context    */
/* stored with the draft are enough, so a draft that    */
/* was edited by hand is evaluated with its real cells.  */
/* ================================================ */

import { addDays, addMonths, dateKeyOf, daysInMonthOf, formatWeekLabel, mondayOf, monthOf, monthsOfQuarter, quarterOf, weekdayOf } from './planningCalendar.js';
import { LIMIT_METRICS } from './optimizationSettings.js';
import { isShiftPreferredByEmployeePreference, isShiftUnwantedByEmployeePreference } from './shiftplanGeneration.js';
import { collectWeekends, consecutiveWeekends, distributeExpected, weekendLoad, weekendMonths } from './weekendFairness.js';
import { evaluateQuota, formatQuota, isLateWeek, isNightWeek, summarizeWeeks } from './wishQuotas.js';
import { mergePreferencesForDate } from './weekPreferences.js';

export const EVALUATION_VERSION = 1;
const round = (value, digits = 2) => (value === null || value === undefined ? null : Number(Number(value).toFixed(digits)));
const percent = (value) => (value === null ? null : Math.round(value * 100));
const average = (values) => (values.length > 0 ? values.reduce((sum, value) => sum + value, 0) / values.length : null);

/** Everything the evaluation needs besides the cells, small enough to be stored with every draft of the run. */
export function buildEvaluationContext(runtimes) {
  const [first] = runtimes;
  const months = runtimes.map((runtime) => runtime.month);
  const firstDay = `${months[0]}-01`;
  const employees = {};
  for (const employee of [...new Set(runtimes.flatMap((runtime) => runtime.employees))].sort((left, right) => left.localeCompare(right, 'de'))) {
    const prefs = first.preferences.get(employee) || {};
    const history = first.historyRows.get(employee) || new Map();
    const availableWeekends = {};
    const absences = [];
    for (const runtime of runtimes) {
      let available = 0;
      for (let day = 1; day <= runtime.numDays; day++) {
        const dateKey = dateKeyOf(runtime.month, day);
        const absent = runtime.isAbsent(employee, dateKey);
        if (absent) absences.push(dateKey);
        if (!absent && runtime.employees.includes(employee) && [0, 6].includes(weekdayOf(dateKey))) available += 0.5;
      }
      availableWeekends[runtime.month] = available;
    }
    const weekends = collectWeekends(history, (code) => Boolean(first.typeOf(code)));
    const firstMonday = mondayOf(firstDay);
    const weekPreferences = Object.fromEntries(Object.entries(prefs.week_preferences || {}).filter(([monday]) => addDays(monday, 6) >= firstDay && monthOf(monday) <= months.at(-1)));
    employees[employee] = {
      comparable: runtimes.some((runtime) => runtime.comparableForWeekends.has(employee)),
      fixedPlan: first.fixedEmployees.has(employee),
      availableWeekends,
      absences,
      // Cells of the week that crosses the start of the period (rest of that week lies in the month before).
      boundary: Object.fromEntries([...history].filter(([dateKey]) => dateKey >= firstMonday && dateKey < firstDay)),
      pastWeeks: [...summarizeWeeks(history, first.typeOf).values()].filter((week) => week.monday < firstMonday && week.month >= addMonths(months[0], -3))
        .map((week) => ({ monday: week.monday, month: week.month, night: isNightWeek(week), late: isLateWeek(week, { weekendCounts: first.planningSettings.wishes.weekend_late_counts_to_quota }) })),
      pastWeekends: weekends.filter((weekend) => weekend.monday < firstMonday).filter((weekend) => first.historyWindow.has(weekendMonths(weekend, first.planningSettings.weekend)[0])
        || weekend.monday >= addDays(firstMonday, -7) || quarterOf(weekendMonths(weekend, first.planningSettings.weekend)[0]) === quarterOf(months[0])),
      quotas: first.quotasOf(employee),
      preferences: {
        preferred_shifts: prefs.preferred_shifts || [], unwanted_shifts: prefs.unwanted_shifts || [],
        monthly_preferences: Object.fromEntries(Object.entries(prefs.monthly_preferences || {}).filter(([month]) => months.includes(month))),
        week_preferences: weekPreferences,
        weekend_late_preferred: prefs.weekend_late_preferred === true,
      },
      limits: first.limitsOf(employee),
      quotaReasons: [], exceptionReasons: {},
    };
  }
  // General wishes come from the row without the month exception, otherwise the first month would leak into the others.
  const historyMondays = new Set();
  for (const row of first.historyRows.values()) for (const dateKey of row.keys()) if (weekdayOf(dateKey) === 6 && first.historyWindow.has(monthOf(dateKey))) historyMondays.add(dateKey);
  return {
    version: EVALUATION_VERSION,
    months,
    settings: first.planningSettings,
    historyWindow: [...first.historyWindow],
    historyWeekends: historyMondays.size,
    types: Object.fromEntries(first.codes.map((code) => [code, first.typeOf(code)])),
    holidays: Object.assign({}, ...runtimes.map((runtime) => Object.fromEntries(Object.entries(runtime.bankHolidays).filter(([dateKey]) => monthOf(dateKey) === runtime.month)))),
    minimumFreeWeekends: Number(first.rotation.min_free_weekends_per_month) || 0,
    nightFavored: [...first.nightFavored],
    employees,
  };
}

/** plans: [{ month, shifts: [{ employee_name, day, shift_code }], conflicts }] */
export function evaluatePlans(context, plans) {
  const { settings, months } = context;
  const typeOf = (code) => context.types[String(code || '').trim().toUpperCase()] || null;
  const rows = new Map(Object.keys(context.employees).map((employee) => [employee, new Map(Object.entries(context.employees[employee].boundary))]));
  for (const plan of plans) {
    for (const shift of plan.shifts || []) rows.get(shift.employee_name)?.set(dateKeyOf(plan.month, Number(shift.day)), String(shift.shift_code || '').trim().toUpperCase());
  }
  const planned = (dateKey) => months.includes(monthOf(dateKey));
  const historyFactor = settings.weights.history / 100;
  const window = new Set(context.historyWindow);
  const saturdaysOf = (month) => Array.from({ length: daysInMonthOf(month) }, (_, index) => dateKeyOf(month, index + 1)).filter((dateKey) => weekdayOf(dateKey) === 6);
  const totalSaturdays = months.flatMap(saturdaysOf).length;

  const people = Object.entries(context.employees).map(([employee, profile]) => {
    const row = rows.get(employee);
    const counts = { total: 0, early: 0, late: 0, night: 0, special: 0, saturdays: 0, sundays: 0, holidays: 0 };
    const byMonth = Object.fromEntries(months.map((month) => [month, { total: 0, early: 0, late: 0, night: 0, special: 0, weekends: 0, nightWeeks: 0, lateWeeks: 0 }]));
    let matching = 0;
    let wishDays = 0;
    for (const [dateKey, code] of row) {
      const type = typeOf(code);
      if (!type || !planned(dateKey)) continue;
      counts.total += 1;
      counts[type] += 1;
      byMonth[monthOf(dateKey)].total += 1;
      byMonth[monthOf(dateKey)][type] += 1;
      if (weekdayOf(dateKey) === 6) counts.saturdays += 1;
      if (weekdayOf(dateKey) === 0) counts.sundays += 1;
      if (context.holidays[dateKey]) counts.holidays += 1;
      const prefs = mergePreferencesForDate(profile.preferences, dateKey);
      if (prefs.week_override || type === 'special') continue; // week exceptions are rated on their own
      const preferred = (prefs.preferred_shifts || []).some((entry) => entry !== 'COLO');
      if (preferred || (prefs.unwanted_shifts || []).length > 0) {
        wishDays += 1;
        const wanted = !preferred || isShiftPreferredByEmployeePreference(prefs, code)
          || (profile.quotas[type]?.amount > 0); // shifts of a quantity wish are wished shifts
        if (wanted && !isShiftUnwantedByEmployeePreference(prefs, code)) matching += 1;
      }
    }
    const lateOptions = { weekendCounts: settings.wishes.weekend_late_counts_to_quota };
    const weeks = summarizeWeeks(row, typeOf);
    const quotaWeeks = new Map(weeks);
    for (const week of profile.pastWeeks) if (!quotaWeeks.has(week.monday)) quotaWeeks.set(week.monday, { monday: week.monday, month: week.month, night: week.night ? 1 : 0, late: week.late ? 1 : 0, worked: 1, saturday: null, sunday: null });
    for (const week of weeks.values()) {
      if (!byMonth[week.month]) continue;
      if (isNightWeek(week)) byMonth[week.month].nightWeeks += 1;
      if (isLateWeek(week, lateOptions)) byMonth[week.month].lateWeeks += 1;
    }
    const weekends = collectWeekends(new Map([...row].filter(([dateKey]) => planned(dateKey))), (code) => Boolean(typeOf(code)));
    for (const weekend of weekends) for (const month of weekendMonths(weekend, settings.weekend)) if (byMonth[month]) byMonth[month].weekends += 1;
    const recent = profile.pastWeekends.filter((weekend) => !weekends.some((entry) => entry.monday === weekend.monday));
    const allWeekends = [...recent.filter((weekend) => weekend.monday === addDays(mondayOf(`${months[0]}-01`), -7)), ...weekends];
    const runs = consecutiveWeekends(allWeekends);

    /* quantity wishes */
    const quotas = Object.entries(profile.quotas).flatMap(([type, quota]) => evaluateQuota({ type, quota, weeks: quotaWeeks, months, weekendCounts: lateOptions.weekendCounts })
      .map((entry) => ({ ...entry, label: formatQuota(type, quota), fulfilment: percent(entry.fulfilment), reason: profile.quotaReasons.find((reason) => reason.type === type && reason.key === entry.key)?.text || null })));

    /* week exceptions */
    const exceptions = Object.entries(profile.preferences.week_preferences).sort(([left], [right]) => left.localeCompare(right)).map(([monday, wish]) => {
      const days = Array.from({ length: 7 }, (_, offset) => addDays(monday, offset)).filter((dateKey) => planned(dateKey) && row.has(dateKey) && typeOf(row.get(dateKey)));
      const parts = [];
      if (wish.preferred_shifts?.length > 0) parts.push(days.length > 0 ? days.filter((dateKey) => isShiftPreferredByEmployeePreference(wish, row.get(dateKey))).length / days.length : 0);
      if (wish.unwanted_shifts?.length > 0) parts.push(days.some((dateKey) => isShiftUnwantedByEmployeePreference(wish, row.get(dateKey))) ? 0 : 1);
      if (wish.blocked_days?.length > 0) parts.push(days.some((dateKey) => wish.blocked_days.includes(weekdayOf(dateKey))) ? 0 : 1);
      const worksWeekend = days.some((dateKey) => [0, 6].includes(weekdayOf(dateKey)));
      if (wish.weekend === 'prefer') parts.push(worksWeekend ? 1 : 0);
      if (wish.weekend === 'avoid') parts.push(worksWeekend ? 0 : 1);
      return { monday, label: formatWeekLabel(monday), fulfilment: percent(average(parts)), reason: profile.exceptionReasons[monday] || null };
    });

    /* weekend late preference */
    let weekendLate = null;
    if (profile.preferences.weekend_late_preferred && weekends.length > 0) {
      const relevant = weekends.filter((weekend) => [5, 6].some((offset) => ['early', 'late'].includes(typeOf(row.get(addDays(weekend.monday, offset))))));
      weekendLate = relevant.length > 0 ? relevant.filter((weekend) => [5, 6].every((offset) => typeOf(row.get(addDays(weekend.monday, offset))) !== 'early')).length / relevant.length : null;
    }

    /* limits of the administrator */
    const valueOf = (metric, group) => group.reduce((sum, month) => {
      const own = byMonth[month];
      if (!own) {
        if (metric === 'night_weeks') return sum + profile.pastWeeks.filter((week) => week.month === month && week.night).length;
        if (metric === 'weekends') return sum + recent.filter((weekend) => weekendMonths(weekend, settings.weekend).includes(month)).length;
        return sum;
      }
      return sum + ({ total_days: own.total, early_days: own.early, late_days: own.late, night_weeks: own.nightWeeks, weekends: own.weekends }[metric] || 0);
    }, 0);
    const limitResults = [];
    for (const [key, limit] of Object.entries(profile.limits)) {
      const [metric, period] = key.split('.');
      const groups = period === 'month' ? months.map((month) => [month, [month], true]) : [...new Set(months.map(quarterOf))].map((quarter) => [quarter, monthsOfQuarter(quarter), monthsOfQuarter(quarter).every((month) => months.includes(month))]);
      for (const [periodKey, group, complete] of groups) {
        const value = valueOf(metric, group);
        const deviation = limit.max !== null && value > limit.max ? value - limit.max : limit.min !== null && value < limit.min && complete ? value - limit.min : 0;
        if (deviation !== 0) limitResults.push({ metric, label: LIMIT_METRICS[metric].label, unit: LIMIT_METRICS[metric].unit, period: periodKey, value, min: limit.min, max: limit.max, deviation, binding: limit.binding });
      }
    }

    const fairnessPast = profile.pastWeekends.filter((weekend) => window.has(weekendMonths(weekend, settings.weekend)[0]));
    return {
      employee,
      comparable: profile.comparable,
      fixedPlan: profile.fixedPlan,
      ...counts,
      workedAbsences: profile.absences.filter((dateKey) => planned(dateKey) && typeOf(row.get(dateKey))).length,
      nightWeeks: Object.values(byMonth).reduce((sum, month) => sum + month.nightWeeks, 0),
      lateWeeks: Object.values(byMonth).reduce((sum, month) => sum + month.lateWeeks, 0),
      weekends: weekends.length,
      fullWeekends: weekends.filter((weekend) => weekend.saturday && weekend.sunday).length,
      freeWeekends: Math.max(totalSaturdays - weekends.filter((weekend) => months.includes(monthOf(addDays(weekend.monday, 5)))).length, 0),
      consecutiveWeekends: runs.consecutive,
      longestWeekendRun: runs.longest,
      months: byMonth,
      wishes: { general: wishDays > 0 ? percent(matching / wishDays) : null, quotas, quota: percent(average(quotas.map((entry) => entry.fulfilment / 100))), exceptions, exception: percent(average(exceptions.map((entry) => (entry.fulfilment ?? 0) / 100))), weekendLate: percent(weekendLate) },
      limits: limitResults,
      load: weekends.reduce((sum, weekend) => sum + weekendLoad(weekend, settings.weekend), 0) + fairnessPast.reduce((sum, weekend) => sum + weekendLoad(weekend, settings.weekend), 0) * historyFactor,
      available: Object.values(profile.availableWeekends).reduce((sum, value) => sum + value, 0) + context.historyWeekends * historyFactor,
      historyWeekends: fairnessPast.length,
    };
  });

  const shares = distributeExpected(people);
  const conflicts = plans.flatMap((plan) => plan.conflicts || []);
  const employees = people.map(({ load, available, ...person }) => {
    const share = shares.get(person.employee);
    // Older conflict types name the person only at the start of the message.
    const own = conflicts.filter((conflict) => (conflict.employee ? conflict.employee === person.employee : String(conflict.message || '').startsWith(`${person.employee}: `)));
    const flags = [];
    if (share.deviation !== null && Math.abs(share.deviation) > settings.weekend.max_deviation) flags.push(share.deviation > 0 ? 'Deutlich mehr Wochenenddienste als der faire Anteil' : 'Deutlich weniger Wochenenddienste als der faire Anteil');
    if (person.longestWeekendRun > settings.weekend.max_consecutive) flags.push(`${person.longestWeekendRun} Wochenenden in Folge`);
    if (Object.values(person.months).some((month) => month.nightWeeks > 2)) flags.push('Mehr als zwei Nachtschichtwochen in einem Monat');
    if (person.limits.some((limit) => limit.binding)) flags.push('Verbindlicher Grenzwert nicht eingehalten');
    if (person.wishes.quotas.some((quota) => quota.complete && quota.fulfilment < 100)) flags.push('Mengenwunsch nicht vollständig erfüllt');
    if (own.some((conflict) => conflict.severity === 'critical')) flags.push('Kritischer Konflikt');
    return {
      ...person,
      weekendLoad: round(load),
      expectedWeekendLoad: round(share.expected),
      weekendDeviation: round(share.deviation),
      fairnessScore: share.score,
      conflicts: own.length,
      criticalConflicts: own.filter((conflict) => conflict.severity === 'critical').length,
      flags,
    };
  });
  const compared = employees.filter((person) => person.weekendDeviation !== null);
  return {
    months,
    generalWishWindow: settings.weekend.history_window,
    employees,
    team: {
      comparable: compared.length,
      averageScore: compared.length > 0 ? Math.round(average(compared.map((person) => person.fairnessScore))) : null,
      largestDeviation: round(Math.max(0, ...compared.map((person) => Math.abs(person.weekendDeviation)))),
      averageDeviation: round(average(compared.map((person) => Math.abs(person.weekendDeviation))) || 0),
      consecutiveWeekends: employees.reduce((sum, person) => sum + person.consecutiveWeekends, 0),
      wishFulfilment: percent(average(employees.filter((person) => person.wishes.general !== null).map((person) => person.wishes.general / 100))),
      quotaFulfilment: percent(average(employees.filter((person) => person.wishes.quota !== null).map((person) => person.wishes.quota / 100))),
      exceptionFulfilment: percent(average(employees.filter((person) => person.wishes.exception !== null).map((person) => person.wishes.exception / 100))),
    },
  };
}

/* ------------------------------------------------ */
/* Conflict report                                   */
/* ------------------------------------------------ */

// Requirements that must hold: a plan that breaks one of them is not a valid plan.
export const MANDATORY_CONFLICTS = new Set([
  'understaffed', 'series_understaffed', 'no_eligible_candidate', 'max_staff_reached', 'night_staffing_cap', 'night_definition_missing', 'night_staffing_zero',
  'night_limit_below_block', 'hard_blocked_shift', 'special_rule_unfulfillable', 'special_rule_violation', 'plan_rule_violation',
]);
export const isUnsolvedRequirement = (conflict) => conflict?.severity === 'critical' && MANDATORY_CONFLICTS.has(conflict?.type);

/** Same problem on several days = one line: "… (insgesamt an 7 Tagen: 18.01.–24.01.)" */
export function groupConflictMessages(conflicts) {
  const groups = new Map();
  for (const conflict of conflicts) {
    const key = [conflict.type, conflict.shift, conflict.employee, conflict.rule].join('|');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(conflict);
  }
  const short = (date) => `${date.slice(8, 10)}.${date.slice(5, 7)}.`;
  return [...groups.values()].map((group) => {
    const dates = [...new Set(group.map((conflict) => String(conflict.date || '').slice(0, 10)).filter(Boolean))].sort();
    if (group.length === 1 || dates.length < 2) return group[0].message;
    const ranges = [];
    for (const date of dates) {
      const last = ranges.at(-1);
      if (last && addDays(last[1], 1) === date) last[1] = date; else ranges.push([date, date]);
    }
    return `${group[0].message} (insgesamt an ${dates.length} Tagen: ${ranges.map(([from, to]) => (from === to ? short(from) : `${short(from)}–${short(to)}`)).join(', ')})`;
  });
}

/** Context for drafts created before this feature: no history and no wishes, only the plan itself. */
export function buildFallbackContext({ month, shifts, types, holidays, settings }) {
  const saturdays = Array.from({ length: daysInMonthOf(month) }, (_, index) => dateKeyOf(month, index + 1)).filter((dateKey) => [0, 6].includes(weekdayOf(dateKey))).length / 2;
  const names = [...new Set(shifts.map((shift) => shift.employee_name))].sort((left, right) => left.localeCompare(right, 'de'));
  return {
    version: 0, months: [month], settings, historyWindow: [], historyWeekends: 0, types, holidays, minimumFreeWeekends: 0, nightFavored: [],
    employees: Object.fromEntries(names.map((name) => [name, {
      comparable: true, fixedPlan: false, availableWeekends: { [month]: saturdays }, absences: [], boundary: {}, pastWeeks: [], pastWeekends: [], quotas: {},
      preferences: { preferred_shifts: [], unwanted_shifts: [], monthly_preferences: {}, week_preferences: {}, weekend_late_preferred: false },
      limits: {}, quotaReasons: [], exceptionReasons: {},
    }])),
  };
}

/** The four lists shown after every generation. */
export function buildPlanSummary({ conflicts, evaluation, month }) {
  const unsolved = conflicts.filter(isUnsolvedRequirement);
  const critical = conflicts.filter((conflict) => conflict.severity === 'critical' && !isUnsolvedRequirement(conflict));
  const has = (...types) => conflicts.some((conflict) => conflict.severity === 'critical' && types.includes(conflict.type));
  const checks = [
    ['Mindestbesetzung aller Schichten an jedem Tag erreicht', !has('understaffed', 'series_understaffed', 'no_eligible_candidate', 'night_definition_missing', 'night_staffing_zero')],
    ['Maximalbesetzung aller Schichten eingehalten', !has('max_staff_reached', 'night_staffing_cap')],
    ['Ruhezeiten, Schichtfolgen, Arbeitstage in Folge und höchstens zwei Nachtschichtwochen je Monat eingehalten', !has('plan_rule_violation')],
    ['Feste Planungsregeln einzelner Mitarbeitender eingehalten', !has('special_rule_unfulfillable', 'special_rule_violation')],
    ...(evaluation ? [['Urlaub, Krankheit und Abwesenheiten freigehalten', evaluation.employees.every((person) => person.workedAbsences === 0)]] : []),
  ];
  const absent = (evaluation?.employees || []).filter((person) => person.workedAbsences > 0).map((person) => `${person.employee}: an ${person.workedAbsences} Tag(en) trotz Abwesenheit eingeplant.`);
  const goals = [];
  for (const person of evaluation?.employees || []) {
    for (const quota of person.wishes.quotas) {
      const own = quota.period === 'month' ? quota.key === month : monthsOfQuarter(quota.key).includes(month);
      if (own && quota.complete && quota.difference !== 0) goals.push(`${person.employee}: ${quota.label}, geplant ${quota.actual}${quota.reason ? ` – ${quota.reason}` : ''}`);
    }
    for (const exception of person.wishes.exceptions) {
      if (exception.fulfilment !== null && exception.fulfilment < 100 && (monthOf(exception.monday) === month || monthOf(addDays(exception.monday, 6)) === month)) goals.push(`${person.employee}: Wochenausnahme ${exception.label} zu ${exception.fulfilment} % erfüllt${exception.reason ? ` – ${exception.reason}` : ''}`);
    }
    for (const limit of person.limits) if (!limit.binding && (limit.period === month || limit.period === quarterOf(month))) goals.push(`${person.employee}: ${limit.label} ${limit.period}: ${limit.value} (Vorgabe ${limit.min ?? '–'} bis ${limit.max ?? '–'})`);
    if (person.weekendDeviation !== null && person.flags.some((flag) => flag.startsWith('Deutlich'))) goals.push(`${person.employee}: ${Math.abs(person.weekendDeviation).toFixed(1)} Wochenenddienste ${person.weekendDeviation > 0 ? 'mehr' : 'weniger'} als der faire Anteil`);
  }
  return {
    status: unsolved.length + absent.length > 0 ? 'unsolved' : 'valid',
    fulfilled: checks.filter(([, ok]) => ok).map(([label]) => label),
    openGoals: goals,
    critical: groupConflictMessages(critical),
    unsolved: [...groupConflictMessages(unsolved), ...absent],
  };
}
