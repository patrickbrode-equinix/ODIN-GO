import { test } from "node:test";
import assert from "node:assert/strict";
import { sanitizeKpiForTv } from "../routes/operationsDisplay.js";

test("sanitizeKpiForTv strips admin-internal notes and identifiers before they reach the TV", () => {
  const entry = {
    kpi: {
      id: 1, key: "csat", name: "CSAT", shortLabel: "CSAT", category: "operational",
      unit: "percent", unitLabel: "%", decimals: 1, targetValue: 95, evaluationDirection: "higher_better",
      comment: "Excludes the outage on the 14th — see INC-4821, do not share with customer X",
      createdBy: "admin@equinix.com", updatedBy: "admin@equinix.com", responsibleUserId: 42,
    },
    currentPeriod: {
      value: 94.2, periodStart: "2026-12-01", periodEnd: "2026-12-31",
      comment: "Manual adjustment pending finance review", enteredBy: "ops-lead@equinix.com",
    },
    status: "warning",
    trend: { delta: -0.8, direction: "down" },
    stale: false,
  };

  const sanitized = sanitizeKpiForTv(entry);

  assert.equal(sanitized.kpi.comment, undefined);
  assert.equal(sanitized.kpi.createdBy, undefined);
  assert.equal(sanitized.kpi.updatedBy, undefined);
  assert.equal(sanitized.kpi.responsibleUserId, undefined);
  assert.equal(sanitized.currentPeriod.comment, undefined);
  assert.equal(sanitized.currentPeriod.enteredBy, undefined);

  // The numbers and status the TV is actually meant to show must survive untouched.
  assert.equal(sanitized.kpi.shortLabel, "CSAT");
  assert.equal(sanitized.currentPeriod.value, 94.2);
  assert.equal(sanitized.status, "warning");
  assert.deepEqual(sanitized.trend, { delta: -0.8, direction: "down" });
});

test("sanitizeKpiForTv handles a KPI with no published value", () => {
  const entry = { kpi: { id: 2, key: "sla", name: "SLA", shortLabel: "SLA", category: "operational", unit: "percent" }, currentPeriod: null, status: "no_data", trend: null, stale: false };
  const sanitized = sanitizeKpiForTv(entry);
  assert.equal(sanitized.currentPeriod, null);
  assert.equal(sanitized.status, "no_data");
});
