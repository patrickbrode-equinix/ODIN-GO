/* ================================================ */
/* Admin settings of the plan optimisation           */
/* Mounted under /api/shift-config:                   */
/*   /optimization-settings   weights, weekend rules,   */
/*                            wish handling, limits      */
/*   /special-rules           binding rules per person    */
/*   /employee-limits         individual limits            */
/* Every change is written to the settings change log.      */
/* ================================================ */

import express from 'express';
import pool from '../db.js';
import { requirePageAccess } from '../middleware/requirePageAccess.js';
import {
  DEFAULT_OPTIMIZATION, HINT_WINDOWS, HISTORY_WINDOWS, LIMIT_METRICS, LIMIT_PERIODS, OPTIMIZATION_KEY, THOROUGHNESS, WEIGHT_KEYS,
  describeSettingEffects,
  parseEmployeeLimits, parseOptimizationSettings, readOptimizationSettings,
} from '../lib/optimizationSettings.js';
import { BUILTIN_SPECIAL_RULES, describeSpecialRule, nameFormsOf, parseRuleConfig } from '../lib/specialRules.js';
import { logSettingsChange } from '../services/settingsAudit.js';

const router = express.Router();
const canView = requirePageAccess('shiftplan_control', 'view');
const canWrite = requirePageAccess('shiftplan_control', 'write');
const actorOf = (req) => String(req.user?.email || req.user?.username || req.user?.loginName || 'admin').slice(0, 120);
const parseJson = (value) => (typeof value === 'string' ? JSON.parse(value) : value);
const idOf = (value) => { const id = Number(value); return Number.isInteger(id) && id > 0 ? id : null; };
const handle = (action) => async (req, res) => {
  try { await action(req, res); } catch (error) {
    console.error('[OPTIMIZATION SETTINGS]', error.message);
    res.status(500).json({ ok: false, error: error.message });
  }
};

/* ------------------------------------------------ */
/* GENERAL SETTINGS                                 */
/* ------------------------------------------------ */

async function loadStored() {
  const { rows } = await pool.query('SELECT value FROM app_settings WHERE key = $1', [OPTIMIZATION_KEY]);
  return rows[0]?.value ?? null;
}
const meta = { historyWindows: HISTORY_WINDOWS, weightKeys: WEIGHT_KEYS, limitMetrics: LIMIT_METRICS, limitPeriods: LIMIT_PERIODS, thoroughness: THOROUGHNESS, hintWindows: HINT_WINDOWS };

