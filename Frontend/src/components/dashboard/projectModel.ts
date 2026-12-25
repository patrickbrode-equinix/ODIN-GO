import type { Tone } from "../operations/opsModel";

/* How a project is doing, derived only from what is stored: date, progress, person and last change. */

export interface Project {
  id: number;
  name: string;
  creator: string;
  responsible: string | null;
  expected_done: string | null;
  progress: number;
  description: string | null;
  status: string;
  created_at: string;
  updated_at?: string;
  participants: string[] | null;
}

export type Health = { id: "done" | "overdue" | "behind" | "unowned" | "stale" | "finish" | "soon" | "ontrack" | "running"; tone: Tone; label: string; reason?: string };

const DAY = 86_400_000;
const STALE_DAYS = 30;
/** Behind = the share of time used is at least this many points ahead of the progress. */
const BEHIND_POINTS = 25;

/** Calendar day in Berlin. The server sends dates as day or as timestamp. */
export function dayKey(value: string | Date): string {
  if (typeof value === "string" && value.length === 10) return value;
  return new Date(value).toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
}

const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);
export const percentOf = (project: Pick<Project, "progress">) => Math.max(0, Math.min(100, Math.round(Number(project.progress) || 0)));
export const isDone = (project: Pick<Project, "status">) => project.status === "completed";

export function daysLeft(project: Pick<Project, "expected_done">, now = new Date()): number | null {
  return project.expected_done ? daysBetween(dayKey(now), dayKey(project.expected_done)) : null;
}

export function dueWords(left: number, isGerman: boolean): string {
  const n = Math.abs(left);
  if (left === 0) return isGerman ? "heute" : "today";
  if (left === 1) return isGerman ? "morgen" : "tomorrow";
  if (left > 0) return isGerman ? `noch ${n} Tage` : `${n} days left`;
  return isGerman ? `seit ${n} ${n === 1 ? "Tag" : "Tagen"}` : `for ${n} ${n === 1 ? "day" : "days"}`;
}

export function healthOf(project: Project, isGerman: boolean, now = new Date()): Health {
  const pick = (de: string, en: string) => (isGerman ? de : en);
  if (isDone(project)) return { id: "done", tone: "good", label: pick("Abgeschlossen", "Completed") };
  const percent = percentOf(project);
  const left = daysLeft(project, now);
  if (percent === 100) return { id: "finish", tone: "info", label: pick("Fertig?", "Finished?"), reason: pick("Der Fortschritt steht bei 100 %. Du kannst das Projekt jetzt abschließen.", "Progress is at 100%. You can complete the project now.") };
  if (left !== null && left < 0) return { id: "overdue", tone: "critical", label: pick("Überfällig", "Overdue"), reason: pick(`Der Termin ist ${dueWords(left, true)} vorbei.`, `The date has been past ${dueWords(left, false)}.`) };
  const start = dayKey(project.created_at);
  if (left !== null && project.expected_done) {
    const total = daysBetween(start, dayKey(project.expected_done));
    const used = total > 0 ? Math.min(100, Math.round((daysBetween(start, dayKey(now)) / total) * 100)) : 0;
    if (used - percent >= BEHIND_POINTS) return { id: "behind", tone: "warning", label: pick("Hängt hinterher", "Falling behind"), reason: pick(`${used} % der Zeit sind um, aber erst ${percent} % sind geschafft.`, `${used}% of the time is gone, but only ${percent}% is done.`) };
  }
  if (!project.responsible?.trim()) return { id: "unowned", tone: "warning", label: pick("Niemand zuständig", "Nobody in charge"), reason: pick("Trage ein, wer sich um das Projekt kümmert.", "Enter who takes care of the project.") };
  const quiet = daysBetween(dayKey(project.updated_at || project.created_at), dayKey(now));
  if (quiet >= STALE_DAYS) return { id: "stale", tone: "warning", label: pick("Lange nichts passiert", "No recent update"), reason: pick(`Seit ${quiet} Tagen hat niemand etwas geändert.`, `Nobody has changed anything for ${quiet} days.`) };
  if (left !== null && left <= 7) return { id: "soon", tone: "info", label: pick("Bald fällig", "Due soon") };
  return left === null ? { id: "running", tone: "neutral", label: pick("Läuft", "Running") } : { id: "ontrack", tone: "good", label: pick("Im Zeitplan", "On schedule") };
}

export const needsHelp = (health: Health) => health.tone === "critical" || health.tone === "warning";

const RANK: Record<string, number> = { critical: 0, warning: 1 };

/** Trouble first, then the nearest date, projects without a date last. */
export function sortProjects(projects: Project[], now = new Date()): Project[] {
  const keyed = projects.map((project) => ({ project, rank: RANK[healthOf(project, true, now).tone] ?? 2, left: daysLeft(project, now) ?? Infinity }));
  keyed.sort((a, b) => a.rank - b.rank || (a.left === b.left ? 0 : a.left - b.left) || b.project.created_at.localeCompare(a.project.created_at));
  return keyed.map((entry) => entry.project);
}

/** The running project with the nearest date that is not past yet. */
export function nextDue(projects: Project[], now = new Date()): Project | null {
  let best: Project | null = null;
  let bestLeft = Infinity;
  for (const project of projects) {
    const left = daysLeft(project, now);
    if (!isDone(project) && left !== null && left >= 0 && left < bestLeft) { best = project; bestLeft = left; }
  }
  return best;
}
