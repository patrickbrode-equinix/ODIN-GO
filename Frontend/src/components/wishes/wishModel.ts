/* ================================================ */
/* Data model of the shift wishes                   */
/* Used by the wish page of the employees and by     */
/* the user management, so both store the same.     */
/* ================================================ */

import { formatWeekLabel } from "./planningWeeks";

export type QuotaType = "night" | "late";
export type QuotaPeriod = "month" | "quarter";
export interface Quota { period: QuotaPeriod; amount: number }
export type ShiftQuotas = Partial<Record<QuotaType, Quota>>;
export interface ShiftWish { preferred_shifts: string[]; unwanted_shifts: string[] }
export interface WeekWish extends ShiftWish { blocked_days: number[]; weekend: "prefer" | "avoid" | null }
export type ShiftChoice = "preferred" | "neutral" | "unwanted";

export interface WishValues extends ShiftWish {
  monthly_preferences: Record<string, ShiftWish>;
  week_preferences: Record<string, WeekWish>;
  shift_quotas: ShiftQuotas;
  weekend_late_preferred: boolean;
  preferred_holidays: string[];
  blocked_days: number[];
  preferred_colleagues: number[];
  max_nights_per_month: number | null;
  max_weekends_per_month: number | null;
}

export interface WishRules {
  quotaLimits: Record<QuotaType, Record<QuotaPeriod, number>>;
  nightQuotaBinding: boolean;
  lateQuotaBinding: boolean;
  weekExceptionBinding: boolean;
  weekendLateCountsToQuota: boolean;
  maxNightsPerMonth: number | null;
  maxWeekendsPerMonth: number | null;
  minWeekendGapWeeks: number;
}

export interface WishConflict { level: "conflict" | "info"; scope: string; message: string }
export interface QuotaProgress { type: QuotaType; period: QuotaPeriod; key: string; target: number; actual: number; complete: boolean }
export interface ShiftOption { code: string; name: string }

export const DEFAULT_RULES: WishRules = {
  quotaLimits: { night: { month: 2, quarter: 6 }, late: { month: 4, quarter: 12 } },
  nightQuotaBinding: false,
  lateQuotaBinding: false,
  weekExceptionBinding: true,
  weekendLateCountsToQuota: true,
  maxNightsPerMonth: null,
  maxWeekendsPerMonth: null,
  minWeekendGapWeeks: 3,
};

export const EMPTY_WISHES: WishValues = {
  preferred_shifts: [], unwanted_shifts: [], monthly_preferences: {}, week_preferences: {}, shift_quotas: {},
  weekend_late_preferred: false, preferred_holidays: [], blocked_days: [], preferred_colleagues: [],
  max_nights_per_month: null, max_weekends_per_month: null,
};

export const EMPTY_WEEK: WeekWish = { preferred_shifts: [], unwanted_shifts: [], blocked_days: [], weekend: null };

// Planning-only variants are derived from the base shift and are never a wish of their own.
const VARIANT_CODES = new Set(["DBS", "E1SA", "E1WE", "E2SA", "E2WE", "L1WE", "NS", "HE1", "HE2", "HL1", "HL2"]);
const BASE_CODES = ["E1", "E2", "L1", "L2", "N"];
const BASE_NAMES: Record<string, [string, string]> = {
  E1: ["Frühschicht 1", "Early shift 1"], E2: ["Frühschicht 2", "Early shift 2"],
  L1: ["Spätschicht 1", "Late shift 1"], L2: ["Spätschicht 2", "Late shift 2"], N: ["Nachtschicht", "Night shift"],
};

export function buildShiftOptions(definitions: any[], isGerman: boolean): ShiftOption[] {
  const names = new Map<string, string>();
  for (const definition of definitions || []) {
    const code = String(definition?.code || "").trim().toUpperCase();
    const duration = Number(definition?.duration_hours);
    if (!code || definition?.is_active === false || VARIANT_CODES.has(code) || (duration > 0 && duration < 6)) continue;
    names.set(code, String(definition.name || "").trim());
  }
  return [...new Set([...BASE_CODES, ...names.keys()])].map((code) => {
    const own = names.get(code);
    const standard = BASE_NAMES[code];
    // A name given by the administration stays; the standard German name is translated.
    return { code, name: (own && own !== standard?.[0] ? own : standard?.[isGerman ? 0 : 1]) || own || code };
  });
}

const codes = (value: unknown): string[] => (Array.isArray(value)
  ? value.map((code) => String(code).toUpperCase()).filter((code) => !VARIANT_CODES.has(code))
  : []);
const numbers = (value: unknown): number[] => (Array.isArray(value) ? value.map(Number).filter(Number.isInteger) : []);
const limit = (value: unknown, max: number): number | null => {
  const parsed = Number.parseInt(String(value ?? ""), 10);
  return Number.isInteger(parsed) && parsed > 0 ? Math.min(parsed, max) : null;
};
const record = (value: unknown): Record<string, any> => (value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, any> : {});

