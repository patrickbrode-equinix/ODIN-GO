import assert from 'node:assert/strict';
import test from 'node:test';
import { addDays, monthOf, weekdayOf } from '../lib/planningCalendar.js';
import { labelOf } from '../services/planningContext.js';
import { evaluationOf } from './helpers/planEvaluationOf.js';
import { buildTeam, monthRange, mostNightWeeksPerMonth, nameOf, runPlanning, vacation } from './helpers/planningScenario.js';

const quota = (period, amount) => ({ period, amount });
const week = (name, monday, codes) => codes.split(' ').map((code, offset) => ({ employee_name: name, date: addDays(monday, offset), shift_code: code }));
/** Stores cells as the live plan of their months. */
function savePlan(db, cells) {
  for (const { employee_name, date, shift_code } of cells) {
    const label = labelOf(monthOf(date));
    if (!db.shiftHistory.has(label)) db.shiftHistory.set(label, []);
    db.shiftHistory.get(label).push({ employee_name, day: Number(date.slice(8)), shift_code });
  }
}
const NIGHTS = 'N N N N N N N';

test('night and late weeks per month and per quarter: planned as wished, or below the wish with a reason', async () => {
  const NIGHT_QUARTER = [0, 1, 2, 3, 4, 5, 6]; // people 0-6
  const NIGHT_MONTH = [0, 1, 2]; // people 7-9
  const LATE_QUARTER = [0, 3, 6, 9]; // people 12-15
  const LATE_MONTH = [0, 1, 2, 3]; // people 16-19
  const team = buildTeam(40, (db) => {
    const wish = (first, amounts, type, period) => amounts.forEach((amount, index) => { db.preferences[first + index].shift_quotas = { [type]: quota(period, amount) }; });
    wish(0, NIGHT_QUARTER, 'night', 'quarter');
    wish(7, NIGHT_MONTH, 'night', 'month');
    wish(12, LATE_QUARTER, 'late', 'quarter');
    wish(16, LATE_MONTH, 'late', 'month');
  });
  const months = monthRange('2027-01', 3);
  const run = await runPlanning(team, months, { seed: 3, effort: 0.3 });
  const people = new Map(evaluationOf(run).employees.map((person) => [person.employee, person]));
  const quotasOf = (index) => people.get(nameOf(index)).wishes.quotas;

  assert.ok(mostNightWeeksPerMonth(run, months) <= 2, 'never more than two night weeks in a month, for nobody');
  NIGHT_QUARTER.forEach((amount, index) => {
    assert.equal(quotasOf(index).length, 1, 'one result for the quarter, none per month');
    const [{ actual }] = quotasOf(index);
    assert.ok(actual <= amount, `${amount} wished, ${actual} planned`);
    if (amount <= 3) assert.equal(actual, amount);
    else assert.ok(actual >= 3, `${amount} wished, only ${actual} planned`);
  });
  NIGHT_MONTH.forEach((amount, index) => {
    const planned = quotasOf(7 + index).map((entry) => entry.actual);
    assert.equal(planned.length, 3);
    assert.ok(planned.every((actual) => actual <= amount && actual >= Math.min(amount, 1)), `${amount} per month: ${planned}`);
  });
  LATE_QUARTER.forEach((amount, index) => assert.deepEqual(quotasOf(12 + index).map((entry) => entry.actual), [amount]));
  LATE_MONTH.forEach((amount, index) => assert.deepEqual(quotasOf(16 + index).map((entry) => entry.actual), [amount, amount, amount]));

  // Five or six night weeks collide with the minimum distance of the weekends: the draft says so in plain words.
  const missed = [...people.values()].flatMap((person) => person.wishes.quotas.filter((entry) => entry.difference !== 0).map((entry) => ({ employee: person.employee, ...entry })));
  assert.ok(missed.some((entry) => entry.employee === nameOf(6)));
  const openGoals = run.plans.map(({ result }) => result.planReport.summary.openGoals);
  for (const entry of missed) {
    assert.ok(entry.reason?.length > 15, `${entry.employee} ${entry.key}: no reason`);
    const own = entry.period === 'quarter' ? openGoals : [openGoals[months.indexOf(entry.key)]];
    for (const goals of own) assert.ok(goals.some((goal) => goal.startsWith(`${entry.employee}: ${entry.label}, geplant ${entry.actual} – `)), `${entry.employee} ${entry.key}: not in the summary`);
  }
});

