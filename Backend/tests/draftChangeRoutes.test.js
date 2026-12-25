import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import shiftplanControlRoutes from '../routes/shiftplanControl.js';
import { ADMIN, PERSON, startApi } from './helpers/apiHarness.js';

const API = '/api/shiftplan-control/drafts';
const DEFINITIONS = [['E1', 'early', '06:00', '14:30'], ['L1', 'late', '13:30', '22:00'], ['N', 'night', '21:30', '06:30']]
  .map(([code, type, startTime, endTime]) => ({ code, type, startTime, endTime, endDayOffset: code === 'N' ? 1 : 0, durationHours: 8 }));
const shift = (employee_name, day, shift_code) => ({ employee_name, day, shift_code });

let api;
let draft;
let absences;
let changes; // rows of shiftplan_draft_changes

const newDraft = () => ({
  id: 5, month: '2027-03', version: 1, status: 'approved', approved_by: 'leitung@example.test', approved_at: '2027-02-20T10:00:00Z', created_by_user_id: 1, note: null, conflicts: [], explanations: null,
  shifts_json: [shift('Beispiel, Bernd', 1, 'E1'), shift('Muster, Anna', 1, 'E1'), shift('Muster, Anna', 2, 'E1')],
  fairness: { 'Muster, Anna': { actualHours: 16, targetHours: 160, deltaHours: -144, total: 2 }, 'Beispiel, Bernd': { actualHours: 8, targetHours: 160, deltaHours: -152, total: 1 } },
  config_snapshot: { shiftDefinitions: DEFINITIONS, planReport: { summary: { status: 'valid', unsolved: [] } } },
});

before(async () => {
  api = await startApi({ '/api/shiftplan-control': shiftplanControlRoutes }, (sql, params) => {
    if (sql.startsWith('SELECT created_by_user_id FROM shiftplan_drafts')) return params[0] === 5 ? [{ created_by_user_id: draft.created_by_user_id }] : [];
    if (/^SELECT \* FROM shiftplan_drafts WHERE id = \$1/.test(sql)) return params[0] === 5 ? [draft] : [];
    if (sql.startsWith('UPDATE shiftplan_drafts SET shifts_json')) {
      // The database evaluates the CASE; the stand-in only does so when the statement really asks for it.
      const released = draft.status === 'approved';
      const next = { ...draft, shifts_json: JSON.parse(params[1]), config_snapshot: JSON.parse(params[2]), fairness: JSON.parse(params[3]) };
      if (released && /status = CASE WHEN status = 'approved' THEN 'in_review' ELSE status END/.test(sql)) next.status = 'in_review';
      for (const column of ['approved_by', 'approved_at']) if (released && sql.includes(`${column} = CASE WHEN status = 'approved' THEN NULL ELSE ${column} END`)) next[column] = null;
      draft = next;
      return [draft];
    }
    if (sql.startsWith('INSERT INTO shiftplan_draft_changes')) { changes.push(...JSON.parse(params[2]).map((cell) => ({ ...cell, by: params[4], byId: params[3] }))); return []; }
    if (sql.startsWith('SELECT 1 FROM shiftplan_draft_changes')) return changes.slice(0, 1);
    if (sql.includes('FROM absences')) return absences;
    return [];
  });
});
beforeEach(() => { draft = newDraft(); absences = []; changes = []; });
after(() => api.close());

const save = (cells, options) => api.call('PATCH', `${API}/5/cells`, { body: { changes: cells }, ...options });
const untouched = () => {
  assert.equal(api.sent('UPDATE shiftplan_drafts').length, 0, 'the draft was changed');
  assert.equal(api.sent('INSERT INTO shiftplan_draft_changes').length, 0, 'a change was logged');
  assert.equal(api.sent('COMMIT').length, 0);
  assert.equal(api.sent('ROLLBACK').length, 1);
};

describe('everybody may improve a draft', () => {
  it('a normal person changes a shift; the change is logged with the name', async () => {
    const { status, body } = await save([{ employeeName: 'Muster, Anna', day: 2, shiftCode: 'L1', previous: 'E1' }]);
    assert.equal(status, 200, JSON.stringify(body));
    assert.equal(draft.shifts_json.find((entry) => entry.employee_name === 'Muster, Anna' && entry.day === 2).shift_code, 'L1');
    assert.deepEqual(changes, [{ employee_name: 'Muster, Anna', day: 2, previous_code: 'E1', new_code: 'L1', by: 'Anna Muster', byId: PERSON.id }]);
    assert.equal(api.sent('FOR UPDATE').length, 1, 'the row is locked while it is changed');
    assert.equal(api.sent('COMMIT').length, 1);
  });

  it('a change to a released draft needs a new look: it goes back to review and loses the release', async () => {
    const { body } = await save([{ employeeName: 'Muster, Anna', day: 3, shiftCode: 'E1' }]);
    assert.deepEqual([body.draft.status, body.draft.approved_by, body.draft.approved_at], ['in_review', null, null]);
  });

  it('any other state stays as it is', async () => {
    for (const state of ['draft', 'in_review']) {
      draft = { ...newDraft(), status: state };
      assert.equal((await save([{ employeeName: 'Muster, Anna', day: 3, shiftCode: 'E1' }])).body.draft.status, state);
    }
  });

  it('saving the same shift again changes nothing, the release stays', async () => {
    const { status, body } = await save([{ employeeName: 'Muster, Anna', day: 2, shiftCode: 'E1', previous: 'E1' }]);
    assert.deepEqual([status, body.changes, body.draft.status], [200, [], 'approved']);
    assert.equal(api.sent('UPDATE shiftplan_drafts').length, 0);
    assert.deepEqual(changes, []);
  });

  it('says which problem the change has caused', async () => {
    absences = [{ employee_name: 'Muster, Anna', start_date: '2027-03-10', end_date: '2027-03-12' }];
    const { body } = await save([{ employeeName: 'Muster, Anna', day: 11, shiftCode: 'E1', previous: '' }]);
    assert.deepEqual(body.newIssues.map((issue) => [issue.rule, issue.employee, issue.day]), [['absence', 'Muster, Anna', 11]]);
  });
});