/** Rules stored elsewhere that decide whether a setting of this page has an effect. */
async function loadEffects(settings) {
  const [gap, rotation, people] = await Promise.all([
    pool.query("SELECT value FROM app_settings WHERE key = 'shiftplan.min_weekend_gap_weeks'"),
    pool.query('SELECT max_weekends_per_month FROM shift_rotation_rules WHERE id = 1'),
    pool.query('SELECT COUNT(*)::int AS count FROM shiftplan_exclusions WHERE plan_on_holidays = TRUE AND is_active IS NOT FALSE'),
  ]);
  return describeSettingEffects(settings, {
    weekendGapWeeks: Number.parseInt(String(gap.rows[0]?.value ?? '3').replace(/"/g, ''), 10) || 3,
    maxWeekendsPerMonth: Number(rotation.rows[0]?.max_weekends_per_month) || null,
    holidayPeople: Number(people.rows[0]?.count) || 0,
  });
}

router.get('/optimization-settings', canView, handle(async (_req, res) => {
  const stored = await loadStored();
  const settings = readOptimizationSettings(stored);
  res.json({ ok: true, settings, notes: await loadEffects(settings), defaults: DEFAULT_OPTIMIZATION, isDefault: stored === null, meta });
}));

router.put('/optimization-settings', canWrite, handle(async (req, res) => {
  const parsed = parseOptimizationSettings(req.body?.settings);
  if (parsed.error) return res.status(400).json({ ok: false, error: parsed.error });
  const before = readOptimizationSettings(await loadStored());
  const actor = actorOf(req);
  await pool.query(
    `INSERT INTO app_settings (key, value, updated_by, updated_at) VALUES ($1, $2, $3, NOW())
     ON CONFLICT (key) DO UPDATE SET value = $2, updated_by = $3, updated_at = NOW()`,
    [OPTIMIZATION_KEY, JSON.stringify(parsed.value), actor],
  );
  for (const section of Object.keys(parsed.value)) {
    const [old, next] = [JSON.stringify(before[section]), JSON.stringify(parsed.value[section])];
    if (old !== next) await logSettingsChange('shiftplan', `${OPTIMIZATION_KEY}.${section}`, old, next, actor);
  }
  return res.json({ ok: true, settings: parsed.value, notes: await loadEffects(parsed.value) });
}));

/* ------------------------------------------------ */
/* SPECIAL RULES                                    */
/* ------------------------------------------------ */

const RULE_QUERY = `SELECT rule.*, u.first_name, u.last_name, u.provisioned_employee_name
  FROM shiftplan_special_rules rule LEFT JOIN users u ON u.id = rule.user_id`;

function presentRule(row) {
  const parsed = parseRuleConfig(parseJson(row.config) || {});
  const config = parsed.value || row.config;
  return {
    id: row.id ?? null,
    ruleKey: row.rule_key,
    userId: row.user_id,
    employeeName: row.user_id ? nameFormsOf(row)[0] || row.employee_name : row.employee_name,
    matchedBy: row.user_id ? 'user_id' : 'name',
    config,
    description: parsed.value ? describeSpecialRule({ config }) : parsed.error,
    isSystem: row.is_system === true,
    isActive: row.is_system === true || row.is_active !== false,
    note: row.note || null,
    updatedBy: row.updated_by || row.created_by || null,
    updatedAt: row.updated_at || null,
  };
}

async function loadUser(userId) {
  const { rows } = await pool.query('SELECT id, first_name, last_name, provisioned_employee_name, is_root FROM users WHERE id = $1', [userId]);
  return rows[0] && !rows[0].is_root ? rows[0] : null;
}

router.get('/special-rules', canView, handle(async (_req, res) => {
  const { rows } = await pool.query(`${RULE_QUERY} ORDER BY rule.is_system DESC, rule.id`);
  const known = new Set(rows.map((row) => row.rule_key));
  res.json({ ok: true, rules: [...rows, ...BUILTIN_SPECIAL_RULES.filter((rule) => !known.has(rule.rule_key))].map(presentRule) });
}));

router.post('/special-rules', canWrite, handle(async (req, res) => {
  const userId = idOf(req.body?.userId);
  const user = userId ? await loadUser(userId) : null;
  if (!user) return res.status(400).json({ ok: false, error: 'Bitte eine Person aus der Benutzerverwaltung auswählen' });
  const parsed = parseRuleConfig(req.body?.config || {});
  if (parsed.error) return res.status(400).json({ ok: false, error: parsed.error });
  const existing = await pool.query('SELECT id FROM shiftplan_special_rules WHERE user_id = $1 AND (is_active = TRUE OR is_system = TRUE)', [userId]);
  if (existing.rows.length > 0) return res.status(409).json({ ok: false, error: 'Für diese Person gibt es bereits eine Sonderregel' });
  const actor = actorOf(req);
  const { rows } = await pool.query(
    `INSERT INTO shiftplan_special_rules (user_id, employee_name, rule_type, config, note, created_by)
     VALUES ($1, $2, 'monthly_block', $3::jsonb, $4, $5) RETURNING *`,
    [userId, nameFormsOf(user)[0], JSON.stringify(parsed.value), String(req.body?.note || '').trim().slice(0, 500) || null, actor],
  );
  await logSettingsChange('shiftplan', `special_rule:${rows[0].id}`, null, JSON.stringify({ userId, ...parsed.value }), actor, 'Sonderregel angelegt');
  return res.status(201).json({ ok: true, rule: presentRule({ ...rows[0], ...user, id: rows[0].id }) });
}));

router.put('/special-rules/:id', canWrite, handle(async (req, res) => {
  const id = idOf(req.params.id);
  const current = id ? (await pool.query('SELECT * FROM shiftplan_special_rules WHERE id = $1', [id])).rows[0] : null;
  if (!current) return res.status(404).json({ ok: false, error: 'Sonderregel nicht gefunden' });
  const actor = actorOf(req);
  if (current.is_system) {
    // The content of a system rule is fixed. Only the link to the account may be corrected.
    if (req.body?.config !== undefined || req.body?.isActive === false) return res.status(403).json({ ok: false, error: 'Diese Regel ist fest in der Planung verankert. Geändert werden kann nur das verknüpfte Benutzerkonto.' });
  }
  const parsed = parseRuleConfig(req.body?.config ?? parseJson(current.config));
  if (parsed.error) return res.status(400).json({ ok: false, error: parsed.error });
  let { user_id: userId, employee_name: employeeName } = current;
  if (req.body?.userId !== undefined && Number(req.body.userId) !== Number(userId)) {
    const user = idOf(req.body.userId) ? await loadUser(idOf(req.body.userId)) : null;
    if (!user) return res.status(400).json({ ok: false, error: 'Bitte eine Person aus der Benutzerverwaltung auswählen' });
    userId = user.id;
    [employeeName] = nameFormsOf(user);
  }
  const active = current.is_system || (req.body?.isActive ?? current.is_active) !== false;
  const { rows } = await pool.query(
    `UPDATE shiftplan_special_rules SET user_id = $2, employee_name = $3, config = $4::jsonb, is_active = $5, updated_by = $6, updated_at = NOW() WHERE id = $1 RETURNING *`,
    [id, userId, employeeName, JSON.stringify(parsed.value), active, actor],
  );
  await logSettingsChange('shiftplan', `special_rule:${id}`, JSON.stringify({ userId: current.user_id, active: current.is_active, ...parseJson(current.config) }), JSON.stringify({ userId, active, ...parsed.value }), actor, 'Sonderregel geändert');
  return res.json({ ok: true, rule: presentRule(rows[0]) });
}));

router.delete('/special-rules/:id', canWrite, handle(async (req, res) => {
  const id = idOf(req.params.id);
  const current = id ? (await pool.query('SELECT * FROM shiftplan_special_rules WHERE id = $1', [id])).rows[0] : null;
  if (!current) return res.status(404).json({ ok: false, error: 'Sonderregel nicht gefunden' });
  if (current.is_system) return res.status(403).json({ ok: false, error: 'Diese Regel ist fest in der Planung verankert und kann nicht gelöscht werden.' });
  await pool.query('DELETE FROM shiftplan_special_rules WHERE id = $1 AND is_system = FALSE', [id]);
  await logSettingsChange('shiftplan', `special_rule:${id}`, JSON.stringify({ userId: current.user_id, ...parseJson(current.config) }), null, actorOf(req), 'Sonderregel gelöscht');
  return res.json({ ok: true });
}));

/* ------------------------------------------------ */
/* INDIVIDUAL LIMITS                                */
/* ------------------------------------------------ */

router.get('/employee-limits', canView, handle(async (_req, res) => {
  const { rows } = await pool.query(
    `SELECT u.id, u.first_name, u.last_name, u.provisioned_employee_name, entry.limits, entry.updated_by, entry.updated_at
       FROM users u LEFT JOIN shiftplan_employee_limits entry ON entry.user_id = u.id
      WHERE u.approved = TRUE AND u.is_root = FALSE
      ORDER BY u.last_name, u.first_name`,
  );
  res.json({
    ok: true,
    meta,
    employees: rows.map((row) => ({
      userId: row.id,
      name: [row.last_name, row.first_name].filter(Boolean).join(', ') || row.provisioned_employee_name || `#${row.id}`,
      configured: Boolean(row.limits),
      ...(parseEmployeeLimits(parseJson(row.limits) || {}).value || parseEmployeeLimits({}).value),
      updatedBy: row.updated_by,
      updatedAt: row.updated_at,
    })),
  });
}));

router.put('/employee-limits/:userId', canWrite, handle(async (req, res) => {
  const userId = idOf(req.params.userId);
  if (!userId || !(await loadUser(userId))) return res.status(404).json({ ok: false, error: 'Person nicht gefunden' });
  const parsed = parseEmployeeLimits(req.body || {});
  if (parsed.error) return res.status(400).json({ ok: false, error: parsed.error });
  const actor = actorOf(req);
  const before = (await pool.query('SELECT limits FROM shiftplan_employee_limits WHERE user_id = $1', [userId])).rows[0];
  const { value } = parsed;
  const empty = Object.keys(value.limits).length === 0 && value.forbidden_shifts.length === 0 && !value.exempt_from_weekend_fairness;
  if (empty) await pool.query('DELETE FROM shiftplan_employee_limits WHERE user_id = $1', [userId]);
  else {
    await pool.query(
      `INSERT INTO shiftplan_employee_limits (user_id, limits, updated_by, updated_at) VALUES ($1, $2::jsonb, $3, NOW())
       ON CONFLICT (user_id) DO UPDATE SET limits = $2::jsonb, updated_by = $3, updated_at = NOW()`,
      [userId, JSON.stringify(value), actor],
    );
  }
  await logSettingsChange('shiftplan', `employee_limits:${userId}`, before ? JSON.stringify(parseJson(before.limits)) : null, empty ? null : JSON.stringify(value), actor, 'Individuelle Grenzwerte');
  return res.json({ ok: true, configured: !empty, ...value });
}));

export default router;
