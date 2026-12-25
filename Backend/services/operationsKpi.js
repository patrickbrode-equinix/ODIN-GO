/* ------------------------------------------------ */
/* ODIN OPERATIONS – KPI SERVICE                     */
/* Definitions (fully dynamic, admin-configurable)   */
/* and values (draft/publish, history, never 0 for   */
/* a missing measurement).                           */
/* ------------------------------------------------ */

import pool from "../db.js";
import { logOperationsChange } from "./operationsAudit.js";
import { evaluateKpiStatus, evaluateKpiTrend, isKpiValueStale } from "../lib/operationsKpiEvaluation.js";

const DEFINITION_COLUMNS = `
  id, key, name, short_label AS "shortLabel", description, category, location, org_unit AS "orgUnit",
  unit, unit_label AS "unitLabel", data_type AS "dataType", decimals, min_value AS "minValue",
  max_value AS "maxValue", step, target_value AS "targetValue", target_range_min AS "targetRangeMin",
  target_range_max AS "targetRangeMax", warning_threshold AS "warningThreshold",
  critical_threshold AS "criticalThreshold", evaluation_direction AS "evaluationDirection",
  reporting_interval AS "reportingInterval", data_source AS "dataSource",
  responsible_user_id AS "responsibleUserId", visibility_extension AS "visibilityExtension",
  visibility_web AS "visibilityWeb", visibility_tv AS "visibilityTv", sort_order AS "sortOrder",
  active, archived_at AS "archivedAt", comment, created_by AS "createdBy", updated_by AS "updatedBy",
  created_at AS "createdAt", updated_at AS "updatedAt"
`;

export async function listKpiDefinitions({ category = null, includeInactive = false } = {}) {
  const conditions = [];
  const params = [];
  if (category) {
    params.push(category);
    conditions.push(`category = $${params.length}`);
  }
  if (!includeInactive) {
    conditions.push(`active = TRUE`);
  }
  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
  const { rows } = await pool.query(
    `SELECT ${DEFINITION_COLUMNS} FROM ops_kpi_definitions ${where} ORDER BY sort_order ASC, name ASC`,
    params
  );
  return rows;
}

export async function getKpiDefinition(id) {
  const { rows } = await pool.query(`SELECT ${DEFINITION_COLUMNS} FROM ops_kpi_definitions WHERE id = $1`, [id]);
  return rows[0] || null;
}

export async function createKpiDefinition(input, actor) {
  const f = normalizeDefinitionInput(input);
  const { rows } = await pool.query(
    `INSERT INTO ops_kpi_definitions (
       key, name, short_label, description, category, location, org_unit, unit, unit_label, data_type,
       decimals, min_value, max_value, step, target_value, target_range_min, target_range_max,
       warning_threshold, critical_threshold, evaluation_direction, reporting_interval, data_source,
       responsible_user_id, visibility_extension, visibility_web, visibility_tv, sort_order, active,
       comment, created_by, updated_by
     ) VALUES (
       $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$30
     ) RETURNING ${DEFINITION_COLUMNS}`,
    [
      f.key, f.name, f.shortLabel, f.description, f.category, f.location, f.orgUnit, f.unit, f.unitLabel,
      f.dataType, f.decimals, f.minValue, f.maxValue, f.step, f.targetValue, f.targetRangeMin, f.targetRangeMax,
      f.warningThreshold, f.criticalThreshold, f.evaluationDirection, f.reportingInterval, f.dataSource,
      f.responsibleUserId, f.visibilityExtension, f.visibilityWeb, f.visibilityTv, f.sortOrder, f.active,
      f.comment, actor,
    ]
  );
  const created = rows[0];
  await logOperationsChange("kpi_definition", created.id, "create", actor, null, created);
  return created;
}

