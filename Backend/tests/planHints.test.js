import test from 'node:test';
import assert from 'node:assert/strict';

import { buildDraftHints } from '../lib/draftHints.js';
import { explainPlan, originOf } from '../lib/planExplanation.js';
import { checkDraft } from '../lib/draftEdits.js';
import { DEFAULT_OPTIMIZATION, describeSettingEffects, parseOptimizationSettings } from '../lib/optimizationSettings.js';
import { buildHessenHolidayMap } from '../lib/hessenHolidays.js';
import { buildExcelWorkbook } from '../routes/shiftplanControl.js';
import { buildTeam, monthRange, runPlanning } from './helpers/planningScenario.js';

const settings = DEFAULT_OPTIMIZATION.hints;
const definitions = [['E1', 'early', '06:30', '14:30'], ['L1', 'late', '13:00', '21:00'], ['N', 'night', '21:00', '07:00']]
  .map(([code, type, startTime, endTime]) => ({ code, type, startTime, endTime }));
const cell = (employee_name, day, shift_code) => ({ employee_name, day, shift_code });
const team = ['A', 'B', 'C', 'D', 'E'];

test('people clearly above the average are named, people who asked for the shift are not', () => {
  const shifts = [...Array.from({ length: 14 }, (_, index) => cell('A', index + 1, 'N')), ...Array.from({ length: 14 }, (_, index) => cell('B', index + 1, 'N')), ...team.slice(2).map((name) => cell(name, 1, 'E1'))];
  const build = (extra = {}) => buildDraftHints({ month: '2027-06', shifts, snapshot: { shiftDefinitions: definitions }, settings, ...extra });
  assert.deepEqual(build().people.map((entry) => [entry.employee, entry.type, entry.count]).filter(([, type]) => type === 'night'), [['A', 'night', 14], ['B', 'night', 14]]);
  const wished = build({ wishes: { A: new Set(['night']) } });
  assert.deepEqual(wished.people.filter((entry) => entry.type === 'night').map((entry) => entry.employee), ['B']);
  assert.equal(wished.wished, 1);
  assert.equal(build({ settings: { ...settings, night: false } }).people.some((entry) => entry.type === 'night'), false);
  assert.deepEqual(build({ settings: { ...settings, enabled: false } }).people, []);
});

test('earlier months count, small differences do not', () => {
  const shifts = team.map((name) => cell(name, 1, 'L1'));
  const history = [{ month: '2027-05', shifts: Array.from({ length: 10 }, (_, index) => cell('C', index + 1, 'L1')) }];
  const base = { month: '2027-06', snapshot: { shiftDefinitions: definitions }, settings };
  assert.deepEqual(buildDraftHints({ ...base, shifts, history }).people.map((entry) => [entry.employee, entry.count]), [['C', 11]]);
  assert.deepEqual(buildDraftHints({ ...base, shifts: [...shifts, cell('C', 2, 'L1'), cell('C', 3, 'L1')] }).people, []);
});

test('missing and surplus people are grouped by neighbouring days, Colo included', () => {
  const issues = [1, 2, 3].map((day) => ({ rule: 'understaffed', type: 'early', day, count: 3, limit: 5 })).concat({ rule: 'overstaffed', type: 'late', day: 9, count: 5, limit: 3 });
  const coloPlanningConfig = { enabled: true, employeePool: ['A'], requirements: [{ id: 'x', label: 'Test', shift_type: 'early', weekdays: [1], staff: 1 }] };
  const hints = buildDraftHints({ month: '2027-06', shifts: [], issues, settings, snapshot: { shiftDefinitions: definitions, coloPlanningConfig, coloAssignments: [{ employee_name: 'A', date: '2027-06-07' }] } });
  assert.deepEqual(hints.tooFew.find((entry) => entry.type === 'early').groups, [{ from: 1, to: 3, difference: 2 }]);
  assert.deepEqual(hints.tooMany, [{ type: 'late', days: 1, groups: [{ from: 9, to: 9, difference: 2 }] }]);
  assert.ok(!hints.tooFew.some((entry) => entry.type === 'colo' && entry.groups.some((group) => group.from === 7)));
});

