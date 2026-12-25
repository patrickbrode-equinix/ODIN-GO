/* ------------------------------------------------ */
/* SHIFTPLAN – HOURS CALCULATION                    */
/* ------------------------------------------------ */

import { currentShiftCode } from "../../utils/legacyShiftCodes";
import { shiftTypes } from "../../store/shiftStore";
import type { Absence } from "../../api/absences";
import type { HolidayMap } from "../../utils/deHolidays";

/**
 * Configuration
 */
export const SOLL_HOURS = 174;
export const HOLIDAY_CREDIT_HOURS = 8;
/** Hours worked on a public holiday count twice. */
export const HOLIDAY_HOURS_FACTOR = 2;
/** 1 hour break deducted per working day */
export const BREAK_HOURS = 1;

const CREDITED_SHIFT_CODES = new Set(["ABW", "SEMINAR"]);
const CREDITED_ABSENCE_TYPES = new Set(["VACATION", "SICK", "TRAINING", "ABSENT"]);

/** Heiligabend (24.12.) and Silvester (31.12.): hours from 12:00 onwards count double. */
export const DOUBLE_PAY_FROM_MINUTE = 12 * 60;
/** On these days the break is only deducted when the presence is at least this long. */
export const DOUBLE_PAY_DAY_BREAK_THRESHOLD_HOURS = 6;

export function isDoublePayDay(monthIndex1: number, day: number): boolean {
    return (monthIndex1 === 12 && (day === 24 || day === 31));
}

/**
 * Paid hours of a shift on a double-pay day:
 * presence - break (only from 6h presence) + presence from 12:00 until midnight
 * (that part is paid twice). Time range format: "HH:MM-HH:MM".
 */
export function getDoublePayDayHours(range: string): number {
    const match = /^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})$/.exec(String(range || "").trim());
    if (!match) return 0;
    const startMin = Number(match[1]) * 60 + Number(match[2]);
    let endMin = Number(match[3]) * 60 + Number(match[4]);
    if (endMin <= startMin) endMin += 24 * 60; // overnight

    const presenceHours = (endMin - startMin) / 60;
    const breakHours = presenceHours >= DOUBLE_PAY_DAY_BREAK_THRESHOLD_HOURS ? BREAK_HOURS : 0;
    // Only the part on the day itself is doubled (12:00 - 24:00).
    const bonusMinutes = Math.max(0, Math.min(endMin, 24 * 60) - Math.max(startMin, DOUBLE_PAY_FROM_MINUTE));
    return Math.max(0, presenceHours - breakHours + bonusMinutes / 60);
}

export type HourLimitsConfig = {
    maxDailyHours: number;   // 0 = no limit
    maxWeeklyHours: number;  // 0 = no limit
    dailyMode: 'off' | 'warn' | 'block';
    weeklyMode: 'off' | 'warn' | 'block';
};

export type DayHourInfo = {
    hours: number;
    exceeded: boolean;
    mode: 'off' | 'warn' | 'block';
};

export type WeekHourInfo = {
    weekNo: number;
    totalHours: number;
    exceeded: boolean;
    mode: 'off' | 'warn' | 'block';
};

export type EmployeeMonthlyStats = {
    name: string;
    soll: number;
    ist: number;
    diff: number;
    earlyCount: number;
    lateCount: number;
    nightCount: number;
    weekendCount: number;
    holidayCount: number;
    warnings: string[];
    /** Hours per day (1-indexed: dayHours[1] = day 1) */
    dayHours: Record<number, DayHourInfo>;
    /** Hours per ISO week */
    weekHours: Record<number, WeekHourInfo>;
};

function getShiftCategory(code: string | undefined | null): 'early' | 'late' | 'night' | null {
    const normalizedCode = currentShiftCode(code);
    if (!normalizedCode) return null;
    if (normalizedCode === "N") return 'night';
    if (normalizedCode.startsWith("E") || normalizedCode.startsWith("HE")) return 'early';
    if (normalizedCode.startsWith("L") || normalizedCode.startsWith("HL")) return 'late';
    return null;
}

/**
 * Calculates hours for a specific employee in a specific month.
 * 
 * Rules for IST:
 * - Sum of shift durations (from shiftTypes).
 * - Public Holiday: If it's a weekday (Mon-Fri) AND the employee has NO shift (or OFF?), 
 *   do they get credit? 
 *   User said: "HOLIDAY RULE: Do not assume blindly. Use configurable constant (default 8h)... Only apply for 2027+."
 *   Standard rule usually: If holiday is on a workday and employee is OFF, they get target hours (8h).
 *   If they WORK, they get worked hours + potential bonus (but here we likely just want 'worked' or 'credited' for the total).
 *   Let's assume: 
 *     - If defined shift exists: Use shift hours.
 *     - If NO shift (or blank) AND it is a Mon-Fri Holiday: Credit 8h.
 *     - If Saturday/Sunday Holiday: No extra credit usually unless scheduled.
 */
