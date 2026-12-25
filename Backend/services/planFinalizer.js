/* ================================================ */
/* Last step of every generation                     */
/* month, period and week planning all end here:       */
/* global optimisation -> derived figures -> week         */
/* alignment -> rule audit -> evaluation and report.        */
/* ================================================ */

import { alignBoundaryWeeks } from '../lib/weekConsistency.js';
import { addMonths, dateKeyOf, monthOf } from '../lib/planningCalendar.js';
import { describeOpenHoliday, worksThroughHoliday } from '../lib/holidayPlanning.js';
import { HARD_RULES, auditPlanModel, buildPlanModel, describeImprovements, optimizePlanModel, ratePerson } from '../lib/planOptimizer.js';
import { buildEvaluationContext, buildPlanSummary, evaluatePlans } from '../lib/planEvaluation.js';

/** Admin setting "how long to search": share of the attempts of the overall optimisation. */
const THOROUGHNESS_FACTOR = { quick: 0.4, normal: 1, thorough: 2.5 };
const TYPES = [null, 'early', 'late', 'night', 'special'];
const PERSONAL_HOUR_CONFLICTS = new Set(['target_hours_shortfall', 'target_hours_unreached', 'exclusive_shift_preference_tradeoff']);
/** Broken rules that make a plan invalid; the others are reported as warnings. */
const MANDATORY_RULES = new Set(['rest', 'run_length', 'night_weeks', 'binding_limit']);
const signed = (value) => `${value > 0 ? '+' : ''}${value.toFixed(1)}`;

/** Uninterrupted stretches: a selection such as January + March is optimised in two parts. */
function splitStretches(plans) {
  const stretches = [];
  for (const plan of plans) {
    const current = stretches.at(-1);
    if (current && addMonths(current.at(-1).month, 1) === plan.month) current.push(plan);
    else stretches.push([plan]);
  }
  return stretches;
}

/** Writes the optimised rows back into shifts, explanations, fairness figures and personal conflicts. */
function applyModel(model, optimization) {
  const changedPeople = new Set();
  let changedCells = 0;
  for (const plan of model.plans) {
    const { result } = plan;
    const start = model.dates.indexOf(`${plan.month}-01`);
    const days = result.runtime.numDays;
    const before = new Map(result.shifts.map((shift) => [`${shift.employee_name}|${shift.day}`, shift]));
    const next = [];
    for (const person of model.people) {
      const row = model.rows[person.index];
      const reasons = () => describeImprovements(optimization.costBefore[person.index], optimization.cost[person.index]);
      for (let day = 1; day <= days; day++) {
        const code = model.codes[row[start + day - 1]];
        const old = before.get(`${person.employee}|${day}`);
        const oldCode = String(old?.shift_code || '').trim().toUpperCase();
        if (code === oldCode) { if (old) next.push(old); continue; }
        changedPeople.add(person.employee);
        changedCells += 1;
        if (code) next.push({ employee_name: person.employee, day, shift_code: code });
        const gains = reasons();
        const text = [
          `Gesamtoptimierung des Zeitraums: Wochentausch ${oldCode || 'frei'} → ${code || 'frei'}`,
          gains.length > 0 ? `Verbesserung für ${person.employee}: ${gains.join(', ')}` : 'Zugunsten der Gesamtverteilung getauscht; alle verbindlichen Regeln bleiben eingehalten',
          'Besetzung jeder Schicht unverändert; Ruhezeiten, Abwesenheiten, Sperren und verbindliche Wünsche geprüft',
        ];
        const holiday = result.runtime.holidays[dateKeyOf(plan.month, day)];
        if (!code && holiday) text.push(`Feiertag: ${holiday}`);
        result.explanations[`${person.employee}_${day}`] = { employee: person.employee, day, code: code || null, reasons: text };
      }
    }
    // Rows of people who are not part of the optimisation (absence marks of excluded people) stay as they are.
    for (const shift of result.shifts) if (!model.employeeIndex.has(shift.employee_name)) next.push(shift);
    result.shifts.splice(0, result.shifts.length, ...next.sort((left, right) => left.day - right.day || left.employee_name.localeCompare(right.employee_name, 'de')));
  }
  if (changedPeople.size > 0) refreshFigures(model, changedPeople);
  return { changedCells, changedPeople: changedPeople.size };
}

