/* ------------------------------------------------ */
/* ODIN OPERATIONS – AUDIT LOG SERVICE              */
/* Structured who/what/when for every KPI, handover, */
/* escalation, idea, weekly-action and display change.*/
/* ------------------------------------------------ */

import db from "../db.js";
import { NEWEST_FIRST, pageOf } from "../lib/logQuery.js";

/**
 * @param {string} domain  - 'kpi_definition' | 'kpi_value' | 'escalation' | 'idea' | 'handover' | 'weekly_action' | 'display' | 'display_profile'
 * @param {number|null} entityId
 * @param {string} action   - 'create' | 'update' | 'publish' | 'status_change' | 'delete' | 'revoke'
 * @param {string} actor    - display name / email of whoever made the change
 * @param {*} oldValue
 * @param {*} newValue
 * @param {string|null} [publicationStatus]
 */
export async function logOperationsChange(domain, entityId, action, actor, oldValue, newValue, publicationStatus = null) {
  try {
    await db.query(
      `INSERT INTO ops_audit_log (domain, entity_id, action, actor, old_value, new_value, publication_status)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        domain,
        entityId ?? null,
        action,
        actor,
        oldValue === undefined ? null : JSON.stringify(oldValue),
        newValue === undefined ? null : JSON.stringify(newValue),
        publicationStatus,
      ]
    );
  } catch (err) {
    // Audit logging must never break the operation it is observing.
    console.error("[OPS AUDIT] Failed to log change:", err.message);
  }
}

export async function queryOperationsAuditLog({ domain, entityId, actor, start, end, limit = 200, offset = 0 }) {
  const conditions = [];
  const params = [];
  let idx = 1;

  if (domain) {
    conditions.push(`domain = $${idx++}`);
    params.push(domain);
  }
  if (entityId != null) {
    conditions.push(`entity_id = $${idx++}`);
    params.push(entityId);
  }
  if (actor) {
    conditions.push(`actor ILIKE $${idx++}`);
    params.push(`%${actor}%`);
  }
  if (start) {
    conditions.push(`created_at >= $${idx++}`);
    params.push(start);
  }
  if (end) {
    conditions.push(`created_at <= $${idx++}`);
    params.push(end);
  }

  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
  const page = pageOf({ limit, offset }, { fallback: 200 });
  params.push(page.limit, page.offset);

  const { rows } = await db.query(
    `SELECT id, domain, entity_id AS "entityId", action, actor,
            old_value AS "oldValue", new_value AS "newValue",
            publication_status AS "publicationStatus", created_at AS "createdAt"
       FROM ops_audit_log ${where}
      ${NEWEST_FIRST}
      LIMIT $${idx++} OFFSET $${idx}`,
    params
  );
  return rows;
}
