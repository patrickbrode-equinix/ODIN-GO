import { test } from "node:test";
import assert from "node:assert/strict";
import {
  aggregateKpiValues, periodPresetRange, validateKpiComparisonInput, periodTypeForReportingInterval,
} from "../lib/kpiComparison.js";

test("ratio KPIs aggregate as sum(numerator)/sum(denominator), not as average of ratios", () => {
  const result = aggregateKpiValues([
    { value: 50, numerator: 5, denominator: 10 },
    { value: 10, numerator: 90, denominator: 90 },
  ]);
  // (5 + 90) / (10 + 90) = 0.95, the plain average of the ratios would be 0.55
  assert.equal(result.method, "ratio");
  assert.ok(Math.abs(result.value - 0.95) < 1e-9);
  assert.equal(result.count, 2);
});

test("plain KPIs average their values and ignore rows without any value", () => {
  const result = aggregateKpiValues([{ value: 10 }, { value: 20 }, { value: null }]);
  assert.equal(result.method, "average");
  assert.equal(result.value, 15);
  assert.equal(result.count, 2);
});

test("no usable rows yields null, never zero", () => {
  assert.deepEqual(aggregateKpiValues([]), { value: null, count: 0, method: null });
  assert.deepEqual(aggregateKpiValues([{ value: null }]), { value: null, count: 0, method: null });
});

test("year and quarter presets produce inclusive ISO ranges", () => {
  assert.deepEqual(periodPresetRange("year", 2026), { label: "2026", start: "2026-01-01", end: "2026-12-31" });
  assert.deepEqual(periodPresetRange("quarter", 2027, 1), { label: "Q1 2027", start: "2027-01-01", end: "2027-03-31" });
  assert.deepEqual(periodPresetRange("quarter", 2028, 2), { label: "Q2 2028", start: "2028-04-01", end: "2028-06-30" });
  assert.deepEqual(periodPresetRange("quarter", 2026, 4), { label: "Q4 2026", start: "2026-10-01", end: "2026-12-31" });
});

test("invalid presets are rejected", () => {
  assert.throws(() => periodPresetRange("quarter", 2026, 5));
  assert.throws(() => periodPresetRange("year", 1800));
  assert.throws(() => periodPresetRange("month", 2026));
});

test("comparison input needs a name and two valid, ordered periods", () => {
  const ok = validateKpiComparisonInput({
    name: " Q1 Vergleich ", labelA: "Q1 2026", startA: "2026-01-01", endA: "2026-03-31",
    labelB: "Q1 2027", startB: "2027-01-01", endB: "2027-03-31",
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.value.name, "Q1 Vergleich");

  assert.equal(validateKpiComparisonInput({ name: "", labelA: "a", startA: "2026-01-01", endA: "2026-01-02", labelB: "b", startB: "2026-01-01", endB: "2026-01-02" }).ok, false);
  assert.equal(validateKpiComparisonInput({ name: "x", labelA: "a", startA: "2026-03-01", endA: "2026-01-01", labelB: "b", startB: "2026-01-01", endB: "2026-01-02" }).ok, false);
  assert.equal(validateKpiComparisonInput({ name: "x", labelA: "a", startA: "01.01.2026", endA: "2026-01-02", labelB: "b", startB: "2026-01-01", endB: "2026-01-02" }).ok, false);
});

test("reporting interval maps to the stored period type, unknown intervals map to null", () => {
  assert.equal(periodTypeForReportingInterval("monthly"), "month");
  assert.equal(periodTypeForReportingInterval("quarterly"), "quarter");
  assert.equal(periodTypeForReportingInterval("whatever"), null);
});