function refreshFigures(model, changedPeople) {
  for (const person of model.people) {
    if (!changedPeople.has(person.employee)) continue;
    const row = model.rows[person.index];
    let carried = null;
    let previousType = null;
    model.plans.forEach((plan) => {
      const { result } = plan;
      const { runtime } = result;
      const entry = result.fairness[person.employee];
      const start = model.dates.indexOf(`${plan.month}-01`);
      const figures = { nights: 0, weekends: 0, shiftTypeChanges: 0, earlyCount: 0, lateCount: 0, total: 0, actualHours: 0 };
      const weekends = new Set();
      for (let position = start; position < start + runtime.numDays; position++) {
        const type = TYPES[model.codeType[row[position]]];
        if (!type) { figures.actualHours += model.freeHours[person.index][position]; continue; }
        figures.actualHours += model.hoursOfCode[position * model.codes.length + row[position]];
        figures.total += 1;
        if (type === 'night') figures.nights += 1;
        if (type === 'early') figures.earlyCount += 1;
        if (type === 'late') figures.lateCount += 1;
        if (previousType && previousType !== type) figures.shiftTypeChanges += 1;
        previousType = type;
        if (model.weekdays[position] === 0 || model.weekdays[position] === 6) {
          figures.weekends += 1;
          weekends.add(Math.floor(position / 7));
        }
      }
      if (!entry) return;
      if (carried !== null) entry.carriedHourBalance = Number(carried.toFixed(2));
      Object.assign(entry, figures, { workedWeekendBlocks: weekends.size, actualHours: Number(figures.actualHours.toFixed(2)) });
      entry.deltaHours = Number((entry.actualHours - entry.targetHours).toFixed(2));
      carried = (Number(entry.carriedHourBalance) || 0) + entry.deltaHours;
      if (result.carryState?.[person.employee]) result.carryState[person.employee].hourBalance = Number(carried.toFixed(2));

      const { conflicts } = result;
      for (let index = conflicts.length - 1; index >= 0; index--) {
        const conflict = conflicts[index];
        if (PERSONAL_HOUR_CONFLICTS.has(conflict.type) && (conflict.employee === person.employee || String(conflict.message).startsWith(`${person.employee}: `))) conflicts.splice(index, 1);
      }
      const lastDay = dateKeyOf(plan.month, runtime.numDays);
      const missing = entry.planningTargetHours - entry.actualHours;
      const belowOfficial = entry.targetHours - entry.actualHours;
      if (belowOfficial >= 8) {
        conflicts.push({ day: 1, date: `${plan.month}-01`, shift: 'Soll', employee: person.employee, severity: belowOfficial > runtime.maxHoursBelowTarget ? 'critical' : 'warning', type: 'target_hours_unreached',
          message: `${person.employee}: Sollstunden um ${belowOfficial.toFixed(1)}h unterschritten (${entry.actualHours.toFixed(1)} von ${entry.targetHours}h, Stand nach der Gesamtoptimierung).` });
      }
      if (missing > 0) {
        conflicts.push({ day: runtime.numDays, date: lastDay, shift: null, employee: person.employee, severity: 'warning', type: 'target_hours_shortfall', reason: 'hard_constraints', missingHours: Number(missing.toFixed(2)),
          message: `${person.employee}: Zielzeit um ${missing.toFixed(2)} Stunden unterschritten (Stand nach der Gesamtoptimierung).` });
      }
    });
  }
  for (const plan of model.plans) {
    const { result } = plan;
    const shortfalls = Object.entries(result.fairness).filter(([, entry]) => entry.actualHours < entry.planningTargetHours)
      .map(([employee, entry]) => ({ employee, actualHours: entry.actualHours, targetHours: entry.planningTargetHours }));
    if (shortfalls.length > 0) result.planReport.targetShortfalls = shortfalls; else delete result.planReport.targetShortfalls;
    const typeAt = new Map(result.shifts.map((shift) => [`${shift.employee_name}|${shift.day}`, result.runtime.typeOf(shift.shift_code)]));
    for (const wish of result.planReport.preferredColleagues?.wishes || []) {
      wish.sharedDays = 0;
      wish.employeeDays = 0;
      for (let day = 1; day <= result.runtime.numDays; day++) {
        const own = typeAt.get(`${wish.employee}|${day}`);
        if (!own) continue;
        wish.employeeDays += 1;
        if (own === typeAt.get(`${wish.colleague}|${day}`)) wish.sharedDays += 1;
      }
    }
  }
}

/**
 * Holiday rule with the knowledge of the whole period: the generator had to assume how a block continues after the end
 * of a month. Removes the holiday cells of people whose week turned out to be a short block. Returns the people changed.
 */
