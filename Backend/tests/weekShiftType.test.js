import test from 'node:test';
import assert from 'node:assert/strict';
import pool from '../db.js';
import { generateShiftPlan } from '../routes/shiftplanControl.js';
import { createFakePlanningDb } from './helpers/fakePlanningDb.js';

test('one shift type per week (Mon-Sun): nobody works early and late in the same week', async () => {
  const { db, query } = createFakePlanningDb();
  pool.query = query;
  const names = Array.from({ length: 36 }, (_, index) => `Test Person ${String(index).padStart(2, '0')}`);
  db.employees = names;
  db.preferences = names.map((name, index) => ({
    user_id: 950 + index, first_name: 'Test', last_name: `Person ${String(index).padStart(2, '0')}`, provisioned_employee_name: name,
    preferred_shifts: [], unwanted_shifts: [], blocked_days: [], preferred_holidays: [], preferred_days: [],
    max_nights_per_month: null, max_weekends_per_month: null, monthly_preferences: {}, preferred_colleagues: [],
  }));
  db.settings.set('shiftplan.dbs_enabled', 'false');
  const typeOf = new Map(db.definitions.map((definition) => [String(definition.code).toUpperCase(), definition.shift_type]));
  const problems = [];
  for (const month of [3, 4, 5]) {
    const days = new Date(2027, month, 0).getDate();
    const result = await generateShiftPlan(2027, month, days, 'test', {});
    const cellsByEmployee = new Map();
    for (const shift of result.shifts) {
      const type = typeOf.get(String(shift.shift_code).toUpperCase());
      if (!['early', 'late', 'night'].includes(type)) continue;
      if (!cellsByEmployee.has(shift.employee_name)) cellsByEmployee.set(shift.employee_name, new Map());
      cellsByEmployee.get(shift.employee_name).set(Number(shift.day), type);
    }
    for (const [employee, cells] of cellsByEmployee) {
      for (let monday = 1; monday <= days; monday++) {
        if (new Date(2027, month - 1, monday).getDay() !== 1) continue;
        const types = new Set();
        for (let offset = 0; offset < 7 && monday + offset <= days; offset++) {
          const type = cells.get(monday + offset);
          if (type) types.add(type);
        }
        if (types.size > 1) problems.push(`${employee} ${month}/${monday}: ${[...types].join('+')}`);
      }
    }
  }
  assert.deepEqual(problems, [], 'no week mixes two shift types');
});
