import assert from 'node:assert/strict';
import test from 'node:test';
import { addDays, formatWeekLabel, isoWeekOf } from '../lib/planningCalendar.js';
import { mergePreferencesForDate, parseWeekPreferences, readWeekPreferences } from '../lib/weekPreferences.js';

const week = (entry) => ({ preferred_shifts: [], unwanted_shifts: [], blocked_days: [], weekend: null, ...entry });
const base = {
  preferred_shifts: ['E1'], unwanted_shifts: ['N'],
  monthly_preferences: { '2027-04': { preferred_shifts: ['L1'], unwanted_shifts: [] } },
  // KW 13: 29.03. - 04.04.2027, KW 16: 19.04. - 25.04.2027
  week_preferences: { '2027-03-29': week({ preferred_shifts: ['N'] }), '2027-04-19': week({ weekend: 'avoid', blocked_days: [5] }) },
};
const wishOn = (date, options) => { const { preferred_shifts: wanted, unwanted_shifts: avoided } = mergePreferencesForDate(base, date, options); return { wanted, avoided }; };

test('a week is stored under its Monday, several weeks at once, empty weeks are dropped', () => {
  const { value } = parseWeekPreferences({
    '2027-03-01': { preferred_shifts: ['n', 'E1WE'], unwanted_shifts: ['E1'], blocked_days: [6, 0, 6, 9], weekend: 'avoid' },
    '2027-03-29': { preferred_shifts: ['L2'] },
    '2027-04-05': { preferred_shifts: [], unwanted_shifts: [], blocked_days: [], weekend: null },
  });
  assert.deepEqual(value, {
    '2027-03-01': week({ preferred_shifts: ['N'], unwanted_shifts: ['E1'], blocked_days: [0, 6], weekend: 'avoid' }),
    '2027-03-29': week({ preferred_shifts: ['L2'] }),
  }, 'the exclusion of E1 wins over the wish for it');
  assert.match(parseWeekPreferences({ '2027-03-03': { preferred_shifts: ['N'] } }).error, /mit ihrem Montag/);
  assert.match(parseWeekPreferences({ '2027-02-30': { preferred_shifts: ['N'] } }).error, /mit ihrem Montag/);
  assert.match(parseWeekPreferences({ '2027-03-01': { weekend: 'vielleicht' } }).error, /KW 9 – 01\.03\.2027 bis 07\.03\.2027: ungültige Wochenendangabe/);
  assert.deepEqual(Object.keys(readWeekPreferences({ '2027-03-03': { preferred_shifts: ['N'] }, '2027-03-01': { preferred_shifts: ['N'] } })), ['2027-03-01'], 'stored rubbish is ignored');
});

test('week before month before general wish', () => {
  assert.deepEqual(wishOn('2027-03-24'), { wanted: ['E1'], avoided: ['N'] }, 'general wish');
  assert.deepEqual(wishOn('2027-04-12'), { wanted: ['L1'], avoided: [] }, 'month exception');
  assert.deepEqual(wishOn('2027-03-30'), { wanted: ['N'], avoided: [] }, 'the week replaces the general wish, also the exclusion of the night shift');
  assert.deepEqual(wishOn('2027-04-01'), { wanted: ['N'], avoided: [] }, 'and the month exception');
  // A week that only says something about days and the weekend leaves the shifts of the month alone.
  assert.deepEqual(wishOn('2027-04-20'), { wanted: ['L1'], avoided: [] });
  assert.equal(mergePreferencesForDate(base, '2027-04-20').week_exception.weekend, 'avoid');
});

test('a week across the month end is one exception and applies unchanged on both sides', () => {
  const days = Array.from({ length: 7 }, (_, offset) => mergePreferencesForDate(base, addDays('2027-03-29', offset)));
  for (const day of days) assert.deepEqual([day.week_override, day.preferred_shifts, day.week_exception], [true, ['N'], week({ preferred_shifts: ['N'] })]);
  assert.equal(mergePreferencesForDate(base, '2027-03-28').week_override, undefined);
  assert.equal(mergePreferencesForDate(base, '2027-04-05').week_override, undefined);
});

test('the administrator decides whether a week exception is binding or only preferred', () => {
  assert.equal(mergePreferencesForDate(base, '2027-03-30').monthly_override, true, 'binding: no planning step relaxes it');
  const soft = mergePreferencesForDate(base, '2027-03-30', { weekBinding: false });
  assert.deepEqual([soft.monthly_override, soft.preferred_shifts], [false, ['N']], 'preferred: same wish, weighed like a general one');
});

test('the week label names the calendar week and both dates, also around New Year', () => {
  assert.equal(formatWeekLabel('2027-03-01'), 'KW 9 – 01.03.2027 bis 07.03.2027');
  assert.equal(formatWeekLabel('2026-12-28'), 'KW 53 – 28.12.2026 bis 03.01.2027');
  assert.equal(formatWeekLabel('2027-12-27'), 'KW 52 – 27.12.2027 bis 02.01.2028');
  assert.deepEqual(isoWeekOf('2027-01-01'), { week: 53, year: 2026 });
});
