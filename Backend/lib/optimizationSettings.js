/* ================================================ */
/* Optimisation settings (admin)                     */
/* One JSON document in app_settings                 */
/* ('shiftplan.optimization'). Settings that already  */
/* exist elsewhere (rotation rules, staffing, wish    */
/* strengths, minimum weekend distance) are NOT       */
/* repeated here.                                     */
/* Legal and safety rules (rest time, forbidden       */
/* changes, absences, two night weeks per month) have  */
/* no switch at all: weights only order what is       */
/* already permitted.                                 */
/* ================================================ */

import { HOLIDAY_MODES } from './holidayPlanning.js';

export const OPTIMIZATION_KEY = 'shiftplan.optimization';

export const HISTORY_WINDOWS = Object.freeze(['current_month', 'current_quarter', 'rolling_3', 'rolling_6', 'rolling_12', 'calendar_year']);

export const WEIGHT_KEYS = Object.freeze([
  'general_wishes', 'week_exceptions', 'weekend_fairness', 'holiday_fairness', 'night_fairness', 'late_fairness',
  'workload', 'bad_changes', 'blocks', 'history', 'consecutive_weekends', 'plan_stability',
]);

/** Metrics that can be limited per employee, with the unit shown in the user interface. */
export const LIMIT_METRICS = Object.freeze({
  total_days: Object.freeze({ label: 'Dienste gesamt', unit: 'Tage', max: 92 }),
  early_days: Object.freeze({ label: 'Frühschichten', unit: 'Tage', max: 92 }),
  late_days: Object.freeze({ label: 'Spätschichten', unit: 'Tage', max: 92 }),
  night_weeks: Object.freeze({ label: 'Nachtschichtwochen', unit: 'Wochen', max: 6 }),
  weekends: Object.freeze({ label: 'Wochenenddienste', unit: 'Wochenenden', max: 14 }),
});
export const LIMIT_PERIODS = Object.freeze(['month', 'quarter']);

export const THOROUGHNESS = Object.freeze(['quick', 'normal', 'thorough']);
export const HINT_WINDOWS = Object.freeze([1, 3, 6, 12]);

export const DEFAULT_OPTIMIZATION = Object.freeze({
  enabled: true,
  // Who is planned on public holidays (see lib/holidayPlanning.js)
  holidays: Object.freeze({
    mode: 'long_blocks', // 'all' = everybody can be planned on a holiday, as before
    min_days: 6, // 6 = Monday-Saturday or the whole week, 7 = only the whole week
    company_days: true, // Christmas Eve and New Year's Eve are treated like public holidays
  }),
  // How the generator closes missing hours, and how long it searches for a better distribution
  generator: Object.freeze({
    thoroughness: 'normal',
    fill_weekends: true,
    early_fallback: true,
    use_blocked_weekdays: true,
    extra_staff: 2,
    max_below_target: 15,
    catchup_hours: 48,
    relief_hours: 12,
  }),
  // Hints in the draft: they only point something out and never change the plan
  hints: Object.freeze({
    enabled: true,
    frequency: true,
    early: true,
    late: true,
    night: true,
    weekend: true,
    colo: true,
    window_months: 3,
    percent: 50,
    understaffed: true,
    overstaffed: true,
    overstaffed_from: 1,
  }),
  weekend: Object.freeze({
    history_window: 'rolling_6',
    // 'weekend' = Saturday and/or Sunday counts once; 'days' = every day counts on its own
    count_mode: 'weekend',
    // Weekend that crosses a month or quarter end: 'saturday' = belongs to its Saturday, 'days' = each day to its own month
    boundary_mode: 'saturday',
    saturday_weight: 1,
    sunday_weight: 1,
    max_per_quarter: null,
    max_per_quarter_binding: false,
    max_consecutive: 1,
    max_consecutive_binding: false,
    max_deviation: 1,
    prefer_full_blocks: true,
    prefer_free_weekends: true,
    // 100 = weekend fairness decides before general wishes, 0 = general wishes first
    fairness_vs_wishes: 60,
  }),
  wishes: Object.freeze({
    night_quota_binding: false,
    late_quota_binding: false,
    week_exception_binding: true,
    weekend_late_counts_to_quota: true,
    // The general night limit (rotation rules) usually allows one night week. With this switch an explicit wish
    // for two night weeks may use the absolute maximum of two.
    night_quota_may_exceed_limit: true,
  }),
  blocks: Object.freeze({
    max_same_blocks: null,
    max_same_blocks_binding: false,
    min_weeks_between_nights: 2,
    min_weeks_between_nights_binding: false,
  }),
  // Limits for every employee: { "<metric>.<period>": { min, max, binding } }
  limits: Object.freeze({}),
  weights: Object.freeze({
    general_wishes: 60,
    week_exceptions: 90,
    weekend_fairness: 85,
    holiday_fairness: 50,
    night_fairness: 60,
    late_fairness: 30,
    workload: 60,
    bad_changes: 50,
    blocks: 50,
    history: 70,
    consecutive_weekends: 80,
    plan_stability: 0,
  }),
});

