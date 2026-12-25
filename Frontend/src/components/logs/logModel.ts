/* Turns the stored change logs into sentences anybody can read. Pure functions, no React. */
import type { ShiftChangeLog } from "../../api/history";
import type { AuditLogEntry } from "../../api/operations";
import type { SettingsAuditEntry } from "../../api/settingsAudit";
import { describeAudit } from "../../utils/auditWords";
import { spokenName } from "../operations/meetingModel";
import { ACTION_STATUS, ESCALATION_STATUS, IDEA_STATUS, NOTE_STATUS, say, type Words } from "../operations/opsModel";

/** before/after are null when nothing readable was stored. */
export interface LogLine { id: number; at: string; who: string; text: string; before: string | null; after: string | null }
type NameOf = (id: number) => string | undefined;

const DOMAIN: Record<string, Words> = {
  kpi_value: { de: "einen Wert der Kennzahl", en: "a value of the key figure" }, kpi_definition: { de: "die Kennzahl", en: "the key figure" }, kpi_comparison: { de: "den Vergleich", en: "the comparison" },
  escalation: { de: "das Problem", en: "the problem" }, weekly_action: { de: "die Aufgabe", en: "the task" }, idea: { de: "die Idee", en: "the idea" }, handover: { de: "den Hinweis", en: "the note" },
  meeting: { de: "das Meeting-Thema", en: "the meeting topic" }, display_profile: { de: "die TV-Ansicht", en: "the TV view" }, tv_access: { de: "den TV-Zugang", en: "the TV access" },
};
const ACTION: Record<string, Words> = {
  create: { de: "angelegt", en: "created" }, update: { de: "geändert", en: "changed" }, delete: { de: "gelöscht", en: "deleted" }, hard_delete: { de: "endgültig gelöscht", en: "deleted for good" },
  publish: { de: "für alle sichtbar gemacht", en: "made visible to everybody" }, status_change: { de: "auf einen neuen Stand gesetzt", en: "set to a new status" }, archive: { de: "abgelegt", en: "archived" },
};
const STATUS: Record<string, Record<string, Words>> = { escalation: ESCALATION_STATUS, weekly_action: ACTION_STATUS, idea: IDEA_STATUS, handover: NOTE_STATUS, meeting: { open: { de: "Offen", en: "Open" }, done: { de: "Erledigt", en: "Done" } } };
const WEEKDAYS: Words[] = [["Sonntag", "Sunday"], ["Montag", "Monday"], ["Dienstag", "Tuesday"], ["Mittwoch", "Wednesday"], ["Donnerstag", "Thursday"], ["Freitag", "Friday"], ["Samstag", "Saturday"]].map(([de, en]) => ({ de, en }));

/** Technical accounts and missing names become words. */
export function actorName(actor: string | null | undefined, de: boolean): string {
  const name = String(actor || "").trim();
  if (/^admin(@|$)/i.test(name)) return de ? "Administration" : "Administration";
  if (!name || name === "Unknown") return de ? "Unbekannte Person" : "Unknown person";
  return spokenName(name);
}

export function shiftWord(code: string | null | undefined, de: boolean): string {
  const value = String(code || "").trim().toUpperCase();
  if (!value || value === "FS") return de ? "Frei" : "Free";
  if (value === "ABW") return de ? "Abwesend" : "Absent";
  if (value === "S" || value === "KRANK") return de ? "Krank" : "Sick";
  if (value === "SEMINAR") return de ? "Seminar" : "Training";
  const kind = value.startsWith("E") ? (de ? "Früh" : "Early") : value.startsWith("L") ? (de ? "Spät" : "Late") : value.startsWith("N") ? (de ? "Nacht" : "Night") : "";
  return kind ? `${kind} (${value})` : value;
}

