/* ================================================ */
/* Old and new planning logic on identical data      */
/* No database: both generators run against the       */
/* in-memory test double of the test suite.           */
/*                                                    */
/* node scripts/compareWeekendFairness.mjs --old <path to the previous Backend folder> */
/*   [--months 12] [--employees 40] [--seeds 1,2,3] [--out report.json]                 */
/* ================================================ */

import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createFakePlanningDb, createRandom } from '../tests/helpers/fakePlanningDb.js';
import { addMonths, daysInMonthOf } from '../lib/planningCalendar.js';
import { HARD_RULES, auditPlanModel, buildPlanModel } from '../lib/planOptimizer.js';
import { evaluatePlans, isUnsolvedRequirement } from '../lib/planEvaluation.js';
import { formatShiftMonthLabel } from '../lib/shiftplanMonth.js';

const argument = (name, fallback) => {
  const index = process.argv.indexOf(`--${name}`);
  return index > 0 ? process.argv[index + 1] : fallback;
};
const monthsCount = Number(argument('months', 12));
const employeeCount = Number(argument('employees', 40));
const seeds = argument('seeds', '1,2,3').split(',').map(Number);
const oldRoot = argument('old', null);
const firstMonth = argument('start', '2027-01');

process.env.JWT_SECRET ||= 'comparison-only';
process.env.SHIFTPLANNER_API_KEY ||= 'comparison-only';
process.env.OPERATIONAL_TIMEZONE ||= 'Europe/Berlin';
const load = async (root) => ({
  pool: (await import(pathToFileURL(path.resolve(root, 'db.js')))).default,
  generate: (await import(pathToFileURL(path.resolve(root, 'routes/shiftplanControl.js')))).generateShiftPlan,
  align: (await import(pathToFileURL(path.resolve(root, 'lib/weekConsistency.js')))).alignBoundaryWeeks,
});

/** Same people, wishes, absences and history for both generators. "legacy" wishes only: the old logic must know them all. */
function buildScenario(seed) {
  const random = createRandom(seed * 977);
  const { db, query } = createFakePlanningDb();
  const employees = Array.from({ length: employeeCount }, (_, index) => {
    const roll = random.next();
    return {
      name: `Test Person ${String(index).padStart(2, '0')}`,
      preferred: roll < 0.1 ? [random.pick(['E1', 'E2', 'L1'])] : [],
      unwanted: roll >= 0.1 && roll < 0.25 ? ['N'] : roll >= 0.25 && roll < 0.33 ? ['L1'] : [],
      blocked: roll >= 0.33 && roll < 0.4 ? [random.pick([2, 3])] : [],
    };
  });
  db.employees = employees.map((employee) => employee.name);
  db.preferences = employees.map((employee, index) => ({
    user_id: 500 + index, first_name: 'Test', last_name: employee.name, provisioned_employee_name: employee.name,
    preferred_shifts: employee.preferred, unwanted_shifts: employee.unwanted, blocked_days: employee.blocked,
    preferred_holidays: [], preferred_days: [], max_nights_per_month: null, max_weekends_per_month: null,
    monthly_preferences: {}, preferred_colleagues: [],
  }));
  db.settings.set('shiftplan.dbs_enabled', 'false');
  db.definitions = db.definitions.filter((definition) => definition.code !== 'DBS');
  db.staffingRules = db.staffingRules.filter((rule) => rule.shift_type !== 'special');
  db.staffingDayLimits = db.staffingDayLimits.filter((rule) => rule.shift_type !== 'special');
  // Two vacations per person, spread over the year.
  const columns = (employee, from, to) => ({ employee_name: employee, employee_id: null, start_date: from, end_date: to, type: 'vacation', source: 'manual' });
  for (const employee of employees) {
    for (let index = 0; index < 2; index++) {
      const month = addMonths(firstMonth, random.int(0, monthsCount - 1));
      const day = random.int(1, 18);
      db.absences.push(columns(employee.name, `${month}-${String(day).padStart(2, '0')}`, `${month}-${String(Math.min(day + 9, daysInMonthOf(month))).padStart(2, '0')}`));
    }
  }
  // Uneven past: a third of the people worked every other weekend of the last three months, the others hardly any.
  for (let back = 1; back <= 3; back++) {
    const month = addMonths(firstMonth, -back);
    const rows = [];
    for (let day = 1; day <= daysInMonthOf(month); day++) {
      const weekday = new Date(`${month}-${String(day).padStart(2, '0')}T12:00:00Z`).getUTCDay();
      employees.forEach((employee, index) => {
        const week = Math.floor((Date.parse(`${month}-${String(day).padStart(2, '0')}T00:00:00Z`) / 86400000 + 3) / 7);
        const weekend = weekday === 0 || weekday === 6;
        if (weekend && index % 3 === 0 && (week + (index % 2)) % 2 === 0) rows.push({ employee_name: employee.name, day, shift_code: 'E1WE' });
        if (!weekend && day <= 20) rows.push({ employee_name: employee.name, day, shift_code: 'E1' });
      });
    }
    db.shiftHistory.set(formatShiftMonthLabel(Number(month.slice(0, 4)), Number(month.slice(5))), rows);
  }
  return { db, query };
}

const months = Array.from({ length: monthsCount }, (_, index) => addMonths(firstMonth, index));