const intOrNull = (value) => (value === null || value === undefined || value === '' ? null : Number(value));

/** Limits of one level (general or per employee). Returns { error } or { value }. */
export function parseLimits(input) {
  if (input === null || input === undefined) return { value: {} };
  if (typeof input !== 'object' || Array.isArray(input)) return { error: 'Ungültige Grenzwerte' };
  const value = {};
  for (const [key, raw] of Object.entries(input)) {
    const [metric, period] = key.split('.');
    if (!LIMIT_METRICS[metric] || !LIMIT_PERIODS.includes(period)) return { error: `Unbekannter Grenzwert „${key}“` };
    if (!raw) continue;
    const { label, max: ceiling } = LIMIT_METRICS[metric];
    const min = intOrNull(raw.min);
    const max = intOrNull(raw.max);
    for (const number of [min, max]) {
      if (number !== null && (!Number.isInteger(number) || number < 0 || number > ceiling)) return { error: `${label}: erlaubt sind ganze Zahlen von 0 bis ${ceiling}` };
    }
    if (min !== null && max !== null && min > max) return { error: `${label}: Das Minimum darf nicht über dem Maximum liegen` };
    if (min === null && max === null) continue;
    value[key] = { min, max, binding: raw.binding === true };
  }
  return { value };
}