function openShortBlockHolidays(plans) {
  const changed = new Set();
  const [first] = plans;
  const { runtime: base } = first.result;
  const cells = new Map([...base.historyRows].map(([employee, row]) => [employee, new Map(row)]));
  for (const { month, result } of plans) for (const shift of result.shifts) {
    if (!cells.has(shift.employee_name)) cells.set(shift.employee_name, new Map());
    cells.get(shift.employee_name).set(dateKeyOf(month, Number(shift.day)), String(shift.shift_code || '').trim().toUpperCase());
  }
  const start = `${first.month}-01`;
  const last = plans.at(-1);
  const end = dateKeyOf(last.month, last.result.runtime.numDays);
  for (const { month, result } of plans) {
    const { runtime } = result;
    for (const [dateKey, name] of Object.entries(runtime.openHolidays)) {
      if (monthOf(dateKey) !== month) continue;
      const day = Number(dateKey.slice(8));
      for (const shift of result.shifts.filter((entry) => Number(entry.day) === day && runtime.typeOf(entry.shift_code))) {
        const employee = shift.employee_name;
        if (runtime.keepsHolidayCell(employee, day)) continue;
        const codeOn = (key) => { const code = cells.get(employee)?.get(key); return code && runtime.typeOf(code) ? code : ''; };
        if (worksThroughHoliday({ dateKey, codeOn, isKnown: (key) => key <= end && (key >= start || base.hasPreviousPlan), seriesDaysOf: runtime.seriesDaysOf, minDays: runtime.planningSettings.holidays.min_days, isWeekDuty: runtime.isWeekDutyCode(shift.shift_code) })) continue;
        result.shifts.splice(result.shifts.indexOf(shift), 1);
        cells.get(employee).delete(dateKey);
        // A Colo task of this day is open again as well.
        const { configSnapshot } = result;
        const colo = (configSnapshot?.coloAssignments || []).filter((entry) => !(entry.employee_name === employee && String(entry.date).slice(0, 10) === dateKey));
        if (configSnapshot && colo.length < (configSnapshot.coloAssignments || []).length) {
          configSnapshot.coloAssignments = colo;
          runtime.openHolidayColo[dateKey] = (runtime.openHolidayColo[dateKey] || 0) + 1;
        }
        result.explanations[`${employee}_${day}`] = { employee, day, code: null, reasons: [`${name}: bleibt frei. Diese Woche ist kein durchgehender Block mit Wochenende; Feiertage der übrigen Personen planen die Vorgesetzten.`] };
        changed.add(employee);
      }
    }
  }
  if (changed.size > 0) refreshFigures(buildPlanModel(plans), changed);
  return changed;
}

/** One information per holiday: which places the supervisors still have to fill. */
function reportOpenHolidays(plans) {
  for (const { month, result } of plans) {
    const { runtime } = result;
    result.planReport.openHolidays = [];
    for (const [dateKey, name] of Object.entries(runtime.openHolidays).sort()) {
      if (monthOf(dateKey) !== month) continue;
      const counts = { early: 0, late: 0, night: 0 };
      for (const shift of result.shifts) if (Number(shift.day) === Number(dateKey.slice(8))) counts[runtime.typeOf(shift.shift_code)] += 1;
      const required = runtime.minimumStaffOn(dateKey);
      const conflict = describeOpenHoliday({ dateKey, name, counts, required, colo: runtime.openHolidayColo[dateKey] || 0 });
      result.planReport.openHolidays.push({ date: dateKey, name, planned: { early: counts.early, late: counts.late, night: counts.night }, open: conflict?.open || [], colo: conflict?.colo || 0 });
      if (conflict) result.conflicts.push(conflict);
    }
  }
}

/** Remaining broken rules as conflicts of their month. */
function reportBrokenRules(model) {
  const byMonth = new Map(model.plans.map((plan) => [plan.month, plan.result]));
  const grouped = new Map();
  for (const entry of auditPlanModel(model)) {
    if (entry.rule === 'not_allowed' || entry.rule === 'hours') continue; // already reported by the generator with its reason
    const key = `${entry.employee}|${entry.rule}|${monthOf(entry.date)}`;
    if (!grouped.has(key)) grouped.set(key, { ...entry, dates: [] });
    grouped.get(key).dates.push(entry.date);
  }
  for (const entry of grouped.values()) {
    const result = byMonth.get(monthOf(entry.date)) || model.plans[0].result;
    const mandatory = MANDATORY_RULES.has(entry.rule);
    result.conflicts.push({
      day: Number(entry.date.slice(8)), date: entry.date, shift: null, employee: entry.employee, severity: mandatory ? 'critical' : 'warning', type: mandatory ? 'plan_rule_violation' : 'plan_rule_warning', rule: entry.rule,
      message: `${entry.employee}: ${HARD_RULES[entry.rule]} (${entry.dates.map((date) => `${date.slice(8)}.${date.slice(5, 7)}.`).join(', ')}).`,
    });
  }
}

