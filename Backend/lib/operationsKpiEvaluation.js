/* ———————————————————————————————— */
/* ODIN OPERATIONS – KPI EVALUATION                 */
/* Pure helpers: status against target/thresholds,   */
/* trend vs. previous comparable period, staleness.   */
/* No DB access here on purpose (easy to unit test).  */
/* ———————————————————————————————— */

/**
 * Evaluate a KPI value against its own configured thresholds/direction.
 * Never treats a missing value or missing rule as a false positive/negative —
 * returns 'no_data' / 'not_evaluated' explicitly instead.
 */
export function evaluateKpiStatus(kpiDefinition, value) {
  if (value == null || Number.isNaN(Number(value))) {
    return "no_data";
  }
  const direction = kpiDefinition?.evaluation_direction ?? kpiDefinition?.evaluationDirection ?? "none";
  const v = Number(value);

  if (direction === "none") return "not_evaluated";

  if (direction === "target_range") {
    const min = toNumberOrNull(kpiDefinition?.target_range_min ?? kpiDefinition?.targetRangeMin);
    const max = toNumberOrNull(kpiDefinition?.target_range_max ?? kpiDefinition?.targetRangeMax);
    if (min == null || max == null) return "not_evaluated";
    if (v >= min && v <= max) return "good";
    const warning = toNumberOrNull(kpiDefinition?.warning_threshold ?? kpiDefinition?.warningThreshold);
    if (warning != null) {
      const distance = v < min ? min - v : v - max;
      if (distance <= warning) return "warning";
    }
    return "critical";
  }

  if (direction === "exact_target") {
    const target = toNumberOrNull(kpiDefinition?.target_value ?? kpiDefinition?.targetValue);
    if (target == null) return "not_evaluated";
    if (v === target) return "good";
    const warning = toNumberOrNull(kpiDefinition?.warning_threshold ?? kpiDefinition?.warningThreshold);
    if (warning != null && Math.abs(v - target) <= warning) return "warning";
    return "critical";
  }

  // higher_better / lower_better
  const target = toNumberOrNull(kpiDefinition?.target_value ?? kpiDefinition?.targetValue);
  const warningThreshold = toNumberOrNull(kpiDefinition?.warning_threshold ?? kpiDefinition?.warningThreshold);
  const criticalThreshold = toNumberOrNull(kpiDefinition?.critical_threshold ?? kpiDefinition?.criticalThreshold);
  if (target == null) return "not_evaluated";

  const better = direction === "higher_better" ? v >= target : v <= target;
  if (better) return "good";

  if (criticalThreshold != null) {
    const breached = direction === "higher_better" ? v <= criticalThreshold : v >= criticalThreshold;
    if (breached) return "critical";
  }
  if (warningThreshold != null) {
    const breached = direction === "higher_better" ? v <= warningThreshold : v >= warningThreshold;
    if (breached) return "warning";
  }
  // A target was missed but no threshold rule says how badly — report the
  // miss without inventing a severity that was never configured.
  return criticalThreshold == null && warningThreshold == null ? "not_evaluated" : "warning";
}

/**
 * Trend vs. the previous *comparable* period (same period_type/length).
 * Returns null when there is nothing to compare against.
 */
export function evaluateKpiTrend(currentValue, previousValue, evaluationDirection) {
  if (currentValue == null || previousValue == null) return null;
  const delta = Number(currentValue) - Number(previousValue);
  if (delta === 0) return { delta: 0, direction: "flat" };
  const improving = evaluationDirection === "lower_better" ? delta < 0 : delta > 0;
  return { delta, direction: improving ? "up" : "down" };
}

/**
 * A KPI value is stale when its period's data wasn't refreshed within the
 * KPI's own reporting interval (converted to a day count) plus one grace period.
 */
export function isKpiValueStale(lastUpdatedAt, reportingInterval, now = new Date()) {
  if (!lastUpdatedAt) return true;
  const days = { daily: 1, weekly: 7, monthly: 31, quarterly: 95, custom: 31 }[reportingInterval] ?? 31;
  const ageMs = now.getTime() - new Date(lastUpdatedAt).getTime();
  return ageMs > days * 24 * 60 * 60 * 1000;
}

function toNumberOrNull(value) {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isNaN(n) ? null : n;
}
