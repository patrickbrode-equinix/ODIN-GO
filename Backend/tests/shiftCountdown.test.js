import { test } from "node:test";
import assert from "node:assert/strict";
import { getShiftCountdown, formatCountdown } from "../../Frontend/src/components/operations/shiftCountdown.ts";

const ms = (iso) => Date.parse(iso);

test("upcoming shift counts down to its start", () => {
  // Früh-Schicht 06:30 Berlin (CET, UTC+1) = 05:30Z
  const c = getShiftCountdown("2026-12-21T05:30:00Z", "2026-12-21T14:30:00Z", ms("2026-12-21T04:30:00Z"));
  assert.equal(c.phase, "upcoming");
  assert.equal(c.remainingMs, 60 * 60 * 1000);
  assert.equal(c.progress, 0);
  assert.equal(formatCountdown(c.remainingMs), "1:00:00");
});

test("active shift counts down to its end and reports progress", () => {
  const c = getShiftCountdown("2026-12-21T05:30:00Z", "2026-12-21T14:30:00Z", ms("2026-12-21T10:00:00Z"));
  assert.equal(c.phase, "active");
  assert.equal(c.remainingMs, 4.5 * 60 * 60 * 1000);
  assert.equal(c.progress, 0.5);
  assert.equal(formatCountdown(c.remainingMs), "4:30:00");
});

test("exact start instant is already active, exact end instant is already ended", () => {
  const start = "2026-12-21T05:30:00Z";
  const end = "2026-12-21T14:30:00Z";
  assert.equal(getShiftCountdown(start, end, ms(start)).phase, "active");
  assert.equal(getShiftCountdown(start, end, ms(end)).phase, "ended");
});

test("ended shift reports zero remaining time", () => {
  const c = getShiftCountdown("2026-12-21T05:30:00Z", "2026-12-21T14:30:00Z", ms("2026-12-21T15:00:00Z"));
  assert.deepEqual(c, { phase: "ended", remainingMs: 0, progress: 1 });
  assert.equal(formatCountdown(c.remainingMs), "00:00");
});

test("night shift crossing midnight stays active after midnight until its end on the next day", () => {
  // Nachtschicht 21:45 Berlin (CET) = 20:45Z until 06:45 Berlin next day = 05:45Z
  const start = "2026-12-21T20:45:00Z";
  const end = "2026-12-22T05:45:00Z";
  const beforeMidnight = getShiftCountdown(start, end, ms("2026-12-21T22:00:00Z"));
  assert.equal(beforeMidnight.phase, "active");
  const afterMidnight = getShiftCountdown(start, end, ms("2026-12-21T23:30:00Z"));
  assert.equal(afterMidnight.phase, "active");
  assert.equal(formatCountdown(afterMidnight.remainingMs), "6:15:00");
  assert.equal(getShiftCountdown(start, end, ms("2026-12-22T05:45:00Z")).phase, "ended");
});

test("countdown is independent of the timezone of the viewer (absolute instants)", () => {
  // The same instants give the same result regardless of process.env.TZ, since only epoch ms are compared.
  const c = getShiftCountdown("2026-07-01T04:30:00Z", "2026-07-01T13:30:00Z", ms("2026-07-01T06:00:00Z"));
  assert.equal(c.phase, "active");
  assert.equal(formatCountdown(c.remainingMs), "7:30:00");
});

test("invalid timestamps yield null so the UI can show a placeholder", () => {
  assert.equal(getShiftCountdown("not-a-date", "2026-12-21T14:30:00Z", Date.now()), null);
  assert.equal(getShiftCountdown("2026-12-21T05:30:00Z", undefined, Date.now()), null);
});

test("formatCountdown rounds up to whole seconds and handles negative or NaN input", () => {
  assert.equal(formatCountdown(1), "00:01");
  assert.equal(formatCountdown(1000), "00:01");
  assert.equal(formatCountdown(1001), "00:02");
  assert.equal(formatCountdown(59 * 60 * 1000 + 59_000), "59:59");
  assert.equal(formatCountdown(3600 * 1000), "1:00:00");
  assert.equal(formatCountdown(-5000), "00:00");
  assert.equal(formatCountdown(Number.NaN), "00:00");
});

import { formatShiftWindow } from "../../Frontend/src/components/operations/shiftCountdown.ts";

test("formatShiftWindow shows the operational-timezone wall clock times", () => {
  // Frühschicht 06:30-15:30 Berlin (CET)
  assert.deepEqual(
    formatShiftWindow("2026-12-21T05:30:00Z", "2026-12-21T14:30:00Z", "Europe/Berlin"),
    { from: "06:30", to: "15:30", crossesMidnight: false },
  );
});

test("formatShiftWindow flags night shifts that end on the next calendar day", () => {
  assert.deepEqual(
    formatShiftWindow("2026-12-21T20:45:00Z", "2026-12-22T05:45:00Z", "Europe/Berlin"),
    { from: "21:45", to: "06:45", crossesMidnight: true },
  );
});

test("formatShiftWindow returns null for invalid input and falls back for an unknown timezone", () => {
  assert.equal(formatShiftWindow("garbage", "2026-12-21T14:30:00Z", "Europe/Berlin"), null);
  assert.deepEqual(
    formatShiftWindow("2026-12-21T05:30:00Z", "2026-12-21T14:30:00Z", "Not/AZone"),
    { from: "06:30", to: "15:30", crossesMidnight: false },
  );
});
