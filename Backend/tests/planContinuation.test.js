import assert from 'node:assert/strict';
import test from 'node:test';
import { currentShiftCode, isLegacyShiftCode } from '../lib/legacyShiftCodes.js';
import { addDays, dateKeyOf, mondayOf, weekdayOf } from '../lib/planningCalendar.js';
import { buildHistoryRows, labelOf } from '../services/planningContext.js';
import { createRandom } from './helpers/fakePlanningDb.js';
import { buildTeam, nameOf, runPlanning } from './helpers/planningScenario.js';

/** Plans `past`, stores it as live plan (optionally changed by hand) and continues with `months`. */
async function continuePlan(past, months, { seed = 1, byHand = false } = {}) {
  const team = buildTeam(40);
  const base = await runPlanning(team, past, { seed, effort: 0.3 });
  const random = createRandom(seed + 9);
  const history = new Map(team.names.map((name) => [name, new Map()]));
  for (const { month, result } of base.plans) {
    const cells = result.shifts.filter(() => !byHand || !random.chance(0.04)).map((shift) => ({ ...shift, shift_code: byHand && random.chance(0.03) ? random.pick(['e1 ', 'L1', 'E2']) : shift.shift_code }));
    team.db.shiftHistory.set(labelOf(month), cells);
    for (const cell of cells) history.get(cell.employee_name)?.set(dateKeyOf(month, Number(cell.day)), currentShiftCode(cell.shift_code));
  }
  const run = await runPlanning(team, months, { seed, effort: 0.3 });
  const all = new Map(team.names.map((name) => [name, new Map([...history.get(name), ...run.rows.get(name)])]));
  return { team, base, run, codeOf: (name, date) => all.get(name).get(date) || null };
}

/** Problems of the first two weeks after the change of the month. */
function findBreaks({ team, run, codeOf }, start) {
  const problems = [];
  const monday = mondayOf(start);
  for (const name of team.names) {
    const type = (date) => run.typeOf(codeOf(name, date));
    for (let offset = 0; offset < 14; offset++) {
      const date = addDays(start, offset);
      if (!type(date)) continue;
      const before = type(addDays(date, -1));
      if ((before === 'night' && type(date) !== 'night') || (before === 'late' && type(date) === 'early')) problems.push(`rest ${name} ${date}`);
      let length = 1;
      while (type(addDays(date, -length))) length += 1;
      if (length > 7 || (length === 7 && weekdayOf(date) !== 0)) problems.push(`run ${name} ${date}`);
      if (before) continue;
      let free = 1;
      while (free < 9 && !type(addDays(date, -free - 1))) free += 1;
      const last = addDays(date, -free - 1);
      if (type(last) && free < 2 && (type(last) === 'night' || [0, 6].includes(weekdayOf(last)))) problems.push(`recovery ${name} ${last} -> ${date}`);
    }
    if (monday === start) continue;
    const last = codeOf(name, addDays(start, -1)) || '';
    const until = /SA$/.test(last) ? 6 : /WE$|^N$/.test(last) ? 7 : 0;
    for (let offset = 0; offset < until; offset++) if (addDays(monday, offset) >= start && !type(addDays(monday, offset))) problems.push(`block stopped ${name} ${addDays(monday, offset)}`);
  }
  return problems;
}

test('a saved plan until February, changed by hand, continues cleanly in March', async () => {
  const chain = await continuePlan(['2027-01', '2027-02'], ['2027-03'], { byHand: true });
  assert.deepEqual(findBreaks(chain, '2027-03-01'), []);
  const carry = chain.run.plans[0].result.planReport.previousMonthCarry;
  assert.deepEqual([carry.month, carry.employees, carry.unknownNames, carry.unknownCodes], ['2027-02', 40, [], []]);
});

test('September to October: weekend codes at the month end mean a real block, 3 October stays within its limits', async () => {
  const chain = await continuePlan(['2027-08', '2027-09'], ['2027-10'], { seed: 8 });
  for (const name of chain.team.names) if (/(WE|SA)$/.test(chain.codeOf(name, '2027-09-30') || '')) {
    for (const date of ['2027-09-27', '2027-09-28', '2027-09-29']) assert.ok(chain.codeOf(name, date), `${name}: weekend code on 30.09. without a block since Monday`);
  }
  assert.deepEqual(findBreaks(chain, '2027-10-01'), []);
  for (const date of ['2027-10-02', '2027-10-03']) for (const [type, max] of [['early', 6], ['late', 3], ['night', 5]]) {
    const count = chain.team.names.filter((name) => chain.run.typeOf(chain.codeOf(name, date)) === type).length;
    assert.ok(count <= max, `${date} ${type}: ${count}`);
  }
});

test('NK of old plans is read as a night shift and never planned again', async () => {
  assert.deepEqual([currentShiftCode(' nk '), currentShiftCode('e1'), isLegacyShiftCode('NK'), isLegacyShiftCode('N')], ['N', 'E1', true, false]);
  const rows = buildHistoryRows(new Map([['2027-02', [{ employee_name: 'A', day: 3, shift_code: 'NK' }, { employee_name: 'Fremd', day: 3, shift_code: 'N' }]]]), (name) => (name === 'A' ? 'Anna' : null));
  assert.deepEqual([...rows].map(([name, row]) => [name, [...row]]), [['Anna', [['2027-02-03', 'N']]]]);
  const name = nameOf(0);
  const team = buildTeam(40, (db) => db.shiftHistory.set(labelOf('2027-02'), [22, 23, 24, 25, 26, 27, 28].map((day) => ({ employee_name: name, day, shift_code: 'NK' }))));
  const run = await runPlanning(team, ['2027-03'], { effort: 0.3 });
  assert.deepEqual([run.codeOn(name, '2027-03-01'), run.codeOn(name, '2027-03-02')], [null, null], 'two free days as after every night block');
  assert.ok([...run.rows.values()].every((row) => ![...row.values()].includes('NK')));
  assert.deepEqual(run.plans[0].result.planReport.previousMonthCarry.unknownCodes, []);
});