/* ------------------------------------------------ */
/* Why was a wish not fulfilled?                     */
/* ------------------------------------------------ */

function explainWeek(model, person, weekIndex, type) {
  const week = model.weeks[weekIndex];
  const lastDay = Math.min(week.position + (type === 'night' ? 7 : 5), model.length);
  const from = Math.max(week.position, model.lead);
  if (person.fixed) return 'verbindliche Sonderregel oder fester Pool';
  for (let position = from; position < lastDay; position++) if (model.runtimeAt[position].isAbsent(person.employee, model.dates[position])) return 'Urlaub oder Abwesenheit';
  if (person.locked[weekIndex]) return 'fest zugeordnete Aufgabe (z. B. Colo, manuell gesetzte Schicht)';
  const codes = model.codes.map((code, index) => ({ code, index })).filter(({ code, index }) => TYPES[model.codeType[index]] === type && (type === 'night' ? code === 'N' : /^L\d$/.test(code)));
  const usable = codes.find(({ code }) => {
    for (let position = from; position < lastDay; position++) if (!model.runtimeAt[position].canWork(person.employee, model.dates[position], code)) return false;
    return true;
  });
  if (!usable) return 'Administratorvorgabe, Sperrtag oder widersprechender eigener Wunsch';
  const row = model.rows[person.index];
  const saved = row.slice(week.position, week.end);
  const size = Object.keys(HARD_RULES).length;
  const [before, after, cost] = [new Float64Array(size), new Float64Array(size), new Float64Array(20)];
  ratePerson(model, person, before, cost);
  for (let position = from; position < week.end; position++) row[position] = position < lastDay ? usable.index : 0;
  ratePerson(model, person, after, cost);
  row.set(saved, week.position);
  // Several rules can stand in the way at once. Limits come first: a rest conflict with the neighbouring weeks
  // alone could be solved by moving those weeks, a limit could not.
  const broken = new Set(Object.keys(HARD_RULES).filter((key, index) => after[index] > before[index]));
  const has = (...rules) => rules.some((rule) => broken.has(rule));
  if (has('night_weeks', 'night_limit')) return 'Höchstzahl der Nachtschichten im Monat erreicht';
  if (has('binding_limit')) return 'verbindliche Vorgabe des Administrators';
  if (has('weekend_gap', 'weekend_limit')) return 'Mindestabstand oder Höchstzahl der Wochenenddienste (Einstellung des Administrators) würde verletzt';
  if (has('rest', 'recovery', 'run_length')) return 'Ruhezeit oder Erholungstage würden verletzt';
  if (has('hours')) return 'Sollstunden würden zu weit unterschritten';
  const rivals = model.people.filter((other) => other !== person && (other.quotas[type]?.amount > 0 || other.hasPreferredList)
    && [...model.rows[other.index].slice(from, lastDay)].some((code) => TYPES[model.codeType[code]] === type)).length;
  return rivals > 0 ? `Plätze durch konkurrierende Wünsche belegt (${rivals} weitere Personen mit Wunsch)` : 'Mindestbesetzung anderer Schichten bzw. Höchstbesetzung dieser Schicht';
}

function mostFrequent(reasons) {
  const counts = new Map();
  for (const reason of reasons) counts.set(reason.replace(/\d+/g, '#'), { text: reason, count: (counts.get(reason.replace(/\d+/g, '#'))?.count || 0) + 1 });
  return [...counts.values()].sort((left, right) => right.count - left.count).slice(0, 3).map((entry) => (entry.count > 1 ? `${entry.text} (${entry.count} Wochen)` : entry.text)).join('; ');
}