async function runChain(engine, scenario, seed, planContext) {
  engine.pool.query = scenario.query;
  const plans = [];
  let carryState = null;
  for (const month of months) {
    const result = await engine.generate(Number(month.slice(0, 4)), Number(month.slice(5)), daysInMonthOf(month), 'comparison', { carryState, varietySeed: seed, ...(planContext ? { planContext } : {}) });
    carryState = result.carryState;
    plans.push({ month, result });
    planContext?.history.set(month, result.shifts);
  }
  return plans;
}

function measure(plans, context, runtimes, runtimeMs) {
  // Both plans are rated by the same evaluation and the same rule audit.
  const rated = plans.map(({ month, result }, index) => ({ month, result: { ...result, shifts: result.shifts, runtime: runtimes[index] } }));
  const evaluation = evaluatePlans(context, plans.map(({ month, result }) => ({ month, shifts: result.shifts, conflicts: result.conflicts })));
  const violations = {};
  for (const entry of auditPlanModel(buildPlanModel(rated))) violations[entry.rule] = (violations[entry.rule] || 0) + 1;
  const model = buildPlanModel(rated);
  let mixedWeeks = 0;
  for (const row of model.rows) {
    for (const week of model.weeks) {
      if (week.position < model.lead) continue;
      if (new Set([...row.slice(week.position, week.end)].map((code) => model.codeType[code]).filter(Boolean)).size > 1) mixedWeeks += 1;
    }
  }
  const compared = evaluation.employees.filter((person) => person.weekendDeviation !== null);
  const weekends = compared.map((person) => person.weekends);
  return {
    weekendsPerEmployee: Object.fromEntries(evaluation.employees.map((person) => [person.employee, person.weekends])),
    deviationPerEmployee: Object.fromEntries(evaluation.employees.map((person) => [person.employee, person.weekendDeviation])),
    minWeekends: Math.min(...weekends),
    maxWeekends: Math.max(...weekends),
    largestDeviation: evaluation.team.largestDeviation,
    averageDeviation: evaluation.team.averageDeviation,
    averageScore: evaluation.team.averageScore,
    consecutiveWeekends: evaluation.team.consecutiveWeekends,
    wishFulfilment: evaluation.team.wishFulfilment,
    ruleViolations: violations,
    ruleViolationsTotal: Object.values(violations).reduce((sum, value) => sum + value, 0),
    unsolvedRequirements: plans.reduce((sum, plan) => sum + plan.result.conflicts.filter((conflict) => isUnsolvedRequirement(conflict) && conflict.type !== 'plan_rule_violation').length, 0),
    mixedWeeks,
    shifts: plans.reduce((sum, plan) => sum + plan.result.shifts.length, 0),
    runtimeMs,
  };
}

const log = console.log;
const quiet = async (action) => { const saved = { log: console.log, warn: console.warn }; console.log = () => {}; console.warn = () => {}; try { return await action(); } finally { Object.assign(console, saved); } };

if (!oldRoot) { console.error('Bitte den Backend-Ordner der bisherigen Version angeben: --old <Pfad>'); process.exit(1); }
const [current, previous] = [await load(path.resolve(import.meta.dirname, '..')), await load(oldRoot)];
const { loadPlanContext } = await import('../services/planningContext.js');
const { finalizeGeneratedPlans } = await import('../services/planFinalizer.js');
const report = { months, employees: employeeCount, rules: HARD_RULES, runs: [] };
for (const seed of seeds) {
  const run = await quiet(async () => {
    let started = performance.now();
    const oldPlans = await runChain(previous, buildScenario(seed), seed, null);
    previous.align(oldPlans);
    const oldMs = Math.round(performance.now() - started);
    const scenario = buildScenario(seed);
    started = performance.now();
    current.pool.query = scenario.query;
    const planContext = await loadPlanContext({ query: scenario.query, months });
    const newPlans = await runChain(current, scenario, seed, planContext);
    await finalizeGeneratedPlans(newPlans, { context: planContext, seed });
    const newMs = Math.round(performance.now() - started);
    const runtimes = newPlans.map((plan) => plan.result.runtime);
    const context = newPlans[0].result.planReport.evaluationContext;
    return { seed, old: measure(oldPlans, context, runtimes, oldMs), new: measure(newPlans, context, runtimes, newMs) };
  });
  report.runs.push(run);
  const line = (name, key) => log(`  ${name.padEnd(42)} alt ${String(typeof run.old[key] === 'object' ? JSON.stringify(run.old[key]) : run.old[key]).padStart(8)}   neu ${typeof run.new[key] === 'object' ? JSON.stringify(run.new[key]) : run.new[key]}`);
  log(`Datensatz ${seed}: ${employeeCount} Personen, ${months.length} Monate`);
  for (const [name, key] of [['Wochenenddienste minimal', 'minWeekends'], ['Wochenenddienste maximal', 'maxWeekends'], ['Größte Abweichung vom fairen Anteil', 'largestDeviation'], ['Durchschnittliche Abweichung', 'averageDeviation'], ['Fairness-Score (Mittel)', 'averageScore'], ['Aufeinanderfolgende Wochenenden', 'consecutiveWeekends'], ['Wunscherfüllung in %', 'wishFulfilment'], ['Regelverstöße gesamt', 'ruleViolationsTotal'], ['Regelverstöße je Regel', 'ruleViolations'], ['Unlösbare Pflichtanforderungen', 'unsolvedRequirements'], ['Wochen mit zwei Schichtarten', 'mixedWeeks'], ['Geplante Schichten', 'shifts'], ['Laufzeit in ms', 'runtimeMs']]) line(name, key);
}
const out = argument('out', null);
if (out) writeFileSync(out, JSON.stringify(report, null, 2));
process.exit(0);
