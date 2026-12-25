import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { isActionOverdue } from '../lib/operationsOverdue.js';
import { validateTvLayout } from '../lib/tvLayout.js';
import { TV_SESSION_COOKIE } from '../lib/tvSessionCookie.js';
import operationsAdminRoutes from '../routes/operationsAdmin.js';
import operationsDisplayRoutes, { formatEmployeeName } from '../routes/operationsDisplay.js';
import { shiftBookEntryForTv } from '../services/shiftBook.js';
import { assignedColumns, startApi } from './helpers/apiHarness.js';

const ADMIN_API = '/api/operations/admin';
const TV_API = '/api/operations/display';

describe('overdue tasks', () => {
  const task = (dueDate, status = 'open') => ({ dueDate, status });

  it('a task that is due today is not late yet, it is from the next day on', () => {
    const noon = new Date('2027-03-01T11:00:00Z');
    assert.equal(isActionOverdue(task('2027-02-28'), noon), true);
    assert.equal(isActionOverdue(task('2027-03-01'), noon), false);
    assert.equal(isActionOverdue(task('2027-03-02'), noon), false);
  });

  it('the day changes at midnight in Berlin, not at midnight UTC', () => {
    assert.equal(isActionOverdue(task('2027-03-01'), new Date('2027-03-01T22:59:00Z')), false, '23:59 in Berlin');
    assert.equal(isActionOverdue(task('2027-03-01'), new Date('2027-03-01T23:01:00Z')), true, '00:01 in Berlin, still 1 March in UTC');
    assert.equal(isActionOverdue(task('2027-07-01'), new Date('2027-07-01T22:01:00Z')), true, 'summer time');
  });

  it('finished tasks and tasks without a date are never late', () => {
    const later = new Date('2027-04-01T12:00:00Z');
    for (const status of ['completed', 'cancelled']) assert.equal(isActionOverdue(task('2027-03-01', status), later), false, status);
    for (const status of ['open', 'in_progress', 'blocked']) assert.equal(isActionOverdue(task('2027-03-01', status), later), true, status);
    for (const missing of [null, undefined, '', new Date('x')]) assert.equal(isActionOverdue(task(missing), later), false);
    assert.equal(isActionOverdue(null, later), false);
  });

  it('reads a date column of the database (midnight here or midnight UTC) as the same day', () => {
    for (const due of [new Date(2027, 2, 1), new Date('2027-03-01T00:00:00Z'), '2027-03-01T00:00:00.000Z']) {
      assert.equal(isActionOverdue(task(due), new Date('2027-03-01T18:00:00Z')), false, String(due));
      assert.equal(isActionOverdue(task(due), new Date('2027-03-02T06:00:00Z')), true, String(due));
    }
  });
});

describe('names on the TV', () => {
  it('turns "Nachname, Vorname" of the plan into the order people read', () => {
    assert.equal(formatEmployeeName('Muster, Anna', 'full'), 'Anna Muster');
    assert.equal(formatEmployeeName('  Anna Muster ', 'full'), 'Anna Muster');
  });

  it('never shows more of the name than the profile allows', () => {
    assert.equal(formatEmployeeName('Muster, Anna', 'first_last_initial'), 'Anna M.');
    assert.equal(formatEmployeeName('Muster, Anna Maria', 'first_last_initial'), 'Anna M.');
    assert.equal(formatEmployeeName('Muster, Anna', 'initials'), 'AM');
    assert.equal(formatEmployeeName('Muster, Anna', 'hidden'), '');
  });

  it('copes with a single word and with no name at all', () => {
    assert.equal(formatEmployeeName('Gast', 'first_last_initial'), 'Gast');
    assert.equal(formatEmployeeName('Gast', 'initials'), 'G');
    for (const mode of ['full', 'first_last_initial', 'initials', 'hidden']) for (const empty of ['', null, undefined, ' ']) assert.equal(formatEmployeeName(empty, mode), '');
  });
});

describe('shift book entries on the TV', () => {
  const entry = { id: 12, handoverAt: '2027-03-01T13:00:00Z', direction: 'early_to_late', category: 'trouble_ticket', ticketNumber: '5-100', customerName: 'Geheim GmbH', notes: 'Zugangscode am Tor', createdByName: 'Anna Muster', status: 'open' };

  it('keeps notes, customer and author away from a screen everybody passes', () => {
    const shown = shiftBookEntryForTv(entry);
    assert.deepEqual(shown, { id: 'book-12', source: 'shift_book', category: 'trouble_ticket', direction: 'early_to_late', ticketNumber: '5-100', handoverAt: entry.handoverAt, priority: 'normal', status: 'open' });
    assert.doesNotMatch(JSON.stringify(shown), /Geheim|Zugangscode|Muster/);
  });

  it('has no ticket number when none was entered', () => {
    assert.equal(shiftBookEntryForTv({ ...entry, ticketNumber: '' }).ticketNumber, null);
  });
});

