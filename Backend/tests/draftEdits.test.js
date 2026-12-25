import assert from 'node:assert/strict';
import test from 'node:test';
import { applyCellChanges, checkDraft, newIssues, parseCellChanges } from '../lib/draftEdits.js';

const shiftDefinitions = [
  { code: 'E1', type: 'early', startTime: '06:30', endTime: '15:30', endDayOffset: 0 },
  { code: 'L1', type: 'late', startTime: '13:00', endTime: '22:00', endDayOffset: 0 },
  { code: 'N', type: 'night', startTime: '21:15', endTime: '06:45', endDayOffset: 1 },
];
const snapshot = { shiftDefinitions, rotationRules: { min_hours_between_shifts: 11, late_to_early_forbidden: true, night_to_early_forbidden: true } };
const draft = { month: '2027-03', fairness: { 'Anna A': {}, 'Ben B': {} }, shifts_json: [{ employee_name: 'Anna A', day: 1, shift_code: 'E1' }], config_snapshot: snapshot };
const row = (employee, entries) => Object.entries(entries).map(([day, shift_code]) => ({ employee_name: employee, day: Number(day), shift_code }));
const check = (shifts, extra = {}) => checkDraft({ month: '2027-03', shifts, snapshot, ...extra });

test('several days of one person are changed in one step and marked as changed by hand', () => {
  const { cells } = parseCellChanges([1, 2, 3].map((day) => ({ employeeName: 'Anna A', day, shiftCode: 'l1' })), draft);
  const result = applyCellChanges(draft.shifts_json, cells);
  assert.deepEqual(result.changes.map((change) => [change.day, change.before, change.after]), [[1, 'E1', 'L1'], [2, '', 'L1'], [3, '', 'L1']]);
  assert.ok(result.shifts.every((shift) => shift.shift_code === 'L1' && shift.manual_override));
  assert.equal(draft.shifts_json[0].shift_code, 'E1', 'the stored draft is not touched');
});

test('unknown people, days and shifts are refused, "frei" removes the shift', () => {
  assert.match(parseCellChanges([{ employeeName: 'Fremd F', day: 1, shiftCode: 'E1' }], draft).error, /gehört nicht/);
  assert.match(parseCellChanges([{ employeeName: 'Anna A', day: 32, shiftCode: 'E1' }], draft).error, /Tag/);
  assert.match(parseCellChanges([{ employeeName: 'Anna A', day: 1, shiftCode: 'XX' }], draft).error, /gibt es nicht/);
  assert.match(parseCellChanges([], draft).error, /keine Tage/);
  const { cells } = parseCellChanges([{ employeeName: 'Anna A', day: 1, shiftCode: '' }], draft);
  assert.deepEqual(applyCellChanges(draft.shifts_json, cells).shifts, []);
});

test('a cell somebody else has changed meanwhile is reported and not overwritten', () => {
  const { cells } = parseCellChanges([{ employeeName: 'Anna A', day: 1, shiftCode: 'N', previous: 'L1' }], draft);
  const result = applyCellChanges(draft.shifts_json, cells);
  assert.deepEqual(result.outdated, [{ employeeName: 'Anna A', day: 1, code: 'E1' }]);
  assert.equal(result.changes.length, 0);
});

test('rest time, vacation and long runs are found', () => {
  assert.deepEqual(check(row('Anna A', { 1: 'L1', 2: 'E1' })).map((issue) => [issue.rule, issue.day, issue.count]), [['rest', 2, 8.5]]);
  assert.equal(check(row('Anna A', { 1: 'E1', 2: 'L1', 3: 'N', 4: 'N' })).length, 0);
  assert.equal(check(row('Anna A', { 1: 'N', 2: 'L1' }))[0].rule, 'rest');
  assert.equal(check(row('Anna A', { 5: 'E1' }), { absences: [{ employee_name: 'Anna A', start_date: '2027-03-04', end_date: '2027-03-06' }] })[0].rule, 'absence');
  const run = check(row('Anna A', Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8, 9].map((day) => [day, 'E1']))));
  assert.deepEqual(run.map((issue) => [issue.rule, issue.day, issue.count]), [['run_length', 8, 9]]);
});

test('a third night week in the month is a broken rule', () => {
  const nights = check(row('Anna A', { 2: 'N', 9: 'N', 16: 'N' }));
  assert.deepEqual(nights.map((issue) => [issue.rule, issue.day, issue.count]), [['night_weeks', 16, 3]]);
  assert.equal(check(row('Anna A', { 2: 'N', 9: 'N' })).length, 0);
});

test('staffing gaps count per day; only gaps the change has caused are blamed on it', () => {
  const staffing = { weekday: { early: { min: 1, max: null }, late: { min: 0, max: 1 }, night: { min: 0, max: null } }, saturday: {}, sunday: {}, holiday_national: {}, holiday_international: {} };
  const withStaffing = (shifts) => checkDraft({ month: '2027-03', shifts, snapshot: { ...snapshot, planningSettings: { staffing }, planningPeriod: { startDay: 1, endDay: 2 } } });
  const before = withStaffing(row('Anna A', { 1: 'E1' }));
  assert.deepEqual(before.map((issue) => [issue.rule, issue.day]), [['understaffed', 2]]);
  const after = withStaffing([...row('Anna A', { 1: 'L1' }), ...row('Ben B', { 1: 'L1' })]);
  assert.deepEqual(newIssues(before, after).map((issue) => [issue.rule, issue.day, issue.type]).sort(), [['overstaffed', 1, 'late'], ['understaffed', 1, 'early']]);
});
