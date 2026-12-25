import assert from 'node:assert/strict';
import test from 'node:test';
import { describeOpenHoliday, openHolidaysOf, worksThroughHoliday } from '../lib/holidayPlanning.js';
import { addDays, mondayOf } from '../lib/planningCalendar.js';
import { buildTeam, runPlanning } from './helpers/planningScenario.js';

const HOLIDAY = '2027-05-06'; // Thursday
const works = (codes, options = {}) => worksThroughHoliday({
  dateKey: HOLIDAY, codeOn: (day) => { const code = codes.split(' ')[(Date.parse(day) - Date.parse(mondayOf(HOLIDAY))) / 86_400_000]; return code === '-' ? '' : code; },
  seriesDaysOf: (code) => (/WE$|^N$/.test(code) ? 7 : /SA$/.test(code) ? 6 : 5), ...options,
});

test('only blocks of seven days, or six with Saturday, work through a holiday', () => {
  assert.ok(works('N N N N N N N') && works('E1SA E1SA E1SA E1SA E1SA E1SA -'));
  assert.ok(!works('E1 E1 E1 E1 E1 - -') && !works('- - E1 E1 E1 E1 E1'));
  assert.ok(!works('E1SA E1SA E1SA E1SA E1SA E1SA -', { minDays: 7 }));
  // The rest of the week is not planned yet: the length of the block decides, one relabelled day is not enough.
  const isKnown = (day) => day <= HOLIDAY;
  assert.ok(works('L1WE L1WE L1WE L1WE - - -', { isKnown }));
  assert.ok(!works('E1 E1 E1 E1WE - - -', { isKnown }));
});

test('admin settings and the note about open places', () => {
  const map = { '2027-05-06': 'Christi Himmelfahrt', '2027-12-24': 'Heiligabend' };
  assert.deepEqual(openHolidaysOf(map, { mode: 'all' }), {});
  assert.deepEqual(Object.keys(openHolidaysOf(map, { mode: 'long_blocks', company_days: false })), ['2027-05-06']);
  const input = { dateKey: HOLIDAY, name: 'Christi Himmelfahrt', required: { early: 4, late: 1, night: 4 } };
  assert.equal(describeOpenHoliday({ ...input, counts: { early: 4, late: 1, night: 4 } }), null);
  const note = describeOpenHoliday({ ...input, counts: { early: 2, late: 1, night: 4 } });
  assert.deepEqual([note.severity, note.type, note.message], ['info', 'holiday_open', 'Christi Himmelfahrt (06.05.): noch von den Vorgesetzten zu planen – Früh 2.']);
});

test('real plan for May: nobody with a short week works on a holiday, open places are a note and no error', async () => {
  const team = buildTeam(40);
  const run = await runPlanning(team, ['2027-04', '2027-05'], { effort: 0.3 });
  const may = run.plans[1].result;
  for (const date of ['2027-05-01', '2027-05-06', '2027-05-17', '2027-05-27']) {
    const people = team.names.filter((name) => run.codeOn(name, date));
    assert.ok(people.length >= 4, `${date}: the long blocks work`);
    for (const name of people) {
      const week = Array.from({ length: 7 }, (_, offset) => run.codeOn(name, addDays(mondayOf(date), offset)));
      assert.ok(week[5] && week.filter(Boolean).length >= 6, `${name} ${date}: ${week.map((code) => code || '-').join(' ')}`);
    }
    assert.ok(!may.conflicts.some((conflict) => conflict.date === date && conflict.type === 'understaffed'), date);
    const entry = may.planReport.openHolidays.find((holiday) => holiday.date === date);
    assert.equal(entry.open.length > 0, may.conflicts.some((conflict) => conflict.type === 'holiday_open' && conflict.date === date), date);
  }
});