/** Server answer (snake_case of the wish page or camelCase of the user management) -> editor values. */
export function readWishes(stored: any): WishValues {
  if (!stored) return EMPTY_WISHES;
  const get = (snake: string) => stored[snake] ?? stored[snake.replace(/_(\w)/g, (_, letter: string) => letter.toUpperCase())];
  return {
    preferred_shifts: codes(get("preferred_shifts")),
    unwanted_shifts: codes(get("unwanted_shifts")),
    monthly_preferences: Object.fromEntries(Object.entries(record(get("monthly_preferences"))).map(([key, value]) => [key, { preferred_shifts: codes(value?.preferred_shifts), unwanted_shifts: codes(value?.unwanted_shifts) }])),
    week_preferences: Object.fromEntries(Object.entries(record(get("week_preferences"))).map(([key, value]) => [key, {
      preferred_shifts: codes(value?.preferred_shifts), unwanted_shifts: codes(value?.unwanted_shifts), blocked_days: numbers(value?.blocked_days),
      weekend: value?.weekend === "prefer" || value?.weekend === "avoid" ? value.weekend : null,
    }])),
    shift_quotas: record(get("shift_quotas")) as ShiftQuotas,
    weekend_late_preferred: get("weekend_late_preferred") === true,
    preferred_holidays: Array.isArray(get("preferred_holidays")) ? get("preferred_holidays").map(String) : [],
    blocked_days: numbers(get("blocked_days")).filter((day) => day >= 0 && day <= 6),
    preferred_colleagues: (Array.isArray(get("preferred_colleagues")) ? get("preferred_colleagues") : [])
      .map((entry: any) => Number(entry?.id ?? entry)).filter((id: number) => Number.isInteger(id)).slice(0, 4),
    max_nights_per_month: limit(get("max_nights_per_month"), 21),
    max_weekends_per_month: limit(get("max_weekends_per_month"), 3),
  };
}

const hasShifts = (wish: ShiftWish) => wish.preferred_shifts.length > 0 || wish.unwanted_shifts.length > 0;
export const isEmptyWeek = (week: WeekWish) => !hasShifts(week) && week.blocked_days.length === 0 && !week.weekend;

/** Entries without any selection are no wish and are not stored. */
export function toPayload(values: WishValues): WishValues {
  return {
    ...values,
    monthly_preferences: Object.fromEntries(Object.entries(values.monthly_preferences).filter(([, wish]) => hasShifts(wish))),
    week_preferences: Object.fromEntries(Object.entries(values.week_preferences).filter(([, week]) => !isEmptyWeek(week))),
  };
}

export function choiceOf(wish: ShiftWish, code: string): ShiftChoice {
  if (wish.unwanted_shifts.includes(code)) return "unwanted";
  return wish.preferred_shifts.includes(code) ? "preferred" : "neutral";
}

/** A shift is either preferred, neutral or excluded, never two at once. */
export function withChoice<T extends ShiftWish>(wish: T, code: string, choice: ShiftChoice): T {
  const without = (list: string[]) => list.filter((entry) => entry !== code);
  return {
    ...wish,
    preferred_shifts: choice === "preferred" ? [...without(wish.preferred_shifts), code] : without(wish.preferred_shifts),
    unwanted_shifts: choice === "unwanted" ? [...without(wish.unwanted_shifts), code] : without(wish.unwanted_shifts),
  };
}

/** Changing the period keeps the meaning: 1 per month becomes 3 per quarter and the other way round. */
export function changeQuotaPeriod(quota: Quota | undefined, period: QuotaPeriod | null, limits: Record<QuotaPeriod, number>): Quota | undefined {
  if (!period) return undefined;
  if (!quota) return { period, amount: period === "month" ? 1 : 3 };
  if (quota.period === period) return quota;
  const amount = period === "quarter" ? quota.amount * 3 : quota.amount === 0 ? 0 : Math.max(1, Math.round(quota.amount / 3));
  return { period, amount: Math.min(amount, limits[period]) };
}

export function formatQuota(type: QuotaType, quota: Quota, isGerman = true): string {
  if (!isGerman) return `${type === "night" ? "Night shift" : "Late shift"}: ${quota.amount} ${quota.amount === 1 ? "week" : "weeks"} per ${quota.period}`;
  return `${type === "night" ? "Nachtschicht" : "Spätschicht"}: ${quota.amount} ${quota.amount === 1 ? "Woche" : "Wochen"} pro ${quota.period === "month" ? "Monat" : "Quartal"}`;
}