function explainWishes(model, context) {
  for (const person of model.people) {
    const profile = context.employees[person.employee];
    if (!profile) continue;
    const row = model.rows[person.index];
    const typeInWeek = (week, type) => { for (let position = week.position; position < week.end; position++) if (TYPES[model.codeType[row[position]]] === type) return true; return false; };
    for (const plan of person.quotaPlans) {
      const weeks = model.weeks.map((week, index) => ({ week, index })).filter(({ week }) => week.position >= model.lead && plan.months.includes(model.monthKeys[week.month]));
      const done = weeks.filter(({ week }) => typeInWeek(week, plan.type)).length + plan.months.reduce((sum, month) => sum + ((plan.type === 'night' ? person.pastNightWeeks : person.pastLateWeeks).get(month) || 0), 0);
      if (done === plan.target) continue;
      const text = done > plan.target
        ? 'Mindestbesetzung der Schicht war ohne diese Woche nicht erreichbar oder die Verteilung sonst schlechter'
        : mostFrequent(weeks.filter(({ week }) => !typeInWeek(week, plan.type)).map(({ index }) => explainWeek(model, person, index, plan.type)));
      profile.quotaReasons.push({ type: plan.type, key: plan.period === 'month' ? plan.months[0] : plan.quarter, text });
    }
    model.weeks.forEach((week, index) => {
      const wish = person.weekExceptions[index];
      if (!wish || week.position < model.lead) return;
      const wantedCode = wish.preferred_shifts[0];
      const wanted = wantedCode ? TYPES[model.codeType[model.codeIndex.get(wantedCode)]] : null;
      const reasons = [];
      if (wanted && !typeInWeek(week, wanted)) reasons.push(wanted === 'early' ? 'Erholungstage, Abwesenheit oder Mindestbesetzung anderer Schichten' : explainWeek(model, person, index, wanted));
      if (wish.weekend === 'prefer') reasons.push('Wochenendverteilung und Mindestabstand der Wochenenden haben Vorrang');
      if (reasons.length > 0) profile.exceptionReasons[week.monday] = reasons.join('; ');
    });
  }
}

/**
 * @param plans    [{ month, result }] in calendar order; result comes from generateShiftPlan
 * @param context  planning context of the run
 * @param partial  true for the planning of a single week: no exchange, the rest of the month is unknown here
 */
export async function finalizeGeneratedPlans(plans, { context, partial = false, seed = 1, effort = 1 }) {
  const started = Date.now();
  const { settings } = context;
  const stretches = splitStretches(plans);
  if (!partial) for (const stretch of stretches) openShortBlockHolidays(stretch);
  for (const stretch of stretches) {
    const report = { enabled: settings.enabled && !partial, months: stretch.map((plan) => plan.month) };
    if (report.enabled) {
      const model = buildPlanModel(stretch);
      const optimization = await optimizePlanModel(model, { seed, effort: effort * THOROUGHNESS_FACTOR[settings.generator.thoroughness] });
      Object.assign(report, applyModel(model, optimization), { before: optimization.before, after: optimization.after, attempts: optimization.attempts, accepted: optimization.accepted });
    } else report.reason = partial ? 'Einzelwoche: Die übrigen Wochen des Monats werden nicht verändert.' : 'In den Einstellungen ausgeschaltet.';
    for (const plan of stretch) plan.result.planReport.optimization = report;
  }
  if (plans.length > 1) alignBoundaryWeeks(plans);
  if (!partial) for (const stretch of stretches) openShortBlockHolidays(stretch);
  reportOpenHolidays(plans);
  if (!partial) for (const stretch of stretches) {
    // Rebuilt from the final cells, so audit and report describe exactly what is saved.
    const model = buildPlanModel(stretch);
    reportBrokenRules(model);
    const evaluationContext = buildEvaluationContext(stretch.map((plan) => plan.result.runtime));
    explainWishes(model, evaluationContext);
    const evaluation = evaluatePlans(evaluationContext, stretch.map((plan) => ({ month: plan.month, shifts: plan.result.shifts, conflicts: plan.result.conflicts })));
    for (const { month, result } of stretch) {
      result.planReport.evaluationContext = evaluationContext;
      result.planReport.summary = buildPlanSummary({ conflicts: result.conflicts, evaluation, month });
    }
  } else for (const { month, result } of plans) result.planReport.summary = buildPlanSummary({ conflicts: result.conflicts, evaluation: null, month });
  for (const { result } of plans) {
    result.planReport.conflictsCount = result.conflicts.length;
    result.planReport.totalShiftsPlanned = result.shifts.filter((shift) => result.runtime.typeOf(shift.shift_code)).length;
    if (context.warnings.length > 0) result.planReport.contextWarnings = context.warnings;
    const { optimization } = result.planReport;
    if (optimization.enabled) {
      result.planReport.rulesApplied.push(
        `Gesamtoptimierung über ${optimization.months.length} Monat(e): ${optimization.changedCells} Tage getauscht, Bewertung ${optimization.before.cost} → ${optimization.after.cost} (niedriger ist besser)`,
        `Wochenendfairness: Betrachtungszeitraum ${settings.weekend.history_window}, Abweichung nach Bewertung ${signed(optimization.after.byGoal.weekend_fairness - optimization.before.byGoal.weekend_fairness)}`,
      );
    }
    result.planReport.finalizeMs = Date.now() - started;
  }
  return plans;
}