describe('layout of the TV', () => {
  const zone = (id, ...items) => ({ kind: 'zone', id, items });

  it('accepts the meeting and the daily overview, refuses an unknown slide', () => {
    const layout = zone('z', { category: 'daily_briefing', durationSeconds: 30 }, { category: 'meeting', durationSeconds: 30 });
    assert.deepEqual(validateTvLayout(layout), { ok: true, value: layout });
    assert.match(validateTvLayout(zone('z', { category: 'weather', durationSeconds: 30 })).error, /weather/);
  });

  it('remembers which entries are pinned in every area', () => {
    const { value } = validateTvLayout({
      kind: 'split', id: 's', direction: 'row', ratio: 0.6,
      first: zone('a', { category: 'shift_overview', durationSeconds: 20, pinned: true }, { category: 'escalations', durationSeconds: 20 }),
      second: zone('b', { category: 'meeting', durationSeconds: 20, pinned: true }),
    });
    assert.deepEqual([...value.first.items, ...value.second.items].map((item) => item.pinned === true), [true, false, true]);
  });

  it('pinned is only what was really switched on', () => {
    const { value } = validateTvLayout(zone('z', ...[false, 'true', 1, null].map((pinned) => ({ category: 'meeting', durationSeconds: 20, pinned }))));
    assert.ok(value.items.every((item) => !('pinned' in item)));
  });

  it('no layout stays no layout', () => {
    assert.deepEqual(validateTvLayout(null), { ok: true, value: null });
    assert.deepEqual(validateTvLayout(undefined), { ok: true, value: null });
  });
});

