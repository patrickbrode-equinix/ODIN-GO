import test from 'node:test';
import assert from 'node:assert/strict';
import { mayChangeMeetingRow, readMeetingEntry, readMeetingTopic } from '../lib/meetingInput.js';
import { meetingTopicForTv } from '../routes/operationsDisplay.js';
import { TV_SLIDE_CATEGORIES } from '../lib/operationsConstants.js';

const entry = { speakerName: ' Test Person 01 ', speakerUserId: 7, body: ' Der Aufzug wird am Montag repariert. ' };

test('a new topic needs a title, a real date and at least one contribution', () => {
  assert.match(readMeetingTopic({ meetingDate: '2027-03-01', entries: [entry] }, { creating: true }).error, /Thema/);
  assert.match(readMeetingTopic({ title: 'Aufzug', meetingDate: '2027-02-30', entries: [entry] }, { creating: true }).error, /Datum/);
  assert.match(readMeetingTopic({ title: 'Aufzug', meetingDate: '2027-03-01', entries: [] }, { creating: true }).error, /Beitrag/);
  const { value } = readMeetingTopic({ title: ' Aufzug ', meetingDate: '2027-03-01', visibilityTv: true, entries: [entry] }, { creating: true });
  assert.deepEqual(value, { title: 'Aufzug', meetingDate: '2027-03-01', visibilityTv: true, entries: [{ kind: 'statement', speakerName: 'Test Person 01', speakerUserId: 7, body: 'Der Aufzug wird am Montag repariert.' }] });
});

test('a contribution says who said what; too long text is refused, not cut', () => {
  assert.match(readMeetingEntry({ body: 'x' }).error, /wer/);
  assert.match(readMeetingEntry({ speakerName: 'A', body: ' ' }).error, /was gesagt/);
  assert.match(readMeetingEntry({ speakerName: 'A', body: 'x'.repeat(2001) }).error, /zu lang/);
  assert.match(readMeetingEntry({ speakerName: 'A', body: 'x', kind: 'other' }).error, /Art/);
  assert.equal(readMeetingEntry({ speakerName: 'Gast', body: 'x', kind: 'update' }).value.speakerUserId, null);
});

test('a change contains only the fields that were sent', () => {
  assert.deepEqual(readMeetingTopic({ status: 'done' }).value, { status: 'done' });
  assert.deepEqual(readMeetingTopic({ visibilityTv: false }).value, { visibilityTv: false });
  assert.ok(readMeetingTopic({}).error);
  assert.ok(readMeetingTopic({ status: 'gone' }).error);
});

test('only the author or the Operations administration may change what was said', () => {
  const row = { createdByUserId: 7 };
  assert.equal(mayChangeMeetingRow({ id: 7, accessPolicy: {} }, row), true);
  assert.equal(mayChangeMeetingRow({ id: 8, accessPolicy: { operations_admin: 'view' } }, row), false);
  assert.equal(mayChangeMeetingRow({ id: 8, accessPolicy: { operations_admin: 'write' } }, row), true);
  assert.equal(mayChangeMeetingRow({ id: 0, accessPolicy: {} }, { createdByUserId: null }), false, 'no account never matches a missing author');
});

test('the TV shows the latest contributions, follows the name setting and sends no internal ids', () => {
  const topic = { id: 3, title: 'Aufzug', meetingDate: '2027-03-01', createdBy: 'x', createdByUserId: 7,
    entries: [1, 2, 3, 4].map((n) => ({ id: n, kind: n === 4 ? 'update' : 'statement', speakerUserId: n, speakerName: 'Anna Muster', body: `Text ${n}`, createdBy: 'x', createdByUserId: 7, createdAt: 't' })) };
  const shown = meetingTopicForTv(topic, 'first_last_initial');
  assert.equal(shown.more, 1);
  assert.deepEqual(shown.entries.map((row) => row.body), ['Text 2', 'Text 3', 'Text 4']);
  assert.equal(shown.entries[0].speaker, 'Anna M.');
  assert.doesNotMatch(JSON.stringify(shown), /UserId|createdBy/);
  assert.ok(TV_SLIDE_CATEGORIES.includes('meeting'));
});

test('a guest keeps the addition in brackets, and hidden names stay hidden', () => {
  const speaker = (speakerName, mode) => meetingTopicForTv({ id: 1, entries: [{ speakerName, body: 'x' }] }, mode).entries[0].speaker;
  assert.equal(speaker('Gast (Aufzugsfirma)', 'first_last_initial'), 'Gast (Aufzugsfirma)');
  assert.equal(speaker('Anna Muster', 'first_last_initial'), 'Anna M.');
  assert.equal(speaker('Gast (Aufzugsfirma)', 'full'), 'Gast (Aufzugsfirma)');
  assert.ok(!speaker('Gast (Aufzugsfirma)', 'hidden'));
});