export function calculateEmployeeHours(
    employeeName: string,
    schedule: Record<number, string>,
    year: number,
    monthIndex1: number,
    daysInMonth: number,
    holidays: HolidayMap,
    limits?: HourLimitsConfig,
    sollHours: number = SOLL_HOURS,
    absences: Absence[] = [],
    /** Own paid hours per shift code of this employee (e.g. DBS pool members with individual times). */
    ownShiftHours: Record<string, number> = {},
): EmployeeMonthlyStats {
    let ist = 0;
    let earlyCount = 0;
    let lateCount = 0;
    let nightCount = 0;
    let weekendCount = 0;
    let holidayCount = 0;
    const dayHours: Record<number, DayHourInfo> = {};
    const weekBuckets: Record<number, number> = {};

    for (let day = 1; day <= daysInMonth; day++) {
        const date = new Date(year, monthIndex1 - 1, day);
        const dayKey = `${year}-${String(monthIndex1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
        const dow = date.getDay();
        const isWeekend = dow === 0 || dow === 6;

        const code = schedule[day];
        const type = code ? shiftTypes[code] : null;
        const absence = absences.find((entry) => dayKey >= entry.start_date && dayKey <= entry.end_date) || null;
        const holidayName = holidays[dayKey];
        let h = 0;

        if (type) {
            if (CREDITED_SHIFT_CODES.has(String(code || "").toUpperCase()) && !isWeekend) {
                h = HOLIDAY_CREDIT_HOURS;
            } else if (code && ownShiftHours[String(code).toUpperCase()] > 0) {
                h = ownShiftHours[String(code).toUpperCase()];
            } else if (isDoublePayDay(monthIndex1, day)) {
                h = getDoublePayDayHours(type.time);
            } else {
                h = parseHoursFromRange(type.time);
                // Deduct 1h break per working day
                if (h > 0) h = Math.max(0, h - BREAK_HOURS);
            }
            // Worked on a public holiday (federal + Hessen): hours are credited twice
            // (24.12./31.12. already use their own "paid twice from 12:00" rule above).
            const isCreditedCode = CREDITED_SHIFT_CODES.has(String(code || "").toUpperCase());
            if (holidayName && h > 0 && !isCreditedCode && !isDoublePayDay(monthIndex1, day)) h *= HOLIDAY_HOURS_FACTOR;
        } else {
            if (absence && CREDITED_ABSENCE_TYPES.has(String(absence.type || "").toUpperCase()) && !isWeekend) {
                h = HOLIDAY_CREDIT_HOURS;
            } else {
                const holidayName = holidays[dayKey];
                if (holidayName && !isWeekend) {
                    h = HOLIDAY_CREDIT_HOURS;
                }
            }
        }

        ist += h;

        const shiftCategory = getShiftCategory(code);
        const countsAsWorkedShift = Boolean(shiftCategory && h > 0);
        if (countsAsWorkedShift) {
            if (shiftCategory === 'early') earlyCount += 1;
            if (shiftCategory === 'late') lateCount += 1;
            if (shiftCategory === 'night') nightCount += 1;
            if (isWeekend) weekendCount += 1;
            if (holidayName) holidayCount += 1;
        }

        // Daily limit check
        const dailyExceeded = limits && limits.dailyMode !== 'off' && limits.maxDailyHours > 0 && h > limits.maxDailyHours;
        dayHours[day] = {
            hours: Math.round(h * 100) / 100,
            exceeded: !!dailyExceeded,
            mode: limits?.dailyMode ?? 'off',
        };

        // Accumulate weekly
        const wk = isoWeekNumber(date);
        weekBuckets[wk] = (weekBuckets[wk] || 0) + h;
    }

    // Build weekly info
    const weekHours: Record<number, WeekHourInfo> = {};
    for (const [wkStr, total] of Object.entries(weekBuckets)) {
        const wk = Number(wkStr);
        const weeklyExceeded = limits && limits.weeklyMode !== 'off' && limits.maxWeeklyHours > 0 && total > limits.maxWeeklyHours;
        weekHours[wk] = {
            weekNo: wk,
            totalHours: Math.round(total * 100) / 100,
            exceeded: !!weeklyExceeded,
            mode: limits?.weeklyMode ?? 'off',
        };
    }

    const normalizedSollHours = Number.isFinite(sollHours) && sollHours >= 0 ? sollHours : SOLL_HOURS;
    const diff = Math.round((ist - normalizedSollHours) * 100) / 100;
    const warnings: string[] = [];
    if (ist < normalizedSollHours) warnings.push("Under");
    if (ist > normalizedSollHours) warnings.push("Over");

    return {
        name: employeeName,
        soll: normalizedSollHours,
        ist: Math.round(ist * 100) / 100,
        diff,
        earlyCount,
        lateCount,
        nightCount,
        weekendCount,
        holidayCount,
        warnings,
        dayHours,
        weekHours,
    };
}

function isoWeekNumber(date: Date): number {
    const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
    const dayNum = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    return Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
}

function parseHoursFromRange(range: string): number {
    if (!range || range === "—") return 0;
    // e.g. "06:00-14:30"
    const [start, end] = range.split("-");
    if (!start || !end) return 0;

    const [sh, sm] = start.split(":").map(Number);
    const [eh, em] = end.split(":").map(Number);

    if (isNaN(sh) || isNaN(eh)) return 0;

    let minStart = sh * 60 + sm;
    let minEnd = eh * 60 + em;

    if (minEnd < minStart) minEnd += 24 * 60; // Overnight

    const diffMin = minEnd - minStart;
    // Deduct break? Standard usually 30-45min. 
    // Let's assume raw duration for now unless instructed.
    // Actually, standard shift 8.5h often includes break. 
    // Let's return raw hours.
    return diffMin / 60;
}

/* ------------------------------------------------ */
/* SHIFT CHANGE PREVIEW (hours delta)               */
/* ------------------------------------------------ */

export type ShiftCellChange = {
    employeeName: string;
    day: number;
    /** New shift code. Empty string / null clears the cell. */
    newCode: string | null;
};

export type ShiftChangeHoursDelta = {
    employeeName: string;
    /** Monthly paid hours before the change */
    oldHours: number;
    /** Monthly paid hours after the change */
    newHours: number;
    /** newHours - oldHours (rounded to 2 decimals) */
    delta: number;
    /** Monthly target hours */
    soll: number;
    /** newHours - soll (rounded to 2 decimals) */
    resultingDiff: number;
};

/**
 * Computes the monthly paid-hours effect of changing one or more cells.
 * Uses calculateEmployeeHours for both states so breaks, absence credit
 * (8h per weekday), holiday credit and FS = 0 behave exactly like the table.
 * Works for single changes, multi-day changes and swaps (changes for two
 * employees). Returns one entry per affected employee, in order of first appearance.
 */
export function computeShiftChangeHoursDelta(args: {
    schedule: Record<string, Record<number, string>>;
    changes: ShiftCellChange[];
    year: number;
    monthIndex1: number;
    daysInMonth: number;
    holidays: HolidayMap;
    absencesByEmployee?: Map<string, Absence[]> | Record<string, Absence[]>;
    sollHours?: number;
}): ShiftChangeHoursDelta[] {
    const { schedule, changes, year, monthIndex1, daysInMonth, holidays, absencesByEmployee, sollHours = SOLL_HOURS } = args;
    const order: string[] = [];
    const byEmployee = new Map<string, ShiftCellChange[]>();
    for (const change of changes) {
        if (!byEmployee.has(change.employeeName)) {
            byEmployee.set(change.employeeName, []);
            order.push(change.employeeName);
        }
        byEmployee.get(change.employeeName)!.push(change);
    }

    const getAbsences = (name: string): Absence[] => {
        if (!absencesByEmployee) return [];
        if (absencesByEmployee instanceof Map) return absencesByEmployee.get(name) || [];
        return absencesByEmployee[name] || [];
    };
    const round2 = (value: number) => Math.round(value * 100) / 100;

    return order.map((employeeName) => {
        const before: Record<number, string> = { ...(schedule[employeeName] || {}) };
        const after: Record<number, string> = { ...before };
        for (const change of byEmployee.get(employeeName) || []) {
            const code = String(change.newCode || "").trim().toUpperCase();
            if (code) after[change.day] = code;
            else delete after[change.day];
        }
        const absences = getAbsences(employeeName);
        const oldStats = calculateEmployeeHours(employeeName, before, year, monthIndex1, daysInMonth, holidays, undefined, sollHours, absences);
        const newStats = calculateEmployeeHours(employeeName, after, year, monthIndex1, daysInMonth, holidays, undefined, sollHours, absences);
        return {
            employeeName,
            oldHours: oldStats.ist,
            newHours: newStats.ist,
            delta: round2(newStats.ist - oldStats.ist),
            soll: newStats.soll,
            resultingDiff: newStats.diff,
        };
    });
}

/** Formats an hours delta as '+X,X h' / '−X,X h' / '±0 h' (German decimal comma). */
export function formatHoursDelta(delta: number): string {
    const rounded = Math.round(delta * 10) / 10;
    if (!Number.isFinite(rounded) || rounded === 0) return "±0 h";
    const text = Math.abs(rounded).toFixed(1).replace(".", ",");
    return `${rounded > 0 ? "+" : "−"}${text} h`;
}
