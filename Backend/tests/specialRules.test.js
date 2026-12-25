import assert from 'node:assert/strict';
import test from 'node:test';
import { buildHessenHolidayMap } from '../lib/hessenHolidays.js';
import { addDays, dateKeyOf, daysInMonthOf, monthOf, weekdayOf } from '../lib/planningCalendar.js';
import { BUILTIN_SPECIAL_RULES, matchesRuleName, parseRuleConfig, planMonthlyBlockRule, resolveSpecialRules } from '../lib/specialRules.js';
import { buildTeam, monthRange, runPlanning, vacation } from './helpers/planningScenario.js';

const [BUILTIN] = BUILTIN_SPECIAL_RULES;
const ARMIN = 'Hadzic, Armin'; // spelling of the plan, the rule says "Armin Hadic"
const HOLIDAYS = buildHessenHolidayMap(2027);

test('the rule finds the person in every known spelling, and nobody else', () => {
  for (const name of ['Armin Hadic', 'Hadic, Armin', 'Armin Hadzic', 'HADŽIĆ Armin', 'Hadžić, Armin']) assert.ok(matchesRuleName(BUILTIN.employee_name, name), name);
  for (const name of ['Armin Muster', 'Hadic, Emir', 'Armina Hadic', '']) assert.ok(!matchesRuleName(BUILTIN.employee_name, name), name);
});

test('the built-in rule applies without a table row, by account before name, and can not be switched off', () => {
  assert.equal(resolveSpecialRules([], ['Anna A', ARMIN]).get(ARMIN)?.matchedBy, 'name');
  assert.equal(resolveSpecialRules([], ['Anna A']).size, 0);
  assert.equal(resolveSpecialRules([], ['Armin Hadic', ARMIN]).size, 0, 'two people with the name: never guessed');
  // The account decides, also after the person was renamed.
  const linked = { ...BUILTIN, user_id: 7, is_active: false };
  const rules = resolveSpecialRules([linked], ['Anna A', 'Armin Neuername'], new Map([[7, 'Armin Neuername']]));
  assert.deepEqual([...rules].map(([name, rule]) => [name, rule.matchedBy, rule.config.block_shift, rule.config.base_shift]), [['Armin Neuername', 'user_id', 'L2', 'E1']]);
  const own = { rule_key: null, user_id: null, employee_name: 'Anna A', rule_type: 'monthly_block', config: { block_shift: 'L1', base_shift: 'E2', blocks_per_month: 2 }, is_system: false };
  assert.ok(resolveSpecialRules([own], ['Anna A']).has('Anna A'));
  assert.ok(!resolveSpecialRules([{ ...own, is_active: false }], ['Anna A']).has('Anna A'), 'other rules can be switched off');
});

test('rule settings are checked', () => {
  assert.deepEqual(parseRuleConfig({ block_shift: 'l2', base_shift: 'e1', allow_weekend: true }).value, { block_shift: 'L2', base_shift: 'E1', blocks_per_month: 1, allow_weekend: false });
  for (const wrong of [{ block_shift: 'N', base_shift: 'E1' }, { block_shift: 'L2', base_shift: 'L2' }, { block_shift: 'L2', base_shift: 'E1', blocks_per_month: 4 }]) assert.ok(parseRuleConfig(wrong).error);
});

