import assert from 'node:assert/strict';
import test from 'node:test';
import { addDays, monthOf } from '../lib/planningCalendar.js';
import { collectWeekends, consecutiveWeekends, distributeExpected, historyMonthsFor, weekendLoad, weekendMonths } from '../lib/weekendFairness.js';
import { labelOf } from '../services/planningContext.js';
import { evaluationOf } from './helpers/planEvaluationOf.js';
import { buildTeam, monthRange, nameOf, runPlanning, setOptimization } from './helpers/planningScenario.js';

test('history windows end before the planned period, so no month counts twice', () => {
  assert.deepEqual(historyMonthsFor('current_month', '2027-03'), []);
  assert.deepEqual(historyMonthsFor('current_quarter', '2027-03'), ['2027-01', '2027-02']);
  assert.deepEqual(historyMonthsFor('current_quarter', '2027-04'), []);
  assert.deepEqual(historyMonthsFor('rolling_3', '2027-02'), ['2026-11', '2026-12', '2027-01']);
  assert.deepEqual(historyMonthsFor('calendar_year', '2027-01'), []);
  assert.equal(historyMonthsFor('rolling_12', '2027-02').length, 12);
});

test('Saturday and Sunday together are one weekend, also across a month end', () => {
  const weekends = collectWeekends(new Map([['2027-07-31', 'E1'], ['2027-08-01', 'E1'], ['2027-08-07', 'E1'], ['2027-08-21', 'N'], ['2027-08-23', 'E1']]), Boolean);
  assert.deepEqual(weekends.map((entry) => entry.monday), ['2027-07-26', '2027-08-02', '2027-08-16']);
  assert.deepEqual(consecutiveWeekends(weekends), { consecutive: 1, longest: 2 });
  const settings = { count_mode: 'weekend', boundary_mode: 'saturday', saturday_weight: 1, sunday_weight: 1 };
  assert.deepEqual([weekendLoad(weekends[0], settings), weekendLoad(weekends[0], { ...settings, count_mode: 'days' })], [1, 2]);
  assert.deepEqual(weekendMonths(weekends[0], settings), ['2027-07']);
  assert.deepEqual(weekendMonths(weekends[0], { ...settings, boundary_mode: 'days' }), ['2027-07', '2027-08']);
});

test('the fair share follows the available weekends; people without weekend duty are left out', () => {
  const result = distributeExpected([
    { employee: 'A', load: 4, available: 8, comparable: true }, { employee: 'B', load: 2, available: 4, comparable: true }, { employee: 'C', load: 0, available: 8, comparable: false },
  ]);
  assert.deepEqual([result.get('A').deviation, result.get('B').deviation, result.get('C').deviation], [0, 0, null], 'half the time on vacation, half the weekends');
});

test('three months: the history is balanced, weekends in a row only with a report', async () => {
  const busy = Array.from({ length: 20 }, (_, index) => nameOf(index));
  const plan = (history_window) => runPlanning(buildTeam(40, (db) => {
    setOptimization(db, { weekend: { history_window } });
    // October to December: the first twenty people had every third weekend, the others none.
    for (let monday = '2026-10-05'; monday <= '2026-12-07'; monday = addDays(monday, 21)) for (const name of busy) for (const offset of [5, 6]) {
      const date = addDays(monday, offset);
      const label = labelOf(monthOf(date));
      if (!db.shiftHistory.has(label)) db.shiftHistory.set(label, []);
      db.shiftHistory.get(label).push({ employee_name: name, day: Number(date.slice(8)), shift_code: 'E1WE' });
    }
  }), monthRange('2027-01', 3), { effort: 0.3 });
  const lead = (evaluation) => evaluation.employees.reduce((sum, person) => sum + (busy.includes(person.employee) ? -person.weekends : person.weekends), 0) / 20;
  const run = await plan('rolling_6');
  const evaluation = evaluationOf(run);
  const without = evaluationOf(await plan('current_month'));
  assert.ok(lead(evaluation) >= 0.5 && lead(evaluation) > lead(without), `weekends more for the others: ${lead(without)} without history, ${lead(evaluation)} with history`);
  assert.ok(evaluation.team.averageDeviation <= 1.5, `average deviation ${evaluation.team.averageDeviation}`);
  for (const person of evaluation.employees) if (person.consecutiveWeekends > 0) {
    assert.ok(run.conflicts.some((conflict) => conflict.employee === person.employee && conflict.rule === 'weekend_gap'), `${person.employee}: weekends in a row without a report`);
  }
});
