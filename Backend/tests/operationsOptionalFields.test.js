import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import operationsAdminRoutes from '../routes/operationsAdmin.js';
import { assignedColumns, startApi } from './helpers/apiHarness.js';

/* What the forms of Operations send: an emptied person, date or choice is null, an emptied text is "". */

const API = '/api/operations/admin';
const DAY = '2027-03-31';
const STORED = {
  escalations: {
    id: 3, title: 'Aufzug B', problemDescription: 'Steht seit heute', supportNeeded: 'Techniker', category: 'Gebäude', priority: 'high', levelId: 2, responsibleUserId: 12, status: 'open',
    nextUpdateDue: '2027-03-02T22:59:00Z', targetDate: DAY, visibilityExtension: true, visibilityWeb: true, visibilityTv: true, resolvedAt: null, closedAt: null,
  },
  ideas: {
    id: 3, title: 'Neue Checkliste', description: 'Spart Zeit', implementationSuggestion: 'Vorlage anlegen', categoryId: 4, status: 'new', responsibleUserId: 12, targetDate: DAY, comment: 'Gute Idee',
    visibilityExtension: true, visibilityWeb: true, visibilityTv: true, employeeIds: [7],
  },
  handovers: {
    id: 3, title: 'Tor klemmt', description: 'Bitte langsam öffnen', nextAction: 'Firma anrufen', sourceShift: 'Früh', targetShift: 'Spät', category: 'general', priority: 'normal', responsibleUserId: 12,
    status: 'open', validUntil: '2027-03-05T22:59:00Z', keepVisibleUntilResolved: true, visibilityExtension: true, visibilityWeb: true, visibilityTv: true, resolvedAt: null,
  },
  'weekly-actions': {
    id: 3, title: 'Lager aufräumen', description: 'Regal 4', expectedResult: 'Alles beschriftet', dueDate: DAY, reportingPeriod: '2027-03', priority: 'normal', status: 'open', completedAt: null,
    completionComment: 'Fast fertig', visibilityExtension: true, visibilityWeb: true, visibilityTv: true, employeeIds: [7],
  },
  'kpi-definitions': {
    id: 3, key: 'puenktlich', name: 'Pünktlich', shortLabel: 'Pünktl.', description: 'Tickets', category: 'operational', unit: 'percent', unitLabel: null, dataType: 'decimal', decimals: 1, step: 1,
    targetValue: '95.00', targetRangeMin: null, targetRangeMax: null, warningThreshold: '90.00', criticalThreshold: '80.00', evaluationDirection: 'higher_better', reportingInterval: 'monthly',
    dataSource: 'manual', responsibleUserId: 12, visibilityExtension: true, visibilityWeb: true, visibilityTv: true, sortOrder: 2, active: true, comment: 'intern',
  },
};
const TABLES = { escalations: 'ops_escalations', ideas: 'ops_improvement_ideas', handovers: 'ops_shift_handovers', 'weekly-actions': 'ops_weekly_actions', 'kpi-definitions': 'ops_kpi_definitions' };

let api;
before(async () => {
  api = await startApi({ [API]: operationsAdminRoutes }, (sql) => {
    for (const [kind, table] of Object.entries(TABLES)) {
      if (sql.includes(`FROM ${table}`)) return [STORED[kind]];
      if (sql.startsWith(`UPDATE ${table}`)) return [STORED[kind]];
    }
    if (sql.includes('FROM users WHERE is_root = false')) return [{ id: 7, name: 'Anna Muster' }, { id: 12, name: 'Bernd Beispiel' }];
    return [];
  });
});
after(() => api.close());

/** Sends a change and returns what every column of the table was set to. */
async function change(kind, body) {
  const answer = await api.call('PUT', `${API}/${kind}/3`, { as: 'admin', body });
  assert.equal(answer.status, 200, JSON.stringify(answer.body));
  const [update] = api.sent(`UPDATE ${TABLES[kind]}`);
  assert.ok(update, `${kind}: nothing was stored`);
  return assignedColumns(update);
}
const pick = (row, columns) => Object.fromEntries(columns.map((column) => [column, row[column]]));

describe('optional answers of an entry can be removed again', () => {
  it('problem: help needed, level, person, area, dates', async () => {
    const saved = await change('escalations', { title: 'Aufzug B', problemDescription: 'Steht seit heute', supportNeeded: '', category: '', levelId: null, responsibleUserId: null, nextUpdateDue: null, targetDate: null });
    assert.deepEqual(pick(saved, ['support_needed', 'category', 'level_id', 'responsible_user_id', 'next_update_due', 'target_date']),
      { support_needed: '', category: '', level_id: null, responsible_user_id: null, next_update_due: null, target_date: null });
    assert.equal(saved.title, 'Aufzug B');
  });

  it('idea: topic, person, date and feedback', async () => {
    const saved = await change('ideas', { categoryId: null, responsibleUserId: null, targetDate: null, comment: '' });
    assert.deepEqual(pick(saved, ['category_id', 'responsible_user_id', 'target_date', 'comment']), { category_id: null, responsible_user_id: null, target_date: null, comment: null });
  });

  it('note: shifts, person and end date', async () => {
    const saved = await change('handovers', { sourceShift: '', targetShift: '', responsibleUserId: null, validUntil: null, keepVisibleUntilResolved: false });
    assert.deepEqual(pick(saved, ['source_shift', 'target_shift', 'responsible_user_id', 'valid_until', 'keep_visible_until_resolved']),
      { source_shift: '', target_shift: '', responsible_user_id: null, valid_until: null, keep_visible_until_resolved: false });
  });

  it('task: description, expected result and closing note', async () => {
    const saved = await change('weekly-actions', { description: '', expectedResult: '', completionComment: '' });
    assert.deepEqual(pick(saved, ['description', 'expected_result', 'completion_comment']), { description: '', expected_result: '', completion_comment: '' });
    assert.equal(saved.due_date, DAY);
  });

  it('figure: goal, limits, person and comment', async () => {
    const saved = await change('kpi-definitions', { evaluationDirection: 'none', targetValue: null, warningThreshold: null, criticalThreshold: null, responsibleUserId: null, comment: '' });
    assert.deepEqual(pick(saved, ['target_value', 'warning_threshold', 'critical_threshold', 'responsible_user_id', 'comment', 'evaluation_direction']),
      { target_value: null, warning_threshold: null, critical_threshold: null, responsible_user_id: null, comment: null, evaluation_direction: 'none' });
    assert.equal(saved.name, 'Pünktlich');
  });
});

