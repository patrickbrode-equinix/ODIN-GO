import type { DisplayDataResponse, TvShiftGroup } from "../../../api/operationsDisplayClient";
import type { KpiDefinition, KpiStatus } from "../../../api/operations";
import {
  ACTION_STATUS, BOOK_CATEGORY, BOOK_DIRECTION, ESCALATION_STATUS, IDEA_STATUS, NOTE_CATEGORY, PRIORITY_WORDS,
  STATUS_ORDER, amountWord, changeOf, dayWord, formatKpi, goalPhrase, type Tone,
} from "../opsModel";
import type { TvCategory } from "../tvLayout";

/* ------------------------------------------------------------------ */
/* What the TV says. Pure functions: raw data in, short sentences out. */
/* Whoever walks past must understand a slide within a few seconds.    */
/* ------------------------------------------------------------------ */

export interface TvKpi {
  kpi: Pick<KpiDefinition, "id" | "name" | "unit" | "evaluationDirection"> & Partial<KpiDefinition>;
  currentPeriod: { value: number | string | null; periodStart: string } | null;
  status: KpiStatus;
  stale?: boolean;
  history?: Array<{ periodStart: string; value: number }>;
}

export interface TvEntry { title: string; text?: string; tone: Tone; pills: Array<{ tone: Tone; label: string }>; side?: string }

export const TV_SLIDES: Record<TvCategory, { chapter: string; title: string; text: string; empty: string }> = {
  daily_briefing: { chapter: "Überblick", title: "Heute auf einen Blick", text: "", empty: "Zurzeit gibt es nichts zu melden." },
  shift_overview: { chapter: "Team", title: "Wer arbeitet heute?", text: "Alle Schichten mit Uhrzeit und Namen.", empty: "Zurzeit ist niemand eingeplant." },
  operational_performance: { chapter: "Betrieb", title: "So läuft unser Betrieb", text: "Grün: Ziel erreicht. Gelb: beobachten. Rot: jetzt handeln.", empty: "Es gibt noch keine Kennzahlen." },
  workforce_performance: { chapter: "Personal", title: "Unser Team in Zahlen", text: "Grün: Ziel erreicht. Gelb: beobachten. Rot: jetzt handeln.", empty: "Es gibt noch keine Kennzahlen." },
  shift_handover: { chapter: "Übergabe", title: "Das muss die nächste Schicht wissen", text: "Offene Hinweise und Einträge aus dem Schichtbuch.", empty: "Keine offenen Hinweise." },
  escalations: { chapter: "Probleme", title: "Hier brauchen wir Hilfe", text: "Offene Probleme, das Dringendste zuerst.", empty: "Zurzeit gibt es keine offenen Probleme." },
  continuous_improvement: { chapter: "Ideen", title: "Eure Ideen", text: "Eigene Idee? In ODIN GO unter Operations und dann Ideen eintragen.", empty: "Noch keine Ideen. Trage die erste in ODIN GO ein." },
  weekly_actions: { chapter: "Aufgaben", title: "Das ist zu tun", text: "Wer erledigt was bis wann?", empty: "Alle Aufgaben sind erledigt." },
  meeting: { chapter: "Meeting", title: "Aus unserem Meeting", text: "Worüber wir gesprochen haben und was es Neues gibt.", empty: "Zurzeit gibt es keine Themen aus dem Meeting." },
  shift_early: { chapter: "Früh", title: "Unsere Frühschicht", text: "", empty: "Keine Frühschicht geplant." },
  shift_late: { chapter: "Spät", title: "Unsere Spätschicht", text: "", empty: "Keine Spätschicht geplant." },
  shift_night: { chapter: "Nacht", title: "Unsere Nachtschicht", text: "", empty: "Keine Nachtschicht geplant." },
};

const people = (n: number) => (n === 1 ? "1 Person" : `${n} Personen`);

/** "4 Std. 40 Min.": rounded up, so a running shift never shows zero. */
export function spanWords(ms: number): string {
  const minutes = Math.max(0, Math.ceil(ms / 60_000));
  const hours = Math.floor(minutes / 60);
  if (hours === 0) return `${minutes} Min.`;
  return minutes % 60 ? `${hours} Std. ${minutes % 60} Min.` : `${hours} Std.`;
}

export const allKpis = (data: DisplayDataResponse): TvKpi[] => [...data.kpis.operational, ...data.kpis.workforce] as TvKpi[];

/** Worst first, a fixed number per page. */
export function kpiPages(kpis: TvKpi[], perPage: number): TvKpi[][] {
  const sorted = [...kpis].sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || a.kpi.name.localeCompare(b.kpi.name));
  const size = Math.max(1, perPage || 6);
  return Array.from({ length: Math.ceil(sorted.length / size) }, (_, i) => sorted.slice(i * size, (i + 1) * size));
}

export function escalationEntry(row: any, now = new Date()): TvEntry {
  const status = ESCALATION_STATUS[row.status as keyof typeof ESCALATION_STATUS];
  const priority = PRIORITY_WORDS[row.priority as keyof typeof PRIORITY_WORDS] ?? PRIORITY_WORDS.normal;
  const due = row.nextUpdateDue ? new Date(row.nextUpdateDue) : null;
  const late = Boolean(due && due.getTime() < now.getTime());
  const time = due ? `${dayWord(row.nextUpdateDue, true, now)}, ${due.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })} Uhr` : "";
  return {
    title: row.title,
    text: row.supportNeeded ? `Hilfe nötig: ${row.supportNeeded}` : undefined,
    tone: late ? "critical" : priority.tone === "neutral" ? "info" : priority.tone,
    pills: [...(priority.tone === "neutral" ? [] : [{ tone: priority.tone, label: priority.de }]), ...(status ? [{ tone: status.tone === "critical" ? "neutral" as Tone : status.tone, label: status.de }] : [])],
    side: due ? (late ? `Neuer Stand war fällig: ${time}` : `Neuer Stand: ${time}`) : undefined,
  };
}

