import { AlertTriangle, Lightbulb, ListChecks, Megaphone, type LucideIcon } from "lucide-react";
import {
  adminCreateEscalation, adminCreateHandover, adminCreateIdea, adminCreateWeeklyAction, adminDeleteEscalation, adminDeleteHandover, adminDeleteIdea,
  adminDeleteWeeklyAction, adminListEscalationLevels, adminListEscalations, adminListHandovers, adminListIdeaCategories, adminListIdeas,
  adminListWeeklyActions, adminUpdateEscalation, adminUpdateHandover, adminUpdateIdea, adminUpdateWeeklyAction, readEscalations, readWeeklyActions,
  type Priority,
} from "../../api/operations";
import { ACTION_STATUS, ESCALATION_STATUS, IDEA_STATUS, NOTE_CATEGORY, NOTE_STATUS, type Tone, type Words } from "./opsModel";

/* ------------------------------------------------------------------ */
/* Problems, tasks, ideas and notes work the same way: a list, one      */
/* button to add, one status. What differs is described here.           */
/* ------------------------------------------------------------------ */

export type EntryKindId = "problems" | "tasks" | "ideas" | "notes";

export interface Entry {
  id: number;
  title: string;
  status: string;
  priority?: Priority;
  overdue?: boolean;
  /** Missing for people without admin rights: their lists do not contain it. */
  createdAt?: string;
  createdBy?: string;
  employeeIds?: number[];
  [key: string]: unknown;
}

export interface EntryField {
  key: string;
  label: Words;
  hint?: Words;
  type: "text" | "area" | "date" | "endOfDay" | "priority" | "choice" | "person" | "people" | "toggle";
  required?: Words;
  max?: number;
  options?: Array<{ value: string; label: Words; numeric?: boolean }>;
  /** Hidden under "Weitere Angaben". */
  more?: boolean;
}

export interface EntryKind {
  id: EntryKindId;
  icon: LucideIcon;
  title: Words;
  text: Words;
  add: Words;
  edit: Words;
  empty: Words;
  emptyText: Words;
  statuses: Record<string, Words & { tone: Tone; done?: boolean }>;
  /** Everybody may add and change; otherwise only the Operations administration. */
  open: boolean;
  /** Longer texts shown in the list, with a short lead-in. */
  texts: Array<{ key: string; lead?: Words }>;
  dateKey?: string;
  dateLead?: Words;
  blank: Record<string, unknown>;
  fields: EntryField[];
  list: (admin: boolean, surface: "extension" | "web") => Promise<Entry[]>;
  options?: () => Promise<Record<string, NonNullable<EntryField["options"]>>>;
  create: (input: Record<string, unknown>) => Promise<unknown>;
  update: (id: number, input: Record<string, unknown>) => Promise<unknown>;
  remove: (id: number) => Promise<unknown>;
}

const TITLE_NEEDED: Words = { de: "Bitte einen kurzen Titel eingeben.", en: "Please enter a short title." };
const ON_TV: EntryField = { key: "visibilityTv", type: "toggle", label: { de: "Auf dem TV-Bildschirm zeigen", en: "Show on the TV screen" } };
const RESPONSIBLE: EntryField = { key: "responsibleUserId", type: "person", more: true, label: { de: "Wer kümmert sich?", en: "Who takes care of it?" } };
const PRIORITY: EntryField = { key: "priority", type: "priority", label: { de: "Wie eilig ist es?", en: "How urgent is it?" } };

/** The API types are precise per kind; the board only needs what all kinds share. */
const asEntries = (promise: Promise<unknown>) => promise as Promise<Entry[]>;