test('quarter change: night weeks of the saved plan count for their own quarter only', async () => {
  const [done, behind] = [nameOf(0), nameOf(1)];
  const team = buildTeam(40, (db) => {
    for (const index of [0, 1]) db.preferences[index].shift_quotas = { night: quota('quarter', 3) };
    savePlan(db, [...week(done, '2027-01-04', NIGHTS), ...week(done, '2027-01-25', NIGHTS), ...week(done, '2027-02-15', NIGHTS), ...week(behind, '2027-01-04', 'E1 E1 E1 E1 E1')]);
  });
  const run = await runPlanning(team, ['2027-03', '2027-04'], { effort: 0.3 });
  assert.equal(run.nightWeeks(done, ['2027-03']), 0, 'three of three are done before March');
  assert.ok(run.nightWeeks(behind, ['2027-03']) >= 1, 'nothing done yet: March makes up for it');
  assert.ok(run.nightWeeks(behind, ['2027-03']) <= 2);
  assert.ok(run.nightWeeks(done, ['2027-04']) <= 1, 'the second quarter starts with its own share');
  const [first] = evaluationOf(run).employees.find((person) => person.employee === done).wishes.quotas;
  assert.deepEqual([first.key, first.actual], ['2027-Q1', 3], 'weeks of the saved plan are part of the result');
});

test('year change: a night block across New Year is finished and belongs to December', async () => {
  const [none, one] = [nameOf(0), nameOf(1)];
  const team = buildTeam(40, (db) => {
    [0, 1].forEach((amount) => { db.preferences[amount].shift_quotas = { night: quota('month', amount) }; });
    savePlan(db, [none, one].flatMap((name) => week(name, '2026-12-28', 'N N N N')));
  });
  const run = await runPlanning(team, ['2027-01'], { effort: 0.3 });
  for (const name of [none, one]) assert.deepEqual([1, 2, 3, 4, 5].map((day) => run.codeOn(name, `2027-01-0${day}`)), ['N', 'N', 'N', null, null], `${name}: block finished, then two free days`);
  const people = evaluationOf(run).employees;
  const january = (name) => people.find((person) => person.employee === name).wishes.quotas[0];
  assert.deepEqual([january(none).actual, january(none).fulfilment], [0, 100], 'no night week of January');
  assert.ok(january(one).actual <= 1);
  assert.equal(january(one).actual, run.nightWeeks(one, ['2027-01']));
});