export function noteEntry(row: any): TvEntry {
  if (row.source === "shift_book") {
    return {
      title: BOOK_CATEGORY[row.category]?.de ?? "Eintrag im Schichtbuch",
      text: "Einzelheiten stehen in ODIN GO unter Übergabe.",
      tone: "info",
      pills: [...(BOOK_DIRECTION[row.direction] ? [{ tone: "neutral" as Tone, label: BOOK_DIRECTION[row.direction].de }] : [])],
      side: row.ticketNumber ? `Ticket ${row.ticketNumber}` : undefined,
    };
  }
  const priority = PRIORITY_WORDS[row.priority as keyof typeof PRIORITY_WORDS] ?? PRIORITY_WORDS.normal;
  const category = NOTE_CATEGORY[row.category as keyof typeof NOTE_CATEGORY];
  return {
    title: row.title,
    text: row.nextAction ? `Nächster Schritt: ${row.nextAction}` : undefined,
    tone: priority.tone === "neutral" ? "info" : priority.tone,
    pills: [...(priority.tone === "neutral" ? [] : [{ tone: priority.tone, label: priority.de }]), ...(category ? [{ tone: "neutral" as Tone, label: category.de }] : [])],
  };
}

export function ideaEntry(row: any): TvEntry {
  const status = IDEA_STATUS[row.status as keyof typeof IDEA_STATUS];
  return { title: row.title, tone: status?.tone ?? "info", pills: status ? [{ tone: status.tone, label: status.de }] : [] };
}

export function taskEntry(row: any, now = new Date()): TvEntry {
  const status = ACTION_STATUS[row.status as keyof typeof ACTION_STATUS];
  const names = (row.employeeNames || []) as string[];
  const day = dayWord(row.dueDate, true, now);
  return {
    title: row.title,
    text: names.length ? names.join(", ") : undefined,
    tone: row.overdue ? "critical" : status?.tone === "neutral" || !status ? "info" : status.tone,
    pills: [...(row.overdue ? [{ tone: "critical" as Tone, label: "Überfällig" }] : []), ...(status ? [{ tone: status.tone, label: status.de }] : [])],
    side: row.dueDate ? (row.overdue ? `War fällig: ${day}` : `Bis ${day}`) : undefined,
  };
}

export interface TvPoint { kind: "problem" | "task" | "kpi"; tone: "critical" | "warning"; title: string; text: string }

/** Everything that needs attention today, most urgent first. */
export function attentionPoints(data: DisplayDataResponse, now = new Date()): TvPoint[] {
  const points: TvPoint[] = [];
  for (const row of data.escalations.pages.flat() as any[]) {
    const entry = escalationEntry(row, now);
    points.push({ kind: "problem", tone: entry.tone === "critical" ? "critical" : "warning", title: row.title, text: entry.text ?? entry.side ?? "Noch offen" });
  }
  for (const row of data.weeklyActions.pages.flat() as any[]) {
    if (!row.overdue && row.status !== "blocked") continue;
    const who = (row.employeeNames || []).join(", ");
    points.push({ kind: "task", tone: "critical", title: row.title, text: [row.overdue ? `Überfällig seit ${dayWord(row.dueDate, true, now)}` : "Geht nicht weiter", who].filter(Boolean).join(" · ") });
  }
  for (const entry of allKpis(data)) {
    if (entry.status !== "critical" && entry.status !== "warning") continue;
    const goal = goalPhrase(entry.kpi, true);
    points.push({ kind: "kpi", tone: entry.status, title: `${entry.kpi.name}: ${formatKpi(entry.currentPeriod?.value, entry.kpi, true)}`, text: goal ? `Ziel: ${goal}` : "" });
  }
  return points.sort((a, b) => Number(a.tone === "warning") - Number(b.tone === "warning"));
}

export function headline(points: TvPoint[]): { tone: Tone; title: string } {
  const urgent = points.filter((point) => point.tone === "critical").length;
  if (urgent) return { tone: "critical", title: urgent === 1 ? "1 Punkt ist heute dringend" : `${urgent} Punkte sind heute dringend` };
  if (points.length) return { tone: "warning", title: points.length === 1 ? "1 Punkt braucht unseren Blick" : `${points.length} Punkte brauchen unseren Blick` };
  return { tone: "good", title: "Heute läuft alles nach Plan" };
}

export function dutySentence(groups: TvShiftGroup[]): string {
  const now = groups.flatMap((group) => group.members).filter((member) => member.status === "active").length;
  if (now === 0) return "Gerade ist niemand im Dienst.";
  return `${people(now)} ${now === 1 ? "ist" : "sind"} gerade im Dienst.`;
}

/** "4 mehr als zuletzt, schlechter": compares with the value before. */
export function changeWords(entry: TvKpi): { text: string; better: boolean | null } {
  const change = changeOf(entry.kpi, entry.history);
  if (!change) return { text: "", better: null };
  if (change.direction === "flat") return { text: "Unverändert", better: null };
  const verdict = change.better === null ? "" : change.better ? ", besser" : ", schlechter";
  return { text: `${amountWord(Math.abs(change.amount), entry.kpi, true)} ${change.direction === "up" ? "mehr" : "weniger"} als zuletzt${verdict}`, better: change.better };
}
