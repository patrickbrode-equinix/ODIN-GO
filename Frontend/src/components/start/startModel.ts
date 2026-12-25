import type { ShiftOverviewEntry } from "../../api/operations";
import { getShiftColorKind, type ShiftColorKind } from "../shiftplan/shiftColors";

/* What the start page says. Pure functions: plan data in, plain words out. Shift times are Berlin wall-clock times. */

const ZONE = "Europe/Berlin";
const DAY = 86_400_000;
const pad = (n: number) => String(n).padStart(2, "0");
const zoneFormat = new Intl.DateTimeFormat("en-US", { timeZone: ZONE, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });

function zoneParts(ms: number) {
  const parts: Record<string, number> = {};
  for (const part of zoneFormat.formatToParts(ms)) if (part.type !== "literal") parts[part.type] = Number(part.value);
  return parts;
}
export function dateKey(ms: number): string { const p = zoneParts(ms); return `${p.year}-${pad(p.month)}-${pad(p.day)}`; }
export function clock(ms: number): string { const p = zoneParts(ms); return `${pad(p.hour)}:${pad(p.minute)}`; }
const utcOf = (key: string) => { const [y, m, d] = key.split("-").map(Number); return Date.UTC(y, m - 1, d); };
export const addDays = (key: string, days: number) => new Date(utcOf(key) + days * DAY).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) => Math.round((utcOf(to) - utcOf(from)) / DAY);

/** Exact instant of a Berlin wall-clock time, also around the clock change. */
export function instantOf(key: string, time: string): number {
  const [hour, minute] = time.split(":").map(Number);
  const wall = utcOf(key) + (hour * 60 + minute) * 60_000;
  const offset = (ms: number) => { const p = zoneParts(ms); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - ms; };
  return wall - offset(wall - offset(wall));
}

export function greeting(ms: number, isGerman: boolean): string {
  const hour = zoneParts(ms).hour;
  if (hour >= 5 && hour < 11) return isGerman ? "Guten Morgen" : "Good morning";
  if (hour >= 11 && hour < 17) return isGerman ? "Guten Tag" : "Good afternoon";
  if (hour >= 17 && hour < 23) return isGerman ? "Guten Abend" : "Good evening";
  return isGerman ? "Hallo" : "Hello";
}

/** "Muster, Anna" and "Anna Muster" both give "Anna"; the placeholder name gives nothing. */
export function firstNameOf(name: string): string {
  const [last, first] = name.split(/,\s*/);
  const word = (first || last || "").trim().split(/\s+/)[0] || "";
  return word === "Mitarbeiter" ? "" : word;
}

export function calendarWeek(key: string): number {
  const date = new Date(utcOf(key));
  date.setUTCDate(date.getUTCDate() + 4 - (date.getUTCDay() || 7));
  return Math.ceil(((date.getTime() - Date.UTC(date.getUTCFullYear(), 0, 1)) / DAY + 1) / 7);
}