describe('a change that must not be saved', () => {
  it('somebody else was faster: 409 with the days, and not even the other cells are stored', async () => {
    const { status, body } = await save([{ employeeName: 'Beispiel, Bernd', day: 1, shiftCode: 'N', previous: 'E1' }, { employeeName: 'Muster, Anna', day: 2, shiftCode: 'N', previous: 'L1' }]);
    assert.equal(status, 409);
    assert.equal(body.code, 'DRAFT_CHANGED');
    assert.deepEqual(body.outdated, [{ employeeName: 'Muster, Anna', day: 2, code: 'E1' }]);
    untouched();
  });

  it('a wrong day, shift or person', async () => {
    for (const cell of [{ employeeName: 'Muster, Anna', day: 32, shiftCode: 'E1' }, { employeeName: 'Muster, Anna', day: 3, shiftCode: 'XX' }, { employeeName: 'Fremd, Person', day: 3, shiftCode: 'E1' }]) {
      assert.equal((await save([cell])).status, 400, JSON.stringify(cell));
      untouched();
    }
  });

  it('the draft is already the live plan', async () => {
    draft.status = 'activated';
    assert.equal((await save([{ employeeName: 'Muster, Anna', day: 2, shiftCode: 'L1' }])).status, 400);
    untouched();
  });

  it('an unknown draft or a request without identity', async () => {
    assert.equal((await api.call('PATCH', `${API}/99/cells`, { body: { changes: [] } })).status, 404);
    assert.equal((await save([{ employeeName: 'Muster, Anna', day: 2, shiftCode: 'L1' }], { as: 'nobody' })).status, 401);
    assert.equal(api.statements.length, 0);
  });
});

describe('what stays with planners and administrators', () => {
  it('a normal person neither releases, renames, marks, activates nor deletes', async () => {
    for (const [method, path, body] of [['PATCH', 'status', { status: 'approved' }], ['PATCH', 'metadata', { title: 'x' }], ['PATCH', 'colo', { employeeName: 'Muster, Anna', day: 1 }], ['POST', 'activate', { acceptUnsolved: true }], ['DELETE', ''], ['GET', 'explanation']]) {
      const answer = await api.call(method, `${API}/5${path ? `/${path}` : ''}`, { body });
      assert.equal(answer.status, 403, `${method} ${path}`);
      assert.ok(api.statements.every(({ sql }) => !/shiftplan_drafts|shifts/.test(sql)), `${method} ${path} reached the plan`);
    }
  });
});

describe('making a draft the live plan', () => {
  const activate = (body = {}) => api.call('POST', `${API}/5/activate`, { as: 'admin', body });
  const planUntouched = () => {
    for (const part of ['DELETE FROM', 'INSERT INTO shifts', 'UPDATE shiftplan_drafts', 'COMMIT']) assert.equal(api.sent(part).length, 0, part);
    assert.equal(api.sent('ROLLBACK').length, 1);
  };

  it('stops at unsolved requirements and leaves the live plan alone', async () => {
    draft.config_snapshot.planReport.summary = { status: 'unsolved', unsolved: ['Nachtschicht am 05.03.: 1 von mindestens 2 Personen.'] };
    const { status, body } = await activate();
    assert.equal(status, 409);
    assert.equal(body.code, 'UNSOLVED_REQUIREMENTS');
    assert.deepEqual(body.unsolved, ['Nachtschicht am 05.03.: 1 von mindestens 2 Personen.']);
    planUntouched();
    for (const answer of ['true', 1, false]) assert.equal((await activate({ acceptUnsolved: answer })).status, 409, `only a real yes counts, not ${answer}`);
  });

  it('checks an edited draft as it is now, not as it was generated', async () => {
    changes = [{ day: 1 }];
    absences = [{ employee_name: 'Muster, Anna', start_date: '2027-03-01', end_date: '2027-03-01' }];
    const { status, body } = await activate();
    assert.equal(status, 409);
    assert.deepEqual(body.unsolved, ['Muster, Anna: am 01.03. trotz Abwesenheit eingeplant.']);
    planUntouched();
  });

  it('lets an edited draft pass when the change has solved the problem', async () => {
    changes = [{ day: 1 }];
    draft.config_snapshot.planReport.summary = { status: 'unsolved', unsolved: ['alt'] };
    const { status, body } = await activate();
    assert.equal(status, 200, JSON.stringify(body));
    assert.equal(api.sent('INSERT INTO shifts ').length, 3);
  });

  it('an explicit yes activates the plan and is logged with the open points', async () => {
    draft.config_snapshot.planReport.summary = { status: 'unsolved', unsolved: ['Offener Punkt'] };
    const { status, body } = await activate({ acceptUnsolved: true });
    assert.equal(status, 200, JSON.stringify(body));
    assert.deepEqual(api.sent('DELETE FROM shifts')[0].params, ['März 2027', '2027-03'], 'only this month is replaced');
    assert.deepEqual(api.sent('INSERT INTO shifts ').map(({ params }) => params.slice(1, 4)), draft.shifts_json.map((entry) => [entry.employee_name, entry.day, entry.shift_code]));
    const [log] = api.sent('INSERT INTO settings_audit');
    assert.match(log.params[3], /Offener Punkt/);
    assert.ok([ADMIN.email, 'Test Verwaltung'].includes(log.params[4]));
  });
});