export async function updateKpiDefinition(id, input, actor) {
  const before = await getKpiDefinition(id);
  if (!before) return null;
  const f = normalizeDefinitionInput({ ...before, ...input });
  const { rows } = await pool.query(
    `UPDATE ops_kpi_definitions SET
       key=$1, name=$2, short_label=$3, description=$4, category=$5, location=$6, org_unit=$7, unit=$8,
       unit_label=$9, data_type=$10, decimals=$11, min_value=$12, max_value=$13, step=$14, target_value=$15,
       target_range_min=$16, target_range_max=$17, warning_threshold=$18, critical_threshold=$19,
       evaluation_direction=$20, reporting_interval=$21, data_source=$22, responsible_user_id=$23,
       visibility_extension=$24, visibility_web=$25, visibility_tv=$26, sort_order=$27, active=$28,
       comment=$29, updated_by=$30, archived_at = CASE WHEN $28 THEN NULL ELSE archived_at END
     WHERE id = $31 RETURNING ${DEFINITION_COLUMNS}`,
    [
      f.key, f.name, f.shortLabel, f.description, f.category, f.location, f.orgUnit, f.unit, f.unitLabel,
      f.dataType, f.decimals, f.minValue, f.maxValue, f.step, f.targetValue, f.targetRangeMin, f.targetRangeMax,
      f.warningThreshold, f.criticalThreshold, f.evaluationDirection, f.reportingInterval, f.dataSource,
      f.responsibleUserId, f.visibilityExtension, f.visibilityWeb, f.visibilityTv, f.sortOrder, f.active,
      f.comment, actor, id,
    ]
  );
  const updated = rows[0];
  await logOperationsChange("kpi_definition", id, "update", actor, before, updated);
  return updated;
}

export async function archiveKpiDefinition(id, actor) {
  const { rows } = await pool.query(
    `UPDATE ops_kpi_definitions SET active = FALSE, archived_at = NOW(), updated_by = $1 WHERE id = $2
     RETURNING ${DEFINITION_COLUMNS}`,
    [actor, id]
  );
  if (rows[0]) await logOperationsChange("kpi_definition", id, "status_change", actor, null, { active: false });
  return rows[0] || null;
}

/**
 * Permanently delete a KPI definition. ops_kpi_values cascades (ON DELETE
 * CASCADE), so ALL entered values (live and soft-deleted history) are removed
 * too. To prevent accidental loss of history the caller must confirm the exact
 * number of values that will be removed; otherwise nothing is deleted.
 *
 * Runs in one transaction: lock + count, audit snapshot, delete, commit.
 * Returns { status: 404 | 409 | 200, ... }.
 */
