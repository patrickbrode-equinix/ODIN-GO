/* ------------------------------------------------ */
/* ODIN OPERATIONS – ADMIN API                       */
/* /api/operations/admin/*                          */
/* Full CRUD for KPI config, handovers, escalations, */
/* ideas, weekly actions, TV display configuration    */
/* and the audit log. Admin-only (operations_admin).  */
/* ------------------------------------------------ */

import express from "express";

import db from "../db.js";
import { validateTvLayout } from "../lib/tvLayout.js";
import { isActionOverdue } from "../lib/operationsOverdue.js";
import { hasValidPeriod, INVALID_PERIOD } from "../lib/logQuery.js";

const SCREENSAVER_MODES = ["off", "when_empty", "always"];
import { requireAuth } from "../middleware/authMiddleware.js";
import { requirePageAccess } from "../middleware/requirePageAccess.js";
import { logOperationsChange } from "../services/operationsAudit.js";
import { queryOperationsAuditLog } from "../services/operationsAudit.js";
import {
  listKpiDefinitions, getKpiDefinition, createKpiDefinition, updateKpiDefinition, archiveKpiDefinition,
  permanentlyDeleteKpiDefinition, saveDraftValue, publishDraftValue, copyPreviousPeriodAsDraft, getKpiHistory,
  deleteKpiValue, listKpiValuesForPeriod,
} from "../services/operationsKpi.js";
import { hardDeleteOperationsRecord } from "../services/operationsAdminDelete.js";
import {
  listKpiComparisons, createKpiComparison, deleteKpiComparison,
} from "../services/operationsKpiComparison.js";
import {
  listAllKpiValues, permanentlyDeleteKpiValue, permanentlyDeleteAllKpiValues,
} from "../services/operationsKpiValueAdmin.js";
import {
  getTvSettings, updateTvSettings, setTvPassword, revokeAllTvSessions, countActiveTvSessions, TvAccessError,
} from "../services/operationsTvAccess.js";
import {
  PRIORITIES, ESCALATION_STATUSES, HANDOVER_STATUSES, HANDOVER_CATEGORIES, IDEA_STATUSES,
  WEEKLY_ACTION_STATUSES, DISPLAY_NAME_MODES, CHAR_LIMITS, clampText,
} from "../lib/operationsConstants.js";

const router = express.Router();
router.use(requireAuth);

/* Nur KPIs sind Admin-Sache. Schichtübergabe und Verbesserungsideen können alle angemeldeten
   Nutzer anlegen und bearbeiten; die Kategorien für Ideen lesen alle, verwalten nur Admins.
   Alles andere bleibt hinter operations_admin:write. */
const OPEN_TO_ALL_USERS = [
  { method: /^(GET|POST|PUT|DELETE)$/, path: /^\/handovers(\/\d+)?$/ },
  { method: /^(GET|POST|PUT|DELETE)$/, path: /^\/ideas(\/\d+)?$/ },
  { method: /^GET$/, path: /^\/idea-categories$/ },
  { method: /^GET$/, path: /^\/people$/ },
];
router.use((req, res, next) => {
  const open = OPEN_TO_ALL_USERS.some((rule) => rule.method.test(req.method) && rule.path.test(req.path));
  if (open) return next();
  return requirePageAccess("operations_admin", "write")(req, res, next);
});

/** Names for the person picker of ideas and notes. Only id and name, because every signed-in person may read it. */
router.get("/people", async (_req, res) => {
  try {
    const { rows } = await db.query(
      `SELECT id, COALESCE(NULLIF(TRIM(CONCAT_WS(' ', first_name, last_name)), ''), login_name) AS name
         FROM users WHERE is_root = false ORDER BY name ASC`
    );
    res.json({ ok: true, people: rows });
  } catch (error) {
    fail(res, 500, error.message);
  }
});

function actorOf(req) {
  return req.user?.displayName || req.user?.email || req.user?.loginName || "admin";
}

/* Optional fields can be emptied: left out = keep, empty = remove. */
function optional(next, before) {
  return next === undefined ? before : next || null;
}

function fail(res, status, error) {
  return res.status(status).json({ ok: false, error });
}

/* ================================================ */
/* KPI DEFINITIONS                                   */
/* ================================================ */

router.get("/kpi-definitions", async (req, res) => {
  try {
    const rows = await listKpiDefinitions({ category: req.query?.category || null, includeInactive: true });
    res.json({ ok: true, definitions: rows });
  } catch (error) {
    console.error("OPS KPI DEFINITIONS LIST ERROR:", error);
    fail(res, 500, error.message);
  }
});

router.post("/kpi-definitions", async (req, res) => {
  if (!req.body?.key || !req.body?.name) return fail(res, 400, "key und name sind erforderlich");
  try {
    const created = await createKpiDefinition(req.body, actorOf(req));
    res.json({ ok: true, definition: created });
  } catch (error) {
    console.error("OPS KPI DEFINITION CREATE ERROR:", error);
    fail(res, error.code === "23505" ? 409 : 500, error.code === "23505" ? "KPI-Key existiert bereits" : error.message);
  }
});

router.put("/kpi-definitions/:id", async (req, res) => {
  try {
    const updated = await updateKpiDefinition(Number(req.params.id), req.body, actorOf(req));
    if (!updated) return fail(res, 404, "KPI nicht gefunden");
    res.json({ ok: true, definition: updated });
  } catch (error) {
    console.error("OPS KPI DEFINITION UPDATE ERROR:", error);
    fail(res, 500, error.message);
  }
});

router.delete("/kpi-definitions/:id", async (req, res) => {
  try {
    const archived = await archiveKpiDefinition(Number(req.params.id), actorOf(req));
    if (!archived) return fail(res, 404, "KPI nicht gefunden");
    res.json({ ok: true, definition: archived });
  } catch (error) {
    console.error("OPS KPI DEFINITION ARCHIVE ERROR:", error);
    fail(res, 500, error.message);
  }
});

