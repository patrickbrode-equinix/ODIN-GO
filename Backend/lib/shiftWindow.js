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
