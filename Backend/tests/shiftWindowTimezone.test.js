import { test } from "node:test";
import assert from "node:assert/strict";
import {
  zonedWallClockToInstant, shiftTimesToInstants, dateKeyInTimeZone, addDaysToDateKey, weekdayOfDateKey,
} from "../lib/shiftWindow.js";

const TZ = "Europe/Berlin";

test("winter wall-clock time in Berlin converts to UTC+1", () => {
  const d = zonedWallClockToInstant({ year: 2026, month: 12, day: 21, hour: 6, minute: 30 }, TZ);
  assert.equal(d.toISOString(), "2026-12-21T05:30:00.000Z");
});

test("summer wall-clock time in Berlin converts to UTC+2 (DST)", () => {
  const d = zonedWallClockToInstant({ year: 2026, month: 7, day: 1, hour: 6, minute: 30 }, TZ);
  assert.equal(d.toISOString(), "2026-07-01T04:30:00.000Z");
});

test("shift window is interpreted in Berlin regardless of the server timezone", () => {
  const { start, end } = shiftTimesToInstants("2026-12-21", { startTime: "06:30", endTime: "15:30", startDayOffset: 0, endDayOffset: 0 }, TZ);
  assert.equal(start.toISOString(), "2026-12-21T05:30:00.000Z");
  assert.equal(end.toISOString(), "2026-12-21T14:30:00.000Z");
});

test("night shift ending on the next calendar day keeps the correct end date", () => {
  const { start, end } = shiftTimesToInstants("2026-12-31", { startTime: "21:45", endTime: "06:45", startDayOffset: 0, endDayOffset: 1 }, TZ);
  assert.equal(start.toISOString(), "2026-12-31T20:45:00.000Z");
  assert.equal(end.toISOString(), "2027-01-01T05:45:00.000Z");
});

test("negative start offset places the start on the previous calendar day", () => {
  const { start } = shiftTimesToInstants("2026-03-01", { startTime: "22:00", endTime: "06:00", startDayOffset: -1, endDayOffset: 0 }, TZ);
  assert.equal(start.toISOString(), "2026-02-28T21:00:00.000Z");
});

test("dateKeyInTimeZone uses the operational calendar day, not UTC", () => {
  // 23:30 UTC on 20 Dec is already 00:30 on 21 Dec in Berlin
  assert.equal(dateKeyInTimeZone(new Date("2026-12-20T23:30:00Z"), TZ), "2026-12-21");
  assert.equal(dateKeyInTimeZone(new Date("2026-12-20T21:30:00Z"), TZ), "2026-12-20");
});

test("addDaysToDateKey and weekdayOfDateKey are calendar-safe", () => {
  assert.equal(addDaysToDateKey("2026-03-01", -1), "2026-02-28");
  assert.equal(addDaysToDateKey("2026-12-31", 1), "2027-01-01");
  assert.equal(weekdayOfDateKey("2026-12-20"), 0); // Sunday
});
