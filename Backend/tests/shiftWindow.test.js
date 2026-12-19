import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveShiftWindow, shiftTimesToLocalDates, computeShiftStatus } from "../lib/shiftWindow.js";

test("resolveShiftWindow falls back to the definition when there is no override for the weekday", () => {
  const definition = { start_time: "06:30", end_time: "15:30", start_day_offset: 0, end_day_offset: 0 };
  const window = resolveShiftWindow(definition, { 0: { start_time: "07:00", end_time: "16:00", start_day_offset: 0, end_day_offset: 0 } }, 1);
  assert.equal(window.startTime, "06:30");
  assert.equal(window.endTime, "15:30");
});

test("resolveShiftWindow uses the per-weekday override when present", () => {
  const definition = { start_time: "06:30", end_time: "15:30", start_day_offset: 0, end_day_offset: 0 };
  const window = resolveShiftWindow(definition, { 6: { start_time: "07:00", end_time: "16:00", start_day_offset: 0, end_day_offset: 0 } }, 6);
  assert.equal(window.startTime, "07:00");
  assert.equal(window.endTime, "16:00");
});

test("shiftTimesToLocalDates resolves a same-day shift to local wall-clock timestamps", () => {
  const { start, end } = shiftTimesToLocalDates("2026-12-19", { startTime: "06:30", endTime: "15:30", startDayOffset: 0, endDayOffset: 0 });
  assert.equal(start.getFullYear(), 2026);
  assert.equal(start.getMonth(), 11);
  assert.equal(start.getDate(), 19);
  assert.equal(start.getHours(), 6);
  assert.equal(start.getMinutes(), 30);
  assert.equal(end.getDate(), 19);
  assert.equal(end.getHours(), 15);
});

test("shiftTimesToLocalDates rolls a midnight-crossing night shift into the next calendar day", () => {
  const { start, end } = shiftTimesToLocalDates("2026-12-19", { startTime: "21:45", endTime: "06:45", startDayOffset: 0, endDayOffset: 1 });
  assert.equal(start.getDate(), 19);
  assert.equal(start.getHours(), 21);
  assert.equal(end.getDate(), 20);
  assert.equal(end.getHours(), 6);
});

test("shiftTimesToLocalDates rolls over a month boundary correctly", () => {
  const { end } = shiftTimesToLocalDates("2026-12-31", { startTime: "21:45", endTime: "06:45", startDayOffset: 0, endDayOffset: 1 });
  assert.equal(end.getFullYear(), 2027);
  assert.equal(end.getMonth(), 0);
  assert.equal(end.getDate(), 1);
});

test("computeShiftStatus reports upcoming, active and ended correctly", () => {
  const start = new Date(2026, 11, 19, 6, 30);
  const end = new Date(2026, 11, 19, 15, 30);
  assert.equal(computeShiftStatus(new Date(2026, 11, 19, 6, 0), start, end), "upcoming");
  assert.equal(computeShiftStatus(new Date(2026, 11, 19, 10, 0), start, end), "active");
  assert.equal(computeShiftStatus(new Date(2026, 11, 19, 15, 30), start, end), "ended");
  assert.equal(computeShiftStatus(new Date(2026, 11, 19, 16, 0), start, end), "ended");
});

test("computeShiftStatus treats a night shift as still active right after midnight", () => {
  const start = new Date(2026, 11, 19, 21, 45);
  const end = new Date(2026, 11, 20, 6, 45);
  assert.equal(computeShiftStatus(new Date(2026, 11, 20, 1, 0), start, end), "active");
  assert.equal(computeShiftStatus(new Date(2026, 11, 20, 7, 0), start, end), "ended");
});
