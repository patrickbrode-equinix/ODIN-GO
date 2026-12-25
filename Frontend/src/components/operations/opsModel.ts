import type {
  Escalation, HandoverCategory, ImprovementIdea, KpiCategory, KpiDefinition, KpiOverviewEntry, KpiStatus, Priority, ShiftHandoverEntry, WeeklyAction,
} from "../../api/operations";

/* ------------------------------------------------------------------ */
/* Plain words for everything Operations shows, plus the traffic-light */
/* rules of the KPIs. Pure functions, no React: used by the pages, the */
/* value entry, the KPI assistant and the TV.                          */
/* ------------------------------------------------------------------ */

export type Tone = "good" | "warning" | "critical" | "info" | "neutral";
export type Words = { de: string; en: string };
export const say = (isGerman: boolean, words: Words) => (isGerman ? words.de : words.en);

export const PRIORITY_WORDS: Record<Priority, Words & { tone: Tone }> = {
  normal: { de: "Normal", en: "Normal", tone: "neutral" },
  high: { de: "Wichtig", en: "Important", tone: "warning" },
  critical: { de: "Dringend", en: "Urgent", tone: "critical" },
};

type StatusWords<T extends string> = Record<T, Words & { tone: Tone; done?: boolean }>;

export const ESCALATION_STATUS: StatusWords<Escalation["status"]> = {
  open: { de: "Offen", en: "Open", tone: "critical" },
  awaiting_support: { de: "Wartet auf Hilfe", en: "Waiting for help", tone: "warning" },
  in_progress: { de: "Wird bearbeitet", en: "In progress", tone: "info" },
  resolved: { de: "Gelöst", en: "Solved", tone: "good", done: true },
  closed: { de: "Abgeschlossen", en: "Closed", tone: "neutral", done: true },
};

export const ACTION_STATUS: StatusWords<WeeklyAction["status"]> = {
  open: { de: "Offen", en: "Open", tone: "neutral" },
  in_progress: { de: "In Arbeit", en: "In progress", tone: "info" },
  blocked: { de: "Geht nicht weiter", en: "Blocked", tone: "critical" },
  completed: { de: "Erledigt", en: "Done", tone: "good", done: true },
  cancelled: { de: "Abgesagt", en: "Cancelled", tone: "neutral", done: true },
};

export const IDEA_STATUS: StatusWords<ImprovementIdea["status"]> = {
  new: { de: "Neu", en: "New", tone: "info" },
  under_review: { de: "Wird geprüft", en: "Being reviewed", tone: "warning" },
  approved: { de: "Zugesagt", en: "Approved", tone: "good" },
  in_progress: { de: "Wird umgesetzt", en: "Being implemented", tone: "info" },
  implemented: { de: "Umgesetzt", en: "Implemented", tone: "good", done: true },
  rejected: { de: "Abgelehnt", en: "Declined", tone: "neutral", done: true },
  archived: { de: "Abgelegt", en: "Archived", tone: "neutral", done: true },
};

export const NOTE_STATUS: StatusWords<ShiftHandoverEntry["status"]> = {
  open: { de: "Offen", en: "Open", tone: "warning" },
  in_progress: { de: "In Arbeit", en: "In progress", tone: "info" },
  resolved: { de: "Erledigt", en: "Done", tone: "good", done: true },
  archived: { de: "Abgelegt", en: "Archived", tone: "neutral", done: true },
};

export const NOTE_CATEGORY: Record<HandoverCategory, Words> = {
  general: { de: "Allgemein", en: "General" },
  customer_operations: { de: "Kunden", en: "Customers" },
  cross_connects: { de: "Cross Connects", en: "Cross Connects" },
  smart_hands: { de: "Smart Hands", en: "Smart Hands" },
  trouble_tickets: { de: "Störungen", en: "Trouble tickets" },
  projects: { de: "Projekte", en: "Projects" },
  safety: { de: "Sicherheit", en: "Safety" },
  site_operations: { de: "Gebäude und Technik", en: "Site operations" },
  access: { de: "Zutritt", en: "Access" },
  deliveries: { de: "Lieferungen", en: "Deliveries" },
};

/** Categories and directions of the shift book (page "Übergabe"). */
export const BOOK_CATEGORY: Record<string, Words> = {
  general_information: { de: "Allgemeine Information", en: "General information" },
  incidents: { de: "Vorfall", en: "Incident" },
  cross_connect: { de: "Cross Connect", en: "Cross Connect" },
  trouble_ticket: { de: "Störung", en: "Trouble ticket" },
  smart_hand: { de: "Smart Hands", en: "Smart Hands" },
};
export const BOOK_DIRECTION: Record<string, Words> = {
  early_to_late: { de: "Früh an Spät", en: "Early to late" },
  late_to_night: { de: "Spät an Nacht", en: "Late to night" },
  night_to_early: { de: "Nacht an Früh", en: "Night to early" },
};

export const KPI_AREA: Record<KpiCategory, Words> = {
  operational: { de: "Betrieb", en: "Operations" },
  workforce: { de: "Personal", en: "People" },
};