describe('what the TV gets from the server', () => {
  let api;
  let data;
  const cookie = { headers: { cookie: `${TV_SESSION_COOKIE}=test` } };
  const tv = async (path = '/data') => {
    const { status, body } = await api.call('GET', TV_API + path, { as: 'nobody', ...cookie });
    assert.equal(status, 200, JSON.stringify(body));
    return body;
  };
  const kpi = (id, category = 'operational', extra = {}) => ({ id, key: `kpi_${id}`, name: `Kennzahl ${id}`, category, unit: 'percent', decimals: 1, targetValue: '95', evaluationDirection: 'higher_better', reportingInterval: 'monthly', visibilityTv: true, comment: 'intern', ...extra });

  before(async () => {
    const answer = (sql, params) => {
      if (sql.startsWith('SELECT enabled, refresh_interval_seconds')) return [{ enabled: true, refreshIntervalSeconds: null, profileId: null, isDefaultPassword: false, passwordChangedAt: null }];
      if (sql.startsWith('SELECT s.id FROM ops_tv_sessions')) return [{ id: 1 }];
      if (sql.startsWith('UPDATE ops_display_profiles')) {
        const row = { ...data.profile, ...assignedColumns({ sql, params }) };
        // A jsonb column gives back an object, not the text that was sent.
        for (const column of ['slide_config', 'status_bar_config', 'layout_config', 'night_mode_config']) if (typeof row[column] === 'string') row[column] = JSON.parse(row[column]);
        data.profile = row;
        return [row];
      }
      if (sql.includes('FROM ops_display_profiles')) return [data.profile];
      if (sql.includes('FROM ops_kpi_definitions')) return data.kpis;
      if (sql.includes('FROM ops_kpi_values') && sql.includes("status = 'published' AND superseded_at IS NULL") && sql.includes('LIMIT 1')) return [{ value: '97.5', periodType: 'month', periodStart: '2027-02-01', periodEnd: '2027-02-28', publishedAt: '2027-03-01', comment: 'intern', enteredBy: 'x' }];
      if (sql.includes('FROM ops_shift_handovers')) return data.notes;
      if (sql.includes('FROM shift_handovers')) return data.book;
      if (sql.includes('FROM ops_escalations')) return data.problems;
      if (sql.includes('FROM ops_improvement_ideas')) return data.ideas;
      if (sql.includes('FROM ops_weekly_actions')) return data.tasks;
      if (sql.includes('FROM ops_meeting_topics')) return data.topics;
      return [];
    };
    api = await startApi({ [TV_API]: operationsDisplayRoutes, [ADMIN_API]: operationsAdminRoutes }, answer);
  });
  beforeEach(() => {
    data = {
      profile: { id: 7, name: 'Schichtbetrieb', slide_config: [], refresh_interval_seconds: 60, max_entries_per_slide: 4, max_kpis_per_slide: 6, max_names_per_slide: 8, name_display_mode: 'first_last_initial', status_bar_config: { enabled: false }, screensaver_mode: 'off', layout_config: null },
      kpis: [], notes: [], book: [], problems: [], ideas: [], tasks: [], topics: [],
    };
  });
  after(() => api.close());

  it('sends every figure, also when there are more than fit on one slide', async () => {
    data.kpis = [...Array.from({ length: 9 }, (_, index) => kpi(index + 1)), ...Array.from({ length: 7 }, (_, index) => kpi(index + 20, 'workforce'))];
    const { kpis } = await tv();
    assert.equal(kpis.operational.length, 9);
    assert.equal(kpis.workforce.length, 7);
    assert.equal(kpis.operational[8].kpi.name, 'Kennzahl 9');
    assert.equal(kpis.operational[0].status, 'good');
    assert.doesNotMatch(JSON.stringify(kpis), /intern/, 'internal comments stay on the server');
  });

  it('leaves out figures that are not meant for the TV', async () => {
    data.kpis = [kpi(1), kpi(2, 'operational', { visibilityTv: false })];
    assert.deepEqual((await tv()).kpis.operational.map((entry) => entry.kpi.id), [1]);
  });

  it('an empty list gives no page, so the TV does not show an empty slide', async () => {
    const body = await tv();
    for (const list of ['handovers', 'escalations', 'ideas', 'weeklyActions', 'meeting', 'shiftOverview']) {
      assert.deepEqual({ pages: body[list].pages, total: body[list].total }, { pages: [], total: 0 }, list);
    }
  });

  it('splits long lists into full pages, without an empty page at the end', async () => {
    data.problems = Array.from({ length: 4 }, (_, index) => ({ id: index + 1, title: `Problem ${index + 1}`, priority: 'normal', status: 'open' }));
    data.notes = Array.from({ length: 3 }, (_, index) => ({ id: index + 1, title: `Hinweis ${index + 1}`, priority: 'normal', category: 'general', status: 'open' }));
    data.book = [1, 2].map((id) => ({ id, direction: 'early_to_late', category: 'incidents', ticketNumber: null, customerName: 'Geheim GmbH', notes: 'intern', createdByName: 'Anna Muster', handoverAt: '2027-03-01T13:00:00Z' }));
    const body = await tv();
    assert.deepEqual(body.escalations.pages.map((page) => page.length), [4], 'exactly one full page');
    assert.deepEqual(body.handovers.pages.map((page) => page.length), [4, 1]);
    assert.equal(body.handovers.total, 5);
    assert.deepEqual(body.handovers.pages.flat().map((entry) => entry.id), [1, 2, 3, 'book-1', 'book-2'], 'notes first, then the shift book');
    assert.doesNotMatch(JSON.stringify(body.handovers), /Geheim|intern|Muster/);
  });

  it('shows two meeting topics on one slide', async () => {
    data.topics = [1, 2, 3].map((id) => ({ id: String(id), title: `Thema ${id}`, meetingDate: '2027-03-01', status: 'open', visibilityTv: true }));
    const { meeting } = await tv();
    assert.deepEqual(meeting.pages.map((page) => page.map((topic) => topic.title)), [['Thema 1', 'Thema 2'], ['Thema 3']]);
    assert.equal(meeting.total, 3);
  });

  it('marks late tasks and shortens the names as set in the profile', async () => {
    data.tasks = [
      { id: 1, title: 'Alt', dueDate: '2020-01-01', status: 'open', employeeNames: ['Muster, Anna', 'Bernd Beispiel'] },
      { id: 2, title: 'Fertig', dueDate: '2020-01-01', status: 'completed', employeeNames: [] },
    ];
    const tasks = (await tv()).weeklyActions.pages.flat();
    assert.deepEqual(tasks.map((task) => task.overdue), [true, false]);
    assert.deepEqual(tasks[0].employeeNames, ['Anna M.', 'Bernd B.']);
    data.profile.name_display_mode = 'hidden';
    assert.deepEqual((await tv()).weeklyActions.pages[0][0].employeeNames, []);
  });

  it('keeps pinned entries from saving in the settings to the screen', async () => {
    const layoutConfig = {
      kind: 'split', id: 's1', direction: 'column', ratio: 0.7,
      first: { kind: 'zone', id: 'top', items: [{ category: 'shift_overview', durationSeconds: 20, pinned: true }, { category: 'escalations', durationSeconds: 15 }] },
      second: { kind: 'zone', id: 'bottom', items: [{ category: 'meeting', durationSeconds: 30, pinned: true }] },
    };
    const saved = await api.call('PUT', `${ADMIN_API}/display-profiles/7`, { as: 'admin', body: { layoutConfig } });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.deepEqual(saved.body.profile.layoutConfig, layoutConfig);
    assert.deepEqual((await tv('/config')).profile.layoutConfig, layoutConfig);
    // A later change of another setting must not lose the layout.
    await api.call('PUT', `${ADMIN_API}/display-profiles/7`, { as: 'admin', body: { maxKpisPerSlide: 8 } });
    const { profile } = await tv('/config');
    assert.deepEqual(profile.layoutConfig, layoutConfig);
    assert.equal(profile.maxKpisPerSlide, 8);
  });

  it('stores nothing when the layout is not valid', async () => {
    const answer = await api.call('PUT', `${ADMIN_API}/display-profiles/7`, { as: 'admin', body: { layoutConfig: { kind: 'zone', id: 'z', items: [{ category: 'meeting', durationSeconds: 1 }] } } });
    assert.equal(answer.status, 400);
    assert.equal(api.sent('UPDATE ops_display_profiles').length, 0);
  });

  it('gives nothing to a screen without a session', async () => {
    for (const path of ['/data', '/config']) assert.equal((await api.call('GET', TV_API + path, { as: 'person' })).status, 401, path);
    assert.equal(api.sent('FROM ops_').length, 0);
  });
});