export const ENTRY_KINDS: Record<EntryKindId, EntryKind> = {
  problems: {
    id: "problems", icon: AlertTriangle, open: false, statuses: ESCALATION_STATUS,
    title: { de: "Probleme", en: "Problems" },
    text: { de: "Was läuft nicht und wobei brauchen wir Hilfe? Offene Punkte stehen oben.", en: "What is not working and where do we need help? Open items come first." },
    add: { de: "Problem melden", en: "Report a problem" }, edit: { de: "Problem ändern", en: "Change problem" },
    empty: { de: "Keine offenen Probleme", en: "No open problems" }, emptyText: { de: "Gerade gibt es nichts, wobei Hilfe nötig ist.", en: "There is nothing that needs help right now." },
    texts: [{ key: "problemDescription" }, { key: "supportNeeded", lead: { de: "Hilfe nötig", en: "Help needed" } }],
    dateKey: "targetDate", dateLead: { de: "Lösen bis", en: "Solve by" },
    blank: { title: "", problemDescription: "", supportNeeded: "", priority: "normal", targetDate: "", visibilityTv: false, responsibleUserId: "", levelId: "", category: "", nextUpdateDue: "" },
    fields: [
      { key: "title", type: "text", max: 160, required: TITLE_NEEDED, label: { de: "Worum geht es?", en: "What is it about?" }, hint: { de: "Ein kurzer Satz, zum Beispiel „Aufzug B ist ausgefallen“.", en: "One short sentence, for example “Lift B is out of order”." } },
      { key: "problemDescription", type: "area", required: { de: "Bitte beschreiben, was passiert ist.", en: "Please describe what happened." }, label: { de: "Was ist passiert?", en: "What happened?" } },
      { key: "supportNeeded", type: "area", label: { de: "Welche Hilfe brauchen wir?", en: "Which help do we need?" } },
      PRIORITY,
      { key: "targetDate", type: "date", label: { de: "Bis wann soll es gelöst sein?", en: "When should it be solved?" } },
      ON_TV,
      RESPONSIBLE,
      { key: "levelId", type: "choice", more: true, label: { de: "Eskalationsstufe", en: "Escalation level" } },
      { key: "category", type: "text", max: 80, more: true, label: { de: "Bereich", en: "Area" } },
      { key: "nextUpdateDue", type: "endOfDay", more: true, label: { de: "Nächster Zwischenstand", en: "Next update" } },
    ],
    list: (admin, surface) => asEntries(admin ? adminListEscalations() : readEscalations(surface)),
    options: async () => ({ levelId: (await adminListEscalationLevels()).map((level) => ({ value: String(level.id), numeric: true, label: { de: level.label, en: level.label } })) }),
    create: adminCreateEscalation, update: adminUpdateEscalation, remove: adminDeleteEscalation,
  },
  tasks: {
    id: "tasks", icon: ListChecks, open: false, statuses: ACTION_STATUS,
    title: { de: "Aufgaben", en: "Tasks" },
    text: { de: "Wer erledigt was bis wann? Überfällige Aufgaben stehen oben.", en: "Who does what by when? Overdue tasks come first." },
    add: { de: "Neue Aufgabe", en: "New task" }, edit: { de: "Aufgabe ändern", en: "Change task" },
    empty: { de: "Keine offenen Aufgaben", en: "No open tasks" }, emptyText: { de: "Alles erledigt.", en: "All done." },
    texts: [{ key: "description" }, { key: "expectedResult", lead: { de: "Fertig, wenn", en: "Done when" } }],
    dateKey: "dueDate", dateLead: { de: "Fällig", en: "Due" },
    blank: { title: "", description: "", employeeIds: [], dueDate: "", priority: "normal", visibilityTv: true, expectedResult: "", completionComment: "" },
    fields: [
      { key: "title", type: "text", max: 120, required: TITLE_NEEDED, label: { de: "Was ist zu tun?", en: "What needs to be done?" } },
      { key: "employeeIds", type: "people", required: { de: "Bitte mindestens eine Person auswählen.", en: "Please choose at least one person." }, label: { de: "Wer macht es?", en: "Who does it?" } },
      { key: "dueDate", type: "date", required: { de: "Bitte ein Datum auswählen.", en: "Please choose a date." }, label: { de: "Bis wann?", en: "By when?" } },
      PRIORITY,
      { key: "description", type: "area", label: { de: "Was muss man dazu wissen?", en: "What should people know?" } },
      ON_TV,
      { key: "expectedResult", type: "area", more: true, label: { de: "Woran erkennt man, dass es fertig ist?", en: "How can you tell it is done?" } },
      { key: "completionComment", type: "area", more: true, label: { de: "Notiz zum Abschluss", en: "Closing note" } },
    ],
    list: (admin, surface) => asEntries(admin ? adminListWeeklyActions() : readWeeklyActions(surface)),
    create: adminCreateWeeklyAction, update: adminUpdateWeeklyAction, remove: adminDeleteWeeklyAction,
  },
  ideas: {
    id: "ideas", icon: Lightbulb, open: true, statuses: IDEA_STATUS,
    title: { de: "Ideen", en: "Ideas" },
    text: { de: "Was könnten wir besser machen? Jeder kann hier eine Idee eintragen und sehen, was daraus wird.", en: "What could we do better? Everybody can add an idea here and see what becomes of it." },
    add: { de: "Neue Idee", en: "New idea" }, edit: { de: "Idee ändern", en: "Change idea" },
    empty: { de: "Keine offenen Ideen", en: "No open ideas" }, emptyText: { de: "Hast du eine Idee, die uns die Arbeit leichter macht?", en: "Do you have an idea that makes our work easier?" },
    texts: [{ key: "description" }, { key: "implementationSuggestion", lead: { de: "Vorschlag", en: "Suggestion" } }],
    dateKey: "targetDate", dateLead: { de: "Geplant bis", en: "Planned by" },
    blank: { title: "", description: "", implementationSuggestion: "", employeeIds: [], visibilityTv: true, categoryId: "", responsibleUserId: "", targetDate: "", comment: "" },
    fields: [
      { key: "title", type: "text", max: 80, required: TITLE_NEEDED, label: { de: "Deine Idee in einem Satz", en: "Your idea in one sentence" } },
      { key: "description", type: "area", max: 300, required: { de: "Bitte beschreiben, was besser wird.", en: "Please describe what gets better." }, label: { de: "Was wird dadurch besser?", en: "What gets better?" } },
      { key: "implementationSuggestion", type: "area", max: 500, required: { de: "Bitte einen Vorschlag eintragen, wie es gehen könnte.", en: "Please suggest how it could work." }, label: { de: "Wie könnten wir es machen?", en: "How could we do it?" } },
      { key: "employeeIds", type: "people", required: { de: "Bitte mindestens eine Person auswählen.", en: "Please choose at least one person." }, label: { de: "Von wem ist die Idee?", en: "Whose idea is it?" } },
      ON_TV,
      { key: "categoryId", type: "choice", more: true, label: { de: "Thema", en: "Topic" } },
      RESPONSIBLE,
      { key: "targetDate", type: "date", more: true, label: { de: "Geplant bis", en: "Planned by" } },
      { key: "comment", type: "area", more: true, label: { de: "Rückmeldung zur Idee", en: "Feedback on the idea" } },
    ],
    list: () => asEntries(adminListIdeas()),
    options: async () => ({ categoryId: (await adminListIdeaCategories()).map((category) => ({ value: String(category.id), numeric: true, label: { de: category.label, en: category.label } })) }),
    create: adminCreateIdea, update: adminUpdateIdea, remove: adminDeleteIdea,
  },
  notes: {
    id: "notes", icon: Megaphone, open: true, statuses: NOTE_STATUS,
    title: { de: "Hinweise für alle", en: "Notes for everybody" },
    text: { de: "Wichtige Hinweise für die nächsten Schichten. Sie erscheinen unter „Heute“ und auf dem TV-Bildschirm.", en: "Important notes for the next shifts. They appear under “Today” and on the TV screen." },
    add: { de: "Hinweis schreiben", en: "Write a note" }, edit: { de: "Hinweis ändern", en: "Change note" },
    empty: { de: "Keine offenen Hinweise", en: "No open notes" }, emptyText: { de: "Gerade gibt es nichts Besonderes zu beachten.", en: "There is nothing special to keep in mind right now." },
    texts: [{ key: "description" }, { key: "nextAction", lead: { de: "Nächster Schritt", en: "Next step" } }],
    dateKey: "validUntil", dateLead: { de: "Gilt bis", en: "Valid until" },
    blank: { title: "", description: "", nextAction: "", priority: "normal", category: "general", targetShift: "all", visibilityTv: true, sourceShift: "", responsibleUserId: "", validUntil: "", keepVisibleUntilResolved: false },
    fields: [
      { key: "title", type: "text", max: 80, required: TITLE_NEEDED, label: { de: "Worum geht es?", en: "What is it about?" } },
      { key: "description", type: "area", max: 400, required: { de: "Bitte kurz beschreiben, was los ist.", en: "Please describe briefly what is going on." }, label: { de: "Was sollen alle wissen?", en: "What should everybody know?" } },
      { key: "nextAction", type: "text", max: 200, required: { de: "Bitte den nächsten Schritt eintragen.", en: "Please enter the next step." }, label: { de: "Was ist als Nächstes zu tun?", en: "What needs to be done next?" } },
      PRIORITY,
      { key: "category", type: "choice", label: { de: "Thema", en: "Topic" }, required: { de: "Bitte ein Thema wählen.", en: "Please choose a topic." }, options: Object.entries(NOTE_CATEGORY).map(([value, label]) => ({ value, label })) },
      ON_TV,
      { key: "targetShift", type: "text", max: 40, more: true, label: { de: "Für welche Schicht?", en: "For which shift?" }, hint: { de: "„all“ bedeutet: für alle Schichten.", en: "“all” means: for every shift." } },
      { key: "sourceShift", type: "text", max: 40, more: true, label: { de: "Von welcher Schicht?", en: "From which shift?" } },
      { key: "validUntil", type: "endOfDay", more: true, label: { de: "Gilt bis", en: "Valid until" } },
      RESPONSIBLE,
      { key: "keepVisibleUntilResolved", type: "toggle", more: true, label: { de: "Zeigen, bis es erledigt ist", en: "Show until it is done" } },
    ],
    list: () => asEntries(adminListHandovers()),
    create: adminCreateHandover, update: adminUpdateHandover, remove: adminDeleteHandover,
  },
};