/** Full validation of the settings document. Missing parts keep their default. Returns { error } or { value }. */
export function parseOptimizationSettings(input = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { error: 'Ungültige Einstellungen' };
  const value = {
    enabled: input.enabled !== false,
    holidays: { ...DEFAULT_OPTIMIZATION.holidays },
    generator: { ...DEFAULT_OPTIMIZATION.generator },
    hints: { ...DEFAULT_OPTIMIZATION.hints },
    weekend: { ...DEFAULT_OPTIMIZATION.weekend },
    wishes: { ...DEFAULT_OPTIMIZATION.wishes },
    blocks: { ...DEFAULT_OPTIMIZATION.blocks },
    limits: {},
    weights: { ...DEFAULT_OPTIMIZATION.weights },
  };
  const errors = [];
  const choice = (section, key, allowed) => {
    const raw = input[section]?.[key];
    if (raw === undefined) return;
    if (allowed.includes(raw)) value[section][key] = raw; else errors.push(`Ungültiger Wert für ${key}`);
  };
  const flag = (section, key) => { if (input[section]?.[key] !== undefined) value[section][key] = input[section][key] === true; };
  const number = (section, key, min, max, { nullable = false, integer = true } = {}) => {
    const raw = input[section]?.[key];
    if (raw === undefined) return;
    if (nullable && (raw === null || raw === '')) { value[section][key] = null; return; }
    const parsed = raw === null || raw === '' ? NaN : Number(raw);
    if (!Number.isFinite(parsed) || (integer && !Number.isInteger(parsed)) || parsed < min || parsed > max) {
      errors.push(`Ungültiger Wert für ${key}: erlaubt ist ${min} bis ${max}`);
      return;
    }
    value[section][key] = parsed;
  };
  choice('holidays', 'mode', HOLIDAY_MODES);
  number('holidays', 'min_days', 6, 7);
  flag('holidays', 'company_days');
  choice('generator', 'thoroughness', THOROUGHNESS);
  for (const key of ['fill_weekends', 'early_fallback', 'use_blocked_weekdays']) flag('generator', key);
  number('generator', 'extra_staff', 0, 5);
  number('generator', 'max_below_target', 8, 60);
  number('generator', 'catchup_hours', 0, 80);
  number('generator', 'relief_hours', 0, 40);
  for (const key of ['enabled', 'frequency', 'early', 'late', 'night', 'weekend', 'colo', 'understaffed', 'overstaffed']) flag('hints', key);
  choice('hints', 'window_months', HINT_WINDOWS);
  number('hints', 'percent', 10, 200);
  number('hints', 'overstaffed_from', 1, 10);
  choice('weekend', 'history_window', HISTORY_WINDOWS);
  choice('weekend', 'count_mode', ['weekend', 'days']);
  choice('weekend', 'boundary_mode', ['saturday', 'days']);
  number('weekend', 'saturday_weight', 0, 5, { integer: false });
  number('weekend', 'sunday_weight', 0, 5, { integer: false });
  number('weekend', 'max_per_quarter', 0, 14, { nullable: true });
  number('weekend', 'max_consecutive', 1, 6);
  number('weekend', 'max_deviation', 0, 10, { integer: false });
  number('weekend', 'fairness_vs_wishes', 0, 100);
  for (const key of ['max_per_quarter_binding', 'max_consecutive_binding', 'prefer_full_blocks', 'prefer_free_weekends']) flag('weekend', key);
  for (const key of Object.keys(DEFAULT_OPTIMIZATION.wishes)) flag('wishes', key);
  number('blocks', 'max_same_blocks', 1, 12, { nullable: true });
  number('blocks', 'min_weeks_between_nights', 0, 12);
  flag('blocks', 'max_same_blocks_binding');
  flag('blocks', 'min_weeks_between_nights_binding');
  for (const key of WEIGHT_KEYS) number('weights', key, 0, 100);
  const limits = parseLimits(input.limits);
  if (limits.error) errors.push(limits.error); else value.limits = limits.value;
  if (value.weekend.saturday_weight === 0 && value.weekend.sunday_weight === 0) errors.push('Mindestens ein Wochenendtag braucht eine Gewichtung über 0');
  return errors.length > 0 ? { error: errors.join('; ') } : { value };
}

/**
 * Settings that make each other ineffective. Returns [{ de, en }] in plain words, never an error: every combination
 * leads to a plan, but an administrator should know which setting comes first.
 * others: { weekendGapWeeks, maxWeekendsPerMonth, holidayPeople } from the rules that are stored elsewhere.
 */
