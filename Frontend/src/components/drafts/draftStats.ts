/* ------------------------------------------------------------------ */
/* Statistics of a draft: who works how much, which shifts, how many    */
/* weekends and holidays. Pure functions on the plan cells, so the      */
/* numbers follow every change at once.                                 */
/* ------------------------------------------------------------------ */

export type ShiftKind = "early" | "late" | "night" | "special";
export const SHIFT_KINDS: ShiftKind[] = ["early", "late", "night", "special"];

export interface StatsMonth {
  id: number;
  month: string; // YYYY-MM
  shifts: Array<{ employee_name: string; day: number; shift_code: string }>;
  hours: Record<string, { target: number; actual: number }>;
  types: Record<string, string>;
  /** People without regular planning: listed, but not part of averages. */
  excluded: string[];
  absences: Array<{ employee_name: string; start_date: string; end_date: string }>;
  holidays: Record<string, string>;
}

export interface PersonStats {
  name: string;
  comparable: boolean;
  shifts: number;
  early: number;
  late: number;
  night: number;
  special: number;
  /** Weekends with at least one shift on Saturday or Sunday. */
  weekends: number;
  saturdays: number;
  sundays: number;
  weekendEarly: number;
  weekendLate: number;
  weekendNight: number;
  holidays: number;
  holidayNames: string[];
  absentDays: number;
  actual: number;
  target: number;
  balance: number;
  /** Weekends in a row (longest stretch). */
  weekendRun: number;
}

export type StatKey = "shifts" | "weekends" | "holidays" | "night" | "late" | "early" | "balance";
export interface HolidayUse { date: string; name: string; people: Array<{ name: string; code: string }> }
export interface DraftStats { people: PersonStats[]; holidays: HolidayUse[]; months: string[]; weekendCount: number }

const pad = (value: number) => String(value).padStart(2, "0");
const DAY = 86_400_000;
const serial = (key: string) => Math.round(Date.UTC(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, Number(key.slice(8, 10))) / DAY);
const weekdayOf = (day: number) => (((day + 4) % 7) + 7) % 7; // 1970-01-01 was a Thursday
const daysIn = (month: string) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate();

function longestRun(weeks: Set<number>): number {
  let longest = 0;
  for (const week of weeks) {
    if (weeks.has(week - 7)) continue;
    let length = 1;
    while (weeks.has(week + 7 * length)) length += 1;
    longest = Math.max(longest, length);
  }
  return longest;
}

export function buildDraftStats(months: StatsMonth[]): DraftStats {
  const people = new Map<string, PersonStats & { weeks: Set<number> }>();
  const holidays: HolidayUse[] = [];
  const saturdays = new Set<number>();
  const person = (name: string) => {
    let entry = people.get(name);
    if (!entry) {
      entry = { name, comparable: true, shifts: 0, early: 0, late: 0, night: 0, special: 0, weekends: 0, saturdays: 0, sundays: 0, weekendEarly: 0, weekendLate: 0, weekendNight: 0, holidays: 0, holidayNames: [], absentDays: 0, actual: 0, target: 0, balance: 0, weekendRun: 0, weeks: new Set() };
      people.set(name, entry);
    }
    return entry;
  };
  for (const plan of months) {
    const days = daysIn(plan.month);
    const first = serial(`${plan.month}-01`);
    for (let day = 0; day < days; day += 1) {
      const weekday = weekdayOf(first + day);
      if (weekday === 6) saturdays.add(first + day);
      if (weekday === 0) saturdays.add(first + day - 1);
    }
    const used = new Map(Object.entries(plan.holidays).sort(([a], [b]) => a.localeCompare(b)).map(([date, name]) => [date, { date, name, people: [] as HolidayUse["people"] }]));
    for (const name of Object.keys(plan.hours)) {
      const entry = person(name);
      entry.actual += plan.hours[name].actual;
      entry.target += plan.hours[name].target;
    }
    for (const shift of plan.shifts) {
      const code = String(shift.shift_code || "").trim().toUpperCase();
      const kind = plan.types[code] as ShiftKind | undefined;
      const entry = person(shift.employee_name);
      if (!kind || !SHIFT_KINDS.includes(kind)) continue; // free, absent, seminar
      const day = first + shift.day - 1;
      const weekday = weekdayOf(day);
      entry.shifts += 1;
      entry[kind] += 1;
      if (weekday === 6 || weekday === 0) {
        if (weekday === 6) entry.saturdays += 1; else entry.sundays += 1;
        if (kind === "early") entry.weekendEarly += 1;
        if (kind === "late") entry.weekendLate += 1;
        if (kind === "night") entry.weekendNight += 1;
        entry.weeks.add(weekday === 6 ? day : day - 1);
      }
      const holiday = used.get(`${plan.month}-${pad(shift.day)}`);
      if (holiday) {
        entry.holidays += 1;
        entry.holidayNames.push(holiday.name);
        holiday.people.push({ name: shift.employee_name, code });
      }
    }
    for (const absence of plan.absences) {
      const entry = people.get(absence.employee_name);
      if (!entry) continue;
      const from = Math.max(serial(absence.start_date), first);
      const to = Math.min(serial(absence.end_date), first + days - 1);
      if (to >= from) entry.absentDays += to - from + 1;
    }
    holidays.push(...used.values());
  }
  for (const plan of months) for (const name of plan.excluded) { const entry = people.get(name); if (entry) entry.comparable = false; }
  return {
    months: months.map((plan) => plan.month),
    weekendCount: saturdays.size,
    holidays,
    people: [...people.values()].map(({ weeks, ...entry }) => ({
      ...entry,
      weekends: weeks.size,
      weekendRun: longestRun(weeks),
      actual: Math.round(entry.actual * 10) / 10,
      target: Math.round(entry.target * 10) / 10,
      balance: Math.round((entry.actual - entry.target) * 10) / 10,
    })).sort((left, right) => left.name.localeCompare(right.name, "de")),
  };
}

export interface Summary { average: number; min: number; max: number; most: string[]; least: string[]; total: number; count: number }

/** Average, highest and lowest value among everybody who is planned regularly. */
export function summarize(people: PersonStats[], key: StatKey): Summary | null {
  const group = people.filter((person) => person.comparable);
  if (group.length === 0) return null;
  const values = group.map((person) => person[key]);
  const total = values.reduce((sum, value) => sum + value, 0);
  const min = Math.min(...values);
  const max = Math.max(...values);
  return {
    average: total / group.length, min, max, total, count: group.length,
    most: group.filter((person) => person[key] === max).map((person) => person.name),
    least: group.filter((person) => person[key] === min).map((person) => person.name),
  };
}

/** How even is a distribution? Judged by the distance between the busiest person and the average. */
export function evenness(summary: Summary | null, key: StatKey): "even" | "uneven" | "very_uneven" | null {
  if (!summary || summary.count < 2) return null;
  const off = Math.max(summary.max - summary.average, summary.average - summary.min);
  const steps: Partial<Record<StatKey, [number, number]>> = { weekends: [1, 2], holidays: [1, 2], shifts: [3, 6], balance: [10, 24] };
  const limit = steps[key];
  if (!limit) return null; // nights and late shifts follow personal wishes: an uneven number is intended there
  return off <= limit[0] ? "even" : off <= limit[1] ? "uneven" : "very_uneven";
}

/** "Sherzai, Mustafa" and "Mustafa Sherzai" are the same person. */
export function sameName(left: string, right: string): boolean {
  const key = (value: string) => value.toLocaleLowerCase("de-DE").replace(/,/g, " ").trim().split(/\s+/).sort().join(" ");
  return key(left) !== "" && key(left) === key(right);
}