describe('what is not sent keeps its value', () => {
  const kept = {
    escalations: [{ status: 'in_progress' }, { support_needed: 'Techniker', category: 'Gebäude', level_id: 2, responsible_user_id: 12, next_update_due: STORED.escalations.nextUpdateDue, target_date: DAY, visibility_tv: true, status: 'in_progress' }],
    ideas: [{ status: 'approved' }, { category_id: 4, responsible_user_id: 12, target_date: DAY, comment: 'Gute Idee', status: 'approved' }],
    handovers: [{ status: 'in_progress' }, { source_shift: 'Früh', target_shift: 'Spät', responsible_user_id: 12, valid_until: STORED.handovers.validUntil, keep_visible_until_resolved: true, status: 'in_progress' }],
    'weekly-actions': [{ status: 'blocked' }, { description: 'Regal 4', expected_result: 'Alles beschriftet', completion_comment: 'Fast fertig', reporting_period: '2027-03', status: 'blocked' }],
    'kpi-definitions': [{ name: 'Pünktlich erledigt' }, { target_value: 95, warning_threshold: 90, critical_threshold: 80, responsible_user_id: 12, comment: 'intern', name: 'Pünktlich erledigt' }],
  };
  for (const [kind, [body, expected]] of Object.entries(kept)) {
    it(kind, async () => { assert.deepEqual(pick(await change(kind, body), Object.keys(expected)), expected); });
  }
  it('people of an idea are only replaced when the list was sent', async () => {
    await change('ideas', { status: 'approved' });
    assert.equal(api.sent('ops_idea_employees WHERE').length, 0);
    await change('ideas', { employeeIds: [12, '12', 7] });
    assert.equal(api.sent('DELETE FROM ops_idea_employees').length, 1);
    assert.deepEqual(api.sent('INSERT INTO ops_idea_employees').map(({ params }) => params[1]), [12, 7]);
  });
});

describe('what a normal person may do in Operations', () => {
  it('sees the names for the person picker, and nothing but id and name', async () => {
    const { status, body } = await api.call('GET', `${API}/people`);
    assert.equal(status, 200);
    assert.deepEqual(body.people, [{ id: 7, name: 'Anna Muster' }, { id: 12, name: 'Bernd Beispiel' }]);
    const [{ sql }] = api.sent('FROM users');
    assert.match(sql, /is_root = false/, 'the technical administrator is nobody to pick');
    assert.doesNotMatch(sql, /email|user_group|password|last_seen|\*/, 'no other personal data');
  });

  it('nobody without a confirmed identity gets the names', async () => {
    assert.equal((await api.call('GET', `${API}/people`, { as: 'nobody' })).status, 401);
    assert.equal(api.sent('FROM users').length, 0);
  });

  it('works with ideas and notes', async () => {
    for (const kind of ['ideas', 'handovers']) {
      assert.equal((await api.call('GET', `${API}/${kind}`)).status, 200, kind);
      assert.equal((await api.call('PUT', `${API}/${kind}/3`, { body: { status: 'in_progress' } })).status, 200, kind);
    }
    assert.equal((await api.call('GET', `${API}/idea-categories`)).status, 200);
  });

  it('changes no problems, tasks, figures or screens', async () => {
    const forbidden = [
      ['PUT', 'escalations/3', { title: 'x' }], ['POST', 'escalations', { title: 'x', problemDescription: 'x' }], ['PUT', 'weekly-actions/3', { title: 'x' }], ['DELETE', 'weekly-actions/3'],
      ['PUT', 'kpi-definitions/3', { name: 'x' }], ['POST', 'kpi-values/draft', { kpiId: 3 }], ['PUT', 'display-profiles/7', {}], ['PUT', 'tv-access', { enabled: false }],
      ['POST', 'idea-categories', { key: 'x', label: 'x' }], ['GET', 'kpi-definitions'],
      // Only the exact address is open, nothing behind it.
      ['GET', 'people/7'], ['PUT', 'ideas/3/anything', {}],
    ];
    for (const [method, path, body] of forbidden) {
      const answer = await api.call(method, `${API}/${path}`, { body });
      assert.equal(answer.status, 403, `${method} ${path}`);
      assert.equal(answer.body.code, 'INSUFFICIENT_PERMISSION');
      assert.equal(api.statements.length, 0, `${method} ${path} reached the database`);
    }
  });
});
