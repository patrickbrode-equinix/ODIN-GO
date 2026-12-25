/* Meeting notes: /api/operations/meetings. Everybody with access to Operations may read and add. */
import express from 'express';
import { requireAuth } from '../middleware/authMiddleware.js';
import { requirePageAccess } from '../middleware/requirePageAccess.js';
import { mayChangeMeetingRow, readMeetingEntry, readMeetingTopic } from '../lib/meetingInput.js';
import { logOperationsChange } from '../services/operationsAudit.js';
import {
  addMeetingEntry, createMeetingTopic, deleteMeetingEntry, deleteMeetingTopic, getMeetingEntry, getMeetingTopic,
  listMeetingTopics, updateMeetingEntry, updateMeetingTopic,
} from '../services/operationsMeetings.js';

const router = express.Router();
router.use(requireAuth, requirePageAccess('operations', 'view'));

const actorOf = (req) => ({
  id: Number(req.user?.id) > 0 ? Number(req.user.id) : null,
  name: String(req.user?.displayName || req.user?.email || req.user?.loginName || 'admin').slice(0, 160),
});
class Refused extends Error { constructor(status, message) { super(message); this.status = status; } }
const checked = (result) => { if (result.error) throw new Refused(400, result.error); return result.value; };
const idOf = (raw) => { const id = Number(raw); if (!Number.isSafeInteger(id) || id <= 0) throw new Refused(404, 'Der Eintrag wurde nicht gefunden.'); return id; };
const found = (row) => { if (!row) throw new Refused(404, 'Der Eintrag wurde nicht gefunden.'); return row; };
const own = (req, row) => { if (!mayChangeMeetingRow(req.user, row)) throw new Refused(403, 'Das kann nur ändern, wer es eingetragen hat, oder die Operations-Verwaltung.'); return row; };
/** Tells the page which buttons to show. The server checks the right again with every change. */
const view = (req, topic) => ({ ...topic, mayChange: mayChangeMeetingRow(req.user, topic), entries: topic.entries.map((entry) => ({ ...entry, mayChange: mayChangeMeetingRow(req.user, entry) })) });

const handle = (work) => async (req, res) => {
  try {
    res.json({ ok: true, ...(await work(req)) });
  } catch (error) {
    if (error instanceof Refused) return res.status(error.status).json({ ok: false, error: error.message });
    console.error('OPS MEETING ERROR:', error);
    return res.status(500).json({ ok: false, error: 'Das hat nicht geklappt. Bitte noch einmal versuchen.' });
  }
};
const log = (req, id, action, before, after) => logOperationsChange('meeting', id, action, actorOf(req).name, before, after);

router.get('/', handle(async (req) => ({ topics: (await listMeetingTopics()).map((topic) => view(req, topic)) })));

router.post('/', handle(async (req) => {
  const topic = await createMeetingTopic(checked(readMeetingTopic(req.body, { creating: true })), actorOf(req));
  await log(req, topic.id, 'create', null, { title: topic.title });
  return { topic: view(req, topic) };
}));

router.put('/:id', handle(async (req) => {
  const change = checked(readMeetingTopic(req.body));
  const before = found(await getMeetingTopic(idOf(req.params.id)));
  // Everybody may finish a topic or put it on the TV; title and date belong to the author.
  if (change.title !== undefined || change.meetingDate !== undefined) own(req, before);
  const topic = await updateMeetingTopic(before, change);
  await log(req, before.id, change.status && change.status !== before.status ? 'status_change' : 'update', { title: before.title, status: before.status, visibilityTv: before.visibilityTv }, { title: topic.title, ...change });
  return { topic: view(req, topic) };
}));

router.delete('/:id', handle(async (req) => {
  const topic = own(req, found(await getMeetingTopic(idOf(req.params.id))));
  await deleteMeetingTopic(topic.id);
  await log(req, topic.id, 'delete', topic, null);
  return { deletedId: topic.id };
}));

router.post('/:id/entries', handle(async (req) => {
  const entry = checked(readMeetingEntry(req.body));
  const before = found(await getMeetingTopic(idOf(req.params.id)));
  const topic = await addMeetingEntry(before.id, entry, actorOf(req));
  await log(req, before.id, 'update', null, { title: before.title, added: entry });
  return { topic: view(req, topic) };
}));

router.put('/entries/:entryId', handle(async (req) => {
  const before = own(req, found(await getMeetingEntry(idOf(req.params.entryId))));
  const topic = await updateMeetingEntry(before, checked(readMeetingEntry({ ...req.body, kind: before.kind })));
  await log(req, topic.id, 'update', { title: topic.title, entry: before }, { title: topic.title });
  return { topic: view(req, topic) };
}));

router.delete('/entries/:entryId', handle(async (req) => {
  const entry = own(req, found(await getMeetingEntry(idOf(req.params.entryId))));
  const before = found(await getMeetingTopic(entry.topicId));
  if (before.entries.length === 1) throw new Refused(400, 'Der letzte Beitrag gehört zum Thema. Bitte das ganze Thema löschen.');
  const topic = await deleteMeetingEntry(entry);
  await log(req, topic.id, 'update', { title: topic.title, removed: entry }, { title: topic.title });
  return { topic: view(req, topic) };
}));

export default router;