// Permanent delete: removes the definition AND all its values (ON DELETE CASCADE).
// Requires the exact value count as confirmation (?confirmValueCount=N or body).
router.delete("/kpi-definitions/:id/permanent", async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return fail(res, 404, "KPI nicht gefunden");
    const raw = req.query.confirmValueCount ?? req.body?.confirmValueCount;
    const parsed = raw === undefined || raw === null || raw === "" ? NaN : Number(raw);
    const confirmValueCount = Number.isInteger(parsed) && parsed >= 0 ? parsed : null;
    const result = await permanentlyDeleteKpiDefinition(id, actorOf(req), confirmValueCount);
    if (result.status === 404) return fail(res, 404, result.error);
    if (result.status === 409) {
      return res.status(409).json({
        ok: false, error: result.error, valueCount: result.valueCount, liveValueCount: result.liveValueCount,
      });
    }
    res.json({
      ok: true,
      deleted: { id: result.definition.id, key: result.definition.key, name: result.definition.name },
      valueCount: result.valueCount,
      liveValueCount: result.liveValueCount,
    });
  } catch (error) {
    console.error("OPS KPI DEFINITION PERMANENT DELETE ERROR:", error);
    fail(res, 500, error.message);
  }
});

/* ================================================ */
/* KPI VALUES – draft / publish / bulk / history      */
/* ================================================ */

/* Alle Werte einer KPI inkl. Historie (Admin-Ansicht) und endgültiges Löschen */

router.get("/kpi-definitions/:id/values", async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return fail(res, 404, "KPI nicht gefunden");
  try {
    res.json({ ok: true, values: await listAllKpiValues(id) });
  } catch (error) {
    console.error("OPS KPI ALL VALUES ERROR:", error);
    fail(res, 500, error.message);
  }
});

router.delete("/kpi-values/:id/permanent", async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return fail(res, 400, "Ungültige ID");
  try {
    const result = await permanentlyDeleteKpiValue(id, actorOf(req));
    if (!result) return fail(res, 404, "Wert nicht gefunden");
    res.json({ ok: true, deletedId: id });
  } catch (error) {
    console.error("OPS KPI VALUE PERMANENT DELETE ERROR:", error);
    fail(res, 500, error.message);
  }
});

router.delete("/kpi-definitions/:id/values/permanent", async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return fail(res, 404, "KPI nicht gefunden");
  const raw = req.query.confirmValueCount ?? req.body?.confirmValueCount;
  const parsed = raw === undefined || raw === null || raw === "" ? NaN : Number(raw);
  const confirmValueCount = Number.isInteger(parsed) && parsed >= 0 ? parsed : null;
  try {
    const result = await permanentlyDeleteAllKpiValues(id, actorOf(req), confirmValueCount);
    if (result.status === 409) {
      return res.status(409).json({ ok: false, error: result.error, valueCount: result.valueCount });
    }
    res.json({ ok: true, valueCount: result.valueCount });
  } catch (error) {
    console.error("OPS KPI ALL VALUES PERMANENT DELETE ERROR:", error);
    fail(res, 500, error.message);
  }
});

/* KPI-Vergleiche (Jahr vs. Jahr, Quartal vs. Quartal) — Definition in den Einstellungen */

router.get("/kpi-comparisons", async (_req, res) => {
  try {
    res.json({ ok: true, comparisons: await listKpiComparisons() });
  } catch (error) {
    console.error("OPS KPI COMPARISON LIST ERROR:", error);
    fail(res, 500, error.message);
  }
});

router.post("/kpi-comparisons", async (req, res) => {
  try {
    const result = await createKpiComparison(req.body || {}, actorOf(req));
    if (result.status !== 200) return fail(res, result.status, result.error);
    res.json({ ok: true, comparison: result.comparison });
  } catch (error) {
    console.error("OPS KPI COMPARISON CREATE ERROR:", error);
    fail(res, 500, error.message);
  }
});

router.delete("/kpi-comparisons/:id", async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return fail(res, 404, "Vergleich nicht gefunden");
  try {
    const result = await deleteKpiComparison(id, actorOf(req));
    if (result.status !== 200) return fail(res, result.status, result.error);
    res.json({ ok: true, deletedId: id });
  } catch (error) {
    console.error("OPS KPI COMPARISON DELETE ERROR:", error);
    fail(res, 500, error.message);
  }
});

router.post("/kpi-values/draft", async (req, res) => {
  const { kpiId, periodType, periodStart, periodEnd } = req.body || {};
  if (!kpiId || !periodType || !periodStart || !periodEnd) return fail(res, 400, "kpiId, periodType, periodStart, periodEnd sind erforderlich");
  try {
    const draft = await saveDraftValue(req.body, actorOf(req));
    res.json({ ok: true, value: draft });
  } catch (error) {
    console.error("OPS KPI DRAFT SAVE ERROR:", error);
    fail(res, 500, error.message);
  }
});

router.post("/kpi-values/bulk-draft", async (req, res) => {
  const entries = Array.isArray(req.body?.entries) ? req.body.entries : [];
  if (!entries.length) return fail(res, 400, "entries darf nicht leer sein");
  const actor = actorOf(req);
  const saved = [];
  const errors = [];
  for (const entry of entries) {
    try {
      saved.push(await saveDraftValue(entry, actor));
    } catch (error) {
      errors.push({ kpiId: entry.kpiId, error: error.message });
    }
  }
  res.json({ ok: errors.length === 0, saved, errors });
});

router.post("/kpi-values/publish", async (req, res) => {
  const { kpiId, periodType, periodStart } = req.body || {};
  if (!kpiId || !periodType || !periodStart) return fail(res, 400, "kpiId, periodType, periodStart sind erforderlich");
  try {
    const published = await publishDraftValue(req.body, actorOf(req));
    if (!published) return fail(res, 404, "Kein Entwurf für diese Periode gefunden");
    res.json({ ok: true, value: published });
  } catch (error) {
    console.error("OPS KPI PUBLISH ERROR:", error);
    fail(res, 500, error.message);
  }
});

router.post("/kpi-values/bulk-publish", async (req, res) => {
  const entries = Array.isArray(req.body?.entries) ? req.body.entries : [];
  const actor = actorOf(req);
  const published = [];
  const errors = [];
  for (const entry of entries) {
    try {
      const result = await publishDraftValue(entry, actor);
      if (result) published.push(result);
    } catch (error) {
      errors.push({ kpiId: entry.kpiId, error: error.message });
    }
  }
  res.json({ ok: errors.length === 0, published, errors });
});

