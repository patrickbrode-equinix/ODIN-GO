import { test } from "node:test";
import assert from "node:assert/strict";
import { buildShiftGroups, buildSingleShiftSlots } from "../lib/tvDisplayExtras.js";

const entry = (over) => ({
  employeeName: "Anna Test", shiftCode: "N", shiftName: "Nacht", shiftType: "night",
  colorHex: null, status: "active", startsAt: "2026-12-20T21:00:00.000Z", endsAt: "2026-12-21T05:00:00.000Z",
  roles: [], ...over,
});

test("running night shift is the current slot, with target end", () => {
  const current = buildShiftGroups([entry({})]);
  const slots = buildSingleShiftSlots(current, []);
  assert.equal(slots.shift_night.isNext, false);
  assert.equal(slots.shift_night.group.targetKind, "end");
  assert.equal(slots.shift_night.group.targetAt, "2026-12-21T05:00:00.000Z");
});

test("after the night shift ended, the slot falls back to tomorrow's next start", () => {
  const tomorrow = [entry({ status: "upcoming", startsAt: "2026-12-21T21:00:00.000Z", endsAt: "2026-12-22T05:00:00.000Z" })];
  const slots = buildSingleShiftSlots([], tomorrow);
  assert.equal(slots.shift_night.isNext, true);
  assert.equal(slots.shift_night.group.targetKind, "start");
  assert.equal(slots.shift_night.group.targetAt, "2026-12-21T21:00:00.000Z");
});

test("a type with nothing planned yields null", () => {
  const slots = buildSingleShiftSlots([], []);
  assert.equal(slots.shift_early, null);
  assert.equal(slots.shift_late, null);
  assert.equal(slots.shift_night, null);
});
