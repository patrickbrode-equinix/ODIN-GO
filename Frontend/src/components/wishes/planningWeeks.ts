/* ================================================ */
/* Calendar weeks for the wish editor               */
/* Same rules as Backend/lib/planningCalendar.js:   */
/* a week is addressed by its Monday (YYYY-MM-DD),   */
/* numbers follow ISO 8601.                         */
/* ================================================ */

const DAY = 86_400_000;
const parse = (key: string) => Date.parse(`${key}T00:00:00Z`);
const format = (time: number) => new Date(time).toISOString().slice(0, 10);

export const addDays = (key: string, days: number) => format(parse(key) + days * DAY);

export function mondayOf(key: string): string {
  const time = parse(key);
  return format(time - ((new Date(time).getUTCDay() + 6) % 7) * DAY);
}

export function isoWeekOf(key: string): number {
  const thursday = addDays(mondayOf(key), 3);
  const firstMonday = mondayOf(`${thursday.slice(0, 4)}-01-04`);
  return Math.round((parse(mondayOf(key)) - parse(firstMonday)) / (7 * DAY)) + 1;
}

const german = (key: string) => `${key.slice(8, 10)}.${key.slice(5, 7)}.${key.slice(0, 4)}`;

/** "KW 9 – 01.03.2027 bis 07.03.2027" */
export function formatWeekLabel(monday: string, isGerman = true): string {
  return isGerman
    ? `KW ${isoWeekOf(monday)} – ${german(monday)} bis ${german(addDays(monday, 6))}`
    : `Week ${isoWeekOf(monday)} – ${german(monday)} to ${german(addDays(monday, 6))}`;
}

/** Mondays of all weeks that touch the month (YYYY-MM). */
export function weeksOfMonth(month: string): string[] {
  const [year, number] = month.split("-").map(Number);
  const last = format(Date.UTC(year, number, 0));
  const result: string[] = [];
  for (let monday = mondayOf(`${month}-01`); monday <= last; monday = addDays(monday, 7)) result.push(monday);
  return result;
}

/** The second month of a week that crosses a month end, otherwise null. */
export function otherMonthOfWeek(monday: string, month: string): string | null {
  const months = [monday.slice(0, 7), addDays(monday, 6).slice(0, 7)];
  return months.find((entry) => entry !== month) || null;
}