export const KPI_WORDS: Record<KpiStatus, Words & { tone: Tone; textDe: string; textEn: string }> = {
  good: { de: "Im Ziel", en: "On target", tone: "good", textDe: "Alles in Ordnung.", textEn: "All good." },
  warning: { de: "Beobachten", en: "Watch", tone: "warning", textDe: "Das Ziel ist knapp verfehlt.", textEn: "Slightly off target." },
  critical: { de: "Handeln", en: "Act now", tone: "critical", textDe: "Deutlich neben dem Ziel. Bitte kümmern.", textEn: "Clearly off target. Please take care." },
  no_data: { de: "Kein Wert", en: "No value", tone: "neutral", textDe: "Es wurde noch nichts eingetragen.", textEn: "Nothing has been entered yet." },
  not_evaluated: { de: "Nur Info", en: "Info only", tone: "neutral", textDe: "Wird angezeigt, aber nicht bewertet.", textEn: "Shown, but not rated." },
};

/* ---------------------------------------------------------------- */
/* Numbers                                                          */
/* ---------------------------------------------------------------- */

type UnitSource = { unit?: string | null; unitLabel?: string | null; decimals?: number | null };

/** The database returns NUMERIC columns as text, so every number passes through here. */
export function num(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function unitWord(kpi: UnitSource, isGerman: boolean): string {
  switch (kpi.unit) {
    case "percent": return "%";
    case "minutes": return isGerman ? "Min." : "min";
    case "seconds": return isGerman ? "Sek." : "sec";
    case "hours": return isGerman ? "Std." : "h";
    case "per_hour": return isGerman ? "pro Std." : "per hour";
    case "custom": return kpi.unitLabel || "";
    default: return "";
  }
}

export function formatNumber(value: number | null, decimals: number, isGerman: boolean): string {
  if (value === null) return "–";
  return value.toLocaleString(isGerman ? "de-DE" : "en-US", { minimumFractionDigits: 0, maximumFractionDigits: decimals });
}

export function formatKpi(value: unknown, kpi: UnitSource, isGerman: boolean): string {
  const parsed = num(value);
  if (parsed === null) return "–";
  const unit = unitWord(kpi, isGerman);
  return `${formatNumber(parsed, kpi.decimals ?? 1, isGerman)}${unit ? `\u00a0${unit}` : ""}`;
}

/* ---------------------------------------------------------------- */
/* Traffic light: same rules as Backend/lib/operationsKpiEvaluation  */
/* ---------------------------------------------------------------- */

export type KpiRule = Partial<Pick<KpiDefinition, "evaluationDirection" | "targetValue" | "targetRangeMin" | "targetRangeMax" | "warningThreshold" | "criticalThreshold">>;

export function rateKpi(rule: KpiRule, rawValue: unknown): KpiStatus {
  const value = num(rawValue);
  if (value === null) return "no_data";
  const direction = rule.evaluationDirection ?? "none";
  const target = num(rule.targetValue);
  const warning = num(rule.warningThreshold);
  const critical = num(rule.criticalThreshold);
  if (direction === "none") return "not_evaluated";
  if (direction === "target_range") {
    const min = num(rule.targetRangeMin);
    const max = num(rule.targetRangeMax);
    if (min === null || max === null) return "not_evaluated";
    if (value >= min && value <= max) return "good";
    return warning !== null && (value < min ? min - value : value - max) <= warning ? "warning" : "critical";
  }
  if (target === null) return "not_evaluated";
  if (direction === "exact_target") {
    if (value === target) return "good";
    return warning !== null && Math.abs(value - target) <= warning ? "warning" : "critical";
  }
  const higher = direction === "higher_better";
  if (higher ? value >= target : value <= target) return "good";
  if (critical !== null && (higher ? value <= critical : value >= critical)) return "critical";
  return critical === null && warning === null ? "not_evaluated" : "warning";
}

/** Goal in one short phrase: "mindestens 95 %", "höchstens 15 Min.", "zwischen 18 und 22". */
export function goalPhrase(kpi: KpiRule & UnitSource, isGerman: boolean): string | null {
  const show = (value: unknown) => formatKpi(value, kpi, isGerman);
  switch (kpi.evaluationDirection) {
    case "higher_better": return num(kpi.targetValue) === null ? null : `${isGerman ? "mindestens" : "at least"} ${show(kpi.targetValue)}`;
    case "lower_better": return num(kpi.targetValue) === null ? null : `${isGerman ? "höchstens" : "at most"} ${show(kpi.targetValue)}`;
    case "exact_target": return num(kpi.targetValue) === null ? null : `${isGerman ? "genau" : "exactly"} ${show(kpi.targetValue)}`;
    case "target_range": return num(kpi.targetRangeMin) === null || num(kpi.targetRangeMax) === null ? null
      : `${isGerman ? "zwischen" : "between"} ${show(kpi.targetRangeMin)} ${isGerman ? "und" : "and"} ${show(kpi.targetRangeMax)}`;
    default: return null;
  }
}

/** The three colours in words, exactly as the rating works. */
export function ruleLines(kpi: KpiRule & UnitSource, isGerman: boolean): Array<{ tone: Tone; text: string }> {
  const goal = goalPhrase(kpi, isGerman);
  if (!goal) return [];
  const show = (value: unknown) => formatKpi(value, kpi, isGerman);
  const lines: Array<{ tone: Tone; text: string }> = [{ tone: "good", text: `${isGerman ? "Grün" : "Green"}: ${goal}` }];
  const warning = num(kpi.warningThreshold);
  const critical = num(kpi.criticalThreshold);
  if (kpi.evaluationDirection === "target_range" || kpi.evaluationDirection === "exact_target") {
    if (warning !== null && warning > 0) lines.push({ tone: "warning", text: isGerman ? `Gelb: bis zu ${show(warning)} daneben` : `Yellow: up to ${show(warning)} off` });
    lines.push({ tone: "critical", text: isGerman ? "Rot: weiter daneben" : "Red: further off" });
    return lines;
  }
  if (critical !== null) {
    lines.push({ tone: "warning", text: isGerman ? "Gelb: dazwischen" : "Yellow: in between" });
    const word = kpi.evaluationDirection === "higher_better" ? (isGerman ? "oder weniger" : "or less") : (isGerman ? "oder mehr" : "or more");
    lines.push({ tone: "critical", text: `${isGerman ? "Rot" : "Red"}: ${show(critical)} ${word}` });
  } else if (warning !== null) {
    lines.push({ tone: "warning", text: isGerman ? "Gelb: Ziel verfehlt" : "Yellow: target missed" });
  }
  return lines;
}

export type Change = { direction: "up" | "down" | "flat"; better: boolean | null; amount: number };

/** Change against the previous value: real direction of the number plus "better or worse". */
export function changeOf(kpi: KpiRule, history: Array<{ value: number }> | undefined): Change | null {
  if (!history || history.length < 2) return null;
  const last = num(history[history.length - 1].value);
  const before = num(history[history.length - 2].value);
  if (last === null || before === null) return null;
  const amount = Math.round((last - before) * 1000) / 1000;
  if (amount === 0) return { direction: "flat", better: null, amount: 0 };
  const direction = amount > 0 ? "up" : "down";
  if (kpi.evaluationDirection === "higher_better") return { direction, better: amount > 0, amount };
  if (kpi.evaluationDirection === "lower_better") return { direction, better: amount < 0, amount };
  return { direction, better: null, amount };
}

export function amountWord(amount: number, kpi: UnitSource, isGerman: boolean): string {
  return kpi.unit === "percent" ? `${formatNumber(amount, kpi.decimals ?? 1, isGerman)} ${isGerman ? "Prozentpunkte" : "points"}` : formatKpi(amount, kpi, isGerman);
}

export function changePhrase(change: Change | null, kpi: KpiRule & UnitSource, isGerman: boolean): string {
  if (!change) return isGerman ? "Noch kein Vergleich möglich" : "No comparison yet";
  if (change.direction === "flat") return isGerman ? "Unverändert" : "Unchanged";
  // From 97.2 % to 97.4 % is 0.2 points, not 0.2 percent.
  const amount = amountWord(Math.abs(change.amount), kpi, isGerman);
  const more = change.direction === "up" ? (isGerman ? "mehr" : "more") : (isGerman ? "weniger" : "less");
  const verdict = change.better === null ? "" : change.better ? (isGerman ? " · besser" : " · better") : (isGerman ? " · schlechter" : " · worse");
  return `${amount} ${more}${verdict}`;
}

export const STATUS_ORDER: Record<KpiStatus, number> = { critical: 0, warning: 1, good: 2, not_evaluated: 3, no_data: 4 };

/** Worst first, so nobody has to search for the problem. */
export function sortByUrgency(entries: KpiOverviewEntry[]): KpiOverviewEntry[] {
  return [...entries].sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || a.kpi.name.localeCompare(b.kpi.name));
}

