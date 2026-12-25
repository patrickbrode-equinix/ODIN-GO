import { alignBoundaryWeeks } from '../lib/weekConsistency.js';
import { loadPlanContext } from './planningContext.js';
import { finalizeGeneratedPlans } from './planFinalizer.js';
import { randomUUID } from 'node:crypto';
import { getPlanningMonths, resolveCustomMonths, isNextCalendarMonth, normalizeMetaText, MAX_TITLE_LENGTH, MAX_DESCRIPTION_LENGTH } from '../lib/planningPeriods.js';

export async function generatePeriodDrafts({ year, quarter = null, months = null, note, title, description, createdBy, ownerId, pool, generateMonth, keepManual = false }) {
  // "months" (an explicit list of month numbers) generates a hand-picked, possibly non-contiguous
  // selection within the year instead of a whole quarter/year; "quarter"/"year" stay as before.
  const isCustomSelection = Array.isArray(months);
  const monthIds = isCustomSelection ? resolveCustomMonths(year, months) : getPlanningMonths(year, quarter);
  const batchType = isCustomSelection ? 'custom' : quarter === null ? 'year' : 'quarter';
  const planningBatch = {
    id: randomUUID(),
    type: batchType,
    year,
    quarter: batchType === 'quarter' ? quarter : null,
    months: batchType === 'custom' ? monthIds.map((monthId) => Number(monthId.slice(5))) : null,
  };
  const periodLabel = batchType === 'custom'
    ? `Monatsauswahl ${year} (${monthIds.length} Monate)`
    : quarter === null ? `Jahresplanung ${year}` : `Quartalsplanung Q${quarter} ${year}`;
  const normalizedTitle = normalizeMetaText(title, MAX_TITLE_LENGTH) ?? null;
  const normalizedDescription = normalizeMetaText(description, MAX_DESCRIPTION_LENGTH) ?? null;
  const generatedPlans = [];
  let carryState = null;
  let previousMonthId = null;
  // One seed per batch: the months of a batch differ from each other (different weeks) but the batch differs from the previous one.
  const varietySeed = Math.floor(Math.random() * 1_000_000) + 1;
  const planContext = await loadPlanContext({ query: (text, params) => pool.query(text, params), months: monthIds, keepManual });
  for (const month of monthIds) {
    const mon = Number(month.slice(5));
    // Only hand the in-memory carry state straight to the next call when it is really the
    // calendar's next month (true for every quarter/year run, and for a contiguous stretch of a
    // custom selection). Otherwise - a gap in a custom selection, e.g. only Januar + März - fall
    // back to null so the generator loads the real saved plan of the true previous month itself,
    // instead of pretending the skipped month (Februar) never existed.
    const carryStateForMonth = previousMonthId !== null && isNextCalendarMonth(previousMonthId, month) ? carryState : null;
    const result = await generateMonth(year, mon, new Date(year, mon, 0).getDate(), createdBy, { carryState: carryStateForMonth, varietySeed, planContext });
    carryState = result.carryState;
    previousMonthId = month;
    generatedPlans.push({ month, result });
    // The months planned so far are the history of the following ones (weekends, night weeks, quarterly wishes).
    planContext.history.set(month, result.shifts);
  }
  // Global optimisation over all months, then the week that crosses a month boundary is aligned (E1WE Monday + E1 Tuesday ...).
  // A generator without runtime data (test doubles) only gets the alignment.
  if (generatedPlans.every((plan) => plan.result.runtime)) {
    await finalizeGeneratedPlans(generatedPlans, { context: planContext, seed: varietySeed });
  } else alignBoundaryWeeks(generatedPlans);

  const results = [];
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const { month, result } of generatedPlans) {
      const version = await client.query('SELECT COALESCE(MAX(version), 0) + 1 as next_version FROM shiftplan_drafts WHERE month = $1', [month]);
      const nextVersion = version.rows[0].next_version;
      const { rows } = await client.query(
        `INSERT INTO shiftplan_drafts (month, version, status, shifts_json, explanations, conflicts, fairness, config_snapshot, note, created_by, created_by_user_id, title, description)
         VALUES ($1, $2, 'draft', $3::jsonb, $4::jsonb, $5::jsonb, $6::jsonb, $7::jsonb, $8, $9, $10, $11, $12) RETURNING id, month, version, status, created_at`,
        [month, nextVersion, JSON.stringify(result.shifts), JSON.stringify(result.explanations), JSON.stringify(result.conflicts), JSON.stringify(result.fairness),
          JSON.stringify({ ...result.configSnapshot, planReport: result.planReport, planningBatch }), note || periodLabel, createdBy, ownerId,
          normalizedTitle, normalizedDescription]);
      results.push({ month, draftId: rows[0].id, version: nextVersion, shifts: result.shifts.length, conflicts: result.conflicts.length,
        employees: result.planReport.activeEmployees, wishesRespected: result.planReport.wishesRespected, wishesDenied: result.planReport.wishesDenied, summary: result.planReport.summary || null });
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
  return { ok: true, year, quarter: planningBatch.quarter, months: planningBatch.months, groupId: planningBatch.id, title: normalizedTitle, description: normalizedDescription, generated: results, errors: [], total: results.length };
}
