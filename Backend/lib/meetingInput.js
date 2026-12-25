/* Checks what people type into the meeting notes. Pure functions, no database. */

export const MEETING_LIMITS = Object.freeze({ title: 160, body: 2000, speaker: 160, entries: 20 });
export const MEETING_STATUSES = Object.freeze(['open', 'done']);
export const MEETING_ENTRY_KINDS = Object.freeze(['statement', 'update']);

const text = (value) => String(value ?? '').trim();
const isRealDate = (value) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

/** { value } or { error }: one contribution. Too long is an error, never a silent cut. */
export function readMeetingEntry(raw) {
  const kind = raw?.kind ?? 'statement';
  const speakerName = text(raw?.speakerName);
  const body = text(raw?.body);
  const speakerUserId = Number.isInteger(raw?.speakerUserId) && raw.speakerUserId > 0 ? raw.speakerUserId : null;
  if (!MEETING_ENTRY_KINDS.includes(kind)) return { error: 'Unbekannte Art des Beitrags.' };
  if (!speakerName) return { error: 'Bitte angeben, wer das gesagt hat.' };
  if (!body) return { error: 'Bitte eintragen, was gesagt wurde.' };
  if (speakerName.length > MEETING_LIMITS.speaker) return { error: 'Der Name ist zu lang.' };
  if (body.length > MEETING_LIMITS.body) return { error: `Der Text ist zu lang (höchstens ${MEETING_LIMITS.body} Zeichen).` };
  return { value: { kind, speakerName, speakerUserId, body } };
}

/** { value } or { error }: only the fields that were sent. A new topic needs title, date and at least one contribution. */
export function readMeetingTopic(raw, { creating = false } = {}) {
  const value = {};
  if (creating || raw?.title !== undefined) {
    value.title = text(raw?.title);
    if (!value.title) return { error: 'Bitte ein Thema eingeben.' };
    if (value.title.length > MEETING_LIMITS.title) return { error: `Das Thema ist zu lang (höchstens ${MEETING_LIMITS.title} Zeichen).` };
  }
  if (creating || raw?.meetingDate !== undefined) {
    value.meetingDate = text(raw?.meetingDate);
    if (!isRealDate(value.meetingDate)) return { error: 'Bitte das Datum des Meetings auswählen.' };
  }
  if (raw?.status !== undefined) {
    if (!MEETING_STATUSES.includes(raw.status)) return { error: 'Unbekannter Stand.' };
    value.status = raw.status;
  }
  if (raw?.visibilityTv !== undefined) value.visibilityTv = raw.visibilityTv === true;
  if (!creating) return Object.keys(value).length > 0 ? { value } : { error: 'Es wurde nichts geändert.' };

  const entries = Array.isArray(raw?.entries) ? raw.entries : [];
  if (entries.length === 0) return { error: 'Bitte mindestens einen Beitrag eintragen.' };
  if (entries.length > MEETING_LIMITS.entries) return { error: `Höchstens ${MEETING_LIMITS.entries} Beiträge auf einmal.` };
  value.entries = [];
  for (const entry of entries) {
    const checked = readMeetingEntry({ ...entry, kind: 'statement' });
    if (checked.error) return checked;
    value.entries.push(checked.value);
  }
  return { value };
}

/** Notes say who said what, so only the author or the Operations administration may change or delete them. */
export function mayChangeMeetingRow(user, row) {
  if (!user || !row) return false;
  if (user.is_root === true || user.accessPolicy?.operations_admin === 'write') return true;
  return Number(user.id) > 0 && Number(user.id) === Number(row.createdByUserId);
}