router.post("/kpi-values/copy-previous", async (req, res) => {
  try {
    // Marked as draft explicitly — never silently republished as live data.
    const draft = await copyPreviousPeriodAsDraft(req.body, actorOf(req));
    if (!draft) return fail(res, 404, "Keine veröffentlichte Vorperiode gefunden");
    res.json({ ok: true, value: draft });
  } catch (error) {
    console.error("OPS KPI COPY PREVIOUS ERROR:", error);
    fail(res, 500, error.message);
  }
});

router.get("/kpi-values/history", async (req, res) => {
  const { kpiId, periodType, start, end } = req.query || {};
  if (!kpiId || !periodType || !start || !end) return fail(res, 400, "kpiId, periodType, start, end sind erforderlich");
  try {
    const rows = await getKpiHistory({ kpiId: Number(kpiId), periodType, start, end });
    res.json({ ok: true, history: rows });
  } catch (error) {
    console.error("OPS KPI HISTORY ERROR:", error);
    fail(res, 500, error.message);
  }
});

router.get("/kpi-values/period", async (req, res) => {
  const { periodType, start, end } = req.query || {};
  if (!periodType || !start || !end) return fail(res, 400, "periodType, start, end sind erforderlich");
  try {
    const values = await listKpiValuesForPeriod({ periodType, start, end });
    res.json({ ok: true, values });
  } catch (error) {
    console.error("OPS KPI PERIOD LIST ERROR:", error);
    fail(res, 500, error.message);
  }
});

router.delete("/kpi-values/:id", async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return fail(res, 400, "Ungültige ID");
  try {
    const result = await deleteKpiValue(id, actorOf(req));
    if (!result) return fail(res, 404, "Wert nicht gefunden");
    res.json({ ok: true, deletedId: id, mode: result.mode });
  } catch (error) {
    console.error("OPS KPI VALUE DELETE ERROR:", error);
    fail(res, 500, error.message);
  }
});

/* ================================================ */
/* ESCALATION LEVELS                                  */
/* ================================================ */

router.get("/escalation-levels", async (_req, res) => {
  try {
    const { rows } = await db.query(`SELECT id, key, label, sort_order AS "sortOrder", active FROM ops_escalation_levels ORDER BY sort_order ASC`);
    res.json({ ok: true, levels: rows });
  } catch (error) {
    fail(res, 500, error.message);
  }
});

router.post("/escalation-levels", async (req, res) => {
  const key = clampText(req.body?.key, 32);
  const label = clampText(req.body?.label, 120);
  if (!key || !label) return fail(res, 400, "key und label sind erforderlich");
  try {
    const { rows } = await db.query(
      `INSERT INTO ops_escalation_levels (key, label, sort_order) VALUES ($1,$2,$3)
       RETURNING id, key, label, sort_order AS "sortOrder", active`,
      [key, label, Number(req.body?.sortOrder) || 0]
    );
    res.json({ ok: true, level: rows[0] });
  } catch (error) {
    fail(res, error.code === "23505" ? 409 : 500, error.code === "23505" ? "Level-Key existiert bereits" : error.message);
  }
});

/* ================================================ */
/* ESCALATIONS                                        */
/* ================================================ */

function mapEscalation(row) {
  return {
    id: row.id,
    title: row.title,
    problemDescription: row.problemDescription,
    supportNeeded: row.supportNeeded,
    category: row.category,
    priority: row.priority,
    levelId: row.levelId,
    responsibleUserId: row.responsibleUserId,
    status: row.status,
    nextUpdateDue: row.nextUpdateDue,
    targetDate: row.targetDate,
    visibilityExtension: row.visibilityExtension,
    visibilityWeb: row.visibilityWeb,
    visibilityTv: row.visibilityTv,
    createdBy: row.createdBy,
    resolvedAt: row.resolvedAt,
    closedAt: row.closedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    overdue: row.nextUpdateDue ? new Date(row.nextUpdateDue).getTime() < Date.now() && !["resolved", "closed"].includes(row.status) : false,
  };
}

const ESCALATION_SELECT = `
  SELECT id, title, problem_description AS "problemDescription", support_needed AS "supportNeeded", category,
         priority, level_id AS "levelId", responsible_user_id AS "responsibleUserId", status,
         next_update_due AS "nextUpdateDue", target_date AS "targetDate",
         visibility_extension AS "visibilityExtension", visibility_web AS "visibilityWeb", visibility_tv AS "visibilityTv",
         created_by AS "createdBy", resolved_at AS "resolvedAt", closed_at AS "closedAt",
         created_at AS "createdAt", updated_at AS "updatedAt"
    FROM ops_escalations`;

router.get("/escalations", async (req, res) => {
  try {
    const status = req.query?.status;
    const where = status && ESCALATION_STATUSES.includes(status) ? `WHERE status = $1` : "";
    const { rows } = await db.query(`${ESCALATION_SELECT} ${where} ORDER BY priority = 'critical' DESC, created_at DESC`, where ? [status] : []);
    res.json({ ok: true, escalations: rows.map(mapEscalation) });
  } catch (error) {
    console.error("OPS ESCALATIONS LIST ERROR:", error);
    fail(res, 500, error.message);
  }
});

