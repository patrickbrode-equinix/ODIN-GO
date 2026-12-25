import { dayWord, say, type Tone, type Words } from "../operations/opsModel";

/* Rules and sentences of the notification page, without any interface. */

export type Recipient = { id: number; displayName: string; email?: string | null };
export type Recurrence = "once" | "daily" | "weekly" | "monthly";
export type NoticeKind = "notification" | "instruction";
export type Notice = {
  id: number;
  title: string;
  body: string;
  recurrence: Recurrence;
  active: boolean;
  start_at?: string | null;
  end_at?: string | null;
  created_at: string;
  created_by: string | null;
  created_by_user_id?: number | null;
  notification_kind: NoticeKind;
  recipients?: Recipient[];
};

export type Draft = {
  kind: NoticeKind;
  title: string;
  body: string;
  audience: "all" | "some";
  recipientIds: number[];
  recurrence: Recurrence;
  /** Value of the date and time field; empty means right away. */
  start: string;
  later: boolean;
  /** Last day (YYYY-MM-DD), empty means no end. */
  lastDay: string;
};

export const EMPTY_DRAFT: Draft = { kind: "notification", title: "", body: "", audience: "all", recipientIds: [], recurrence: "once", start: "", later: false, lastDay: "" };

export const KIND_WORDS: Record<NoticeKind, Words> = {
  notification: { de: "Mitteilung", en: "Notification" },
  instruction: { de: "Anweisung", en: "Instruction" },
};
export const RECURRENCE_WORDS: Record<Recurrence, Words> = {
  once: { de: "Einmal", en: "Once" },
  daily: { de: "Jeden Tag", en: "Every day" },
  weekly: { de: "Jede Woche", en: "Every week" },
  monthly: { de: "Jeden Monat", en: "Every month" },
};
export const RECURRENCE_HINTS: Record<Recurrence, Words> = {
  once: { de: "Jede Person sieht sie ein Mal.", en: "Each person sees it one time." },
  daily: { de: "Sie erscheint jeden Tag neu, auch am Wochenende.", en: "It appears again every day, weekends included." },
  weekly: { de: "Nach dem ersten Mal erscheint sie jeden Montag neu.", en: "After the first time it appears again every Monday." },
  monthly: { de: "Nach dem ersten Mal erscheint sie am Ersten jedes Monats neu.", en: "After the first time it appears again on the first of every month." },
};

/** Id of the signed-in person. The signature is checked by the server, here it only sorts the list. */
export function userIdFromToken(token: string | null | undefined): number | null {
  try {
    const part = String(token || "").split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const id = Number(JSON.parse(atob(part)).userId);
    return Number.isInteger(id) && id > 0 ? id : null;
  } catch {
    return null;
  }
}

export type Phase = "running" | "planned" | "ended" | "off";
export function phaseOf(item: Notice, now = new Date()): Phase {
  if (!item.active) return "off";
  if (item.start_at && new Date(item.start_at) > now) return "planned";
  if (item.end_at && new Date(item.end_at) < now) return "ended";
  return "running";
}
export const PHASE_WORDS: Record<Phase, Words & { tone: Tone }> = {
  running: { de: "Läuft", en: "Running", tone: "good" },
  planned: { de: "Geplant", en: "Planned", tone: "info" },
  ended: { de: "Beendet", en: "Ended", tone: "neutral" },
  off: { de: "Ausgeschaltet", en: "Switched off", tone: "neutral" },
};

/** Without recipients a notification is meant for everybody. */
export const isForPerson = (item: Notice, personId: number | null) =>
  !item.recipients?.length || (personId !== null && item.recipients.some((person) => person.id === personId));

/** What a reader gets to see: meant for them, already started and not withdrawn. */
export function inboxOf(items: Notice[], personId: number | null, now = new Date()): Notice[] {
  return items.filter((item) => isForPerson(item, personId) && !["off", "planned"].includes(phaseOf(item, now)));
}

const NEW_DAYS = 2;
/** New = not confirmed yet. With popups switched off the server keeps no such list, then the age decides. */
export function isNew(item: Notice, unread: Set<number>, popupsOn: boolean, now = new Date()): boolean {
  if (popupsOn) return unread.has(item.id);
  return now.getTime() - new Date(item.start_at || item.created_at).getTime() < NEW_DAYS * 86_400_000;
}

/* ---------------------------------------------------------------- */
/* Writing                                                          */
/* ---------------------------------------------------------------- */

export const startOf = (draft: Draft): Date | null => (draft.later && draft.start ? new Date(draft.start) : null);
export const endOf = (draft: Draft): Date | null => (draft.lastDay ? new Date(`${draft.lastDay}T23:59:59`) : null);

