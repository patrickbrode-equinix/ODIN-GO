import assert from 'node:assert/strict';
import test from 'node:test';
import { addDays, monthsOfQuarter } from '../lib/planningCalendar.js';
import { QUOTA_LIMITS, countQuotaWeeks, evaluateQuota, formatQuota, monthlyQuotaTarget, parseShiftQuotas, readShiftQuotas, splitQuarterAmount, summarizeWeeks } from '../lib/wishQuotas.js';

const typeOf = (code) => ({ E: 'early', L: 'late', N: 'night' })[code?.[0]] || null;
/** Weeks of one person: { monday: 'N N N - - - -' }, '-' = free. */
const weeksOf = (blocks) => summarizeWeeks(new Map(Object.entries(blocks).flatMap(([monday, codes]) => codes.split(' ')
  .map((code, offset) => [addDays(monday, offset), code]).filter(([, code]) => code !== '-'))), typeOf);
const NIGHTS = 'N N N N N N N';
const LATE = 'L1 L1 L1 L1 L1';
const NAMES = Array.from({ length: 12 }, (_, index) => `Test Person ${index}`);
const sum = (values) => values.reduce((total, value) => total + value, 0);

test('amounts outside the limits are refused and the allowed range is named', () => {
  for (const [type, periods] of Object.entries(QUOTA_LIMITS)) for (const [period, max] of Object.entries(periods)) {
    for (let amount = 0; amount <= max; amount++) assert.deepEqual(parseShiftQuotas({ [type]: { period, amount } }).value, { [type]: { period, amount } });
    for (const amount of [-1, max + 1, 1.5, 'zwei']) assert.match(parseShiftQuotas({ [type]: { period, amount } }).error, new RegExp(`sind 0 bis ${max} Wochen möglich`));
  }
  assert.deepEqual(QUOTA_LIMITS.night, { month: 2, quarter: 6 });
  assert.match(parseShiftQuotas({ early: { period: 'month', amount: 1 } }).error, /Unbekannte Schichtart/);
  assert.match(parseShiftQuotas({ night: { period: 'year', amount: 1 } }).error, /Monat oder Quartal/);
  assert.deepEqual(parseShiftQuotas({ night: null }).value, {}, 'null removes the wish');
  assert.deepEqual(readShiftQuotas({ night: { period: 'month', amount: 9 }, late: { period: 'quarter', amount: 4 } }), { late: { period: 'quarter', amount: 4 } }, 'only the broken part of stored data is ignored');
});

test('a quarterly amount is spread evenly over the months, never more than two night weeks in one of them', () => {
  for (const [type, { month: cap, quarter }] of Object.entries(QUOTA_LIMITS)) for (let amount = 0; amount <= quarter; amount++) for (const name of NAMES) {
    const split = splitQuarterAmount(type, amount, name);
    assert.equal(sum(split), amount);
    assert.ok(Math.max(...split) <= cap && Math.max(...split) - Math.min(...split) <= 1, `${type} ${amount}: ${split}`);
  }
  assert.equal(new Set(NAMES.map((name) => splitQuarterAmount('night', 1, name).join())).size, 3, 'the extra week lies in different months for different people');
});

test('what a month did not reach moves on inside the quarter, what came too early is taken off again', () => {
  const target = (amount, monthKey, planned, period = 'quarter') => monthlyQuotaTarget({ type: 'night', quota: { period, amount }, monthKey, employeeName: 'Anna', countInMonth: (month) => planned[month] || 0 });
  assert.deepEqual(['2027-01', '2027-02', '2027-03'].map((month) => target(3, month, { '2027-01': 1, '2027-02': 1 })), [1, 1, 1]);
  assert.equal(target(3, '2027-02', { '2027-01': 0 }), 2, 'the missing January week is made up');
  assert.equal(target(3, '2027-03', { '2027-01': 2, '2027-02': 1 }), 0, 'the quarter is already complete');
  assert.equal(target(6, '2027-03', { '2027-01': 0, '2027-02': 1 }), 2, 'five weeks are missing, two stay the maximum');
  assert.equal(target(2, '2027-04', { '2027-01': 0, '2027-02': 0, '2027-03': 0 }), target(2, '2027-04', {}), 'a new quarter starts at zero');
  assert.equal(target(1, '2027-02', { '2027-01': 0 }, 'month'), 1, 'a monthly wish never carries anything over');
});

