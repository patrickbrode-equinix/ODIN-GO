/* ================================================ */
/* Public holidays in the generator                  */
/* Who works on a holiday? Only people whose block     */
/* runs through the whole week anyway: seven days, or    */
/* six days including Saturday (early, late or night).    */
/* For everybody else the holiday stays free, because the  */
/* supervisors plan these places themselves. What is still   */
/* missing is reported as "open", never as an error.          */
/* ================================================ */

import { addDays, mondayOf } from './planningCalendar.js';

export const HOLIDAY_MODES = Object.freeze(['long_blocks', 'all']);
/** Company holidays that are no public holidays by law. */
const COMPANY_HOLIDAYS = new Set(['Heiligabend', 'Silvester']);
const SHIFT_WORDS = { early: 'Früh', late: 'Spät', night: 'Nacht' };

/** Holidays { 'YYYY-MM-DD': name } that stay free for short blocks. Empty when the rule is switched off. */
export function openHolidaysOf(holidayMap, holidaySettings) {
  if (holidaySettings?.mode !== 'long_blocks') return {};
  return Object.fromEntries(Object.entries(holidayMap || {}).filter(([, name]) => holidaySettings.company_days !== false || !COMPANY_HOLIDAYS.has(name)));
}

/**
 * Does the week of this holiday count as a long block?
 * codeOn(dateKey)     code of a WORK shift on that day, otherwise '' or null
 * isKnown(dateKey)    false for days nobody has planned yet (after the end of the run, or before it without an earlier plan):
 *                     there the length of the block (seriesDaysOf) decides
 */
export function worksThroughHoliday({ dateKey, codeOn, isKnown = () => true, seriesDaysOf = () => 0, minDays = 6, isWeekDuty = false }) {
  const monday = mondayOf(dateKey);
  // A block continues into unknown days only when the whole known part of the week belongs to a long block:
  // "E1 E1 E1 E1 E1WE" is a normal week with one relabelled day, not the start of a weekend block.
  const lengths = Array.from({ length: 7 }, (_, offset) => addDays(monday, offset))
    .filter((day) => isKnown(day) && codeOn(day)).map((day) => Number(seriesDaysOf(codeOn(day))) || 0);
  const series = lengths.length > 0 ? Math.min(...lengths) : 0;
  let days = 0;
  let saturday = false;
  for (let offset = 0; offset < 7; offset++) {
    const day = addDays(monday, offset);
    const works = isKnown(day) ? Boolean(codeOn(day)) : series >= 6 && offset < series;
    if (!works) continue;
    days += 1;
    if (offset === 5) saturday = true;
  }
  // A duty that one person holds for the whole week (DBS) counts as soon as its weekend belongs to it, also when a
  // colleague covers single days of the week.
  return saturday && (isWeekDuty || days >= minDays);
}

const spoken = (dateKey) => `${dateKey.slice(8, 10)}.${dateKey.slice(5, 7)}.`;

/** What is still to be planned on a holiday, as one information per holiday. Returns null when nothing is missing. */
export function describeOpenHoliday({ dateKey, name, counts, required, colo = 0 }) {
  const open = Object.keys(SHIFT_WORDS)
    .map((type) => ({ type, actual: Number(counts?.[type]) || 0, required: Number(required?.[type]) || 0 }))
    .map((entry) => ({ ...entry, missing: Math.max(entry.required - entry.actual, 0) }))
    .filter((entry) => entry.missing > 0);
  if (open.length === 0 && !(colo > 0)) return null;
  const parts = open.map((entry) => `${SHIFT_WORDS[entry.type]} ${entry.missing}`);
  if (colo > 0) parts.push(`Colo ${colo}`);
  return {
    day: Number(dateKey.slice(8)), date: dateKey, shift: '', severity: 'info', type: 'holiday_open', holiday: name, open, colo,
    message: `${name} (${spoken(dateKey)}): noch von den Vorgesetzten zu planen – ${parts.join(', ')}.`,
  };
}
