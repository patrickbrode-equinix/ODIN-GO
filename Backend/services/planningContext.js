/* ================================================ */
/* Planning context of one generation run            */
/* Loads everything the generator and the optimiser   */
/* need beyond the month itself: optimisation settings, */
/* binding special rules, individual limits and the     */
/* plans of the months before (live plan first, else    */
/* the activated / newest draft).                        */
/* Every part fails soft with a warning, so a missing    */
/* table can never stop the shift planning.              */
/* ================================================ */

import { OPTIMIZATION_KEY, parseEmployeeLimits, readOptimizationSettings } from '../lib/optimizationSettings.js';
import { addMonths, dateKeyOf, monthsOfQuarter, quarterOf } from '../lib/planningCalendar.js';
import { currentShiftCode } from '../lib/legacyShiftCodes.js';
import { formatShiftMonthLabel } from '../lib/shiftplanMonth.js';
import { historyMonthsFor } from '../lib/weekendFairness.js';

/** The live plan stores its months as "Januar 2027". */
export const labelOf = (monthKey) => formatShiftMonthLabel(Number(monthKey.slice(0, 4)), Number(monthKey.slice(5, 7)));
const parseJson = (value) => (typeof value === 'string' ? JSON.parse(value) : value);

/** Context without a database: default settings, built-in special rules, no history. */
export function createDefaultPlanContext(overrides = {}) {
  return {
    settings: readOptimizationSettings(null),
    specialRuleRows: [],
    limitRows: [],
    history: new Map(),
    historyWindow: [],
    existing: new Map(),
    keepManual: false,
    months: [],
    warnings: [],
    loaded: false,
    ...overrides,
  };
}

/** Plans of the given months: Map(month -> [{ employee_name, day, shift_code, manual_override? }]). */
export async function loadMonthPlans(query, months, { preferDraft = false } = {}) {
  const plans = new Map();
  if (months.length === 0) return plans;
  const monthByLabel = new Map(months.flatMap((month) => [[month, month], [labelOf(month), month]]));
  const live = new Map();
  const { rows } = await query(
    'SELECT month, employee_name, day, shift_code FROM shifts WHERE month = ANY($1::text[]) ORDER BY month, employee_name, day',
    [[...monthByLabel.keys()]],
  );
  for (const row of rows) {
    const month = monthByLabel.get(row.month);
    if (!month) continue;
    if (!live.has(month)) live.set(month, []);
    live.get(month).push({ employee_name: row.employee_name, day: Number(row.day), shift_code: row.shift_code });
  }
  const wanted = preferDraft ? months : months.filter((month) => !live.has(month));
  const drafts = new Map();
  if (wanted.length > 0) {
    const result = await query(
      `SELECT DISTINCT ON (month) month, shifts_json FROM shiftplan_drafts
        WHERE month = ANY($1::text[]) AND status <> 'failed'
        ORDER BY month, ${preferDraft ? '' : "(status = 'activated') DESC, "}version DESC`,
      [wanted],
    );
    for (const row of result.rows) {
      const shifts = parseJson(row.shifts_json);
      if (Array.isArray(shifts)) drafts.set(row.month, shifts);
    }
  }
  for (const month of months) {
    const plan = preferDraft ? (drafts.get(month) || live.get(month)) : (live.get(month) || drafts.get(month));
    if (plan) plans.set(month, plan);
  }
  return plans;
}

/**
 * @param months   'YYYY-MM' keys of this run in calendar order
 * @param keepManual  keep the cells an administrator set by hand in the newest draft of each month
 */
export async function loadPlanContext({ query, months, keepManual = false }) {
  const context = createDefaultPlanContext({ months: [...months], keepManual, loaded: true });
  const attempt = async (label, action) => {
    try { await action(); } catch (error) {
      console.warn(`[SHIFTPLAN] ${label} nicht verfügbar:`, error.message);
      context.warnings.push(label);
    }
  };
  await attempt('Optimierungseinstellungen', async () => {
    const { rows } = await query('SELECT value FROM app_settings WHERE key = $1', [OPTIMIZATION_KEY]);
    context.settings = readOptimizationSettings(rows[0]?.value);
  });
  await attempt('Sonderregeln', async () => {
    const { rows } = await query(
      `SELECT rule.*, u.first_name, u.last_name, u.provisioned_employee_name
         FROM shiftplan_special_rules rule LEFT JOIN users u ON u.id = rule.user_id
        ORDER BY rule.is_system DESC, rule.id`,
    );
    context.specialRuleRows = rows;
  });
  await attempt('Individuelle Grenzwerte', async () => {
    const { rows } = await query(
      `SELECT entry.user_id, entry.limits, u.first_name, u.last_name, u.provisioned_employee_name
         FROM shiftplan_employee_limits entry JOIN users u ON u.id = entry.user_id`,
    );
    context.limitRows = rows.map((row) => ({ ...row, limits: parseEmployeeLimits(parseJson(row.limits) || {}).value || parseEmployeeLimits({}).value }));
  });
  const first = months[0];
  context.historyWindow = historyMonthsFor(context.settings.weekend.history_window, first).filter((month) => !months.includes(month));
  // Quarterly quotas and the distance between night blocks need the months before as well, whatever the fairness window is.
  // A selection with a gap (January + March) also loads the skipped month, unless it is planned in this run.
  const skipped = [];
  for (let month = first; month < months[months.length - 1]; month = addMonths(month, 1)) if (!months.includes(month)) skipped.push(month);
  const needed = [...new Set([
    ...context.historyWindow,
    ...monthsOfQuarter(quarterOf(first)).filter((month) => month < first),
    addMonths(first, -2), addMonths(first, -1),
    ...skipped,
  ])].filter((month) => !months.includes(month)).sort();
  await attempt('Planungshistorie', async () => { context.history = await loadMonthPlans(query, needed); });
  await attempt('Bestehende Planung', async () => { context.existing = await loadMonthPlans(query, months, { preferDraft: true }); });
  return context;
}

/** Rows of the given month plans as Map(employee -> Map(dateKey -> code)); resolveName maps the stored spelling to the plan name. */
export function buildHistoryRows(plans, resolveName) {
  const rows = new Map();
  for (const [month, shifts] of plans) {
    for (const shift of shifts) {
      const code = currentShiftCode(shift?.shift_code);
      const employee = code ? resolveName(shift.employee_name) : null;
      const day = Number(shift?.day);
      if (!employee || !Number.isInteger(day) || day < 1 || day > 31) continue;
      if (!rows.has(employee)) rows.set(employee, new Map());
      rows.get(employee).set(dateKeyOf(month, day), code);
    }
  }
  return rows;
}
