import assert from 'node:assert/strict';
import test from 'node:test';
import { metricsOfMonth } from '../routes/wellbeing.js';

/* March 2027 starts on a Monday. Saturdays: 6, 13, 20, 27. */
const month = (cells) => Object.fromEntries(Object.entries(cells).flatMap(([code, days]) => days.map((day) => [day, code])));
const metrics = (cells, config) => metricsOfMonth(month(cells), 2027, 3, config);

test('counts early, late and night shifts and the days at the weekend', () => {
  const result = metrics({ E1: [1, 2], E1WE: [6], L2: [8, 9, 10], N: [15, 16], FS: [17], ABW: [18] });
  assert.deepEqual(result, { night_count: 2, weekend_count: 1, early_count: 3, late_count: 3, max_streak: 3, score: 0 });
});

test('the longest stretch ends on a free day, also at the weekend', () => {
  assert.equal(metrics({ E1: [1, 2, 3, 4, 5], L1WE: [6, 7], FS: [8], E2: [9, 10] }).max_streak, 7);
});

test('the retired short night counts as a night in old plans', () => {
  assert.equal(metrics({ NK: [1, 2, 3], nk: [4] }).night_count, 4);
});

test('the score only counts what is above the limits', () => {
  assert.equal(metrics({ N: [1, 2, 3, 4] }).score, 0);
  assert.equal(metrics({ N: [1, 2, 3, 4, 5] }).score, 10);
  assert.equal(metrics({ E1: [6, 7, 13] }).score, 5);
  assert.equal(metrics({ E1: [1, 2, 3, 4, 5, 6, 7, 8, 9] }).score, 10, 'two days longer than seven');
  assert.equal(metrics({ N: [1, 2] }, { night_threshold: 1, weekend_threshold: 2, streak_threshold: 7 }).score, 10);
});

test('an empty month has no load', () => {
  assert.deepEqual(metricsOfMonth({}, 2027, 2), { night_count: 0, weekend_count: 0, early_count: 0, late_count: 0, max_streak: 0, score: 0 });
});

test('days off, sick days (S) and seminars are no shifts', () => {
  for (const code of ['FS', 'ABW', 'URLAUB', 'KRANK', 'K', 'U', 'S', 'SEMINAR']) {
    const result = metrics({ [code]: [1, 2, 3, 4, 5, 6, 7, 8, 9] });
    assert.deepEqual([result.max_streak, result.weekend_count, result.score], [0, 0, 0], code);
  }
});