export function dayText(key: string, isGerman: boolean, style: "long" | "short" = "long"): string {
  return new Date(utcOf(key)).toLocaleDateString(isGerman ? "de-DE" : "en-US", style === "long"
    ? { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" } : { timeZone: "UTC", weekday: "short", day: "numeric" });
}

export function relativeDay(key: string, today: string, isGerman: boolean): string {
  const days = daysBetween(today, key);
  if (days === 0) return isGerman ? "Heute" : "Today";
  if (days === 1) return isGerman ? "Morgen" : "Tomorrow";
  return dayText(key, isGerman);
}

export function span(ms: number, isGerman: boolean): string {
  const minutes = Math.max(1, Math.ceil(ms / 60_000));
  if (minutes < 60) return isGerman ? `${minutes} ${minutes === 1 ? "Minute" : "Minuten"}` : `${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
  const hours = Math.round(minutes / 60);
  return isGerman ? `${hours} ${hours === 1 ? "Stunde" : "Stunden"}` : `${hours} ${hours === 1 ? "hour" : "hours"}`;
}

/** "in 14 Stunden", from a day and a half on "in 3 Tagen". */
export function untilText(start: number, now: number, isGerman: boolean): string {
  if (start - now < 36 * 3_600_000) return `in ${span(start - now, isGerman)}`;
  const days = daysBetween(dateKey(now), dateKey(start));
  return isGerman ? `in ${days} Tagen` : `in ${days} days`;
}

export type Definition = {
  code: string; name?: string; shift_type?: string; start_time?: string | null; end_time?: string | null; start_day_offset?: number; end_day_offset?: number;
  day_overrides?: Array<{ weekday: number; start_time: string; end_time: string; start_day_offset?: number; end_day_offset?: number }>;
};
export type OwnMonth = { year: number; month: number; matched: boolean; planned: boolean; shifts: Array<{ date: string; code: string; worked: boolean }> };
export type OwnShift = { date: string; code: string; kind: ShiftColorKind; name: string; start: number | null; end: number | null };

const KIND_WORDS: Partial<Record<ShiftColorKind, [string, string, string, string]>> = {
  early: ["Frühschicht", "Early shift", "Früh", "Early"], late: ["Spätschicht", "Late shift", "Spät", "Late"], night: ["Nachtschicht", "Night shift", "Nacht", "Night"],
};
export function shiftWord(kind: ShiftColorKind, code: string, isGerman: boolean, fallback?: string): string {
  const words = KIND_WORDS[kind];
  if (!words) return fallback || code;
  if (/^H[EL]/.test(code)) return isGerman ? `Halbe ${words[0]}` : `Half ${words[1].toLowerCase()}`;
  return words[isGerman ? 0 : 1];
}
export const shortWord = (kind: ShiftColorKind, fallback: string, isGerman: boolean) => KIND_WORDS[kind]?.[isGerman ? 2 : 3] ?? fallback;

function toShift(entry: OwnMonth["shifts"][number], definitions: Definition[], isGerman: boolean): OwnShift {
  const definition = definitions.find((item) => item.code.toUpperCase() === entry.code.toUpperCase());
  const kind = getShiftColorKind(entry.code);
  const times = definition?.day_overrides?.find((item) => item.weekday === new Date(utcOf(entry.date)).getUTCDay()) ?? definition;
  const at = (time: string | null | undefined, offset = 0) => (time ? instantOf(addDays(entry.date, Number(offset)), time) : null);
  return { date: entry.date, code: entry.code, kind, name: shiftWord(kind, entry.code, isGerman, definition?.name), start: at(times?.start_time, times?.start_day_offset), end: at(times?.end_time, times?.end_day_offset) };
}

/** The running shift or the next one, across midnight, months and years. */
export function nextShift(months: OwnMonth[], definitions: Definition[], now: number, isGerman: boolean): { shift: OwnShift; running: boolean } | null {
  const today = dateKey(now);
  const shifts = months.flatMap((month) => month.shifts).filter((entry) => entry.worked).map((entry) => toShift(entry, definitions, isGerman))
    .filter((shift) => (shift.end !== null ? shift.end > now : shift.date >= today)).sort((a, b) => a.date.localeCompare(b.date));
  const shift = shifts[0];
  return shift ? { shift, running: shift.start !== null && shift.end !== null && shift.start <= now } : null;
}

export type WeekDay = { date: string; kind: ShiftColorKind | null; word: string; time: string };
export function nextDays(months: OwnMonth[], definitions: Definition[], today: string, isGerman: boolean): WeekDay[] {
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(today, i);
    const month = months.find((item) => `${item.year}-${pad(item.month)}` === date.slice(0, 7));
    const entry = month?.shifts.find((item) => item.date === date);
    if (!month?.planned) return { date, kind: null, word: isGerman ? "noch offen" : "not planned", time: "" };
    if (!entry || entry.code === "FS") return { date, kind: null, word: isGerman ? "frei" : "off", time: "" };
    if (!entry.worked) return { date, kind: "absent", word: entry.code === "URLAUB" ? (isGerman ? "Urlaub" : "Vacation") : isGerman ? "abwesend" : "absent", time: "" };
    const shift = toShift(entry, definitions, isGerman);
    return { date, kind: shift.kind, word: shortWord(shift.kind, shift.name, isGerman), time: shift.start === null ? "" : clock(shift.start) };
  });
}

/** Months needed for the running shift and the next seven days. */
export function neededMonths(today: string): Array<{ year: number; month: number }> {
  return [...new Set([addDays(today, -1), today, addDays(today, 6)].map((key) => key.slice(0, 7)))].map((key) => ({ year: Number(key.slice(0, 4)), month: Number(key.slice(5)) }));
}

export type DutyGroup = { key: string; kind: ShiftColorKind; name: string; start: number; end: number; people: string[] };
/** Early, late and night with their people; who is on duty is decided by the current time. */
export function dutyGroups(entries: ShiftOverviewEntry[], now: number, isGerman: boolean): { active: DutyGroup[]; next: DutyGroup | null } {
  const build = (rows: ShiftOverviewEntry[]) => {
    const groups = new Map<string, DutyGroup>();
    for (const row of rows) {
      const kind = getShiftColorKind(row.shiftCode);
      const key = `${KIND_WORDS[kind] ? kind : row.shiftCode}|${row.scheduledDate}`;
      const start = Date.parse(row.startsAt), end = Date.parse(row.endsAt);
      const [last, first] = row.employeeName.split(/,\s*/);
      const group = groups.get(key) ?? { key, kind, name: KIND_WORDS[kind]?.[isGerman ? 0 : 1] ?? row.shiftName, start, end, people: [] };
      group.start = Math.min(group.start, start); group.end = Math.max(group.end, end);
      group.people.push(first ? `${first} ${last}` : last);
      groups.set(key, group);
    }
    return [...groups.values()].sort((a, b) => a.start - b.start);
  };
  return { active: build(entries.filter((row) => Date.parse(row.startsAt) <= now && now < Date.parse(row.endsAt))), next: build(entries.filter((row) => Date.parse(row.startsAt) > now))[0] ?? null };
}