export async function permanentlyDeleteKpiDefinition(id, actor, confirmValueCount) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: defRows } = await client.query(
      `SELECT ${DEFINITION_COLUMNS} FROM ops_kpi_definitions WHERE id = $1 FOR UPDATE`,
      [id]
    );
    const definition = defRows[0];
    if (!definition) {
      await client.query("ROLLBACK");
      return { status: 404, error: "KPI nicht gefunden" };
    }

    const { rows: countRows } = await client.query(
      `SELECT COUNT(*)::int AS "valueCount",
              COUNT(*) FILTER (WHERE deleted_at IS NULL)::int AS "liveValueCount"
         FROM ops_kpi_values WHERE kpi_id = $1`,
      [id]
    );
    const valueCount = countRows[0]?.valueCount ?? 0;
    const liveValueCount = countRows[0]?.liveValueCount ?? 0;

    if (confirmValueCount === null || confirmValueCount === undefined || Number(confirmValueCount) !== valueCount) {
      await client.query("ROLLBACK");
      return {
        status: 409,
        error: `Löschung abgebrochen: Die Bestätigung stimmt nicht mit der Anzahl der Werte überein (${valueCount} Werte werden mit gelöscht). Bitte die Anzahl exakt bestätigen.`,
        valueCount,
        liveValueCount,
      };
    }

    // Audit BEFORE the delete, inside the same transaction: if the audit row
    // cannot be written, the delete does not happen.
    await client.query(
      `INSERT INTO ops_audit_log (domain, entity_id, action, actor, old_value, new_value, publication_status)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        "kpi_definition",
        id,
        "delete",
        actor,
        JSON.stringify({ definition, valueCount, liveValueCount }),
        null,
        null,
      ]
    );

    await client.query(`DELETE FROM ops_kpi_definitions WHERE id = $1`, [id]);
    await client.query("COMMIT");
    return { status: 200, definition, valueCount, liveValueCount };
  } catch (error) {
    try { await client.query("ROLLBACK"); } catch { /* ignore rollback failure */ }
    throw error;
  } finally {
    client.release();
  }
}

function normalizeDefinitionInput(input) {
  return {
    key: String(input.key || "").trim().slice(0, 64),
    name: String(input.name || "").trim().slice(0, 160),
    shortLabel: String(input.shortLabel ?? input.short_label ?? "").trim().slice(0, 40),
    description: String(input.description ?? "").trim(),
    category: input.category === "workforce" ? "workforce" : "operational",
    location: input.location ? String(input.location).trim().slice(0, 120) : null,
    orgUnit: (input.orgUnit ?? input.org_unit) ? String(input.orgUnit ?? input.org_unit).trim().slice(0, 120) : null,
    unit: input.unit || "percent",
    unitLabel: input.unitLabel ?? input.unit_label ?? null,
    dataType: input.dataType === "integer" ? "integer" : "decimal",
    decimals: Number.isInteger(input.decimals) ? input.decimals : 1,
    minValue: numOrNull(input.minValue ?? input.min_value),
    maxValue: numOrNull(input.maxValue ?? input.max_value),
    step: numOrNull(input.step) ?? 1,
    targetValue: numOrNull(input.targetValue ?? input.target_value),
    targetRangeMin: numOrNull(input.targetRangeMin ?? input.target_range_min),
    targetRangeMax: numOrNull(input.targetRangeMax ?? input.target_range_max),
    warningThreshold: numOrNull(input.warningThreshold ?? input.warning_threshold),
    criticalThreshold: numOrNull(input.criticalThreshold ?? input.critical_threshold),
    evaluationDirection: input.evaluationDirection ?? input.evaluation_direction ?? "none",
    reportingInterval: input.reportingInterval ?? input.reporting_interval ?? "monthly",
    dataSource: input.dataSource ?? input.data_source ?? "manual",
    responsibleUserId: Number.isInteger(input.responsibleUserId ?? input.responsible_user_id)
      ? (input.responsibleUserId ?? input.responsible_user_id) : null,
    visibilityExtension: input.visibilityExtension ?? input.visibility_extension ?? true,
    visibilityWeb: input.visibilityWeb ?? input.visibility_web ?? true,
    visibilityTv: input.visibilityTv ?? input.visibility_tv ?? true,
    sortOrder: Number.isInteger(input.sortOrder ?? input.sort_order) ? (input.sortOrder ?? input.sort_order) : 0,
    active: input.active ?? true,
    comment: input.comment ? String(input.comment).trim().slice(0, 2000) : null,
  };
}

function numOrNull(value) {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isNaN(n) ? null : n;
}

/* ------------------------------------------------ */
/* VALUES – draft / publish / history                */
/* ------------------------------------------------ */

const VALUE_COLUMNS = `
  id, kpi_id AS "kpiId", period_type AS "periodType", period_start AS "periodStart",
  period_end AS "periodEnd", value, numerator, denominator, comment, status, data_source AS "dataSource",
  supersedes_id AS "supersedesId", superseded_at AS "supersededAt", entered_by AS "enteredBy",
  published_at AS "publishedAt", created_at AS "createdAt", updated_at AS "updatedAt"
`;

/**
 * Create or update the single mutable draft row for a KPI/period. Drafts
 * never appear in any employee/TV view — only `publishValue` does that.
 */
export async function saveDraftValue({ kpiId, periodType, periodStart, periodEnd, value, numerator, denominator, comment }, enteredBy) {
  const computedValue = value != null ? value : computeFromRatio(numerator, denominator);
  const { rows } = await pool.query(
    `INSERT INTO ops_kpi_values (kpi_id, period_type, period_start, period_end, value, numerator, denominator, comment, status, entered_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'draft',$9)
     ON CONFLICT (kpi_id, period_type, period_start) WHERE status = 'draft'
     DO UPDATE SET value = EXCLUDED.value, numerator = EXCLUDED.numerator, denominator = EXCLUDED.denominator,
                    comment = EXCLUDED.comment, entered_by = EXCLUDED.entered_by, period_end = EXCLUDED.period_end
     RETURNING ${VALUE_COLUMNS}`,
    [kpiId, periodType, periodStart, periodEnd, computedValue, numerator ?? null, denominator ?? null, comment ?? null, enteredBy]
  );
  const draft = rows[0];
  await logOperationsChange("kpi_value", draft.id, "update", enteredBy, null, draft, "draft");
  return draft;
}

function computeFromRatio(numerator, denominator) {
  if (numerator == null || denominator == null || Number(denominator) === 0) return null;
  return (Number(numerator) / Number(denominator)) * 100;
}

/**
 * Publish the current draft for a KPI/period. If a published value already
 * exists for that exact period, the previous one is marked superseded (kept
 * forever, never deleted) and the new row points back at it — a correction,
 * not a silent overwrite.
 */
export async function publishDraftValue({ kpiId, periodType, periodStart }, actor) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await publishInner(client, { kpiId, periodType, periodStart }, actor);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function publishInner(client, { kpiId, periodType, periodStart }, actor) {
  const draftRes = await client.query(
    `SELECT ${VALUE_COLUMNS} FROM ops_kpi_values WHERE kpi_id=$1 AND period_type=$2 AND period_start=$3 AND status='draft' AND deleted_at IS NULL`,
    [kpiId, periodType, periodStart]
  );
  const draft = draftRes.rows[0];
  if (!draft) return null;

  const previousRes = await client.query(
    `SELECT id FROM ops_kpi_values WHERE kpi_id=$1 AND period_type=$2 AND period_start=$3 AND status='published' AND superseded_at IS NULL AND deleted_at IS NULL`,
    [kpiId, periodType, periodStart]
  );
  const previous = previousRes.rows[0];
  if (previous) {
    await client.query(`UPDATE ops_kpi_values SET superseded_at = NOW() WHERE id = $1`, [previous.id]);
  }

  const { rows } = await client.query(
    `UPDATE ops_kpi_values SET status = 'published', published_at = NOW(), supersedes_id = $1 WHERE id = $2
     RETURNING ${VALUE_COLUMNS}`,
    [previous?.id ?? null, draft.id]
  );
  const published = rows[0];
  await logOperationsChange("kpi_value", published.id, "publish", actor, previous ? { id: previous.id } : null, published, "published");
  return published;
}

export async function copyPreviousPeriodAsDraft({ kpiId, periodType, periodStart, periodEnd, fromPeriodStart }, enteredBy) {
  const { rows } = await pool.query(
    `SELECT value, numerator, denominator, comment FROM ops_kpi_values
      WHERE kpi_id=$1 AND period_type=$2 AND period_start=$3 AND status='published' AND superseded_at IS NULL AND deleted_at IS NULL`,
    [kpiId, periodType, fromPeriodStart]
  );
  const source = rows[0];
  if (!source) return null;
  // Explicitly saved as a draft — never silently republished as live data.
  return saveDraftValue(
    { kpiId, periodType, periodStart, periodEnd, value: source.value, numerator: source.numerator, denominator: source.denominator, comment: source.comment },
    enteredBy
  );
}

/**
 * Delete one entered value.
 *  - draft: hard delete (it was never visible anywhere).
 *  - published: soft delete (deleted_at). The row stays so supersedes_id chains
 *    keep resolving; it disappears from every read path. The predecessor it
 *    superseded is deliberately NOT reactivated automatically.
 * Returns { mode: 'hard' | 'soft', value } or null if no live row has this id.
 */
export async function deleteKpiValue(id, actor) {
  const { rows } = await pool.query(`SELECT ${VALUE_COLUMNS} FROM ops_kpi_values WHERE id = $1 AND deleted_at IS NULL`, [id]);
  const row = rows[0];
  if (!row) return null;
  if (row.status === "draft") {
    await pool.query(`DELETE FROM ops_kpi_values WHERE id = $1 AND status = 'draft'`, [id]);
    await logOperationsChange("kpi_value", id, "delete", actor, row, null, "draft");
    return { mode: "hard", value: row };
  }
  await pool.query(`UPDATE ops_kpi_values SET deleted_at = NOW() WHERE id = $1`, [id]);
  await logOperationsChange("kpi_value", id, "delete", actor, row, { deleted: true }, "published");
  return { mode: "soft", value: row };
}

/**
 * All live entries (drafts plus current published values, no superseded
 * history) for one period — used by the entry screen so people can see and
 * delete what they typed.
 */
export async function listKpiValuesForPeriod({ periodType, start, end }) {
  const { rows } = await pool.query(
    `SELECT ${VALUE_COLUMNS} FROM ops_kpi_values
      WHERE period_type = $1 AND period_start >= $2 AND period_start <= $3 AND deleted_at IS NULL
        AND (status = 'draft' OR (status = 'published' AND superseded_at IS NULL))
      ORDER BY kpi_id ASC, status ASC`,
    [periodType, start, end]
  );
  return rows;
}

export async function getKpiHistory({ kpiId, periodType, start, end }) {
  const { rows } = await pool.query(
    `SELECT ${VALUE_COLUMNS} FROM ops_kpi_values
      WHERE kpi_id = $1 AND period_type = $2 AND status = 'published' AND deleted_at IS NULL
        AND period_start >= $3 AND period_start <= $4
      ORDER BY period_start ASC`,
    [kpiId, periodType, start, end]
  );
  return rows;
}

/**
 * Latest published value (if any) per active KPI, filtered to a surface's
 * visibility flag, with computed status/trend/staleness — the single read
 * model shared by extension, web and TV so they never diverge.
 */
/** The last published values per KPI (oldest first), used for the small trend lines. */
async function loadRecentValues(kpiIds, limit = 12) {
  const byKpi = new Map();
  if (kpiIds.length === 0) return byKpi;
  const { rows } = await pool.query(
    `SELECT kpi_id AS "kpiId", period_type AS "periodType", period_start AS "periodStart", value FROM (
       SELECT kpi_id, period_type, period_start, value,
              ROW_NUMBER() OVER (PARTITION BY kpi_id, period_type ORDER BY period_start DESC) AS position
         FROM ops_kpi_values
        WHERE kpi_id = ANY($1::int[]) AND status = 'published' AND superseded_at IS NULL AND deleted_at IS NULL AND value IS NOT NULL
     ) recent WHERE position <= $2 ORDER BY period_start ASC`,
    [kpiIds, limit]
  );
  for (const row of rows) byKpi.set(row.kpiId, [...(byKpi.get(row.kpiId) || []), row]);
  return byKpi;
}

export async function getKpiOverview({ surface = "web", category = null } = {}) {
  const visibilityColumn = { extension: "visibility_extension", web: "visibility_web", tv: "visibility_tv" }[surface] || "visibility_web";
  const definitions = await listKpiDefinitions({ category });
  const visible = definitions.filter((d) => d[`visibility${capitalize(surface)}`] !== false);

  const recentValues = await loadRecentValues(visible.map((kpi) => Number(kpi.id)));
  const results = [];
  for (const kpi of visible) {
    const latest = await getLatestPublished(kpi.id);
    const previous = latest ? await getPreviousComparablePublished(kpi.id, latest.periodType, latest.periodStart) : null;
    const status = evaluateKpiStatus(kpi, latest?.value ?? null);
    const trend = latest && previous ? evaluateKpiTrend(latest.value, previous.value, kpi.evaluationDirection) : null;
    results.push({
      kpi,
      currentPeriod: latest || null,
      status,
      trend,
      stale: isKpiValueStale(latest?.publishedAt, kpi.reportingInterval),
      history: (recentValues.get(Number(kpi.id)) || [])
        .filter((entry) => entry.periodType === latest?.periodType)
        .map((entry) => ({ periodStart: entry.periodStart, value: Number(entry.value) })),
    });
  }
  return results;
}

async function getLatestPublished(kpiId) {
  const { rows } = await pool.query(
    `SELECT ${VALUE_COLUMNS} FROM ops_kpi_values
      WHERE kpi_id = $1 AND status = 'published' AND superseded_at IS NULL AND deleted_at IS NULL
      ORDER BY period_start DESC LIMIT 1`,
    [kpiId]
  );
  return rows[0] || null;
}

async function getPreviousComparablePublished(kpiId, periodType, periodStart) {
  const { rows } = await pool.query(
    `SELECT ${VALUE_COLUMNS} FROM ops_kpi_values
      WHERE kpi_id = $1 AND period_type = $2 AND status = 'published' AND deleted_at IS NULL AND period_start < $3
      ORDER BY period_start DESC LIMIT 1`,
    [kpiId, periodType, periodStart]
  );
  return rows[0] || null;
}

function capitalize(value) {
  return String(value).charAt(0).toUpperCase() + String(value).slice(1);
}
