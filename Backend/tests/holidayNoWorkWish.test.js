import test from 'node:test';
import assert from 'node:assert/strict';

import pool from '../db.js';
import { generateShiftPlan } from '../routes/shiftplanControl.js';
import { buildBankHolidayMap } from '../lib/hessenHolidays.js';
import { createFakePlanningDb } from './helpers/fakePlanningDb.js';

// Explicit "do not work this holiday" wishes (preferred_holidays) are hard: the generator must never
// plan the wisher on that holiday, not even through a multi-day night block that reaches into it.
function buildTeam(count, holidayWishes) {
  const { db, query } = createFakePlanningDb();
  pool.query = query;
  const names = ['Patrick Brode', ...Array.from({ length: count - 1 }, (_, index) => `Test Person ${String(index).padStart(2, '0')}`)];
  db.employees = names;
  db.preferences = names.map((name, index) => ({
    user_id: 900 + index, first_name: name.split(' ')[0], last_name: name.split(' ').slice(1).join(' '), provisioned_employee_name: name,
    preferred_shifts: [], unwanted_shifts: [], blocked_days: [], preferred_holidays: index === 5 ? holidayWishes : [], preferred_days: [],
    max_nights_per_month: null, max_weekends_per_month: null, night_model: 'SEVEN_DAY', monthly_preferences: {}, preferred_colleagues: [],
  }));
  db.settings.set('shiftplan.dbs_enabled', 'false');
  db.settings.set('shiftplan.pref_strength.holidays', '50');
  return names;
}

test('an explicitly unwanted holiday is never planned for the wisher (also not via a night block)', async () => {
  const names = buildTeam(8, ['Karfreitag', 'Ostermontag', 'Tag der Arbeit']);
  const wisher = names[5];
  const unwanted = new Set(['Karfreitag', 'Ostermontag', 'Tag der Arbeit']);
  const holidays = buildBankHolidayMap(2027);
  for (const month of [3, 5]) {
    const result = await generateShiftPlan(2027, month, new Date(2027, month, 0).getDate(), 'test', {});
    const planned = result.shifts.filter((shift) => shift.employee_name === wisher
      && unwanted.has(holidays[`2027-${String(month).padStart(2, '0')}-${String(shift.day).padStart(2, '0')}`]));
    assert.deepEqual(planned.map((shift) => shift.day), [], `month ${month}: ${wisher} is planned on a holiday they do not want to work`);
  }
});