export function describeSettingEffects(settings, { weekendGapWeeks = null, maxWeekendsPerMonth = null, holidayPeople = 0 } = {}) {
  const notes = [];
  const { weekend, generator, holidays, hints } = settings;
  if (weekendGapWeeks > 1 && weekend.max_consecutive > 1) notes.push({
    de: `„Höchstens in Folge: ${weekend.max_consecutive}“ hat keine Wirkung: Unter „Regeln & Erholung“ liegen zwischen zwei Wochenenddiensten mindestens ${weekendGapWeeks} Wochen, damit gibt es nie zwei in Folge.`,
    en: `“At most in a row: ${weekend.max_consecutive}” has no effect: “Rules & recovery” keeps at least ${weekendGapWeeks} weeks between two weekend duties.`,
  });
  if (maxWeekendsPerMonth > 0 && weekend.max_per_quarter !== null && weekend.max_per_quarter > maxWeekendsPerMonth * 3) notes.push({
    de: `„Höchstzahl pro Quartal: ${weekend.max_per_quarter}“ hat keine Wirkung: Erlaubt sind höchstens ${maxWeekendsPerMonth} Wochenenden pro Monat, also ${maxWeekendsPerMonth * 3} im Quartal.`,
    en: `“Maximum per quarter: ${weekend.max_per_quarter}” has no effect: at most ${maxWeekendsPerMonth} weekends per month are allowed, which is ${maxWeekendsPerMonth * 3} per quarter.`,
  });
  if (!settings.enabled) notes.push({
    de: 'Die Gesamtoptimierung ist ausgeschaltet. Gewichtungen und Gründlichkeit haben deshalb keine Wirkung.',
    en: 'The overall optimisation is switched off, so weights and thoroughness have no effect.',
  });
  if (holidays.mode === 'long_blocks' && holidayPeople > 0) notes.push({
    de: `${holidayPeople === 1 ? '1 Person ist' : `${holidayPeople} Personen sind`} nur für Feiertage vorgesehen. Das hat gerade keine Wirkung, weil an Feiertagen nur lange Blöcke eingeteilt werden.`,
    en: `${holidayPeople === 1 ? '1 person is' : `${holidayPeople} people are`} planned on holidays only. This has no effect at the moment because only long blocks work on holidays.`,
  });
  if (hints.enabled && hints.overstaffed && generator.extra_staff >= hints.overstaffed_from) notes.push({
    de: `Der Generator darf zum Stundenausgleich bis zu ${generator.extra_staff} ${generator.extra_staff === 1 ? 'Person' : 'Personen'} über die Höchstbesetzung gehen. Der Hinweis „Zu viele Personen“ meldet deshalb auch solche gewollten Fälle.`,
    en: `To make up hours the generator may exceed the maximum staffing by up to ${generator.extra_staff}. The hint “Too many people” therefore also reports these intended cases.`,
  });
  if (generator.catchup_hours === 0 && generator.fill_weekends) notes.push({
    de: 'Minusstunden aus Vormonaten werden nicht aufgeholt (0 Stunden). Am Wochenende werden nur fehlende Stunden des laufenden Monats ausgeglichen.',
    en: 'Minus hours of earlier months are not made up (0 hours). On weekends only missing hours of the current month are made up.',
  });
  if (hints.enabled && hints.frequency && !HINT_SHIFTS.some((key) => hints[key])) notes.push({
    de: '„Auffällig oft dieselbe Schicht“ ist eingeschaltet, es ist aber keine Schicht zum Vergleichen ausgewählt.',
    en: '“Unusually frequent shifts” is switched on, but no shift is selected for the comparison.',
  });
  return notes;
}
const HINT_SHIFTS = ['early', 'late', 'night', 'weekend', 'colo'];

/** Stored text -> settings; a damaged document falls back to the defaults and says so. */
export function readOptimizationSettings(raw) {
  if (raw === null || raw === undefined || raw === '') return parseOptimizationSettings({}).value;
  try {
    const parsed = parseOptimizationSettings(typeof raw === 'string' ? JSON.parse(raw) : raw);
    if (parsed.value) return parsed.value;
    console.warn('[SHIFTPLAN] Optimierungseinstellungen ungültig, Standardwerte aktiv:', parsed.error);
  } catch (error) {
    console.warn('[SHIFTPLAN] Optimierungseinstellungen nicht lesbar, Standardwerte aktiv:', error.message);
  }
  return parseOptimizationSettings({}).value;
}

/** Individual settings of one employee. Returns { error } or { value }. */
export function parseEmployeeLimits(input = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { error: 'Ungültige Angaben' };
  const limits = parseLimits(input.limits);
  if (limits.error) return limits;
  const forbidden = Array.isArray(input.forbidden_shifts)
    ? [...new Set(input.forbidden_shifts.map((code) => String(code || '').trim().toUpperCase()).filter((code) => /^[A-Z0-9]{1,8}$/.test(code)))].slice(0, 20)
    : [];
  return { value: { limits: limits.value, forbidden_shifts: forbidden, exempt_from_weekend_fairness: input.exempt_from_weekend_fairness === true } };
}
