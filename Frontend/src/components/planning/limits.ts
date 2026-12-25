export interface LimitValue { min: number | null; max: number | null; binding: boolean }
export type Limits = Record<string, LimitValue>;
export interface LimitMeta { limitMetrics: Record<string, { label: string; unit: string; max: number }>; limitPeriods: string[] }

const EN: Record<string, string> = { total_days: "All duties", early_days: "Early shifts", late_days: "Late shifts", night_weeks: "Night weeks", weekends: "Weekend duties" };
export const metricLabel = (metric: string, meta: LimitMeta, isGerman: boolean) => (isGerman ? meta.limitMetrics[metric]?.label : EN[metric]) || metric;

/** An entry without a minimum and without a maximum is no limit. */
export function withLimit(limits: Limits, key: string, part: Partial<LimitValue>): Limits {
  const next = { ...limits, [key]: { ...(limits[key] || { min: null, max: null, binding: false }), ...part } };
  if (next[key].min === null && next[key].max === null) delete next[key];
  return next;
}

export function describeLimits(limits: Limits, meta: LimitMeta, isGerman: boolean): string[] {
  return Object.entries(limits).map(([key, limit]) => {
    const [metric, period] = key.split(".");
    const range = limit.min !== null && limit.max !== null ? `${limit.min}–${limit.max}` : limit.min !== null ? `${isGerman ? "mindestens" : "at least"} ${limit.min}` : `${isGerman ? "höchstens" : "at most"} ${limit.max}`;
    return `${metricLabel(metric, meta, isGerman)}: ${range} ${isGerman ? "pro" : "per"} ${period === "month" ? (isGerman ? "Monat" : "month") : (isGerman ? "Quartal" : "quarter")}${limit.binding ? (isGerman ? " (verbindlich)" : " (binding)") : ""}`;
  });
}
