/* ------------------------------------------------ */
/* Operations – Shift Overview                       */
/* Reads the REAL ODIN-GO shift-planning data        */
/* (shifts, shift_definitions, weekplan_roles) —     */
/* never a duplicate/manual shift system, never      */
/* hardcoded shift times.                            */
/* ------------------------------------------------ */

import pool from "../db.js";
import { formatShiftMonthLabel } from "../lib/shiftplanMonth.js";
import { resolveShiftWindow, shiftTimesToLocalDates, computeShiftStatus } from "../lib/shiftWindow.js";

const RELEVANT_SHIFT_TYPES = new Set(['early', 'late', 'night', 'special']);

function dateKeyOf(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function addDays(date, amount) {
  const copy = new Date(date);
  copy.setDate(copy.getDate() + amount);
  return copy;
}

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

async function loadShiftsForDay(date) {
  const label = formatShiftMonthLabel(date.getFullYear(), date.getMonth() + 1);
  if (!label) return [];
  const { rows } = await pool.query(
    'SELECT employee_name, shift_code FROM shifts WHERE month = $1 AND day = $2',
    [label, date.getDate()]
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
export async function getShiftOverview({ at = new Date() } = {}) {
  const now = at instanceof Date ? at : new Date(at);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const yesterday = addDays(today, -1);

  const [definitions, todaysShifts, yesterdaysShifts, leadRoles] = await Promise.all([
    loadDefinitionsByCode(),
    loadShiftsForDay(today),
    loadShiftsForDay(yesterday),
    loadLeadRolesForDate(dateKeyOf(today)),
  ]);

  const todayKey = dateKeyOf(today);
  const yesterdayKey = dateKeyOf(yesterday);

  function buildEntry(row, scheduledDateKey, weekday) {
    const code = String(row.shift_code || '').toUpperCase();
    const definition = definitions.get(code);
    if (!definition || definition.is_active === false) return null;
    if (!RELEVANT_SHIFT_TYPES.has(String(definition.shift_type))) return null;
    const window = resolveShiftWindow(definition, definition.overridesByWeekday, weekday);
    const { start, end } = shiftTimesToLocalDates(scheduledDateKey, window);
    const status = computeShiftStatus(now, start, end);
    return {
      employeeName: row.employee_name,
      shiftCode: code,
      shiftName: definition.name,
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
    const entry = buildEntry(row, yesterdayKey, yesterday.getDay());
    if (entry && entry.status === 'active') entries.push(entry); // only a carry-over still running now
  }
  for (const row of todaysShifts) {
    const entry = buildEntry(row, todayKey, today.getDay());
    if (entry) entries.push(entry);
  }

  entries.sort((left, right) => left.startsAt.localeCompare(right.startsAt));

  const active = entries.filter((entry) => entry.status === 'active');
  const upcoming = entries.filter((entry) => entry.status === 'upcoming');
  const ended = entries.filter((entry) => entry.status === 'ended');

  return {
    asOf: now.toISOString(),
    date: todayKey,
    counts: { active: active.length, upcoming: upcoming.length, ended: ended.length, total: entries.length },
    active,
    upcoming,
    ended,
  };
}
