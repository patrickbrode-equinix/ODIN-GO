import test from 'node:test';
import assert from 'node:assert/strict';
import { hasSubmittedEmployeePreferences } from '../routes/shiftplanControl.js';

const empty = {
  preferred_shifts: [], unwanted_shifts: [], preferred_holidays: [], preferred_days: [], blocked_days: [],
  preferred_colleagues: [], avoid_colleagues: [], monthly_preferences: {}, max_nights_per_month: null,
  max_weekends_per_month: null, workload_preference: 'normal', night_model: 'SEVEN_DAY',
};

test('an empty or missing row is not a submitted wish set', () => {
  assert.equal(hasSubmittedEmployeePreferences(null), false);
  assert.equal(hasSubmittedEmployeePreferences(empty), false);
});

test('defaults such as workload "normal" or a night model do not count as wishes', () => {
  assert.equal(hasSubmittedEmployeePreferences({ ...empty, workload_preference: 'heavy', night_model: 'TWO_DAY' }), false);
});

test('base wishes count', () => {
  assert.equal(hasSubmittedEmployeePreferences({ ...empty, preferred_shifts: ['E1'] }), true);
  assert.equal(hasSubmittedEmployeePreferences({ ...empty, blocked_days: [6] }), true);
  assert.equal(hasSubmittedEmployeePreferences({ ...empty, max_nights_per_month: 0 }), true);
});

test('colleague and weekend wishes count (were missed before)', () => {
  assert.equal(hasSubmittedEmployeePreferences({ ...empty, preferred_colleagues: [12] }), true);
  assert.equal(hasSubmittedEmployeePreferences({ ...empty, avoid_colleagues: ['Max Muster'] }), true);
  assert.equal(hasSubmittedEmployeePreferences({ ...empty, max_weekends_per_month: 2 }), true);
});

test('wishes entered only for one month count (were missed before)', () => {
  const monthly = { '2027-03': { preferred_shifts: ['L1'], unwanted_shifts: [] } };
  assert.equal(hasSubmittedEmployeePreferences({ ...empty, monthly_preferences: monthly }), true);
  assert.equal(hasSubmittedEmployeePreferences({ ...empty, monthly_preferences: { '2027-03': { preferred_shifts: [], unwanted_shifts: [] } } }), false);
});