const calendarDay = (value: string, de: boolean) => new Date(value.length === 10 ? `${value}T12:00:00Z` : value)
  .toLocaleDateString(de ? "de-DE" : "en-GB", { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Europe/Berlin" });

export function shiftLine(entry: ShiftChangeLog, de: boolean): LogLine {
  const who = actorName(entry.changed_by, de);
  const person = spokenName(entry.employee_name);
  const day = calendarDay(String(entry.date), de);
  return {
    id: entry.id, at: entry.created_at, who, before: shiftWord(entry.old_value, de), after: shiftWord(entry.new_value, de),
    text: de ? `hat die Schicht von ${person} am ${day} geändert` : `changed the shift of ${person} on ${day}`,
  };
}

/** Simple values and lists are shown; larger packages of settings return null, the sentence names them. */
export function settingValue(raw: string | null, key: string, de: boolean, nameOf: NameOf): string | null {
  if (raw === null || raw === "") return de ? "nicht festgelegt" : "not set";
  let value: unknown = raw;
  try { value = JSON.parse(raw); } catch { /* plain text */ }
  if (value === true || value === false) return value ? (de ? "an" : "on") : (de ? "aus" : "off");
  if (typeof value === "number") return value.toLocaleString(de ? "de-DE" : "en-GB");
  if (typeof value === "string") return value === "SEVEN_DAY" ? (de ? "7 Nächte am Stück" : "7 nights in a row") : /_mode$/.test(key) ? null : value;
  if (!Array.isArray(value) || value.some((item) => item !== null && typeof item === "object")) return null;
  if (value.length === 0) return de ? "nichts ausgewählt" : "nothing selected";
  return value.map((item) => {
    if (/(colleagues|user_ids)$/.test(key)) return nameOf(Number(item)) ? spokenName(nameOf(Number(item))!) : de ? "unbekannte Person" : "unknown person";
    if (/(days|weekdays)$/.test(key) && WEEKDAYS[Number(item)]) return say(de, WEEKDAYS[Number(item)]);
    return /_shifts$/.test(key) ? shiftWord(String(item), de) : String(item);
  }).join(", ");
}

export function settingLine(entry: SettingsAuditEntry, de: boolean, nameOf: NameOf): LogLine {
  const what = describeAudit(entry, de, (id) => { const name = nameOf(id); return name && spokenName(name); });
  const activated = /^draft:\d+\.activate$/.test(entry.setting_key);
  const before = activated ? null : settingValue(entry.old_value, entry.setting_key, de, nameOf);
  const after = activated ? null : settingValue(entry.new_value, entry.setting_key, de, nameOf);
  // Only a complete pair helps; half a pair would look as if something was missing.
  const isPair = before !== null && after !== null;
  return { id: entry.id, at: entry.created_at, who: actorName(entry.changed_by, de), text: `${de ? "hat geändert" : "changed"}: ${what}`, before: isPair ? before : null, after: isPair ? after : null };
}

const record = (value: unknown) => (value && typeof value === "object" ? value as Record<string, unknown> : {});

export function operationsLine(entry: AuditLogEntry, de: boolean, kpiName: NameOf = () => undefined): LogLine {
  const old = record(entry.oldValue);
  const next = record(entry.newValue);
  const name = String(next.title || next.name || old.title || old.name || kpiName(Number(next.kpiId ?? old.kpiId)) || "");
  const what = DOMAIN[entry.domain] ? say(de, DOMAIN[entry.domain]) : entry.domain;
  const done = ACTION[entry.action] ? say(de, ACTION[entry.action]) : de ? "geändert" : "changed";
  const quoted = name ? (de ? ` „${name}“` : ` “${name}”`) : "";
  const status = (value: unknown) => { const words = STATUS[entry.domain]?.[String(value)]; return words ? say(de, words) : null; };
  let before = old.status !== next.status ? status(old.status) : null;
  let after = before && next.status ? status(next.status) : null;
  if (!after) before = null;
  if (entry.domain === "kpi_value") {
    const number = next.value ?? old.value;
    after = number === undefined || number === null ? null : `${de ? "Wert" : "Value"}: ${Number(number).toLocaleString(de ? "de-DE" : "en-GB")}`;
  }
  return { id: entry.id, at: entry.createdAt, who: actorName(entry.actor, de), text: de ? `hat ${what}${quoted} ${done}` : `${done}: ${what}${quoted}`, before, after };
}

/** Every word must occur in the name of the acting person, in the sentence or in the values. */
export function filterLines(lines: LogLine[], search: string): LogLine[] {
  const words = search.toLocaleLowerCase("de-DE").split(/\s+/).filter(Boolean);
  return words.length === 0 ? lines : lines.filter((line) => {
    const text = `${line.who} ${line.text} ${line.before ?? ""} ${line.after ?? ""}`.toLocaleLowerCase("de-DE");
    return words.every((word) => text.includes(word));
  });
}

/** Start of the period as a moment; 0 days means everything, 1 means today. */
export function periodStart(days: number, now = new Date()): string | undefined {
  if (days === 0) return undefined;
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1)).toISOString();
}