test('a place missing on a holiday is open work for the supervisors, not a mistake', () => {
  const staffing = Object.fromEntries(['weekday', 'saturday', 'sunday', 'holiday_national', 'holiday_international'].map((key) => [key, { early: { min: 1, max: 5 } }]));
  const snapshot = { shiftDefinitions: definitions, planningSettings: { staffing } };
  const holidays = buildHessenHolidayMap(2027);
  const open = checkDraft({ month: '2027-05', shifts: [], snapshot: { ...snapshot, optimization: DEFAULT_OPTIMIZATION }, holidays });
  assert.deepEqual(open.filter((issue) => issue.day === 6).map((issue) => [issue.rule, issue.severity]), [['holiday_open', 'info']]);
  assert.equal(open.find((issue) => issue.day === 4).severity, 'critical');
  // Drafts from before the rule keep the old assessment.
  assert.equal(checkDraft({ month: '2027-05', shifts: [], snapshot, holidays }).find((issue) => issue.day === 6).severity, 'critical');
});

test('new generator settings: limits are checked, ineffective combinations are explained', () => {
  assert.match(parseOptimizationSettings({ generator: { catchup_hours: 900 } }).error, /catchup_hours/);
  assert.match(parseOptimizationSettings({ holidays: { mode: 'nobody' } }).error, /mode/);
  // A document stored before these settings existed gets the defaults.
  assert.deepEqual(parseOptimizationSettings({ weekend: { max_consecutive: 1 } }).value.generator, { ...DEFAULT_OPTIMIZATION.generator });
  const notes = (input, others) => describeSettingEffects(parseOptimizationSettings(input).value, others).map((note) => note.de).join(' ');
  assert.match(notes({ weekend: { max_consecutive: 3 } }, { weekendGapWeeks: 3 }), /Höchstens in Folge: 3/);
  assert.doesNotMatch(notes({ weekend: { max_consecutive: 3 } }, { weekendGapWeeks: 1 }), /in Folge/);
  assert.match(notes({}, { holidayPeople: 2 }), /2 Personen sind nur für Feiertage/);
  assert.equal(notes({ generator: { extra_staff: 0 } }), '');
});

test('origins: the reason texts of the generator are recognised', () => {
  const name = (...reasons) => originOf(reasons)[0];
  assert.equal(name('Von Hand geändert von X: E1 → L1'), 'manual');
  assert.equal(name('Gesamtoptimierung des Zeitraums: Wochentausch E1 → L1'), 'exchange');
  assert.equal(name('Blockfortsetzung: Tag 3 von 5'), 'continued');
  assert.equal(name('irgendetwas'), 'daily');
});

test('a real plan is explained completely, in the view and in the optional Excel sheets', async () => {
  const scenario = buildTeam(30);
  const { plans: [{ month, result }] } = await runPlanning(scenario, monthRange('2027-05', 1), { effort: 0.2 });
  const draft = { id: 1, month, version: 1, status: 'draft', created_by: 'test', created_at: new Date(), shifts_json: result.shifts, explanations: result.explanations, conflicts: result.conflicts, fairness: result.fairness, config_snapshot: { ...result.configSnapshot, planReport: result.planReport } };
  const explained = explainPlan(draft);
  if (process.env.SHOW) console.dir({ ...explained, cells: explained.cells.slice(0, 5) }, { depth: 5, maxStringLength: 400 });
  assert.deepEqual(explained.steps.map((step) => step.title).filter((title) => ['Ausgangslage', 'Tag für Tag einteilen', 'Feiertage', 'Wochen tauschen', 'Prüfen'].includes(title)).length, 5);
  assert.equal(explained.origins.reduce((sum, origin) => sum + origin.count, 0), explained.total);
  assert.equal(explained.cells.filter((entry) => entry.reasons.length === 0).length, 0, 'every shift has a reason');
  assert.doesNotMatch(JSON.stringify(explained), /undefined|NaN|\[object/);

  const names = async (options) => (await buildExcelWorkbook([draft], null, { hiddenKeys: new Set(), ...options })).worksheets.map((sheet) => sheet.name);
  assert.ok((await names({ variant: 'management', includeExplanation: true })).includes('Gründe je Schicht'));
  assert.ok(!(await names({ variant: 'management' })).includes('Planerstellung'));
  assert.ok(!(await names({ variant: 'team', includeExplanation: true })).includes('Planerstellung'), 'never in the team export');
});
