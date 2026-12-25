import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import adminUsersRoutes from '../routes/adminUsers.js';
import shiftConfigRoutes from '../routes/shiftConfig.js';
import { ADMIN, PERSON, startApi } from './helpers/apiHarness.js';

const USERS = '/api/admin/users';
const CONFIG = '/api/shift-config';
const BERND = { id: 12, login_name: 'bernd.beispiel', email: 'bernd.beispiel@example.test', first_name: 'Bernd', last_name: 'Beispiel', provisioned_employee_name: 'Beispiel, Bernd', is_root: false };

let api;
let rows; // user id -> stored wishes
let audit;
let activity;

const stored = () => ({
  user_id: 12, preferred_shifts: ['E1'], unwanted_shifts: ['N'], preferred_holidays: ['Neujahr'], preferred_days: [], blocked_days: [2], avoid_colleagues: [], preferred_colleagues: [7],
  max_nights_per_month: 7, max_weekends_per_month: 2, monthly_preferences: { '2027-03': { preferred_shifts: ['L1'], unwanted_shifts: [] } },
  shift_quotas: { night: { period: 'month', amount: 1 } }, week_preferences: {}, weekend_late_preferred: true, workload_preference: 'normal', notes: 'Interne Notiz',
});

before(async () => {
  api = await startApi({ [USERS]: adminUsersRoutes, [CONFIG]: shiftConfigRoutes }, (sql, params) => {
    if (sql.startsWith('INSERT INTO settings_audit')) { audit.push({ domain: params[0], key: params[1], before: params[2], after: params[3], by: params[4], note: params[5] }); return []; }
    if (sql.startsWith('INSERT INTO activity_log')) { activity.push({ action: params[2], target: params[5], payload: params[7] }); return []; }
    if (sql.startsWith('INSERT INTO employee_preferences')) {
      const columns = sql.match(/\((user_id[^)]*)\)/)[1].split(', ').filter((column) => column !== 'updated_at');
      const kept = new Set([...sql.matchAll(/(\w+) = EXCLUDED/g)].map((match) => match[1]));
      const next = Object.fromEntries(columns.map((column, index) => [column, sql.includes(`$${index + 1}::jsonb`) ? JSON.parse(params[index]) : params[index]]).filter(([column]) => column === 'user_id' || kept.has(column)));
      rows.set(params[0], { ...rows.get(params[0]), ...next });
      return [rows.get(params[0])];
    }
    if (sql.includes('FROM employee_preferences WHERE user_id')) return rows.has(params[0]) ? [rows.get(params[0])] : [];
    if (sql.includes('FROM users WHERE id = ANY')) return params[0].filter((id) => [7, 12].includes(id)).map((id) => ({ id }));
    if (sql.includes('FROM users WHERE id = $1')) return [ADMIN, PERSON, BERND].filter((user) => user.id === params[0]);
    return [];
  });
});
beforeEach(() => { rows = new Map([[12, stored()]]); audit = []; activity = []; });
after(() => api.close());

describe('an administrator changes the wishes of a person', () => {
  it('stores the change and leaves every other wish as it is', async () => {
    const { status, body } = await api.call('PUT', `${USERS}/12/preferences`, { as: 'admin', body: { preferred_shifts: ['L1'], unwanted_shifts: ['N'], shift_quotas: { night: { period: 'quarter', amount: 2 } } } });
    assert.equal(status, 200, JSON.stringify(body));
    assert.deepEqual(rows.get(12), { ...stored(), preferred_shifts: ['L1'], shift_quotas: { night: { period: 'quarter', amount: 2 } } });
    assert.deepEqual([...body.changed].sort(), ['preferred_shifts', 'shift_quotas']);
  });

  it('writes who changed what, with the old and the new value, and only real changes', async () => {
    await api.call('PUT', `${USERS}/12/preferences`, { as: 'admin', body: { preferred_shifts: ['L1'], unwanted_shifts: ['N'], max_nights_per_month: 14 } });
    assert.deepEqual(audit.map(({ key, before: old, after: next }) => [key, old, next]).sort(), [['user:12.max_nights_per_month', '7', '14'], ['user:12.preferred_shifts', '["E1"]', '["L1"]']]);
    for (const entry of audit) {
      assert.equal(entry.domain, 'employee_preferences');
      assert.equal(entry.by, ADMIN.email);
      assert.match(entry.note, /bernd\.beispiel.*geändert/);
    }
    assert.deepEqual(activity.map(({ action, target }) => [action, target]), [['EMPLOYEE_PREFERENCES_UPDATED_BY_ADMIN', '12']]);
  });

  it('a different order of the same values is no change', async () => {
    rows.get(12).shift_quotas = { late: { amount: 2, period: 'month' }, night: { amount: 1, period: 'month' } };
    const { body } = await api.call('PUT', `${USERS}/12/preferences`, { as: 'admin', body: { shift_quotas: { night: { period: 'month', amount: 1 }, late: { period: 'month', amount: 2 } } } });
    assert.deepEqual(body.changed, []);
    assert.deepEqual(audit, []);
  });

  it('zero night weeks is a wish of its own, not an empty field', async () => {
    await api.call('PUT', `${USERS}/12/preferences`, { as: 'admin', body: { shift_quotas: { night: { period: 'month', amount: 0 } } } });
    assert.deepEqual(rows.get(12).shift_quotas, { night: { period: 'month', amount: 0 } });
  });

  it('refuses wrong input, unknown people and the technical administrator without storing anything', async () => {
    const cases = [
      [12, { shift_quotas: { night: { period: 'month', amount: 3 } } }, 400],
      [12, { week_preferences: { '2027-03-02': { preferred_shifts: ['E1'] } } }, 400],
      [12, { preferred_colleagues: [1, 2, 3, 4, 5] }, 400],
      ['abc', { preferred_shifts: ['E1'] }, 400], [99, { preferred_shifts: ['E1'] }, 404], [ADMIN.id, { preferred_shifts: ['E1'] }, 403],
    ];
    for (const [id, body, expected] of cases) {
      const answer = await api.call('PUT', `${USERS}/${id}/preferences`, { as: 'admin', body });
      assert.equal(answer.status, expected, JSON.stringify(body));
      assert.equal(api.sent('INSERT INTO').length, 0, JSON.stringify(body));
    }
  });
});

