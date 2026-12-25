import type { Words } from "../operations/opsModel";

/* Rules of the pages "Übergabe" and "Andere Teams". Pure functions, no React. */
export type Direction = "early_to_late" | "late_to_night" | "night_to_early";
export type Topic = "general_information" | "incidents" | "cross_connect" | "trouble_ticket" | "smart_hand";
export type Status = "open" | "closed";
export type Team = "frost" | "tfm" | "other";
export type Shift = "early" | "late" | "night";

export interface BaseEntry {
  id: number; ticketNumber: string; customerName: string; notes: string; status: Status;
  createdByName: string; createdAt: string; updatedByName?: string; updatedAt?: string | null;
}
export interface Handover extends BaseEntry { handoverAt: string; direction: Direction; category: Topic }
export interface TeamHandover extends BaseEntry { team: Team }

export const DIRECTIONS: Direction[] = ["early_to_late", "late_to_night", "night_to_early"];
export const FROM_TO: Record<Direction, { from: Shift; to: Shift }> = {
  early_to_late: { from: "early", to: "late" }, late_to_night: { from: "late", to: "night" }, night_to_early: { from: "night", to: "early" },
};
export const SHIFT_WORDS: Record<Shift, Words & { full: Words }> = {
  early: { de: "Früh", en: "Early", full: { de: "Frühschicht", en: "early shift" } },
  late: { de: "Spät", en: "Late", full: { de: "Spätschicht", en: "late shift" } },
  night: { de: "Nacht", en: "Night", full: { de: "Nachtschicht", en: "night shift" } },
};
export const TOPICS: Topic[] = ["general_information", "incidents", "trouble_ticket", "cross_connect", "smart_hand"];
/** The server stores ticket number and customer for these topics only, and needs both. */
export const TICKET_TOPICS = new Set<Topic>(["cross_connect", "trouble_ticket", "smart_hand"]);
export const TEAMS: Team[] = ["frost", "tfm", "other"];
export const TEAM_WORDS: Record<Team, Words & { at: Words }> = {
  frost: { de: "FROST", en: "FROST", at: { de: "Liegt bei FROST", en: "With FROST" } },
  tfm: { de: "TFM", en: "TFM", at: { de: "Liegt bei TFM", en: "With TFM" } },
  other: { de: "Anderes Team", en: "Another team", at: { de: "Liegt bei einem anderen Team", en: "With another team" } },
};
/** The server cuts longer texts, so the form stops before that. */
export const NOTES_MAX = 8000;

const minutesOf = (now: Date) => now.getHours() * 60 + now.getMinutes();
/** Who hands over at this time? Early goes home until 16:00, late at 22:00, night at 06:45. */
export function directionAt(now: Date): Direction {
  const minutes = minutesOf(now);
  if (minutes >= 420 && minutes < 960) return "early_to_late";
  return minutes >= 960 && minutes < 1350 ? "late_to_night" : "night_to_early";
}
/** Who reads now? A shift is served from half an hour before it starts. */
export function readingShift(now: Date): Shift {
  const minutes = minutesOf(now);
  if (minutes >= 360 && minutes < 750) return "early";
  return minutes >= 750 && minutes < 1245 ? "late" : "night";
}

/** "Worum geht es" and "Was ist zu tun" share the one text field of the database. */
export function joinNotes(about: string, todo: string, isGerman: boolean): string {
  return todo.trim() ? `${about.trim()}\n\n${isGerman ? "Zu tun" : "To do"}: ${todo.trim()}` : about.trim();
}
export function splitNotes(notes: string): { about: string; todo: string } {
  const match = /\n\n(?:Zu tun|To do): ([\s\S]*)$/.exec(notes);
  return match ? { about: notes.slice(0, match.index), todo: match[1] } : { about: notes, todo: "" };
}

const RANK: Record<Topic, number> = { incidents: 0, trouble_ticket: 1, cross_connect: 2, smart_hand: 2, general_information: 3 };
/** What the shift on duty has just been given, and what is still open from before. Incidents first, then newest. */
export function splitForShift(entries: Handover[], now: Date): { mine: Handover[]; rest: Handover[] } {
  const shift = readingShift(now);
  const isMine = (entry: Handover) => FROM_TO[entry.direction].to === shift && Math.abs(now.getTime() - Date.parse(entry.handoverAt)) < 20 * 3_600_000;
  const sorted = [...entries].sort((a, b) => RANK[a.category] - RANK[b.category] || Date.parse(b.handoverAt) - Date.parse(a.handoverAt));
  return { mine: sorted.filter(isMine), rest: sorted.filter((entry) => !isMine(entry)) };
}

export type Period = "all" | "today" | "week" | "month" | "day";
export function dayKey(value: string | Date): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
export function inPeriod(value: string, period: Period, day: string, now: Date): boolean {
  if (period === "all" || (period === "day" && !day)) return true;
  const key = dayKey(value);
  if (period === "day") return key === day;
  if (period === "today") return key === dayKey(now);
  return key >= dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - (period === "week" ? 6 : 29)));
}
/** Every typed word has to appear somewhere in the entry. */
export function matches(query: string, parts: Array<string | null | undefined>): boolean {
  const text = parts.filter(Boolean).join(" ").toLowerCase();
  return query.toLowerCase().split(/\s+/).every((word) => text.includes(word));
}
/** Value for <input type="datetime-local"> in local time. */
export function toLocalInput(value: string | Date): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : `${dayKey(date)}T${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}
