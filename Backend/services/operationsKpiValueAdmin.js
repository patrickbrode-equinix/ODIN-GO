/* ------------------------------------------------ */
/* ODIN OPERATIONS – KPI value admin (permanent)     */
/* Removes values physically, including historical   */
/* (superseded) and soft-deleted ones. Used when the */
/* whole history of a KPI has to go. Audited inside  */
/* the same transaction as the delete.               */
/* ------------------------------------------------ */

import pool from "../db.js";

const ALL_VALUE_COLUMNS = `
  id, kpi_id AS "kpiId", period_type AS "periodType", period_start::text AS "periodStart",
  period_end::text AS "periodEnd", value, numerator, denominator, comment, status,
  supersedes_id AS "supersedesId", superseded_at AS "supersededAt", deleted_at AS "deletedAt",
  entered_by AS "enteredBy", published_at AS "publishedAt", created_at AS "createdAt"
`;

/** Every stored value of a KPI, including superseded and soft-deleted rows (admin view only). */
export async function listAllKpiValues(kpiId) {
  const { rows } = await pool.query(
    `SELECT ${ALL_VALUE_COLUMNS} FROM ops_kpi_values
      WHERE kpi_id = $1
      ORDER BY period_start DESC, id DESC`,
    [kpiId]
  );
  return rows;
}

/**
 * Physically deletes one value. supersedes_id has ON DELETE SET NULL, so the
 * history chain of other values stays valid. The predecessor is not reactivated.
 */
export async function permanentlyDeleteKpiValue(id, actor) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query(
      `SELECT ${ALL_VALUE_COLUMNS} FROM ops_kpi_values WHERE id = $1 FOR UPDATE`,
      [id]
    );
    const row = rows[0];
    if (!row) {
      await client.query("ROLLBACK");
      return null;
    }
    await client.query(
      `INSERT INTO ops_audit_log (domain, entity_id, action, actor, old_value, new_value, publication_status)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      ["kpi_value", id, "permanent_delete", actor, JSON.stringify(row), null, row.status]
    );
    await client.query(`DELETE FROM ops_kpi_values WHERE id = $1`, [id]);
    await client.query("COMMIT");
    return { value: row };
  } catch (error) {
    try { await client.query("ROLLBACK"); } catch { /* ignore rollback failure */ }
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Physically deletes ALL values of one KPI (history included). Requires the exact
 * number of stored values as confirmation, like the KPI definition delete.
 */
export async function permanentlyDeleteAllKpiValues(kpiId, actor, confirmValueCount) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: countRows } = await client.query(
      `SELECT COUNT(*)::int AS "valueCount" FROM ops_kpi_values WHERE kpi_id = $1`,
      [kpiId]
    );
    const valueCount = countRows[0]?.valueCount ?? 0;
    if (confirmValueCount === null || confirmValueCount === undefined || Number(confirmValueCount) !== valueCount) {
      await client.query("ROLLBACK");
      return {
        status: 409,
        error: `Löschung abgebrochen: Die Bestätigung stimmt nicht mit der Anzahl der Werte überein (${valueCount} Werte werden gelöscht). Bitte die Anzahl exakt bestätigen.`,
        valueCount,
      };
    }
    if (valueCount === 0) {
      await client.query("ROLLBACK");
      return { status: 200, valueCount: 0 };
    }
    await client.query(
      `INSERT INTO ops_audit_log (domain, entity_id, action, actor, old_value, new_value, publication_status)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      ["kpi_value", kpiId, "permanent_delete_all", actor, JSON.stringify({ valueCount }), null, null]
    );
    await client.query(`DELETE FROM ops_kpi_values WHERE kpi_id = $1`, [kpiId]);
    await client.query("COMMIT");
    return { status: 200, valueCount };
  } catch (error) {
    try { await client.query("ROLLBACK"); } catch { /* ignore rollback failure */ }
    throw error;
  } finally {
    client.release();
  }
}
