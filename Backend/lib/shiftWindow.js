/* ------------------------------------------------ */
/* Pure helpers for resolving a shift definition's   */
/* configured time window (incl. per-weekday         */
/* overrides) into real local wall-clock timestamps. */
/* Mirrors the midnight-crossing convention used by   */
/* getDurationHours() in routes/shiftConfig.js.       */
/* ------------------------------------------------ */

export function resolveShiftWindow(definition, overridesByWeekday, weekday) {
  const override = overridesByWeekday?.[weekday];
  if (override) {
    return {
      startTime: override.start_time,
      endTime: override.end_time,
      startDayOffset: Number(override.start_day_offset || 0),
      endDayOffset: Number(override.end_day_offset || 0),
    };
  }
  return {
    startTime: definition.start_time,
    endTime: definition.end_time,
    startDayOffset: Number(definition.start_day_offset || 0),
    endDayOffset: Number(definition.end_day_offset || 0),
  };
}

// baseDateKey: "YYYY-MM-DD", the local calendar date the shift is scheduled for.
export function shiftTimesToLocalDates(baseDateKey, window) {
  const [year, month, day] = String(baseDateKey).split('-').map(Number);
  const [startHour, startMinute] = String(window.startTime || '00:00').slice(0, 5).split(':').map(Number);
  const [endHour, endMinute] = String(window.endTime || '00:00').slice(0, 5).split(':').map(Number);
  const start = new Date(year, month - 1, day + Number(window.startDayOffset || 0), startHour, startMinute, 0, 0);
  const end = new Date(year, month - 1, day + Number(window.endDayOffset || 0), endHour, endMinute, 0, 0);
  return { start, end };
}

export function computeShiftStatus(now, start, end) {
  if (now < start) return 'upcoming';
  if (now >= end) return 'ended';
  return 'active';
}

/* ------------------------------------------------ */
/* Timezone-aware variants                           */
/* Shift times are wall-clock times in the operational */
/* timezone (config OPERATIONAL_TIMEZONE, Europe/Berlin */
/* by default), not in the server's local zone. The  */
/* server may run in UTC (containers), so the helpers */
/* below never rely on the process timezone.         */
/* ------------------------------------------------ */

const zoneFormatters = new Map();

function zonePartsFormatter(timeZone) {
  if (!zoneFormatters.has(timeZone)) {
    zoneFormatters.set(timeZone, new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit",
    }));
  }
  return zoneFormatters.get(timeZone);
}

function zoneParts(instant, timeZone) {
  const parts = {};
  for (const part of zonePartsFormatter(timeZone).formatToParts(instant)) {
    if (part.type !== "literal") parts[part.type] = Number(part.value);
  }
  return parts;
}

/** Offset in ms of the given timezone from UTC at this instant (east positive). */
export function timeZoneOffsetMs(instant, timeZone) {
  const p = zoneParts(instant, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

/** Calendar date key ("YYYY-MM-DD") of an instant as seen in the given timezone. */
export function dateKeyInTimeZone(instant, timeZone) {
  const p = zoneParts(instant, timeZone);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

/** Adds calendar days to a "YYYY-MM-DD" key without any timezone involvement. */
export function addDaysToDateKey(dateKey, amount) {
  const [year, month, day] = String(dateKey).split("-").map(Number);
  const d = new Date(Date.UTC(year, month - 1, day + amount));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

/** Weekday (0 = Sunday … 6 = Saturday) of a "YYYY-MM-DD" key, timezone independent. */
export function weekdayOfDateKey(dateKey) {
  const [year, month, day] = String(dateKey).split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

/** Converts a wall-clock time in the given timezone to the exact instant (DST-safe). */
export function zonedWallClockToInstant({ year, month, day, hour, minute }, timeZone) {
  const wallAsUtc = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  let instant = wallAsUtc - timeZoneOffsetMs(new Date(wallAsUtc), timeZone);
  // Second pass corrects for a DST transition between the guess and the result.
  instant = wallAsUtc - timeZoneOffsetMs(new Date(instant), timeZone);
  return new Date(instant);
}

/**
 * Like shiftTimesToLocalDates, but interprets the window in the operational timezone.
 * baseDateKey: "YYYY-MM-DD" (calendar date of the shift in that timezone).
 * Night shifts with endDayOffset 1 end on the following calendar day.
 */
export function shiftTimesToInstants(baseDateKey, window, timeZone) {
  const [startHour, startMinute] = String(window.startTime || "00:00").slice(0, 5).split(":").map(Number);
  const [endHour, endMinute] = String(window.endTime || "00:00").slice(0, 5).split(":").map(Number);
  const startDay = addDaysToDateKey(baseDateKey, Number(window.startDayOffset || 0));
  const endDay = addDaysToDateKey(baseDateKey, Number(window.endDayOffset || 0));
  const [sy, sm, sd] = startDay.split("-").map(Number);
  const [ey, em, ed] = endDay.split("-").map(Number);
  return {
    start: zonedWallClockToInstant({ year: sy, month: sm, day: sd, hour: startHour, minute: startMinute }, timeZone),
    end: zonedWallClockToInstant({ year: ey, month: em, day: ed, hour: endHour, minute: endMinute }, timeZone),
  };
}