test('several week exceptions, also across month and quarter end, stand above general wishes and below absences and the two-week limit', async () => {
  const [night, late, free, away, much] = [0, 1, 2, 3, 4].map(nameOf);
  const team = buildTeam(40, (db) => {
    const set = (index, entry) => Object.assign(db.preferences[index], entry);
    set(0, { unwanted_shifts: ['N'], week_preferences: { '2027-06-28': { preferred_shifts: ['L1', 'L2'] }, '2027-07-05': { preferred_shifts: ['N'] } } });
    set(1, { preferred_shifts: ['E1', 'E2'], week_preferences: { '2027-06-07': { preferred_shifts: ['L1', 'L2'] }, '2027-06-28': { unwanted_shifts: ['E1', 'E2'] }, '2027-07-19': { preferred_shifts: ['L1', 'L2'] } } });
    set(2, { week_preferences: { '2027-06-14': { weekend: 'avoid', blocked_days: [3] }, '2027-06-28': { blocked_days: [3, 4, 5] } } });
    set(3, { week_preferences: { '2027-07-05': { preferred_shifts: ['N'] } } });
    set(4, { week_preferences: Object.fromEntries(['2027-07-05', '2027-07-12', '2027-07-19'].map((monday) => [monday, { preferred_shifts: ['N'] }])) });
    db.absences.push(vacation(away, '2027-07-07', '2027-07-09'));
  });
  const run = await runPlanning(team, ['2027-06', '2027-07'], { effort: 0.3 });
  const types = (name, monday) => new Set(run.codesInWeek(name, monday).filter(Boolean).map(run.typeOf));

  const nightDays = [...run.rows.get(night)].filter(([, code]) => code === 'N').map(([date]) => date);
  assert.deepEqual(nightDays, Array.from({ length: 7 }, (_, offset) => addDays('2027-07-05', offset)), 'nights in exactly this week, although generally excluded');
  assert.deepEqual([...types(night, '2027-06-28')], ['late'], 'the same wish in June and July of one week');
  for (const monday of ['2027-06-07', '2027-07-19']) assert.deepEqual([...types(late, monday)], ['late'], monday);
  assert.ok(!types(late, '2027-06-28').has('early'), 'the exclusion holds on both sides of the quarter end');
  assert.ok([...run.rows.get(late)].some(([, code]) => run.typeOf(code) === 'early'), 'the other weeks follow the general wish');
  assert.deepEqual(run.codesInWeek(free, '2027-06-14').filter((code, offset) => [2, 5, 6].includes(offset) && code), []);
  assert.deepEqual(run.codesInWeek(free, '2027-06-28').filter((code, offset) => [2, 3, 4].includes(offset) && code), [], 'free days before and after the month end');

  for (const day of [7, 8, 9]) assert.equal(run.codeOn(away, `2027-07-0${day}`), null, 'vacation wins');
  assert.ok(run.nightWeeks(much, ['2027-07']) <= 2, 'the third night week of a month is never planned');
  const people = evaluationOf(run).employees;
  const exceptions = (name) => people.find((person) => person.employee === name).wishes.exceptions;
  assert.deepEqual(exceptions(night).map((entry) => [entry.monday, entry.fulfilment]), [['2027-06-28', 100], ['2027-07-05', 100]], 'the week across the quarter end is one entry');
  assert.match(exceptions(away)[0].reason, /Urlaub oder Abwesenheit/);
  const missed = exceptions(much).filter((entry) => entry.fulfilment < 100);
  assert.ok(missed.length >= 1 && missed.every((entry) => entry.reason?.length > 15), 'every missed week is explained');
  assert.ok(run.plans[1].result.planReport.summary.openGoals.some((goal) => goal.startsWith(`${away}: Wochenausnahme KW 27`)));
});

test('late shift on weekends: people who prefer it get it, without additional weekend duty', async () => {
  const wishers = [0, 1, 2, 3, 4, 5].map(nameOf);
  const months = monthRange('2027-01', 3);
  const plan = (preferred) => runPlanning(buildTeam(40, (db) => {
    for (let index = 0; index < wishers.length; index++) db.preferences[index].weekend_late_preferred = preferred;
    db.preferences[0].shift_quotas = { late: quota('quarter', 4) };
  }), months, { effort: 0.3 });
  const [without, run] = [await plan(false), await plan(true)];
  const weekendDays = (result, type) => wishers.reduce((sum, name) => sum + [...result.rows.get(name)].filter(([date, code]) => [0, 6].includes(weekdayOf(date)) && result.typeOf(code) === type).length, 0);
  const share = (result) => weekendDays(result, 'late') / Math.max(weekendDays(result, 'late') + weekendDays(result, 'early'), 1);
  assert.ok(share(run) >= 0.8 && share(run) > share(without), `late share ${share(without)} -> ${share(run)}`);
  const evaluation = evaluationOf(run);
  const { employees, team } = evaluation;
  const averageOf = (people) => people.reduce((sum, person) => sum + person.weekends, 0) / people.length;
  const [own, others] = [employees.filter((person) => wishers.includes(person.employee)), employees.filter((person) => person.comparable && !wishers.includes(person.employee))];
  assert.ok(averageOf(own) <= averageOf(others) + 0.5, `${averageOf(own)} weekends, others ${averageOf(others)}`);
  assert.ok(team.comparable === 40);

  // Admin setting: the same plan, but late weekends do not use up the late amount.
  const lateWeeks = (result) => result.employees[0].lateWeeks;
  const notCounted = evaluationOf(run, (settings) => ({ ...settings, wishes: { ...settings.wishes, weekend_late_counts_to_quota: false } }));
  const lateWeekends = new Set([...run.rows.get(nameOf(0))].filter(([date, code]) => [0, 6].includes(weekdayOf(date)) && run.typeOf(code) === 'late').map(([date]) => addDays(date, weekdayOf(date) === 6 ? -5 : -6)));
  assert.equal(lateWeeks(evaluation) - lateWeeks(notCounted), lateWeekends.size);
});
