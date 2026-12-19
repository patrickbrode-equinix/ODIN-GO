import { parseDraftMonthId } from './shiftplanMonth.js';

// Years that can be planned. 2026 is already planned; extend this list when the next year is opened.
export const PLANNING_YEARS = Object.freeze([2027]);

export function assertPlanningYear(year) {
  if (!Number.isInteger(year) || !PLANNING_YEARS.includes(year)) {
    throw new Error(`Planungen sind nur für ${PLANNING_YEARS.join(', ')} möglich`);
  }
}

export function getPlanningMonths(year, quarter = null) {
  assertPlanningYear(year);
  if (quarter !== null && (!Number.isInteger(quarter) || quarter < 1 || quarter > 4)) throw new Error('Quartal muss zwischen 1 und 4 liegen');
  const start = quarter === null ? 1 : (quarter - 1) * 3 + 1;
  return Array.from({ length: quarter === null ? 12 : 3 }, (_, index) => `${year}-${String(start + index).padStart(2, '0')}`);
}

// A hand-picked, possibly non-contiguous set of months within one planning year (e.g. only
// January, March and July). Used by the "custom selection" generator alongside month/quarter/year.
export function resolveCustomMonths(year, months) {
  assertPlanningYear(year);
  const list = Array.isArray(months) ? months : [];
  const unique = [...new Set(list.map((value) => Number(value)))];
  if (unique.length === 0) throw new Error('Mindestens ein Monat muss ausgewählt werden');
  for (const month of unique) {
    if (!Number.isInteger(month) || month < 1 || month > 12) throw new Error('Monate müssen zwischen 1 und 12 liegen');
  }
  unique.sort((left, right) => left - right);
  return unique.map((month) => `${year}-${String(month).padStart(2, '0')}`);
}

// True when monthId is exactly the calendar month after previousMonthId (e.g. 2027-01 -> 2027-02,
// or across a year boundary 2026-12 -> 2027-01). Drives whether a generator batch may hand the
// in-memory carry state straight to the next month, or must fall back to loading the real saved
// plan of the actual previous month (used when a custom selection has a gap, e.g. only Jan + März).
export function isNextCalendarMonth(previousMonthId, monthId) {
  const previous = parseDraftMonthId(previousMonthId);
  const current = parseDraftMonthId(monthId);
  if (!previous || !current) return false;
  const previousIndex = previous.year * 12 + (previous.month - 1);
  const currentIndex = current.year * 12 + (current.month - 1);
  return currentIndex === previousIndex + 1;
}

export function groupPlanningDrafts(drafts) {
  const groups = new Map();
  for (const draft of drafts) {
    const batch = draft.planning_batch || draft.config_snapshot?.planningBatch;
    const year = Number(draft.month.slice(0, 4));
    // Earlier year runs stored a standard note and share the transaction's
    // created_at timestamp. Keep those runs separate from later versions.
    const legacyYear = !batch && draft.note === `Jahresplanung ${year}`;
    const type = batch?.type === 'quarter' || batch?.type === 'year' || batch?.type === 'custom' ? batch.type : legacyYear ? 'year' : 'month';
    const id = batch?.id || (legacyYear ? `legacy-year:${year}:${new Date(draft.created_at).toISOString()}` : `month:${draft.month}`);
    if (!groups.has(id)) groups.set(id, { id, type, year, quarter: type === 'quarter' ? batch.quarter : null, months: type === 'custom' ? batch.months : null, created_at: draft.created_at, title: null, description: null, drafts: [] });
    const group = groups.get(id);
    group.drafts.push(draft);
    if (batch?.id && (type === 'quarter' || type === 'year' || type === 'custom')) {
      if (group.title === null && draft.title) group.title = draft.title;
      if (group.description === null && draft.description) group.description = draft.description;
    }
    if (new Date(draft.created_at) > new Date(group.created_at)) group.created_at = draft.created_at;
  }
  return [...groups.values()].map(group => ({
    ...group,
    drafts: group.drafts.sort((left, right) => left.month.localeCompare(right.month) || right.version - left.version),
  })).sort((left, right) => new Date(right.created_at) - new Date(left.created_at));
}

export const MAX_TITLE_LENGTH = 200;
export const MAX_DESCRIPTION_LENGTH = 2000;

// Trim, cap and map empty input to null. Returns undefined when the value is not a usable input.
export function normalizeMetaText(value, maxLength) {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const text = String(value).trim().slice(0, maxLength);
  return text === '' ? null : text;
}

// Guard against spreadsheet formula injection: values starting with = + - @ get a leading space.
export function sanitizeCellText(value) {
  const text = String(value ?? '');
  return /^[=+\-@]/.test(text) ? ` ${text}` : text;
}

// Pure helper for the title (row 1) and subtitle (row 2) of a monthly worksheet.
export function buildDraftSheetHeaderText({ title, description, metaLine, sheetName, defaultTitle = 'ODIN Schichtplan' }) {
  const heading = title && String(title).trim() ? `${String(title).trim()} – ${sheetName}` : `${defaultTitle} – ${sheetName}`;
  const lines = [];
  if (description && String(description).trim()) lines.push(String(description).trim());
  lines.push(metaLine);
  const subtitle = lines.join('\n');
  const lineCount = subtitle.split('\n').length;
  return { title: sanitizeCellText(heading), subtitle: sanitizeCellText(subtitle), lineCount, rowHeight: Math.min(90, Math.max(18, 15 * lineCount)) };
}
