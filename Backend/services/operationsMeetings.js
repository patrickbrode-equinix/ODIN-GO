/* Meeting notes: topics with contributions and updates (migration 126). */
import db from '../db.js';

const TOPIC = `id, to_char(meeting_date, 'YYYY-MM-DD') AS "meetingDate", title, status, visibility_tv AS "visibilityTv",
  created_by_user_id AS "createdByUserId", created_by AS "createdBy", created_at AS "createdAt", updated_at AS "updatedAt"`;
const ENTRY = `id, topic_id AS "topicId", kind, speaker_user_id AS "speakerUserId", speaker_name AS "speakerName", body,
  created_by_user_id AS "createdByUserId", created_by AS "createdBy", created_at AS "createdAt", edited_at AS "editedAt"`;
const numbers = (row) => ({ ...row, id: Number(row.id), ...(row.topicId === undefined ? {} : { topicId: Number(row.topicId) }) });

async function withEntries(topics) {
  if (topics.length === 0) return [];
  const ids = topics.map((topic) => Number(topic.id));
  const { rows } = await db.query(`SELECT ${ENTRY} FROM ops_meeting_entries WHERE topic_id = ANY($1::bigint[]) ORDER BY id`, [ids]);
  const byTopic = new Map(ids.map((id) => [id, []]));
  for (const row of rows.map(numbers)) byTopic.get(row.topicId)?.push(row);
  return topics.map((topic) => ({ ...numbers(topic), entries: byTopic.get(Number(topic.id)) || [] }));
}

/** Every open topic, and the latest finished ones. */
export async function listMeetingTopics() {
  const open = await db.query(`SELECT ${TOPIC} FROM ops_meeting_topics WHERE status = 'open' ORDER BY meeting_date DESC, id DESC LIMIT 500`);
  const done = await db.query(`SELECT ${TOPIC} FROM ops_meeting_topics WHERE status = 'done' ORDER BY meeting_date DESC, id DESC LIMIT 200`);
  return withEntries([...open.rows, ...done.rows]);
}

/** Only what somebody has put on the screen, and only while it is open. */
export async function listMeetingTopicsForTv() {
  const { rows } = await db.query(`SELECT ${TOPIC} FROM ops_meeting_topics WHERE visibility_tv = TRUE AND status = 'open' ORDER BY meeting_date DESC, id DESC LIMIT 30`);
  return withEntries(rows);
}

export async function getMeetingTopic(id) {
  const { rows } = await db.query(`SELECT ${TOPIC} FROM ops_meeting_topics WHERE id = $1`, [id]);
  return rows[0] ? (await withEntries(rows))[0] : null;
}

export async function getMeetingEntry(id) {
  const { rows } = await db.query(`SELECT ${ENTRY} FROM ops_meeting_entries WHERE id = $1`, [id]);
  return rows[0] ? numbers(rows[0]) : null;
}

const INSERT_ENTRY = `INSERT INTO ops_meeting_entries (topic_id, kind, speaker_user_id, speaker_name, body, created_by_user_id, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`;
const entryValues = (topicId, entry, actor) => [topicId, entry.kind, entry.speakerUserId, entry.speakerName, entry.body, actor.id, actor.name];

export async function createMeetingTopic(topic, actor) {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `INSERT INTO ops_meeting_topics (meeting_date, title, visibility_tv, created_by_user_id, created_by) VALUES ($1,$2,$3,$4,$5) RETURNING id`,
      [topic.meetingDate, topic.title, topic.visibilityTv === true, actor.id, actor.name]
    );
    for (const entry of topic.entries) await client.query(INSERT_ENTRY, entryValues(rows[0].id, entry, actor));
    await client.query('COMMIT');
    return getMeetingTopic(rows[0].id);
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export async function updateMeetingTopic(before, change) {
  const next = { ...before, ...change };
  await db.query(
    `UPDATE ops_meeting_topics SET title = $2, meeting_date = $3, status = $4, visibility_tv = $5, updated_at = NOW() WHERE id = $1`,
    [before.id, next.title, next.meetingDate, next.status, next.visibilityTv]
  );
  return getMeetingTopic(before.id);
}

export async function addMeetingEntry(topicId, entry, actor) {
  await db.query(INSERT_ENTRY, entryValues(topicId, entry, actor));
  await db.query(`UPDATE ops_meeting_topics SET updated_at = NOW() WHERE id = $1`, [topicId]);
  return getMeetingTopic(topicId);
}

export async function updateMeetingEntry(before, entry) {
  await db.query(`UPDATE ops_meeting_entries SET speaker_user_id = $2, speaker_name = $3, body = $4, edited_at = NOW() WHERE id = $1`, [before.id, entry.speakerUserId, entry.speakerName, entry.body]);
  return getMeetingTopic(before.topicId);
}

export async function deleteMeetingEntry(entry) {
  await db.query(`DELETE FROM ops_meeting_entries WHERE id = $1`, [entry.id]);
  return getMeetingTopic(entry.topicId);
}

export async function deleteMeetingTopic(id) {
  await db.query(`DELETE FROM ops_meeting_topics WHERE id = $1`, [id]);
}
