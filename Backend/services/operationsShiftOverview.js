/* ------------------------------------------------ */
/* Operations – Shift Overview                       */
/* Reads the REAL ODIN-GO shift-planning data        */
/* (shifts, shift_definitions, weekplan_roles) —     */
/* never a duplicate/manual shift system, never      */
/* hardcoded shift times.                            */
/* Calendar days and shift windows are evaluated in  */
/* the operational timezone (OPERATIONAL_TIMEZONE),  */
/* never in the server's local zone.                 */
/* ------------------------------------------------ */

import pool from "../db.js";
import { config } from "../config/index.js";
import { formatShiftMonthLabel } from "../lib/shiftplanMonth.js";
import { isLegacyShiftCode } from "../lib/legacyShiftCodes.js";
import {
  resolveShiftWindow, shiftTimesToInstants, computeShiftStatus,
  dateKeyInTimeZone, addDaysToDateKey, weekdayOfDateKey,
} from "../lib/shiftWindow.js";

const RELEVANT_SHIFT_TYPES = new Set(['early', 'late', 'night', 'special']);

async function loadDefinitionsByCode() {
  const { rows } = await pool.query(`
    SELECT definition.*, COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'weekday', override.weekday,
          'start_time', override.start_time,
          'end_time', override.end_time,
          'start_day_offset', override.start_day_offset,
          'end_day_offset', override.end_day_offset
        ) ORDER BY override.weekday
      ) FILTER (WHERE override.id IS NOT NULL),
      '[]'::jsonb
    ) AS day_overrides
    FROM shift_definitions definition
    LEFT JOIN shift_definition_day_overrides override ON override.shift_definition_id = definition.id
    GROUP BY definition.id
  `);
  const map = new Map();
  for (const row of rows) {
    const overridesByWeekday = {};
    for (const override of row.day_overrides || []) overridesByWeekday[override.weekday] = override;
    map.set(String(row.code || '').toUpperCase(), { ...row, overridesByWeekday });
  }
  return map;
}

// dateKey: "YYYY-MM-DD" in the operational timezone.
async function loadShiftsForDay(dateKey) {
  const [year, month, day] = dateKey.split('-').map(Number);
  const label = formatShiftMonthLabel(year, month);
  if (!label) return [];
  const { rows } = await pool.query(
    'SELECT employee_name, shift_code FROM shifts WHERE month = $1 AND day = $2',
    [label, day]
  );
  return rows;
}

async function loadLeadRolesForDate(dateKey) {
  const { rows } = await pool.query(
    "SELECT employee_name, role_key FROM weekplan_roles WHERE date = $1 AND role_key IN ('dispatcher', 'lead')",
    [dateKey]
  );
  const map = new Map();
  for (const row of rows) {
    const list = map.get(row.employee_name) || [];
    list.push(row.role_key);
    map.set(row.employee_name, list);
  }
  return map;
}

// Returns today's full "Scheduled Employees" lineup: shifts active right now (including a night
// shift still running from yesterday), plus today's upcoming and already-ended shifts.
// Deliberately does NOT cross-reference actual attendance (that table is manually entered and
// not reliably complete) — every entry here is "Scheduled", never "Present", so the label is
// never misleading about what kind of data this is.
// startsAt / endsAt are absolute ISO instants, so the TV can count down in any browser timezone.
export async function getShiftOverview({ at = new Date(), timeZone = config.OPERATIONAL_TIMEZONE || "Europe/Berlin" } = {}) {
  const now = at instanceof Date ? at : new Date(at);
  const todayKey = dateKeyInTimeZone(now, timeZone);
  const yesterdayKey = addDaysToDateKey(todayKey, -1);

  const tomorrowKey = addDaysToDateKey(todayKey, 1);

  const [definitions, todaysShifts, yesterdaysShifts, tomorrowsShifts, leadRoles] = await Promise.all([
    loadDefinitionsByCode(),
    loadShiftsForDay(todayKey),
    loadShiftsForDay(yesterdayKey),
    loadShiftsForDay(tomorrowKey),
    loadLeadRolesForDate(todayKey),
  ]);

  function buildEntry(row, scheduledDateKey) {
    const code = String(row.shift_code || '').toUpperCase();
    const definition = definitions.get(code);
    // Retired codes stay readable: a plan made before the change still shows its people.
    if (!definition || (definition.is_active === false && !isLegacyShiftCode(code))) return null;
    if (!RELEVANT_SHIFT_TYPES.has(String(definition.shift_type))) return null;
    const window = resolveShiftWindow(definition, definition.overridesByWeekday, weekdayOfDateKey(scheduledDateKey));
    const { start, end } = shiftTimesToInstants(scheduledDateKey, window, timeZone);
    const status = computeShiftStatus(now, start, end);
    return {
      employeeName: row.employee_name,
      shiftCode: code,
      shiftName: definition.name,
      shiftType: String(definition.shift_type),
      shortName: definition.short_name,
      colorHex: definition.color_hex,
      scheduledDate: scheduledDateKey,
      startsAt: start.toISOString(),
      endsAt: end.toISOString(),
      status,
      roles: leadRoles.get(row.employee_name) || [],
    };
  }

  const entries = [];
  for (const row of yesterdaysShifts) {
    const entry = buildEntry(row, yesterdayKey);
    if (entry && entry.status === 'active') entries.push(entry); // only a carry-over still running now
  }
  for (const row of todaysShifts) {
    const entry = buildEntry(row, todayKey);
    if (entry) entries.push(entry);
  }

  entries.sort((left, right) => left.startsAt.localeCompare(right.startsAt));

  const active = entries.filter((entry) => entry.status === 'active');
  const upcoming = entries.filter((entry) => entry.status === 'upcoming');
  const ended = entries.filter((entry) => entry.status === 'ended');

  // Tomorrow's shifts: used by the TV single-shift slides as "next start" once today's shift of that type is over.
  const nextDay = [];
  for (const row of tomorrowsShifts) {
    const entry = buildEntry(row, tomorrowKey);
    if (entry) nextDay.push(entry);
  }
  nextDay.sort((left, right) => left.startsAt.localeCompare(right.startsAt));

  return {
    asOf: now.toISOString(),
    date: todayKey,
    timeZone,
    counts: { active: active.length, upcoming: upcoming.length, ended: ended.length, total: entries.length },
    active,
    upcoming,
    ended,
    nextDay,
  };
}