/* ---------------------------------------------------------------- */
/* Dates                                                            */
/* ---------------------------------------------------------------- */

export function monthWord(periodStart: string | null | undefined, isGerman: boolean, short = false): string {
  if (!periodStart) return "";
  const [year, month] = periodStart.slice(0, 10).split("-").map(Number);
  // A timestamp ("2026-10-31T23:00Z") belongs to the local month it was written in.
  const date = periodStart.length > 10 ? new Date(periodStart) : new Date(year, month - 1, 1);
  return date.toLocaleDateString(isGerman ? "de-DE" : "en-US", short ? { month: "short" } : { month: "long", year: "numeric" });
}

export function dayWord(value: string | null | undefined, isGerman: boolean, now = new Date()): string {
  if (!value) return isGerman ? "ohne Termin" : "no date";
  const date = value.length > 10 ? new Date(value) : new Date(`${value}T12:00:00`);
  const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((midnight(date) - midnight(now)) / 86_400_000);
  if (days === 0) return isGerman ? "heute" : "today";
  if (days === 1) return isGerman ? "morgen" : "tomorrow";
  if (days === -1) return isGerman ? "gestern" : "yesterday";
  return date.toLocaleDateString(isGerman ? "de-DE" : "en-US", { weekday: "short", day: "2-digit", month: "2-digit" });
}
