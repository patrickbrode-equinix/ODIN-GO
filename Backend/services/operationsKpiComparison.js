/* ------------------------------------------------ */
/* ODIN OPERATIONS – KPI comparisons                 */
/* Admin defines pairs of periods (year or quarter),  */
/* the report aggregates the published KPI values     */
/* inside each period and shows A, B and the delta.   */
/* ------------------------------------------------ */

import pool from "../db.js";
import { logOperationsChange } from "./operationsAudit.js";
import { listKpiDefinitions } from "./operationsKpi.js";
import { evaluateKpiTrend } from "../lib/operationsKpiEvaluation.js";
import { aggregateKpiValues, periodTypeForReportingInterval, validateKpiComparisonInput } from "../lib/kpiComparison.js";

export const MAX_KPI_COMPARISONS = 20;

const COMPARISON_COLUMNS = `
  id, name, label_a AS "labelA", start_a::text AS "startA", end_a::text AS "endA",
  label_b AS "labelB", start_b::text AS "startB", end_b::text AS "endB",
  sort_order AS "sortOrder", active, created_by AS "createdBy", created_at AS "createdAt"
`;

export async function listKpiComparisons({ activeOnly = false } = {}) {
  const { rows } = await pool.query(
    `SELECT ${COMPARISON_COLUMNS} FROM ops_kpi_comparisons
      WHERE ($1::boolean = FALSE OR active = TRUE)
      ORDER BY sort_order ASC, id ASC`,
    [activeOnly]
  );
  return rows;
}

export async function createKpiComparison(input, actor) {
  const validation = validateKpiComparisonInput(input);
  if (!validation.ok) return { status: 400, error: validation.error };
  const v = validation.value;

  const { rows: countRows } = await pool.query(`SELECT COUNT(*)::int AS count FROM ops_kpi_comparisons`);
  if ((countRows[0]?.count ?? 0) >= MAX_KPI_COMPARISONS) {
    return { status: 409, error: `Maximal ${MAX_KPI_COMPARISONS} Vergleiche möglich` };
  }

  const { rows } = await pool.query(
    `INSERT INTO ops_kpi_comparisons (name, label_a, start_a, end_a, label_b, start_b, end_b, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     RETURNING id`,
    [v.name, v.labelA, v.startA, v.endA, v.labelB, v.startB, v.endB, actor]
  );
  const id = rows[0].id;
  const created = (await listKpiComparisons()).find((row) => row.id === id);
  await logOperationsChange("kpi_comparison", id, "create", actor, null, created, null);
  return { status: 200, comparison: created };
}

export async function deleteKpiComparison(id, actor) {
  const existing = (await listKpiComparisons()).find((row) => row.id === id);
  if (!existing) return { status: 404, error: "Vergleich nicht gefunden" };
  await pool.query(`DELETE FROM ops_kpi_comparisons WHERE id = $1`, [id]);
  await logOperationsChange("kpi_comparison", id, "delete", actor, existing, null, null);
  return { status: 200, comparison: existing };
}

function capitalize(value) {
  return String(value).charAt(0).toUpperCase() + String(value).slice(1);
}

/**
 * One block per comparison with, per visible KPI: aggregated value of period A and B,
 * delta (B - A), delta in percent and trend. Only published, non-superseded, non-deleted values count.
 */
export async function getKpiComparisonReport({ surface = "web" } = {}) {
  const comparisons = await listKpiComparisons({ activeOnly: true });
  if (comparisons.length === 0) return [];

  const definitions = (await listKpiDefinitions())
    .filter((kpi) => kpi[`visibility${capitalize(surface)}`] !== false);

  const starts = comparisons.flatMap((c) => [c.startA, c.startB]).sort();
  const ends = comparisons.flatMap((c) => [c.endA, c.endB]).sort();
  const { rows } = await pool.query(
    `SELECT kpi_id AS "kpiId", period_type AS "periodType", period_start::text AS "periodStart",
            value, numerator, denominator
       FROM ops_kpi_values
      WHERE status = 'published' AND superseded_at IS NULL AND deleted_at IS NULL
        AND period_start >= $1 AND period_start <= $2`,
    [starts[0], ends[ends.length - 1]]
  );

  return comparisons.map((comparison) => ({
    id: comparison.id,
    name: comparison.name,
    a: { label: comparison.labelA, start: comparison.startA, end: comparison.endA },
    b: { label: comparison.labelB, start: comparison.startB, end: comparison.endB },
    kpis: definitions.map((kpi) => {
      const periodType = periodTypeForReportingInterval(kpi.reportingInterval);
      const pick = (start, end) => aggregateKpiValues(
        rows.filter((row) => row.kpiId === kpi.id
          && (!periodType || row.periodType === periodType)
          && row.periodStart >= start && row.periodStart <= end)
      );
      const a = pick(comparison.startA, comparison.endA);
      const b = pick(comparison.startB, comparison.endB);
      const bothValues = a.value != null && b.value != null;
      const delta = bothValues ? b.value - a.value : null;
      const deltaPct = bothValues && a.value !== 0 ? (delta / Math.abs(a.value)) * 100 : null;
      return {
        kpiId: kpi.id,
        key: kpi.key,
        name: kpi.name,
        unit: kpi.unit,
        unitLabel: kpi.unitLabel,
        decimals: kpi.decimals,
        evaluationDirection: kpi.evaluationDirection,
        a,
        b,
        delta,
        deltaPct,
        trend: bothValues ? evaluateKpiTrend(b.value, a.value, kpi.evaluationDirection) : null,
      };
    }),
  }));
}