test('a week across a month, quarter or year end is counted exactly once: in the month of its Thursday', () => {
  for (const [monday, month, quarter] of [
    ['2027-03-29', '2027-04', '2027-Q2'], ['2027-06-28', '2027-07', '2027-Q3'], ['2027-09-27', '2027-09', '2027-Q3'],
    ['2026-12-28', '2026-12', '2026-Q4'], ['2027-12-27', '2027-12', '2027-Q4'], ['2027-02-01', '2027-02', '2027-Q1'],
  ]) {
    const allMonths = ['2026-Q4', '2027-Q1', '2027-Q2', '2027-Q3', '2027-Q4'].flatMap(monthsOfQuarter);
    for (const [type, block] of [['night', NIGHTS], ['late', LATE]]) {
      const weeks = weeksOf({ [monday]: block });
      assert.deepEqual(allMonths.filter((key) => countQuotaWeeks(weeks, type, key) > 0), [month], `${monday} ${type}`);
      assert.equal(countQuotaWeeks(weeks, type, allMonths), 1);
      const hits = evaluateQuota({ type, quota: { period: 'quarter', amount: 1 }, weeks, months: allMonths }).filter((entry) => entry.actual > 0);
      assert.deepEqual(hits.map((entry) => [entry.key, entry.actual]), [[quarter, 1]]);
    }
  }
});

test('late week: at least half of the worked days, also when vacation or a holiday shortens the week', () => {
  const late = (block, options) => countQuotaWeeks(weeksOf({ '2027-03-08': block }), 'late', '2027-03', options);
  assert.equal(late(LATE), 1);
  assert.equal(late('L2 L2 - - -'), 1);
  assert.equal(late('L1 L1 E1 E1 -'), 1);
  assert.equal(late('L1 E1 E1 E1 E1'), 0);
  // Admin setting: does a late weekend use up the late amount?
  const weekendBlock = 'L1WE L1WE L1WE L1WE L1WE L1WE L1WE';
  assert.equal(late(weekendBlock), 1);
  assert.equal(late(weekendBlock, { weekendCounts: false }), 0);
  assert.equal(late(LATE, { weekendCounts: false }), 1, 'a normal late week still counts');
  assert.equal(countQuotaWeeks(weeksOf({ '2027-03-08': 'N N N N - - -' }), 'night', '2027-03'), 1, 'a shortened night block is one night week');
});

test('month and quarter are never rated together', () => {
  const weeks = weeksOf({ '2027-01-04': NIGHTS, '2027-01-18': NIGHTS, '2027-03-08': NIGHTS });
  const months = monthsOfQuarter('2027-Q1');
  const monthly = evaluateQuota({ type: 'night', quota: { period: 'month', amount: 1 }, weeks, months });
  assert.deepEqual(monthly.map((entry) => [entry.key, entry.difference]), [['2027-01', 1], ['2027-02', -1], ['2027-03', 0]]);
  const quarterly = evaluateQuota({ type: 'night', quota: { period: 'quarter', amount: 3 }, weeks, months });
  assert.deepEqual(quarterly.map((entry) => [entry.key, entry.actual, entry.fulfilment, entry.complete]), [['2027-Q1', 3, 1, true]]);
  assert.equal(evaluateQuota({ type: 'night', quota: { period: 'quarter', amount: 3 }, weeks, months: months.slice(0, 2) })[0].complete, false, 'half a quarter is only an interim state');
  assert.deepEqual([0, 1].map((amount) => evaluateQuota({ type: 'late', quota: { period: 'month', amount }, weeks, months: ['2027-01'] })[0].fulfilment), [1, 0], 'zero late weeks wished and planned = fulfilled');
  assert.equal(formatQuota('night', { period: 'quarter', amount: 3 }), 'Nachtschicht: 3 Wochen pro Quartal');
  assert.equal(formatQuota('late', { period: 'month', amount: 1 }), 'Spätschicht: 1 Woche pro Monat');
});
