/* ================================================ */
/* Contradictions between the wishes of one person   */
/* Used by the wish page, the user management and the */
/* save routes, so both sides explain the same thing. */
/* A contradiction never blocks saving: the order     */
/* "week > month > general wish" (and the exclusion   */
/* before the preference) is always unambiguous.      */
/* ================================================ */

import { formatWeekLabel, monthOf, addDays, quarterOf } from './planningCalendar.js';
import { readWeekPreferences } from './weekPreferences.js';
import { formatQuota, readShiftQuotas } from './wishQuotas.js';

const TYPE_CODES = { early: ['E1', 'E2'], late: ['L1', 'L2'], night: ['N'] };
const TYPE_NAMES = { early: 'Frühschicht', late: 'Spätschicht', night: 'Nachtschicht' };
const WEEKDAYS = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const list = (value) => (Array.isArray(value) ? value : []);
const monthLabel = (key) => `${key.slice(5)}/${key.slice(0, 4)}`;

/**
 * preferences: row of employee_preferences. context (optional):
 *   specialRule   text of a binding rule of this person
 *   absences      [{ start_date, end_date }] in YYYY-MM-DD
 *   maxNightWeeks / nightLimit of the rotation rules
 * Returns [{ level: 'conflict'|'info', scope, message }]
 */