const DAY_NAMES = { de: ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"], en: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] };
/** Monday first */
export const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
export const dayName = (day: number, isGerman: boolean) => DAY_NAMES[isGerman ? "de" : "en"][day];
export const sortDays = (days: number[]) => WEEKDAY_ORDER.filter((day) => days.includes(day));

export function monthLabel(month: string, isGerman: boolean): string {
  const [year, number] = month.split("-").map(Number);
  return new Date(year, number - 1, 1).toLocaleDateString(isGerman ? "de-DE" : "en-US", { month: "long", year: "numeric" });
}

/** One line per kind of wish, e.g. "bevorzugt E1, E2 · nicht N". */
export function describeWeekWish(wish: ShiftWish & Partial<WeekWish>, isGerman: boolean): string {
  const parts: string[] = [];
  if (wish.preferred_shifts.length > 0) parts.push(`${isGerman ? "bevorzugt" : "preferred"} ${wish.preferred_shifts.join(", ")}`);
  if (wish.unwanted_shifts.length > 0) parts.push(`${isGerman ? "nicht" : "not"} ${wish.unwanted_shifts.join(", ")}`);
  if (wish.blocked_days?.length) parts.push(`${isGerman ? "frei" : "off"} ${sortDays(wish.blocked_days).map((day) => dayName(day, isGerman)).join(", ")}`);
  if (wish.weekend === "prefer") parts.push(isGerman ? "Wochenenddienst gewünscht" : "weekend duty wanted");
  if (wish.weekend === "avoid") parts.push(isGerman ? "Wochenende vermeiden" : "avoid the weekend");
  return parts.join(" · ");
}

export interface WishSummaryGroup { title: string; items: string[] }

/** Overview of all active wishes; groups without a wish have no items. */
export function summarizeWishes(values: WishValues, isGerman: boolean, colleagueNames: Map<number, string> = new Map()): WishSummaryGroup[] {
  const t = (de: string, en: string) => (isGerman ? de : en);
  const general: string[] = [];
  const shifts = describeWeekWish({ preferred_shifts: values.preferred_shifts, unwanted_shifts: values.unwanted_shifts }, isGerman);
  if (shifts) general.push(`${t("Schichten", "Shifts")}: ${shifts}`);
  if (values.blocked_days.length > 0) general.push(`${t("Freie Wochentage", "Days off")}: ${sortDays(values.blocked_days).map((day) => dayName(day, isGerman)).join(", ")}`);
  if (values.preferred_holidays.length > 0) general.push(`${t("Feiertage frei", "Holidays off")}: ${values.preferred_holidays.join(", ")}`);
  if (values.preferred_colleagues.length > 0) general.push(`${t("Wunschkollegen", "Preferred colleagues")}: ${values.preferred_colleagues.map((id) => colleagueNames.get(id) || `#${id}`).join("; ")}`);

  const quotas = (["night", "late"] as QuotaType[]).flatMap((type) => (values.shift_quotas[type] ? [formatQuota(type, values.shift_quotas[type] as Quota, isGerman)] : []));
  if (values.max_nights_per_month && !values.shift_quotas.night) quotas.push(t(`Höchstens ${values.max_nights_per_month} Nachtschichten pro Monat`, `At most ${values.max_nights_per_month} night shifts per month`));

  const weekend: string[] = [];
  if (values.weekend_late_preferred) weekend.push(t("Bei Wochenenddienst bevorzugt Spätschicht", "Late shift preferred on weekend duty"));
  if (values.max_weekends_per_month) weekend.push(t(`Höchstens ${values.max_weekends_per_month} ${values.max_weekends_per_month === 1 ? "Wochenende" : "Wochenenden"} pro Monat`, `At most ${values.max_weekends_per_month} weekends per month`));

  const months = Object.entries(values.monthly_preferences).filter(([, wish]) => hasShifts(wish)).sort(([left], [right]) => left.localeCompare(right))
    .map(([month, wish]) => `${monthLabel(month, isGerman)}: ${describeWeekWish(wish, isGerman)}`);
  const weeks = Object.entries(values.week_preferences).filter(([, week]) => !isEmptyWeek(week)).sort(([left], [right]) => left.localeCompare(right))
    .map(([monday, week]) => `${formatWeekLabel(monday, isGerman)}: ${describeWeekWish(week, isGerman)}`);
  return [
    { title: t("Allgemeine Schichtpräferenzen", "General shift preferences"), items: general },
    { title: t("Monatliche und quartalsweise Wünsche", "Monthly and quarterly wishes"), items: quotas },
    { title: t("Wochenendpräferenzen", "Weekend preferences"), items: weekend },
    { title: t("Monatliche Ausnahmen", "Monthly exceptions"), items: months },
    { title: t("Wochenausnahmen", "Weekly exceptions"), items: weeks },
  ];
}
