/* ================================================ */
/* Stundenkonto-Ausgleich bei Freischicht            */
/*                                                   */
/* Pure logic: running hour account (sum of the      */
/* monthly differences up to the planned month),     */
/* impact of a change, and compensation candidates.  */
/* The UI lives in Shiftplan.tsx (confirm dialog).   */
/* ================================================ */

import type { ShiftHoursEmployee } from "../../api/shiftHours";
import type { Absence } from "../../api/absences";
import type { HolidayMap } from "../../utils/deHolidays";
import { computeShiftChangeHoursDelta } from "./shiftplan.hours";

/** A compensation is only proposed once the running account is worse than this (hours, negative). */
export const COMPENSATION_TRIGGER_MINUS_HOURS = 30;

/** Codes that turn a worked shift into time off. */
export const FREE_CHANGE_CODES = new Set(["FS", "ABW", ""]);

export type HourAccountImpact = {
  employeeName: string;
  /** Running account up to and including the planned month, before the change (h). */
  balanceBefore: number;
  /** Hours the change itself adds or removes in the planned month (h, negative = fewer hours). */
  monthDelta: number;
  /** Running account after the change (h). */
  balanceAfter: number;
  /** Hours needed to bring the account back to 0 (h, positive). */
  neededHours: number;
  /** Shift code a compensation day would be planned with (the code that was replaced). */
  compensationCode: string;
  candidates: CompensationCandidate[];
};

export type CompensationCandidate = {
  day: number;
  /** Hours this day adds if the compensation shift is planned (h). */
  hours: number;
};

/** Sum of monthly differences from January up to `monthIndex1` (inclusive). */
export function runningBalanceThroughMonth(progress: ShiftHoursEmployee | undefined, monthIndex1: number): number {
  if (!progress) return 0;
  const total = (progress.months || [])
    .filter((entry) => entry.month <= monthIndex1)
    .reduce((sum, entry) => sum + (Number(entry.diff_hours) || 0), 0);
  return Math.round(total * 100) / 100;
}

function isFreeCode(code: string | null | undefined): boolean {
  return !String(code || "").trim();
}

function dateKey(year: number, monthIndex1: number, day: number): string {
  return `${year}-${String(monthIndex1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function isDayInAbsence(absences: Absence[], key: string): boolean {
  return absences.some((absence) => absence.start_date <= key && key <= absence.end_date);
}

/**
 * Builds the impact of changing `employeeName` on `changedDays` to `newCode`.
 * Returns null when the change is not a free-time change or the account stays above the trigger.
 */
export function buildHourAccountImpact(args: {
  employeeName: string;
  progress: ShiftHoursEmployee | undefined;
  schedule: Record<string, Record<number, string>>;
  changedDays: number[];
  newCode: string;
  year: number;
  monthIndex1: number;
  daysInMonth: number;
  holidays: HolidayMap;
  absences: Absence[];
  sollHours: number;
  maxCandidates?: number;
}): HourAccountImpact | null {
  const { employeeName, progress, schedule, changedDays, newCode, year, monthIndex1, daysInMonth, holidays, absences, sollHours } = args;
  const normalizedNew = String(newCode || "").trim().toUpperCase();
  if (!FREE_CHANGE_CODES.has(normalizedNew) || changedDays.length === 0) return null;

  const change = computeShiftChangeHoursDelta({
    schedule,
    changes: changedDays.map((day) => ({ employeeName, day, newCode: normalizedNew === "" ? null : normalizedNew })),
    year,
    monthIndex1,
    daysInMonth,
    holidays,
    absencesByEmployee: { [employeeName]: absences },
    sollHours,
  })[0];
  if (!change) return null;

  const balanceBefore = runningBalanceThroughMonth(progress, monthIndex1);
  const balanceAfter = Math.round((balanceBefore + change.delta) * 100) / 100;
  if (balanceAfter >= -COMPENSATION_TRIGGER_MINUS_HOURS) return null;

  const compensationCode = String(schedule[employeeName]?.[changedDays[0]] || "").trim().toUpperCase();
  const candidates = findCompensationCandidates({
    employeeName, schedule, changedDays, compensationCode, year, monthIndex1, daysInMonth, holidays, absences, sollHours,
    limit: args.maxCandidates ?? 5,
  });

  return {
    employeeName,
    balanceBefore,
    monthDelta: change.delta,
    balanceAfter,
    neededHours: Math.round(-balanceAfter * 100) / 100,
    compensationCode,
    candidates,
  };
}

/**
 * Days on which the employee is off today and could work to compensate: no shift, no absence,
 * no holiday and not one of the changed days. Weekdays come first, then the earliest days.
 */
export function findCompensationCandidates(args: {
  employeeName: string;
  schedule: Record<string, Record<number, string>>;
  changedDays: number[];
  compensationCode: string;
  year: number;
  monthIndex1: number;
  daysInMonth: number;
  holidays: HolidayMap;
  absences: Absence[];
  sollHours: number;
  limit: number;
}): CompensationCandidate[] {
  const { employeeName, schedule, changedDays, compensationCode, year, monthIndex1, daysInMonth, holidays, absences, sollHours, limit } = args;
  if (!compensationCode) return [];
  const row = schedule[employeeName] || {};
  const changed = new Set(changedDays);

  const free: number[] = [];
  for (let day = 1; day <= daysInMonth; day++) {
    if (changed.has(day)) continue;
    if (!isFreeCode(row[day]) && String(row[day]).trim().toUpperCase() !== "FS") continue;
    const key = dateKey(year, monthIndex1, day);
    if (holidays[key]) continue;
    if (isDayInAbsence(absences, key)) continue;
    free.push(day);
  }

  const weekday = (day: number) => {
    const dow = new Date(year, monthIndex1 - 1, day).getDay();
    return dow !== 0 && dow !== 6;
  };
  free.sort((a, b) => Number(weekday(b)) - Number(weekday(a)) || a - b);

  const result: CompensationCandidate[] = [];
  for (const day of free) {
    if (result.length >= limit) break;
    const hours = computeShiftChangeHoursDelta({
      schedule,
      changes: [{ employeeName, day, newCode: compensationCode }],
      year,
      monthIndex1,
      daysInMonth,
      holidays,
      absencesByEmployee: { [employeeName]: absences },
      sollHours,
    })[0]?.delta ?? 0;
    if (hours > 0) result.push({ day, hours: Math.round(hours * 100) / 100 });
  }
  return result.sort((a, b) => a.day - b.day);
}