export function findWishConflicts(preferences, { specialRule = null, absences = [], minWeekendGapWeeks = null } = {}) {
  if (!preferences) return [];
  const found = [];
  const add = (level, scope, message) => found.push({ level, scope, message });
  const preferred = list(preferences.preferred_shifts);
  const unwanted = list(preferences.unwanted_shifts);
  const quotas = readShiftQuotas(preferences.shift_quotas);
  const weeks = readWeekPreferences(preferences.week_preferences);
  const months = preferences.monthly_preferences && typeof preferences.monthly_preferences === 'object' ? preferences.monthly_preferences : {};

  if (specialRule) add('info', 'general', `Es gilt eine verbindliche Sonderregel: ${specialRule} Schichtwünsche können sie nicht verändern.`);

  const both = (scope, label, wanted, avoided) => {
    const double = wanted.filter((code) => avoided.includes(code));
    if (double.length > 0) add('conflict', scope, `${label}: ${double.join(', ')} ist gleichzeitig bevorzugt und ausgeschlossen. Der Ausschluss gilt.`);
  };
  both('general', 'Allgemeine Wünsche', preferred, unwanted);

  for (const [type, quota] of Object.entries(quotas)) {
    const codes = TYPE_CODES[type];
    if (quota.amount > 0 && codes.every((code) => unwanted.includes(code))) {
      add('conflict', 'quota', `„${formatQuota(type, quota)}“ widerspricht dem allgemeinen Ausschluss der ${TYPE_NAMES[type]}. Der Ausschluss gilt, die Menge wird nicht geplant.`);
    }
    if (quota.amount === 0 && codes.some((code) => preferred.includes(code))) {
      add('conflict', 'quota', `„${formatQuota(type, quota)}“ widerspricht der bevorzugten ${TYPE_NAMES[type]}. Die Menge 0 gilt.`);
    }
    if (type === 'night' && quota.amount > 0 && Number(preferences.max_nights_per_month) > 0) {
      add('info', 'quota', `„${formatQuota(type, quota)}“ ist aktiv und ersetzt die ältere Angabe „höchstens ${preferences.max_nights_per_month} Nächte pro Monat“.`);
    }
  }
  const lateAmount = quotas.late ? quotas.late.amount / (quotas.late.period === 'quarter' ? 3 : 1) : 0;
  const nightAmount = quotas.night ? quotas.night.amount / (quotas.night.period === 'quarter' ? 3 : 1) : 0;
  if (lateAmount + nightAmount > 4) add('conflict', 'quota', 'Nacht- und Spätschichtwünsche ergeben zusammen mehr als vier Wochen im Monat und passen nicht vollständig in einen Monat.');

  if (preferences.weekend_late_preferred === true) {
    if (TYPE_CODES.late.every((code) => unwanted.includes(code)) || unwanted.includes('L1')) {
      add('conflict', 'weekend', 'Am Wochenende ist die Spätschicht bevorzugt, die Spätschicht L1 ist aber allgemein ausgeschlossen. Der Ausschluss gilt.');
    }
    if (list(preferences.blocked_days).includes(6) && list(preferences.blocked_days).includes(0)) {
      add('info', 'weekend', 'Samstag und Sonntag sind als freie Tage gewünscht. Die Spätschicht-Präferenz wirkt nur, wenn trotzdem ein Wochenenddienst nötig ist.');
    }
  }

  for (const [month, entry] of Object.entries(months)) {
    both(`month:${month}`, `Monat ${monthLabel(month)}`, list(entry?.preferred_shifts), list(entry?.unwanted_shifts));
    for (const [type, quota] of Object.entries(quotas)) {
      if (quota.amount > 0 && TYPE_CODES[type].every((code) => list(entry?.unwanted_shifts).includes(code))) {
        add('info', `month:${month}`, `Monat ${monthLabel(month)}: ${TYPE_NAMES[type]} ist ausgeschlossen. ${quota.period === 'month' ? 'Der Monatswunsch gilt in diesem Monat nicht.' : `Die Menge für ${quarterOf(`${month}`)} muss in den anderen Monaten erreicht werden.`}`);
      }
    }
  }

  const mondays = Object.keys(weeks).sort();
  for (const monday of mondays) {
    const week = weeks[monday];
    const scope = `week:${monday}`;
    const label = formatWeekLabel(monday);
    const general = preferred.length > 0 || unwanted.length > 0;
    if (week.preferred_shifts.length > 0 && week.preferred_shifts.every((code) => unwanted.includes(code))) add('info', scope, `${label}: weicht vom allgemeinen Wunsch ab. In dieser Woche gilt die Wochenausnahme.`);
    else if (general && week.preferred_shifts.length > 0) add('info', scope, `${label}: Die Wochenausnahme ersetzt in dieser Woche die allgemeinen Wünsche.`);
    const month = months[monthOf(monday)] || months[monthOf(addDays(monday, 6))];
    if (month && (list(month.preferred_shifts).length > 0 || list(month.unwanted_shifts).length > 0) && (week.preferred_shifts.length > 0 || week.unwanted_shifts.length > 0)) {
      add('info', scope, `${label}: Für den Monat gibt es ebenfalls eine Ausnahme. In dieser Woche gilt die Wochenausnahme.`);
    }
    if (week.weekend === 'prefer' && week.blocked_days.includes(6) && week.blocked_days.includes(0)) add('conflict', scope, `${label}: Wochenenddienst ist gewünscht, Samstag und Sonntag sind aber als freie Tage markiert. Die freien Tage gelten.`);
    if (week.weekend === 'avoid' && week.preferred_shifts.length > 0 && week.preferred_shifts.every((code) => code === 'N')) add('conflict', scope, `${label}: Eine Nachtschichtwoche geht von Montag bis Sonntag und enthält immer das Wochenende. „Wochenende vermeiden“ gilt, eine volle Nachtwoche ist damit nicht möglich.`);
    if (week.weekend === 'prefer' && week.preferred_shifts.length > 0 && week.preferred_shifts.every((code) => code === 'L2')) add('conflict', scope, `${label}: L2 gibt es nur Montag bis Freitag. Für das Wochenende ist L1 oder eine Frühschicht nötig.`);
    if (week.blocked_days.length >= 5) add('conflict', scope, `${label}: Fünf oder mehr freie Tage (${week.blocked_days.map((day) => WEEKDAYS[day]).join(', ')}) sind nur mit Urlaub sicher.`);
    for (const absence of absences) {
      if (String(absence.start_date) <= addDays(monday, 6) && String(absence.end_date) >= monday && (week.preferred_shifts.length > 0 || week.weekend === 'prefer')) {
        add('conflict', scope, `${label}: In dieser Woche ist eine Abwesenheit eingetragen. Die Abwesenheit hat Vorrang.`);
        break;
      }
    }
  }
  for (const [type, quota] of Object.entries(quotas)) {
    if (type !== 'night') continue;
    const counts = new Map();
    for (const monday of mondays) {
      const codes = weeks[monday].preferred_shifts;
      if (codes.length === 0 || !codes.every((code) => code === 'N')) continue;
      const key = quota.period === 'month' ? monthOf(addDays(monday, 3)) : quarterOf(monthOf(addDays(monday, 3)));
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    for (const [key, count] of counts) if (count > quota.amount) add('conflict', 'quota', `${key}: ${count} Wochenausnahmen wünschen Nachtschicht, gewünscht sind aber nur ${quota.amount}. Die Wochenausnahmen gelten, die Menge wird überschritten.`);
  }
  const nightWeeksPerMonth = new Map();
  for (const monday of mondays) {
    const codes = weeks[monday].preferred_shifts;
    if (codes.length > 0 && codes.every((code) => code === 'N')) nightWeeksPerMonth.set(monthOf(addDays(monday, 3)), (nightWeeksPerMonth.get(monthOf(addDays(monday, 3))) || 0) + 1);
  }
  for (const [month, count] of nightWeeksPerMonth) if (count > 2) add('conflict', 'week', `Monat ${monthLabel(month)}: ${count} Nachtschichtwochen gewünscht. Mehr als zwei sind nie möglich.`);
  const weekendWishes = mondays.filter((monday) => weeks[monday].weekend === 'prefer');
  if (minWeekendGapWeeks > 1) {
    for (let index = 1; index < weekendWishes.length; index++) {
      const gap = Math.round((Date.parse(weekendWishes[index]) - Date.parse(weekendWishes[index - 1])) / 604_800_000);
      if (gap < minWeekendGapWeeks) add('conflict', `week:${weekendWishes[index]}`, `${formatWeekLabel(weekendWishes[index])}: Der Abstand zum vorigen gewünschten Wochenende ist kürzer als ${minWeekendGapWeeks} Wochen. Die Vorgabe des Administrators gilt.`);
    }
  }
  return found;
}