/** "2026-10-31T23:00:00.000Z" is 1 November here: always use the local calendar day. */
export function toDateInput(value: unknown): string {
  if (!value) return "";
  const text = String(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  const date = new Date(text);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function toForm(kind: EntryKind, entry: Entry | null): Record<string, unknown> {
  const form: Record<string, unknown> = { ...kind.blank };
  if (!entry) return form;
  for (const field of kind.fields) {
    const value = entry[field.key];
    if (value === undefined || value === null) continue;
    form[field.key] = field.type === "date" || field.type === "endOfDay" ? toDateInput(value)
      : field.type === "choice" || field.type === "person" ? String(value) : value;
  }
  return form;
}

export function fromForm(kind: EntryKind, form: Record<string, unknown>): Record<string, unknown> {
  const input: Record<string, unknown> = {};
  for (const field of kind.fields) {
    const value = form[field.key];
    if (field.type === "person") input[field.key] = value ? Number(value) : null;
    else if (field.type === "date") input[field.key] = value || null;
    else if (field.type === "endOfDay") input[field.key] = value ? new Date(`${value}T23:59:00`).toISOString() : null;
    else if (field.type === "choice" && field.key !== "category") input[field.key] = value ? Number(value) : null;
    else input[field.key] = typeof value === "string" ? value.trim() : value;
  }
  return input;
}

/** First missing answer, so the form can say exactly what is still needed. */
export function firstProblem(kind: EntryKind, form: Record<string, unknown>): { key: string; text: Words } | null {
  for (const field of kind.fields) {
    if (!field.required) continue;
    const value = form[field.key];
    if (Array.isArray(value) ? value.length === 0 : !String(value ?? "").trim()) return { key: field.key, text: field.required };
  }
  return null;
}

const RANK: Record<Priority, number> = { critical: 0, high: 1, normal: 2 };
/** Open before done, overdue before planned, urgent before normal, then the nearest date. */
export function sortEntries(kind: EntryKind, entries: Entry[]): Entry[] {
  const done = (entry: Entry) => (kind.statuses[entry.status]?.done ? 1 : 0);
  const date = (entry: Entry) => (kind.dateKey ? toDateInput(entry[kind.dateKey]) : "") || "9999";
  const newest = (a: Entry, b: Entry) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")) || b.id - a.id;
  return [...entries].sort((a, b) => done(a) - done(b)
    || (done(a) ? newest(a, b) : Number(Boolean(b.overdue)) - Number(Boolean(a.overdue))
      || RANK[a.priority || "normal"] - RANK[b.priority || "normal"] || date(a).localeCompare(date(b)) || newest(a, b)));
}
