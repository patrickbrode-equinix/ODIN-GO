/* ------------------------------------------------ */
/* ODIN OPERATIONS – ADMIN HARD DELETE               */
/* Escalations, improvement ideas, shift handovers   */
/* and weekly actions. Every delete is audited with  */
/* the complete row (and linked employee ids) first. */
/* Join tables cascade via ON DELETE CASCADE.        */
/* ------------------------------------------------ */

import db from "../db.js";
import { logOperationsChange } from "./operationsAudit.js";

const DELETABLE = {
  escalation: { table: "ops_escalations", domain: "escalation" },
  idea: { table: "ops_improvement_ideas", domain: "idea", links: { table: "ops_idea_employees", column: "idea_id" } },
  handover: { table: "ops_shift_handovers", domain: "handover" },
  weekly_action: { table: "ops_weekly_actions", domain: "weekly_action", links: { table: "ops_weekly_action_employees", column: "action_id" } },
};

/**
 * Hard-delete one admin record. Returns the snapshot that was deleted, or
 * null when no row with this id exists.
 */
export async function hardDeleteOperationsRecord(kind, id, actor) {
  const spec = DELETABLE[kind];
  if (!spec) throw new Error(`Unbekannter Typ: ${kind}`);

  const { rows: beforeRows } = await db.query(`SELECT * FROM ${spec.table} WHERE id = $1`, [id]);
  const row = beforeRows[0];
  if (!row) return null;

  let snapshot = row;
  if (spec.links) {
    const { rows: linkRows } = await db.query(`SELECT user_id FROM ${spec.links.table} WHERE ${spec.links.column} = $1`, [id]);
    snapshot = { ...row, employeeIds: linkRows.map((r) => r.user_id) };
  }

  const { rows: deletedRows } = await db.query(`DELETE FROM ${spec.table} WHERE id = $1 RETURNING id`, [id]);
  if (deletedRows.length === 0) return null;

  await logOperationsChange(spec.domain, id, "delete", actor, snapshot, null);
  return snapshot;
}