export type DraftProblem = { field: "title" | "recipients" | "start" | "lastDay"; text: Words };
export function firstProblem(draft: Draft, now = new Date()): DraftProblem | null {
  if (!draft.title.trim()) return { field: "title", text: { de: "Schreib zuerst eine Überschrift.", en: "Write a heading first." } };
  if (draft.audience === "some" && draft.recipientIds.length === 0) return { field: "recipients", text: { de: "Wähle mindestens eine Person aus oder nimm „Alle“.", en: "Choose at least one person or take “Everybody”." } };
  const start = startOf(draft);
  if (draft.later && (!start || Number.isNaN(start.getTime()))) return { field: "start", text: { de: "Wähle Tag und Uhrzeit.", en: "Choose a day and a time." } };
  if (start && start <= now) return { field: "start", text: { de: "Dieser Zeitpunkt ist schon vorbei. Wähle einen späteren oder nimm „Sofort“.", en: "This moment has passed. Choose a later one or take “Right away”." } };
  const end = endOf(draft);
  if (end && end <= (start || now)) return { field: "lastDay", text: { de: "Der letzte Tag liegt vor dem Beginn.", en: "The last day is before the start." } };
  return null;
}

export function peopleWord(count: number, isGerman: boolean): string {
  if (isGerman) return count === 1 ? "1 Person" : `${count} Personen`;
  return count === 1 ? "1 person" : `${count} people`;
}

function audiencePhrase(names: string[], all: boolean, total: number, isGerman: boolean): string {
  if (all) return isGerman ? `an alle ${peopleWord(total, true)}` : `to all ${peopleWord(total, false)}`;
  const to = isGerman ? "an" : "to";
  if (names.length === 1) return `${to} ${names[0]}`;
  if (names.length <= 3) return `${to} ${names.slice(0, -1).join(", ")} ${isGerman ? "und" : "and"} ${names[names.length - 1]}`;
  return `${to} ${peopleWord(names.length, isGerman)}`;
}

const longDay = (date: Date, isGerman: boolean) => date.toLocaleDateString(isGerman ? "de-DE" : "en-US", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
export const clock = (date: Date, isGerman: boolean) => date.toLocaleTimeString(isGerman ? "de-DE" : "en-US", { hour: "2-digit", minute: "2-digit" });

/** One sentence that says exactly what will happen: when, to whom and how often. */
export function sendSentence(draft: Draft, everybody: Recipient[], isGerman: boolean): string {
  const names = everybody.filter((person) => draft.recipientIds.includes(person.id)).map((person) => person.displayName);
  const all = draft.audience === "all";
  if (!all && names.length === 0) return isGerman ? "Es ist noch niemand ausgewählt." : "Nobody is chosen yet.";
  const who = audiencePhrase(names, all, everybody.length, isGerman);
  const start = startOf(draft);
  if (draft.later && !start) return isGerman ? `Geht ${who}. Der Zeitpunkt fehlt noch.` : `Goes ${who}. The time is still missing.`;
  const moment = start ? (isGerman ? `${longDay(start, true)}, um ${clock(start, true)} Uhr` : `${longDay(start, false)}, at ${clock(start, false)}`) : "";
  const end = endOf(draft);
  const last = end ? (isGerman ? ` Letzter Tag ist ${longDay(end, true)}.` : ` The last day is ${longDay(end, false)}.`) : "";
  const at = moment ? (isGerman ? `am ${moment}` : `on ${moment}`) : (isGerman ? "sofort" : "right away");
  const text = isGerman
    ? {
        once: `Geht ${at} einmal ${who}.`,
        daily: `Geht ${moment ? `ab ${moment}` : "ab sofort"} jeden Tag ${who}.`,
        weekly: `Geht ${at} ${who} und danach jeden Montag wieder.`,
        monthly: `Geht ${at} ${who} und danach am Ersten jedes Monats wieder.`,
      }
    : {
        once: `Goes ${who} once, ${at}.`,
        daily: `Goes ${who} every day, starting ${at}.`,
        weekly: `Goes ${who} ${at} and then again every Monday.`,
        monthly: `Goes ${who} ${at} and then again on the first of every month.`,
      };
  return text[draft.recurrence] + last;
}

/** An empty list means "everybody" for the server, so a draft without a choice must never get here. */
export function toRequest(draft: Draft) {
  return {
    title: draft.title.trim(),
    body: draft.body.trim(),
    recurrence: draft.recurrence,
    notificationKind: draft.kind,
    recipientUserIds: draft.audience === "all" ? [] : draft.recipientIds,
    startAt: startOf(draft)?.toISOString() ?? null,
    endAt: endOf(draft)?.toISOString() ?? null,
  };
}

/** "heute, 09:19" or the full date for anything from another year. */
export function momentWord(value: string, isGerman: boolean, now = new Date()): string {
  const date = new Date(value);
  const day = date.getFullYear() === now.getFullYear() || Math.abs(date.getTime() - now.getTime()) < 172_800_000
    ? dayWord(date.toISOString(), isGerman, now)
    : date.toLocaleDateString(isGerman ? "de-DE" : "en-US", { day: "2-digit", month: "2-digit", year: "numeric" });
  return `${day}, ${clock(date, isGerman)}`;
}

export const audienceWord = (item: Notice, isGerman: boolean) => {
  const people = item.recipients || [];
  if (people.length === 0) return say(isGerman, { de: "alle", en: "everybody" });
  return people.length <= 3 ? people.map((person) => person.displayName).join(", ") : peopleWord(people.length, isGerman);
};