describe('an administrator deletes the wishes of a person', () => {
  it('removes every wish, keeps the notes and logs each removed wish', async () => {
    const { status, body } = await api.call('DELETE', `${USERS}/12/preferences`, { as: 'admin' });
    assert.equal(status, 200, JSON.stringify(body));
    const left = rows.get(12);
    for (const column of ['preferred_shifts', 'unwanted_shifts', 'preferred_holidays', 'blocked_days', 'preferred_colleagues']) assert.deepEqual(left[column], [], column);
    for (const column of ['monthly_preferences', 'shift_quotas', 'week_preferences']) assert.deepEqual(left[column], {}, column);
    assert.deepEqual([left.max_nights_per_month, left.max_weekends_per_month, left.weekend_late_preferred], [null, null, false]);
    assert.equal(left.notes, 'Interne Notiz');
    // Wishes that did not exist before (free days, weeks) are not reported as removed.
    assert.deepEqual(audit.map((entry) => entry.key.replace('user:12.', '')).sort(), ['blocked_days', 'max_nights_per_month', 'max_weekends_per_month', 'monthly_preferences', 'preferred_colleagues', 'preferred_holidays', 'preferred_shifts', 'shift_quotas', 'unwanted_shifts', 'weekend_late_preferred']);
    assert.ok(audit.every((entry) => /gelöscht/.test(entry.note)));
    assert.equal(activity[0].action, 'EMPLOYEE_PREFERENCES_DELETED_BY_ADMIN');
    assert.equal(api.sent('DELETE FROM').length, 0, 'the row itself stays, it also holds the notes');
  });

  it('does nothing when the person has no wishes', async () => {
    rows.clear();
    const { status, body } = await api.call('DELETE', `${USERS}/12/preferences`, { as: 'admin' });
    assert.deepEqual([status, body.changed, audit], [200, [], []]);
    assert.equal(rows.size, 0);
  });
});

describe('a normal person', () => {
  it('neither reads, changes nor deletes the wishes of others', async () => {
    for (const [method, body] of [['GET'], ['PUT', { preferred_shifts: ['L1'] }], ['DELETE']]) {
      const answer = await api.call(method, `${USERS}/12/preferences`, { body });
      assert.equal(answer.status, 403, method);
      assert.equal(api.statements.length, 0, method);
    }
    assert.equal((await api.call('GET', `${CONFIG}/employee-preferences/all`)).status, 403);
    assert.equal((await api.call('POST', `${CONFIG}/employee-preferences/check`, { body: { userId: 12, preferences: {} } })).status, 403);
    assert.deepEqual(rows.get(12), stored());
  });

  it('can only ever store the own wishes, whatever the request says', async () => {
    const { status } = await api.call('PUT', `${CONFIG}/employee-preferences`, { body: { user_id: 12, userId: 12, preferred_shifts: ['L2'] } });
    assert.equal(status, 200);
    assert.deepEqual(rows.get(PERSON.id).preferred_shifts, ['L2']);
    assert.deepEqual(rows.get(12), stored());
    assert.equal((await api.call('POST', `${CONFIG}/employee-preferences/check`, { body: { userId: PERSON.id, preferences: { preferred_shifts: ['E1'] } } })).status, 200);
  });
});