test('the block week keeps about four weeks to the last one and never touches holidays, absences or another month', () => {
  const plan = (monthKey, options = {}) => planMonthlyBlockRule({ rule: BUILTIN, monthKey, isAvailable: () => true, holidayName: (day) => HOLIDAYS[day] || null, ...options });
  assert.deepEqual(plan('2027-06').blockWeeks, ['2027-06-14'], 'no history: second full week');
  assert.deepEqual(plan('2027-06', { lastBlockMonday: '2027-05-24' }).blockWeeks, ['2027-06-21']);
  assert.deepEqual(plan('2027-06', { fixedBlockMondays: ['2027-06-07'] }).blockWeeks, ['2027-06-07'], 'a block week that already stands in the plan stays');
  for (const monthKey of monthRange('2027-01', 12)) {
    const { days, blockWeeks, fulfilled } = plan(monthKey);
    assert.ok(fulfilled && blockWeeks.length === 1, monthKey);
    const block = [...days].filter(([, code]) => code === 'L2').map(([day]) => day);
    assert.deepEqual(block, [0, 1, 2, 3, 4].map((offset) => addDays(blockWeeks[0], offset)), `${monthKey}: Monday to Friday inside the month`);
    for (const [day, code] of days) if ([0, 6].includes(weekdayOf(day)) || HOLIDAYS[day]) assert.equal(code, null, day);
  }
  const ill = plan('2027-06', { isAvailable: (day) => day < '2027-06-02' });
  assert.deepEqual([ill.fulfilled, ill.blockWeeks, ill.reasons.length], [false, [], 3]);
  assert.match(ill.reasons[0], /^KW 23 – 07\.06\.2027 bis 13\.06\.2027: am 07\.06\. nicht verfügbar/);
});

test('real plans March to June: one full L2 week per month, else E1, no weekend; vacation, sickness and holidays come first', async () => {
  const absences = [vacation(ARMIN, '2027-04-05', '2027-04-16'), vacation(ARMIN, '2027-05-12', '2027-05-12', 'sick'), vacation(ARMIN, '2027-06-14', '2027-06-14', 'training')];
  const team = buildTeam(24, (db, names) => {
    names[5] = ARMIN;
    db.employees[5] = ARMIN;
    // Wishes, quantity wishes and week exceptions of this person must not change anything.
    Object.assign(db.preferences[5], {
      first_name: 'Armin', last_name: 'Hadzic', provisioned_employee_name: ARMIN, preferred_shifts: ['N'], unwanted_shifts: ['L2'],
      shift_quotas: { night: { period: 'month', amount: 2 } }, week_preferences: { '2027-06-07': { weekend: 'prefer', preferred_shifts: ['L1'] } }, weekend_late_preferred: true,
    });
    db.absences.push(...absences);
  });
  const months = monthRange('2027-03', 4);
  const run = await runPlanning(team, months, { effort: 0.3 });
  const isAbsent = (day) => absences.some((absence) => absence.start_date <= day && absence.end_date >= day);

  const blockWeeks = {};
  for (const { month, result } of run.plans) {
    [blockWeeks[month]] = [result.planReport.specialRules.find((entry) => entry.employee === ARMIN).blockWeeks];
    const block = new Set(blockWeeks[month].flatMap((monday) => [0, 1, 2, 3, 4].map((offset) => addDays(monday, offset))));
    for (let day = 1; day <= daysInMonthOf(month); day++) {
      const date = dateKeyOf(month, day);
      const free = [0, 6].includes(weekdayOf(date)) || HOLIDAYS[date] || isAbsent(date);
      assert.equal(run.codeOn(ARMIN, date), free ? null : block.has(date) ? 'L2' : 'E1', date);
    }
  }
  assert.deepEqual(blockWeeks, { '2027-03': ['2027-03-08'], '2027-04': ['2027-04-19'], '2027-05': [], '2027-06': ['2027-06-07'] });

  // May 2027: three of the four weeks contain a holiday, the last one a day of sickness. No full week is left, and the plan says why.
  const conflicts = run.conflicts.filter((conflict) => conflict.type.startsWith('special_rule'));
  assert.deepEqual(conflicts.map((conflict) => [conflict.type, monthOf(conflict.date), conflict.severity]), [['special_rule_unfulfillable', '2027-05', 'critical']]);
  for (const reason of ['Christi Himmelfahrt', 'KW 19 – 10.05.2027 bis 16.05.2027: am 12.05. nicht verfügbar', 'Pfingstmontag', 'Fronleichnam']) assert.ok(conflicts[0].message.includes(reason), reason);
  assert.deepEqual(run.plans.map(({ result }) => result.planReport.summary.unsolved.some((message) => message.startsWith(ARMIN))), [false, false, true, false], 'shown as unsolved in May only');
});
