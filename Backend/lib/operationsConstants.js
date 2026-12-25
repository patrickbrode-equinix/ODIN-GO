/* ———————————————————————————————— */
/* ODIN OPERATIONS – SHARED CONSTANTS               */
/* Enums, char limits and defaults used by every    */
/* operations route/service. Single source of truth */
/* so admin/employee/TV surfaces never disagree.     */
/* ———————————————————————————————— */

export const KPI_CATEGORIES = Object.freeze(["operational", "workforce"]);

export const KPI_UNITS = Object.freeze(["percent", "minutes", "seconds", "hours", "count", "per_hour", "custom"]);

export const KPI_DATA_TYPES = Object.freeze(["integer", "decimal"]);

export const KPI_EVALUATION_DIRECTIONS = Object.freeze([
  "higher_better",
  "lower_better",
  "target_range",
  "exact_target",
  "none",
]);

export const KPI_REPORTING_INTERVALS = Object.freeze(["daily", "weekly", "monthly", "quarterly", "custom"]);

export const KPI_DATA_SOURCES = Object.freeze(["manual", "import", "external_api"]);

export const KPI_PERIOD_TYPES = Object.freeze(["day", "week", "month", "quarter", "custom"]);

export const KPI_VALUE_STATUSES = Object.freeze(["draft", "published"]);

// KPI status against its own thresholds/target. Distinct from "stale", which
// is a separate, orthogonal flag derived from the reporting interval.
export const KPI_STATUS = Object.freeze(["good", "warning", "critical", "no_data", "not_evaluated"]);

export const PRIORITIES = Object.freeze(["normal", "high", "critical"]);

export const ESCALATION_STATUSES = Object.freeze(["open", "awaiting_support", "in_progress", "resolved", "closed"]);

export const HANDOVER_STATUSES = Object.freeze(["open", "in_progress", "resolved", "archived"]);

export const HANDOVER_CATEGORIES = Object.freeze([
  "customer_operations",
  "cross_connects",
  "smart_hands",
  "trouble_tickets",
  "projects",
  "safety",
  "site_operations",
  "access",
  "deliveries",
  "general",
]);

export const IDEA_STATUSES = Object.freeze([
  "new",
  "under_review",
  "approved",
  "in_progress",
  "implemented",
  "rejected",
  "archived",
]);

export const WEEKLY_ACTION_STATUSES = Object.freeze(["open", "in_progress", "blocked", "completed", "cancelled"]);

export const DISPLAY_NAME_MODES = Object.freeze(["full", "first_last_initial", "initials", "hidden"]);

export const TV_SLIDE_CATEGORIES = Object.freeze([
  "daily_briefing",
  "meeting",
  "shift_overview",
  "operational_performance",
  "workforce_performance",
  "shift_handover",
  "escalations",
  "continuous_improvement",
  "weekly_actions",
  "shift_early",
  "shift_late",
  "shift_night",
]);

// Suggested defaults only (section 39 of the spec) — every value is
// configurable per display profile; these are just the seed.
export const TV_SLIDE_DEFAULT_DURATIONS_SECONDS = Object.freeze({
  daily_briefing: 30,
  meeting: 30,
  shift_overview: 20,
  operational_performance: 25,
  workforce_performance: 25,
  shift_handover: 30,
  escalations: 30,
  continuous_improvement: 25,
  weekly_actions: 20,
  shift_early: 20,
  shift_late: 20,
  shift_night: 20,
});

export const CHAR_LIMITS = Object.freeze({
  ideaTitle: 80,
  ideaDescription: 300,
  ideaImplementation: 500,
  handoverTitle: 80,
  handoverDescription: 400,
  handoverNextAction: 200,
  kpiComment: 2000,
  escalationTitle: 160,
});

export function clampText(value, maxLength) {
  return String(value ?? "").trim().slice(0, maxLength);
}
