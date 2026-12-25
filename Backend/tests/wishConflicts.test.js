import assert from 'node:assert/strict';
import test from 'node:test';
import { findWishConflicts } from '../lib/wishConflicts.js';

const only = (preferences, context) => findWishConflicts(preferences, context).map(({ level, scope, message }) => `${level} ${scope}: ${message}`);
/** Exactly one finding, with the level, the place it belongs to and a sentence that says what applies now. */
const single = (preferences, pattern, context) => { const found = only(preferences, context); assert.equal(found.length, 1, found.join('\n')); assert.match(found[0], pattern); };

test('wishes without a contradiction report nothing', () => {
  assert.deepEqual(findWishConflicts(null), []);
  assert.deepEqual(only({ preferred_shifts: ['L1', 'N'], shift_quotas: { night: { period: 'quarter', amount: 3 }, late: { period: 'month', amount: 2 } }, weekend_late_preferred: true }), []);
});

test('general wishes: excluded and preferred, amount against exclusion, too many weeks', () => {
  single({ preferred_shifts: ['E1', 'N'], unwanted_shifts: ['N'] }, /^conflict general: .*N ist gleichzeitig bevorzugt und ausgeschlossen\. Der Ausschluss gilt\./);
  single({ unwanted_shifts: ['N'], shift_quotas: { night: { period: 'quarter', amount: 2 } } }, /^conflict quota: „Nachtschicht: 2 Wochen pro Quartal“ widerspricht dem allgemeinen Ausschluss der Nachtschicht\..*wird nicht geplant/);
  single({ preferred_shifts: ['L1'], shift_quotas: { late: { period: 'month', amount: 0 } } }, /^conflict quota: .*Die Menge 0 gilt\./);
  single({ shift_quotas: { night: { period: 'month', amount: 2 }, late: { period: 'month', amount: 3 } } }, /^conflict quota: .*mehr als vier Wochen im Monat/);
  single({ max_nights_per_month: 7, shift_quotas: { night: { period: 'month', amount: 1 } } }, /^info quota: .*ersetzt die ältere Angabe „höchstens 7 Nächte pro Monat“/);
  assert.deepEqual(only({ shift_quotas: { night: { period: 'quarter', amount: 6 }, late: { period: 'quarter', amount: 6 } } }), [], 'two night and two late weeks per month fit');
});

test('late shift on weekends: contradicts an excluded late shift, explains free weekends', () => {
  single({ weekend_late_preferred: true, unwanted_shifts: ['L1'] }, /^conflict weekend: .*Der Ausschluss gilt\./);
  single({ weekend_late_preferred: true, blocked_days: [6, 0] }, /^info weekend: .*wirkt nur, wenn trotzdem ein Wochenenddienst nötig ist/);
});

test('month exception against the amount: says where the weeks have to be reached instead', () => {
  const excluded = { '2027-02': { preferred_shifts: [], unwanted_shifts: ['N'] } };
  single({ monthly_preferences: excluded, shift_quotas: { night: { period: 'month', amount: 1 } } }, /^info month:2027-02: Monat 02\/2027: .*Der Monatswunsch gilt in diesem Monat nicht/);
  single({ monthly_preferences: excluded, shift_quotas: { night: { period: 'quarter', amount: 3 } } }, /^info month:2027-02: .*2027-Q1 muss in den anderen Monaten erreicht werden/);
});

test('week exceptions: which one applies, and what is impossible in that week', () => {
  const week = (entry) => ({ week_preferences: { '2027-03-29': entry } });
  const label = 'KW 13 – 29\\.03\\.2027 bis 04\\.04\\.2027';
  const inWeek = (level, text) => new RegExp(`^${level} week:2027-03-29: ${label}: .*${text}`);
  single({ unwanted_shifts: ['N'], ...week({ preferred_shifts: ['N'] }) }, inWeek('info', 'gilt die Wochenausnahme'));
  single({ monthly_preferences: { '2027-04': { preferred_shifts: ['E1'], unwanted_shifts: [] } }, ...week({ preferred_shifts: ['L1'] }) }, inWeek('info', 'Für den Monat gibt es ebenfalls eine Ausnahme'));
  single(week({ weekend: 'prefer', blocked_days: [6, 0] }), inWeek('conflict', 'Die freien Tage gelten'));
  single(week({ weekend: 'avoid', preferred_shifts: ['N'] }), inWeek('conflict', 'Montag bis Sonntag'));
  single(week({ weekend: 'prefer', preferred_shifts: ['L2'] }), inWeek('conflict', 'L2 gibt es nur Montag bis Freitag'));
  single(week({ blocked_days: [1, 2, 3, 4, 5] }), inWeek('conflict', 'Montag, Dienstag, Mittwoch, Donnerstag, Freitag'));
  const vacation = { absences: [{ start_date: '2027-04-02', end_date: '2027-04-09' }] };
  single(week({ preferred_shifts: ['L1'] }), inWeek('conflict', 'Die Abwesenheit hat Vorrang'), vacation);
  assert.deepEqual(only(week({ preferred_shifts: ['L1'] }), { absences: [{ start_date: '2027-04-05', end_date: '2027-04-09' }] }), [], 'vacation in the next week does not matter');
});

test('several week exceptions together: more nights than wished or allowed, weekends too close', () => {
  const nights = (...mondays) => Object.fromEntries(mondays.map((monday) => [monday, { preferred_shifts: ['N'] }]));
  // 29.03. belongs to April (Thursday 1.4.), so April has three night weeks here.
  single({ week_preferences: nights('2027-03-29', '2027-04-12', '2027-04-19') }, /^conflict week: Monat 04\/2027: 3 Nachtschichtwochen gewünscht\. Mehr als zwei sind nie möglich\./);
  single({ week_preferences: nights('2027-03-01', '2027-03-15'), shift_quotas: { night: { period: 'month', amount: 1 } } }, /^conflict quota: 2027-03: 2 Wochenausnahmen wünschen Nachtschicht, gewünscht sind aber nur 1\. Die Wochenausnahmen gelten/);
  assert.deepEqual(only({ week_preferences: nights('2027-03-01', '2027-04-12'), shift_quotas: { night: { period: 'month', amount: 1 } } }), []);
  const weekends = { week_preferences: { '2027-03-01': { weekend: 'prefer' }, '2027-03-08': { weekend: 'prefer' } } };
  single(weekends, /^conflict week:2027-03-08: .*kürzer als 3 Wochen\. Die Vorgabe des Administrators gilt\./, { minWeekendGapWeeks: 3 });
  assert.deepEqual(only(weekends, { minWeekendGapWeeks: 1 }), [], 'no minimum distance configured');
});

test('a binding special rule is named first and stands above every wish', () => {
  const [first] = findWishConflicts({ preferred_shifts: ['N'] }, { specialRule: 'Je Kalendermonat eine vollständige Woche L2.' });
  assert.deepEqual([first.level, first.scope], ['info', 'general']);
  assert.match(first.message, /verbindliche Sonderregel: Je Kalendermonat eine vollständige Woche L2\. Schichtwünsche können sie nicht verändern\./);
});
