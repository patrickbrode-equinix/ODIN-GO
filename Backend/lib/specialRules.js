/* ================================================ */
/* Binding planning rules for single employees       */
/*                                                   */
/* 'monthly_block': per calendar month N complete     */
/* Monday-Friday weeks of one shift, every other      */
/* regular weekday the base shift, no weekend duty.   */
/* Absences and public holidays always come first: if  */
/* no complete week is possible, the rule reports a    */
/* conflict instead of overriding them.               */
/* ================================================ */

import { normalizeName } from './nameNorm.js';
import { addDays, dateKeyOf, daysInMonthOf, formatWeekLabel, toDayNumber, weekdayOf, weeksOfMonth, monthOf } from './planningCalendar.js';

/** Safety net: applies even if the table is missing or the row was removed by hand. */
export const BUILTIN_SPECIAL_RULES = Object.freeze([
  Object.freeze({
    rule_key: 'armin-hadic-monthly-l2',
    user_id: null,
    employee_name: 'Armin Hadic',
    rule_type: 'monthly_block',
    config: Object.freeze({ block_shift: 'L2', base_shift: 'E1', blocks_per_month: 1, allow_weekend: false }),
    is_system: true,
    is_active: true,
  }),
]);

const SURNAME_VARIANTS = { hadic: ['hadic', 'hadzic'], hadzic: ['hadic', 'hadzic'] };
const tokensOf = (name) => String(normalizeName(name) || '').split(/[^a-z0-9]+/).filter(Boolean);

/** Same person by name: all tokens match, in any order, with the known spellings of a surname. */
export function matchesRuleName(ruleName, employeeName) {
  const own = tokensOf(employeeName);
  const wanted = tokensOf(ruleName);
  return wanted.length > 0 && wanted.every((token) => (SURNAME_VARIANTS[token] || [token]).some((variant) => own.includes(variant)));
}

/** Returns { error } or { value }. */
export function parseRuleConfig(input = {}) {
  const code = (value) => String(value || '').trim().toUpperCase();
  const block = code(input.block_shift);
  const base = code(input.base_shift);
  const blocks = Number(input.blocks_per_month ?? 1);
  if (!/^(E1|E2|L1|L2)$/.test(block)) return { error: 'Blockschicht: erlaubt sind E1, E2, L1 und L2' };
  if (!/^(E1|E2|L1|L2)$/.test(base)) return { error: 'Grundschicht: erlaubt sind E1, E2, L1 und L2' };
  if (block === base) return { error: 'Blockschicht und Grundschicht müssen sich unterscheiden' };
  if (!Number.isInteger(blocks) || blocks < 1 || blocks > 3) return { error: 'Pro Monat sind 1 bis 3 Blockwochen möglich' };
  return { value: { block_shift: block, base_shift: base, blocks_per_month: blocks, allow_weekend: false } };
}

/**
 * Rules of the table plus the built-in ones. employeeByUserId (Map id -> plan name) decides first,
 * the stored name is only used while no account is linked. Returns Map(plan name -> rule).
 */
export function resolveSpecialRules(rows, employees, employeeByUserId = new Map()) {
  const stored = Array.isArray(rows) ? rows : [];
  const storedKeys = new Set(stored.map((row) => row.rule_key).filter(Boolean));
  const all = [...stored, ...BUILTIN_SPECIAL_RULES.filter((rule) => !storedKeys.has(rule.rule_key))];
  const resolved = new Map();
  for (const rule of all) {
    // A system rule is part of the planning logic: it can not be switched off.
    if (rule.is_active === false && !rule.is_system) continue;
    const parsed = parseRuleConfig(rule.config || {});
    if (parsed.error || rule.rule_type !== 'monthly_block') continue;
    const byId = rule.user_id ? employeeByUserId.get(Number(rule.user_id)) : null;
    const matches = byId ? [byId] : employees.filter((name) => matchesRuleName(rule.employee_name, name));
    if (matches.length !== 1 || !employees.includes(matches[0])) continue;
    if (!resolved.has(matches[0])) resolved.set(matches[0], { ...rule, config: parsed.value, matchedBy: byId ? 'user_id' : 'name' });
  }
  return resolved;
}

