import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeStatusBarConfig, buildShiftGroups } from "../lib/tvDisplayExtras.js";

test("status bar config defaults to disabled with all items on", () => {
  assert.deepEqual(normalizeStatusBarConfig(undefined), {
    enabled: false, showClock: true, showWeather: true, showStock: true,
  });
  assert.deepEqual(normalizeStatusBarConfig({}), {
    enabled: false, showClock: true, showWeather: true, showStock: true,
  });
});

test("status bar config keeps explicit booleans and ignores junk", () => {
  assert.deepEqual(normalizeStatusBarConfig({ enabled: true, showWeather: false, showStock: "yes" }), {
    enabled: true, showClock: true, showWeather: false, showStock: true,
  });
  assert.equal(normalizeStatusBarConfig([1, 2]).enabled, false);
});

const entry = (overrides) => ({
  employeeName: "A", shiftCode: "F1", shiftName: "Früh", shiftType: "early",
  colorHex: "#f59e0b", status: "active",
  startsAt: "2026-12-20T05:00:00.000Z", endsAt: "2026-12-20T13:00:00.000Z", roles: [],
  ...overrides,
});

test("shift groups: one block per shift type in fixed order, employees sorted", () => {
  const groups = buildShiftGroups([
    entry({ employeeName: "Zoe", shiftType: "night", shiftCode: "N1", status: "upcoming",
      startsAt: "2026-12-20T21:00:00.000Z", endsAt: "2026-12-21T05:00:00.000Z" }),
    entry({ employeeName: "Bert" }),
    entry({ employeeName: "Anna" }),
    entry({ employeeName: "Carl", shiftType: "late", shiftCode: "S1", shiftName: "Spät",
      status: "upcoming", startsAt: "2026-12-20T13:00:00.000Z", endsAt: "2026-12-20T21:00:00.000Z" }),
  ]);
  assert.deepEqual(groups.map((g) => g.shiftType), ["early", "late", "night"]);
  assert.deepEqual(groups[0].members.map((m) => m.employeeName), ["Anna", "Bert"]);
  assert.equal(groups[0].label, "Frühschicht");
});

test("active group counts down to its end, upcoming group to its start", () => {
  const groups = buildShiftGroups([
    entry({ endsAt: "2026-12-20T13:00:00.000Z" }),
    entry({ employeeName: "B", endsAt: "2026-12-20T14:00:00.000Z" }),
    entry({ employeeName: "C", shiftType: "night", status: "upcoming",
      startsAt: "2026-12-20T21:00:00.000Z", endsAt: "2026-12-21T05:00:00.000Z" }),
  ]);
  const early = groups.find((g) => g.shiftType === "early");
  const night = groups.find((g) => g.shiftType === "night");
  assert.equal(early.status, "active");
  assert.equal(early.targetKind, "end");
  assert.equal(early.targetAt, "2026-12-20T14:00:00.000Z");
  assert.equal(night.status, "upcoming");
  assert.equal(night.targetKind, "start");
  assert.equal(night.targetAt, "2026-12-20T21:00:00.000Z");
});

test("ended-only input yields no groups", () => {
  assert.deepEqual(buildShiftGroups([entry({ status: "ended" })]), []);
});