router.post("/escalations", async (req, res) => {
  const b = req.body || {};
  const title = clampText(b.title, CHAR_LIMITS.escalationTitle);
  if (!title || !b.problemDescription) return fail(res, 400, "title und problemDescription sind erforderlich");
  try {
    const { rows } = await db.query(
      `INSERT INTO ops_escalations (title, problem_description, support_needed, category, priority, level_id,
         responsible_user_id, next_update_due, target_date, visibility_extension, visibility_web, visibility_tv, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
      [title, b.problemDescription, b.supportNeeded || "", b.category || null,
        PRIORITIES.includes(b.priority) ? b.priority : "normal", b.levelId || null, b.responsibleUserId || null,
        b.nextUpdateDue || null, b.targetDate || null, b.visibilityExtension ?? true, b.visibilityWeb ?? true,
        b.visibilityTv ?? false, actorOf(req)]
    );
    await logOperationsChange("escalation", rows[0].id, "create", actorOf(req), null, rows[0]);
    res.json({ ok: true, escalation: mapEscalation(camelizeRow(rows[0])) });
  } catch (error) {
    console.error("OPS ESCALATION CREATE ERROR:", error);
    fail(res, 500, error.message);
  }
});

router.put("/escalations/:id", async (req, res) => {
  const id = Number(req.params.id);
  const b = req.body || {};
  if (b.status && !ESCALATION_STATUSES.includes(b.status)) return fail(res, 400, "Ungültiger Status");
  try {
    const beforeRes = await db.query(`${ESCALATION_SELECT} WHERE id = $1`, [id]);
    const before = beforeRes.rows[0];
    if (!before) return fail(res, 404, "Eskalation nicht gefunden");
    const resolvedAt = b.status === "resolved" && before.status !== "resolved" ? new Date() : before.resolvedAt;
    const closedAt = b.status === "closed" && before.status !== "closed" ? new Date() : before.closedAt;
    const { rows } = await db.query(
      `UPDATE ops_escalations SET
         title=$1, problem_description=$2, support_needed=$3, category=$4, priority=$5, level_id=$6,
         responsible_user_id=$7, status=$8, next_update_due=$9, target_date=$10,
         visibility_extension=$11, visibility_web=$12, visibility_tv=$13, resolved_at=$14, closed_at=$15
       WHERE id=$16 RETURNING *`,
      [
        clampText(b.title ?? before.title, CHAR_LIMITS.escalationTitle), b.problemDescription ?? before.problemDescription,
        b.supportNeeded ?? before.supportNeeded, b.category ?? before.category,
        PRIORITIES.includes(b.priority) ? b.priority : before.priority, optional(b.levelId, before.levelId),
        optional(b.responsibleUserId, before.responsibleUserId), b.status ?? before.status,
        optional(b.nextUpdateDue, before.nextUpdateDue), optional(b.targetDate, before.targetDate),
        b.visibilityExtension ?? before.visibilityExtension, b.visibilityWeb ?? before.visibilityWeb,
        b.visibilityTv ?? before.visibilityTv, resolvedAt, closedAt, id,
      ]
    );
    await logOperationsChange("escalation", id, b.status && b.status !== before.status ? "status_change" : "update", actorOf(req), before, rows[0]);
    res.json({ ok: true, escalation: mapEscalation(camelizeRow(rows[0])) });
  } catch (error) {
    console.error("OPS ESCALATION UPDATE ERROR:", error);
    fail(res, 500, error.message);
  }
});

router.delete("/escalations/:id", async (req, res) => {
  const id = Number(req.params.id);
  try {
    const removed = await hardDeleteOperationsRecord("escalation", id, actorOf(req));
    if (!removed) return fail(res, 404, "Eskalation nicht gefunden");
    res.json({ ok: true, deletedId: id });
  } catch (error) {
    console.error("OPS ESCALATION DELETE ERROR:", error);
    fail(res, 500, error.message);
  }
});

/* ================================================ */
/* IDEA CATEGORIES                                    */
/* ================================================ */

router.get("/idea-categories", async (_req, res) => {
  try {
    const { rows } = await db.query(`SELECT id, key, label, sort_order AS "sortOrder", active FROM ops_idea_categories ORDER BY sort_order ASC`);
    res.json({ ok: true, categories: rows });
  } catch (error) {
    fail(res, 500, error.message);
  }
});

router.post("/idea-categories", async (req, res) => {
  const key = clampText(req.body?.key, 32);
  const label = clampText(req.body?.label, 120);
  if (!key || !label) return fail(res, 400, "key und label sind erforderlich");
  try {
    const { rows } = await db.query(
      `INSERT INTO ops_idea_categories (key, label, sort_order) VALUES ($1,$2,$3)
       RETURNING id, key, label, sort_order AS "sortOrder", active`,
      [key, label, Number(req.body?.sortOrder) || 0]
    );
    res.json({ ok: true, category: rows[0] });
  } catch (error) {
    fail(res, error.code === "23505" ? 409 : 500, error.code === "23505" ? "Kategorie-Key existiert bereits" : error.message);
  }
});

/* ================================================ */
/* IMPROVEMENT IDEAS                                  */
/* ================================================ */

const IDEA_SELECT = `
  SELECT i.id, i.title, i.description, i.implementation_suggestion AS "implementationSuggestion",
         i.category_id AS "categoryId", i.status, i.responsible_user_id AS "responsibleUserId",
         i.target_date AS "targetDate", i.comment, i.visibility_extension AS "visibilityExtension",
         i.visibility_web AS "visibilityWeb", i.visibility_tv AS "visibilityTv", i.created_by AS "createdBy",
         i.created_at AS "createdAt", i.updated_at AS "updatedAt",
         COALESCE(array_agg(e.user_id) FILTER (WHERE e.user_id IS NOT NULL), '{}') AS "employeeIds"
    FROM ops_improvement_ideas i
    LEFT JOIN ops_idea_employees e ON e.idea_id = i.id
   GROUP BY i.id`;

router.get("/ideas", async (req, res) => {
  try {
    const status = req.query?.status;
    const where = status && IDEA_STATUSES.includes(status) ? `WHERE i.status = $1` : "";
    const { rows } = await db.query(`${IDEA_SELECT.replace("GROUP BY", `${where}\n   GROUP BY`)} ORDER BY i.created_at DESC`, where ? [status] : []);
    res.json({ ok: true, ideas: rows });
  } catch (error) {
    console.error("OPS IDEAS LIST ERROR:", error);
    fail(res, 500, error.message);
  }
});

router.post("/ideas", async (req, res) => {
  const b = req.body || {};
  const title = clampText(b.title, CHAR_LIMITS.ideaTitle);
  const description = clampText(b.description, CHAR_LIMITS.ideaDescription);
  const implementationSuggestion = clampText(b.implementationSuggestion, CHAR_LIMITS.ideaImplementation);
  const employeeIds = Array.isArray(b.employeeIds) ? [...new Set(b.employeeIds.map(Number))] : [];
  if (!title || !description || !implementationSuggestion || employeeIds.length === 0) {
    return fail(res, 400, "title, description, implementationSuggestion und mindestens ein Mitarbeiter sind erforderlich");
  }
  try {
    const { rows } = await db.query(
      `INSERT INTO ops_improvement_ideas (title, description, implementation_suggestion, category_id, responsible_user_id,
         target_date, comment, visibility_extension, visibility_web, visibility_tv, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
      [title, description, implementationSuggestion, b.categoryId || null, b.responsibleUserId || null,
        b.targetDate || null, b.comment || null, b.visibilityExtension ?? true, b.visibilityWeb ?? true,
        b.visibilityTv ?? true, actorOf(req)]
    );
    const ideaId = rows[0].id;
    for (const userId of employeeIds) {
      await db.query(`INSERT INTO ops_idea_employees (idea_id, user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`, [ideaId, userId]);
    }
    await logOperationsChange("idea", ideaId, "create", actorOf(req), null, { title, employeeIds });
    const { rows: fullRows } = await db.query(`${IDEA_SELECT.replace("GROUP BY", "WHERE i.id = $1\n   GROUP BY")}`, [ideaId]);
    res.json({ ok: true, idea: fullRows[0] });
  } catch (error) {
    console.error("OPS IDEA CREATE ERROR:", error);
    fail(res, 500, error.message);
  }
});

router.put("/ideas/:id", async (req, res) => {
  const id = Number(req.params.id);
  const b = req.body || {};
  if (b.status && !IDEA_STATUSES.includes(b.status)) return fail(res, 400, "Ungültiger Status");
  try {
    const { rows: beforeRows } = await db.query(`${IDEA_SELECT.replace("GROUP BY", "WHERE i.id = $1\n   GROUP BY")}`, [id]);
    const before = beforeRows[0];
    if (!before) return fail(res, 404, "Idee nicht gefunden");
    await db.query(
      `UPDATE ops_improvement_ideas SET
         title=$1, description=$2, implementation_suggestion=$3, category_id=$4, status=$5,
         responsible_user_id=$6, target_date=$7, comment=$8,
         visibility_extension=$9, visibility_web=$10, visibility_tv=$11
       WHERE id=$12`,
      [
        clampText(b.title ?? before.title, CHAR_LIMITS.ideaTitle), clampText(b.description ?? before.description, CHAR_LIMITS.ideaDescription),
        clampText(b.implementationSuggestion ?? before.implementationSuggestion, CHAR_LIMITS.ideaImplementation),
        optional(b.categoryId, before.categoryId), b.status ?? before.status, optional(b.responsibleUserId, before.responsibleUserId),
        optional(b.targetDate, before.targetDate), optional(b.comment, before.comment), b.visibilityExtension ?? before.visibilityExtension,
        b.visibilityWeb ?? before.visibilityWeb, b.visibilityTv ?? before.visibilityTv, id,
      ]
    );
    if (Array.isArray(b.employeeIds)) {
      await db.query(`DELETE FROM ops_idea_employees WHERE idea_id = $1`, [id]);
      for (const userId of [...new Set(b.employeeIds.map(Number))]) {
        await db.query(`INSERT INTO ops_idea_employees (idea_id, user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`, [id, userId]);
      }
    }
    await logOperationsChange("idea", id, b.status && b.status !== before.status ? "status_change" : "update", actorOf(req), before, b);
    const { rows: afterRows } = await db.query(`${IDEA_SELECT.replace("GROUP BY", "WHERE i.id = $1\n   GROUP BY")}`, [id]);
    res.json({ ok: true, idea: afterRows[0] });
  } catch (error) {
    console.error("OPS IDEA UPDATE ERROR:", error);
    fail(res, 500, error.message);
  }
});

router.delete("/ideas/:id", async (req, res) => {
  const id = Number(req.params.id);
  try {
    const removed = await hardDeleteOperationsRecord("idea", id, actorOf(req));
    if (!removed) return fail(res, 404, "Idee nicht gefunden");
    res.json({ ok: true, deletedId: id });
  } catch (error) {
    console.error("OPS IDEA DELETE ERROR:", error);
    fail(res, 500, error.message);
  }
});

/* ================================================ */
/* SHIFT HANDOVER (structured)                        */
/* ================================================ */

const HANDOVER_SELECT = `
  SELECT id, title, description, next_action AS "nextAction", source_shift AS "sourceShift",
         target_shift AS "targetShift", category, priority, responsible_user_id AS "responsibleUserId",
         status, valid_until AS "validUntil", keep_visible_until_resolved AS "keepVisibleUntilResolved",
         visibility_extension AS "visibilityExtension", visibility_web AS "visibilityWeb", visibility_tv AS "visibilityTv",
         created_by AS "createdBy", resolved_at AS "resolvedAt", created_at AS "createdAt", updated_at AS "updatedAt"
    FROM ops_shift_handovers`;

router.get("/handovers", async (req, res) => {
  try {
    const status = req.query?.status;
    const where = status && HANDOVER_STATUSES.includes(status) ? `WHERE status = $1` : "";
    const { rows } = await db.query(`${HANDOVER_SELECT} ${where} ORDER BY priority = 'critical' DESC, created_at DESC`, where ? [status] : []);
    res.json({ ok: true, handovers: rows });
  } catch (error) {
    console.error("OPS HANDOVERS LIST ERROR:", error);
    fail(res, 500, error.message);
  }
});

router.post("/handovers", async (req, res) => {
  const b = req.body || {};
  const title = clampText(b.title, CHAR_LIMITS.handoverTitle);
  const description = clampText(b.description, CHAR_LIMITS.handoverDescription);
  const nextAction = clampText(b.nextAction, CHAR_LIMITS.handoverNextAction);
  if (!title || !description || !nextAction || !HANDOVER_CATEGORIES.includes(b.category)) {
    return fail(res, 400, "title, description, nextAction und eine gültige category sind erforderlich");
  }
  try {
    const { rows } = await db.query(
      `INSERT INTO ops_shift_handovers (title, description, next_action, source_shift, target_shift, category,
         priority, responsible_user_id, valid_until, keep_visible_until_resolved,
         visibility_extension, visibility_web, visibility_tv, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING id`,
      [title, description, nextAction, b.sourceShift || null, b.targetShift || "all", b.category,
        PRIORITIES.includes(b.priority) ? b.priority : "normal", b.responsibleUserId || null,
        b.validUntil || null, b.keepVisibleUntilResolved ?? (b.priority === "critical"),
        b.visibilityExtension ?? true, b.visibilityWeb ?? true, b.visibilityTv ?? true, actorOf(req)]
    );
    await logOperationsChange("handover", rows[0].id, "create", actorOf(req), null, { title, category: b.category });
    const { rows: full } = await db.query(`${HANDOVER_SELECT} WHERE id = $1`, [rows[0].id]);
    res.json({ ok: true, handover: full[0] });
  } catch (error) {
    console.error("OPS HANDOVER CREATE ERROR:", error);
    fail(res, 500, error.message);
  }
});

router.put("/handovers/:id", async (req, res) => {
  const id = Number(req.params.id);
  const b = req.body || {};
  if (b.status && !HANDOVER_STATUSES.includes(b.status)) return fail(res, 400, "Ungültiger Status");
  try {
    const { rows: beforeRows } = await db.query(`${HANDOVER_SELECT} WHERE id = $1`, [id]);
    const before = beforeRows[0];
    if (!before) return fail(res, 404, "Handover nicht gefunden");
    const resolvedAt = b.status === "resolved" && before.status !== "resolved" ? new Date() : before.resolvedAt;
    await db.query(
      `UPDATE ops_shift_handovers SET
         title=$1, description=$2, next_action=$3, source_shift=$4, target_shift=$5, category=$6, priority=$7,
         responsible_user_id=$8, status=$9, valid_until=$10, keep_visible_until_resolved=$11,
         visibility_extension=$12, visibility_web=$13, visibility_tv=$14, resolved_at=$15
       WHERE id=$16`,
      [
        clampText(b.title ?? before.title, CHAR_LIMITS.handoverTitle), clampText(b.description ?? before.description, CHAR_LIMITS.handoverDescription),
        clampText(b.nextAction ?? before.nextAction, CHAR_LIMITS.handoverNextAction), b.sourceShift ?? before.sourceShift,
        b.targetShift ?? before.targetShift, b.category ?? before.category, PRIORITIES.includes(b.priority) ? b.priority : before.priority,
        optional(b.responsibleUserId, before.responsibleUserId), b.status ?? before.status, optional(b.validUntil, before.validUntil),
        b.keepVisibleUntilResolved ?? before.keepVisibleUntilResolved, b.visibilityExtension ?? before.visibilityExtension,
        b.visibilityWeb ?? before.visibilityWeb, b.visibilityTv ?? before.visibilityTv, resolvedAt, id,
      ]
    );
    await logOperationsChange("handover", id, b.status && b.status !== before.status ? "status_change" : "update", actorOf(req), before, b);
    const { rows: afterRows } = await db.query(`${HANDOVER_SELECT} WHERE id = $1`, [id]);
    res.json({ ok: true, handover: afterRows[0] });
  } catch (error) {
    console.error("OPS HANDOVER UPDATE ERROR:", error);
    fail(res, 500, error.message);
  }
});

router.delete("/handovers/:id", async (req, res) => {
  const id = Number(req.params.id);
  try {
    const removed = await hardDeleteOperationsRecord("handover", id, actorOf(req));
    if (!removed) return fail(res, 404, "Übergabe nicht gefunden");
    res.json({ ok: true, deletedId: id });
  } catch (error) {
    console.error("OPS HANDOVER DELETE ERROR:", error);
    fail(res, 500, error.message);
  }
});

/* ================================================ */
/* WEEKLY ACTIONS                                     */
/* ================================================ */

const WEEKLY_ACTION_SELECT = `
  SELECT a.id, a.title, a.description, a.expected_result AS "expectedResult", a.due_date AS "dueDate",
         a.reporting_period AS "reportingPeriod", a.priority, a.status, a.completed_at AS "completedAt",
         a.completion_comment AS "completionComment", a.visibility_extension AS "visibilityExtension",
         a.visibility_web AS "visibilityWeb", a.visibility_tv AS "visibilityTv", a.created_by AS "createdBy",
         a.created_at AS "createdAt", a.updated_at AS "updatedAt",
         COALESCE(array_agg(e.user_id) FILTER (WHERE e.user_id IS NOT NULL), '{}') AS "employeeIds"
    FROM ops_weekly_actions a
    LEFT JOIN ops_weekly_action_employees e ON e.action_id = a.id
   GROUP BY a.id`;

function withOverdue(row) {
  return { ...row, overdue: isActionOverdue(row) };
}

router.get("/weekly-actions", async (req, res) => {
  try {
    const status = req.query?.status;
    const where = status && WEEKLY_ACTION_STATUSES.includes(status) ? `WHERE a.status = $1` : "";
    const { rows } = await db.query(`${WEEKLY_ACTION_SELECT.replace("GROUP BY", `${where}\n   GROUP BY`)} ORDER BY a.due_date ASC`, where ? [status] : []);
    res.json({ ok: true, actions: rows.map(withOverdue) });
  } catch (error) {
    console.error("OPS WEEKLY ACTIONS LIST ERROR:", error);
    fail(res, 500, error.message);
  }
});

router.post("/weekly-actions", async (req, res) => {
  const b = req.body || {};
  const employeeIds = Array.isArray(b.employeeIds) ? [...new Set(b.employeeIds.map(Number))] : [];
  if (!b.title || !b.dueDate || employeeIds.length === 0) return fail(res, 400, "title, dueDate und mindestens ein Mitarbeiter sind erforderlich");
  try {
    const { rows } = await db.query(
      `INSERT INTO ops_weekly_actions (title, description, expected_result, due_date, reporting_period, priority,
         visibility_extension, visibility_web, visibility_tv, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
      [clampText(b.title, 120), b.description || "", b.expectedResult || "", b.dueDate, b.reportingPeriod || null,
        PRIORITIES.includes(b.priority) ? b.priority : "normal", b.visibilityExtension ?? true, b.visibilityWeb ?? true,
        b.visibilityTv ?? true, actorOf(req)]
    );
    const actionId = rows[0].id;
    for (const userId of employeeIds) {
      await db.query(`INSERT INTO ops_weekly_action_employees (action_id, user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`, [actionId, userId]);
    }
    await logOperationsChange("weekly_action", actionId, "create", actorOf(req), null, { title: b.title, employeeIds });
    const { rows: full } = await db.query(`${WEEKLY_ACTION_SELECT.replace("GROUP BY", "WHERE a.id = $1\n   GROUP BY")}`, [actionId]);
    res.json({ ok: true, action: withOverdue(full[0]) });
  } catch (error) {
    console.error("OPS WEEKLY ACTION CREATE ERROR:", error);
    fail(res, 500, error.message);
  }
});

router.put("/weekly-actions/:id", async (req, res) => {
  const id = Number(req.params.id);
  const b = req.body || {};
  if (b.status && !WEEKLY_ACTION_STATUSES.includes(b.status)) return fail(res, 400, "Ungültiger Status");
  try {
    const { rows: beforeRows } = await db.query(`${WEEKLY_ACTION_SELECT.replace("GROUP BY", "WHERE a.id = $1\n   GROUP BY")}`, [id]);
    const before = beforeRows[0];
    if (!before) return fail(res, 404, "Weekly Action nicht gefunden");
    const completedAt = b.status === "completed" && before.status !== "completed" ? new Date() : before.completedAt;
    await db.query(
      `UPDATE ops_weekly_actions SET
         title=$1, description=$2, expected_result=$3, due_date=$4, reporting_period=$5, priority=$6, status=$7,
         completed_at=$8, completion_comment=$9, visibility_extension=$10, visibility_web=$11, visibility_tv=$12
       WHERE id=$13`,
      [
        clampText(b.title ?? before.title, 120), b.description ?? before.description, b.expectedResult ?? before.expectedResult,
        b.dueDate ?? before.dueDate, b.reportingPeriod ?? before.reportingPeriod, PRIORITIES.includes(b.priority) ? b.priority : before.priority,
        b.status ?? before.status, completedAt, b.completionComment ?? before.completionComment,
        b.visibilityExtension ?? before.visibilityExtension, b.visibilityWeb ?? before.visibilityWeb, b.visibilityTv ?? before.visibilityTv, id,
      ]
    );
    if (Array.isArray(b.employeeIds)) {
      await db.query(`DELETE FROM ops_weekly_action_employees WHERE action_id = $1`, [id]);
      for (const userId of [...new Set(b.employeeIds.map(Number))]) {
        await db.query(`INSERT INTO ops_weekly_action_employees (action_id, user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`, [id, userId]);
      }
    }
    await logOperationsChange("weekly_action", id, b.status && b.status !== before.status ? "status_change" : "update", actorOf(req), before, b);
    const { rows: afterRows } = await db.query(`${WEEKLY_ACTION_SELECT.replace("GROUP BY", "WHERE a.id = $1\n   GROUP BY")}`, [id]);
    res.json({ ok: true, action: withOverdue(afterRows[0]) });
  } catch (error) {
    console.error("OPS WEEKLY ACTION UPDATE ERROR:", error);
    fail(res, 500, error.message);
  }
});

router.delete("/weekly-actions/:id", async (req, res) => {
  const id = Number(req.params.id);
  try {
    const removed = await hardDeleteOperationsRecord("weekly_action", id, actorOf(req));
    if (!removed) return fail(res, 404, "Weekly Action nicht gefunden");
    res.json({ ok: true, deletedId: id });
  } catch (error) {
    console.error("OPS WEEKLY ACTION DELETE ERROR:", error);
    fail(res, 500, error.message);
  }
});

/* ================================================ */
/* TV DISPLAY CONFIGURATION + ACCESS                  */
/* ================================================ */

router.get("/display-profiles", async (_req, res) => {
  try {
    const { rows } = await db.query(`SELECT * FROM ops_display_profiles ORDER BY name ASC`);
    res.json({ ok: true, profiles: rows.map(camelizeRow) });
  } catch (error) {
    fail(res, 500, error.message);
  }
});

router.post("/display-profiles", async (req, res) => {
  const b = req.body || {};
  if (!b.name) return fail(res, 400, "name ist erforderlich");
  if (b.nameDisplayMode && !DISPLAY_NAME_MODES.includes(b.nameDisplayMode)) return fail(res, 400, "Ungültiger nameDisplayMode");
  if (b.screensaverMode !== undefined && !SCREENSAVER_MODES.includes(b.screensaverMode)) return fail(res, 400, "Ungültiger screensaverMode");
  const layoutValue = validateTvLayout(b.layoutConfig ?? null);
  if (!layoutValue.ok) return fail(res, 400, layoutValue.error);
  try {
    const { rows } = await db.query(
      `INSERT INTO ops_display_profiles (name, slide_config, refresh_interval_seconds, max_entries_per_slide,
         max_kpis_per_slide, max_names_per_slide, name_display_mode, show_clock, show_last_updated,
         show_completed_entries, show_historical_info, empty_slide_behavior, night_mode_config, status_bar_config, created_by,
         screensaver_mode, layout_config)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17) RETURNING *`,
      [
        clampText(b.name, 120), JSON.stringify(b.slideConfig || []), b.refreshIntervalSeconds || 60,
        b.maxEntriesPerSlide || 4, b.maxKpisPerSlide || 6, b.maxNamesPerSlide || 8,
        b.nameDisplayMode || "first_last_initial", b.showClock ?? true, b.showLastUpdated ?? true,
        b.showCompletedEntries ?? false, b.showHistoricalInfo ?? false, b.emptySlideBehavior || "skip",
        b.nightModeConfig ? JSON.stringify(b.nightModeConfig) : null, JSON.stringify(b.statusBarConfig || {}), actorOf(req),
        b.screensaverMode || "off",
        layoutValue.value ? JSON.stringify(layoutValue.value) : null,
      ]
    );
    await logOperationsChange("display_profile", rows[0].id, "create", actorOf(req), null, { name: b.name });
    res.json({ ok: true, profile: camelizeRow(rows[0]) });
  } catch (error) {
    console.error("OPS DISPLAY PROFILE CREATE ERROR:", error);
    fail(res, 500, error.message);
  }
});

router.put("/display-profiles/:id", async (req, res) => {
  const id = Number(req.params.id);
  const b = req.body || {};
  if (b.screensaverMode !== undefined && !SCREENSAVER_MODES.includes(b.screensaverMode)) return fail(res, 400, "Ungültiger screensaverMode");
  const layoutValue = validateTvLayout(b.layoutConfig);
  if (!layoutValue.ok) return fail(res, 400, layoutValue.error);
  try {
    const { rows: beforeRows } = await db.query(`SELECT * FROM ops_display_profiles WHERE id = $1`, [id]);
    const before = beforeRows[0];
    if (!before) return fail(res, 404, "Display-Profil nicht gefunden");
    const { rows } = await db.query(
      `UPDATE ops_display_profiles SET
         name=$1, slide_config=$2, refresh_interval_seconds=$3, max_entries_per_slide=$4, max_kpis_per_slide=$5,
         max_names_per_slide=$6, name_display_mode=$7, show_clock=$8, show_last_updated=$9, show_completed_entries=$10,
         show_historical_info=$11, empty_slide_behavior=$12, night_mode_config=$13, status_bar_config=$14,
         screensaver_mode=$16, layout_config=$17
       WHERE id=$15 RETURNING *`,
      [
        clampText(b.name ?? before.name, 120), JSON.stringify(b.slideConfig ?? before.slide_config),
        b.refreshIntervalSeconds ?? before.refresh_interval_seconds, b.maxEntriesPerSlide ?? before.max_entries_per_slide,
        b.maxKpisPerSlide ?? before.max_kpis_per_slide, b.maxNamesPerSlide ?? before.max_names_per_slide,
        b.nameDisplayMode ?? before.name_display_mode, b.showClock ?? before.show_clock, b.showLastUpdated ?? before.show_last_updated,
        b.showCompletedEntries ?? before.show_completed_entries, b.showHistoricalInfo ?? before.show_historical_info,
        b.emptySlideBehavior ?? before.empty_slide_behavior,
        b.nightModeConfig !== undefined ? JSON.stringify(b.nightModeConfig) : before.night_mode_config,
        JSON.stringify(b.statusBarConfig ?? before.status_bar_config), id,
        b.screensaverMode ?? before.screensaver_mode,
        b.layoutConfig !== undefined
          ? (layoutValue.value ? JSON.stringify(layoutValue.value) : null)
          : (before.layout_config ? JSON.stringify(before.layout_config) : null),
      ]
    );
    await logOperationsChange("display_profile", id, "update", actorOf(req), before, rows[0]);
    res.json({ ok: true, profile: camelizeRow(rows[0]) });
  } catch (error) {
    console.error("OPS DISPLAY PROFILE UPDATE ERROR:", error);
    fail(res, 500, error.message);
  }
});

/* ================================================ */
/* TV-ZUGANG (zentrales TV-Passwort)                  */
/* ================================================ */

router.get("/tv-access", async (_req, res) => {
  try {
    const settings = await getTvSettings();
    res.json({
      ok: true,
      tv: {
        enabled: settings.enabled,
        refreshIntervalSeconds: settings.refreshIntervalSeconds,
        profileId: settings.profileId,
        isDefaultPassword: settings.isDefaultPassword,
        passwordChangedAt: settings.passwordChangedAt,
        activeSessions: await countActiveTvSessions(),
      },
    });
  } catch (error) {
    fail(res, 500, error.message);
  }
});

router.put("/tv-access", async (req, res) => {
  const b = req.body || {};
  if (b.enabled !== undefined && typeof b.enabled !== "boolean") return fail(res, 400, "enabled muss true/false sein");
  let refreshIntervalSeconds;
  if (b.refreshIntervalSeconds !== undefined) {
    if (b.refreshIntervalSeconds === null || b.refreshIntervalSeconds === "") {
      refreshIntervalSeconds = null;
    } else {
      const n = Number(b.refreshIntervalSeconds);
      if (!Number.isInteger(n) || n < 10 || n > 3600) return fail(res, 400, "Aktualisierungsintervall muss zwischen 10 und 3600 Sekunden liegen");
      refreshIntervalSeconds = n;
    }
  }
  let profileId;
  if (b.profileId !== undefined) {
    if (b.profileId === null || b.profileId === "") {
      profileId = null;
    } else {
      const n = Number(b.profileId);
      if (!Number.isInteger(n) || n <= 0) return fail(res, 400, "Ungültiges Profil");
      const { rows } = await db.query(`SELECT id FROM ops_display_profiles WHERE id = $1`, [n]);
      if (!rows[0]) return fail(res, 404, "Profil nicht gefunden");
      profileId = n;
    }
  }
  try {
    const settings = await updateTvSettings({ enabled: b.enabled, refreshIntervalSeconds, profileId }, actorOf(req));
    await logOperationsChange("tv_access", null, "update", actorOf(req), null, { enabled: settings.enabled, refreshIntervalSeconds: settings.refreshIntervalSeconds, profileId: settings.profileId });
    res.json({ ok: true, tv: { enabled: settings.enabled, refreshIntervalSeconds: settings.refreshIntervalSeconds, profileId: settings.profileId } });
  } catch (error) {
    console.error("OPS TV ACCESS UPDATE ERROR:", error);
    fail(res, 500, error.message);
  }
});

router.post("/tv-access/password", async (req, res) => {
  const b = req.body || {};
  if (b.newPassword !== b.confirmPassword) return fail(res, 400, "Die Passwörter stimmen nicht überein");
  try {
    const revoked = await setTvPassword(b.newPassword, actorOf(req));
    await logOperationsChange("tv_access", null, "update", actorOf(req), null, { passwordChanged: true, sessionsRevoked: revoked });
    res.json({ ok: true, sessionsRevoked: revoked });
  } catch (error) {
    if (error instanceof TvAccessError) return fail(res, error.status, error.code);
    console.error("OPS TV PASSWORD ERROR:", error);
    fail(res, 500, error.message);
  }
});

router.post("/tv-access/revoke-sessions", async (req, res) => {
  try {
    const revoked = await revokeAllTvSessions();
    await logOperationsChange("tv_access", null, "update", actorOf(req), null, { sessionsRevoked: revoked });
    res.json({ ok: true, sessionsRevoked: revoked });
  } catch (error) {
    fail(res, 500, error.message);
  }
});

/* ================================================ */
/* AUDIT LOG                                          */
/* ================================================ */

router.get("/audit-log", async (req, res) => {
  try {
    if (!hasValidPeriod(req.query)) return fail(res, 400, INVALID_PERIOD.message);
    const rows = await queryOperationsAuditLog(req.query || {});
    res.json({ ok: true, entries: rows });
  } catch (error) {
    fail(res, 500, error.message);
  }
});

function camelizeRow(row) {
  const out = {};
  for (const [key, value] of Object.entries(row)) {
    out[key.replace(/_([a-z])/g, (_, c) => c.toUpperCase())] = value;
  }
  return out;
}

export default router;