/**
 * Fixed plan of one month.
 * @param isAvailable(dateKey) false on absences and admin exclusions
 * @param holidayName(dateKey) name of the public holiday or null
 * @param lastBlockMonday Monday of the most recent block week before this month (keeps an even distance)
 * @param fixedBlockMondays block weeks that already stand in the plan of this month (single-week planning)
 * @returns {{ days: Map<string,string|null>, blockWeeks: string[], reasons: string[], fulfilled: boolean }}
 */
export function planMonthlyBlockRule({ rule, monthKey, isAvailable, holidayName, lastBlockMonday = null, fixedBlockMondays = [] }) {
  const { block_shift: blockShift, base_shift: baseShift, blocks_per_month: blocksPerMonth } = rule.config;
  const reasons = [];
  const candidates = [];
  for (const monday of weeksOfMonth(monthKey)) {
    const days = [0, 1, 2, 3, 4].map((offset) => addDays(monday, offset));
    if (!days.every((day) => monthOf(day) === monthKey)) continue; // the block lies completely in one calendar month
    const holiday = days.find((day) => holidayName(day));
    const absent = days.find((day) => !isAvailable(day));
    if (absent) reasons.push(`${formatWeekLabel(monday)}: am ${absent.slice(8)}.${absent.slice(5, 7)}. nicht verfügbar (Urlaub, Krankheit, Abwesenheit oder Sperre)`);
    else if (holiday) reasons.push(`${formatWeekLabel(monday)}: Feiertag ${holidayName(holiday)}`);
    else candidates.push(monday);
  }
  const chosen = fixedBlockMondays.filter((monday) => candidates.includes(monday)).slice(0, blocksPerMonth);
  const distance = (left, right) => Math.abs(toDayNumber(left) - toDayNumber(right)) / 7;
  while (chosen.length < blocksPerMonth) {
    const open = candidates.filter((monday) => !chosen.includes(monday));
    if (open.length === 0) break;
    const anchors = [...chosen, ...(lastBlockMonday ? [lastBlockMonday] : [])];
    // About four weeks between two block weeks; without history the second full week of the month.
    const cost = (monday) => (anchors.length > 0
      ? Math.abs(Math.min(...anchors.map((anchor) => distance(anchor, monday))) - 4)
      : Math.abs(candidates.indexOf(monday) - 1));
    chosen.push(open.sort((left, right) => cost(left) - cost(right) || left.localeCompare(right))[0]);
  }
  const blockDays = new Set(chosen.flatMap((monday) => [0, 1, 2, 3, 4].map((offset) => addDays(monday, offset))));
  const days = new Map();
  for (let day = 1; day <= daysInMonthOf(monthKey); day++) {
    const dateKey = dateKeyOf(monthKey, day);
    const weekday = weekdayOf(dateKey);
    const free = weekday === 0 || weekday === 6 || Boolean(holidayName(dateKey)) || !isAvailable(dateKey);
    days.set(dateKey, free ? null : blockDays.has(dateKey) ? blockShift : baseShift);
  }
  return { days, blockWeeks: chosen.sort(), reasons, fulfilled: chosen.length === blocksPerMonth };
}

/** One sentence for the user interface. */
export function describeSpecialRule(rule) {
  const { block_shift: block, base_shift: base, blocks_per_month: blocks } = rule.config;
  return `Je Kalendermonat ${blocks === 1 ? 'eine vollständige Woche' : `${blocks} vollständige Wochen`} ${block} (Montag bis Freitag), sonst ${base}, kein regulärer Wochenenddienst.`;
}

/** Spellings under which a user account can appear in the plan. The first one is the name the plan prefers. */
export function nameFormsOf(user) {
  const plain = [user.first_name, user.last_name].filter(Boolean).join(' ').trim();
  const reversed = [user.last_name, user.first_name].filter(Boolean).join(', ').trim();
  return [...new Set([String(user.provisioned_employee_name || '').trim(), plain, reversed].filter(Boolean))];
}
