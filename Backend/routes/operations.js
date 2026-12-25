/* ------------------------------------------------ */
/* ODIN OPERATIONS – EMPLOYEE READ API                */
/* /api/operations/*                                 */
/* Read-only for the Extension and Web dashboards.    */
/* No edit rights in v1 (per spec) — everything here  */
/* is a GET.                                          */
/* ------------------------------------------------ */

import express from "express";
import db from "../db.js";
import { requireAuth } from "../middleware/authMiddleware.js";
import { requirePageAccess } from "../middleware/requirePageAccess.js";
import { isActionOverdue } from "../lib/operationsOverdue.js";
import { listOpenShiftBookEntries } from "../services/shiftBook.js";
import { getKpiOverview, getKpiHistory } from "../services/operationsKpi.js";
import { getShiftOverview } from "../services/operationsShiftOverview.js";
import { getKpiComparisonReport } from "../services/operationsKpiComparison.js";

const router = express.Router();
router.use(requireAuth);
router.use(requirePageAccess("operations", "view"));

function surfaceOf(req) {
  const surface = String(req.query?.surface || "web").toLowerCase();
  return surface === "extension" ? "extension" : "web";
}

router.get("/kpis", async (req, res) => {
  try {
    const overview = await getKpiOverview({ surface: surfaceOf(req), category: req.query?.category || null });
    res.json({ ok: true, kpis: overview });
  } catch (error) {
    console.error("OPS KPI OVERVIEW ERROR:", error);
    res.status(500).json({ ok: false, error: error.message });
  }
});

/* KPI-Vergleiche (Jahr/Quartal gegen Jahr/Quartal), nur lesend */
router.get("/kpi-comparisons/report", async (req, res) => {
  try {
    const comparisons = await getKpiComparisonReport({ surface: surfaceOf(req) });
    res.json({ ok: true, comparisons });
  } catch (error) {
    console.error("OPS KPI COMPARISON REPORT ERROR:", error);
    res.status(500).json({ ok: false, error: error.message });
  }
});

router.get("/kpis/:id/history", async (req, res) => {
  const { periodType, start, end } = req.query || {};
  if (!periodType || !start || !end) return res.status(400).json({ ok: false, error: "periodType, start, end sind erforderlich" });
  try {
    const rows = await getKpiHistory({ kpiId: Number(req.params.id), periodType, start, end });
    res.json({ ok: true, history: rows });
  } catch (error) {
    res.status(500).json({ ok: false, error: error.message });
  }
});

// Sourced from the REAL ODIN-GO shift data (shifts, shift_definitions, weekplan_roles) —
// no manual/duplicate shift system here. Every entry is labelled "Scheduled" since
// attendance is not cross-referenced; absence/sickness reasons are never queried or returned.
router.get("/shift-overview", async (_req, res) => {
  try {
    const overview = await getShiftOverview();
    res.json({ ok: true, overview });
  } catch (error) {
    console.error("OPS SHIFT OVERVIEW ERROR:", error);
    res.status(500).json({ ok: false, error: error.message });
  }
});

router.get("/handovers", async (req, res) => {
  const surface = surfaceOf(req);
  const visibilityColumn = surface === "extension" ? "visibility_extension" : "visibility_web";
  try {
    // Open/in-progress items are always shown; resolved ones remain visible
    // historically; critical items with keep_visible_until_resolved never
    // drop off just because valid_until passed.
    const { rows } = await db.query(
      `SELECT id, title, description, next_action AS "nextAction", source_shift AS "sourceShift",
              target_shift AS "targetShift", category, priority, responsible_user_id AS "responsibleUserId",
              status, valid_until AS "validUntil", keep_visible_until_resolved AS "keepVisibleUntilResolved",
              resolved_at AS "resolvedAt", created_at AS "createdAt"
         FROM ops_shift_handovers
        WHERE ${visibilityColumn} = TRUE
          AND (
                status IN ('open','in_progress')
             OR status = 'resolved'
             OR (status = 'archived' AND resolved_at > NOW() - INTERVAL '30 days')
          )
        ORDER BY priority = 'critical' DESC, created_at DESC
        LIMIT 200`
    );
    res.json({ ok: true, handovers: rows });
  } catch (error) {
    console.error("OPS HANDOVERS READ ERROR:", error);
    res.status(500).json({ ok: false, error: error.message });
  }
});

/* Open entries of the shift book (page "Übergabe"), so the overview shows what the teams really hand over. */
router.get("/shift-book", async (_req, res) => {
  try {
    res.json({ ok: true, entries: await listOpenShiftBookEntries() });
  } catch (error) {
    console.error("OPS SHIFT BOOK READ ERROR:", error);
    res.status(500).json({ ok: false, error: error.message });
  }
});

router.get("/escalations", async (req, res) => {
  const surface = surfaceOf(req);
  const visibilityColumn = surface === "extension" ? "visibility_extension" : "visibility_web";
  try {
    const { rows } = await db.query(
      `SELECT id, title, problem_description AS "problemDescription", support_needed AS "supportNeeded", category,
              priority, level_id AS "levelId", responsible_user_id AS "responsibleUserId", status,
              next_update_due AS "nextUpdateDue", target_date AS "targetDate", created_at AS "createdAt"
         FROM ops_escalations
        WHERE ${visibilityColumn} = TRUE
        ORDER BY priority = 'critical' DESC, status != 'closed' DESC, created_at DESC
        LIMIT 200`
    );
    res.json({ ok: true, escalations: rows });
  } catch (error) {
    console.error("OPS ESCALATIONS READ ERROR:", error);
    res.status(500).json({ ok: false, error: error.message });
  }
});

router.get("/ideas", async (req, res) => {
  const surface = surfaceOf(req);
  const visibilityColumn = surface === "extension" ? "visibility_extension" : "visibility_web";
  try {
    const { rows } = await db.query(
      `SELECT i.id, i.title, i.description, i.implementation_suggestion AS "implementationSuggestion",
              i.category_id AS "categoryId", i.status, i.created_at AS "createdAt",
              COALESCE(array_agg(e.user_id) FILTER (WHERE e.user_id IS NOT NULL), '{}') AS "employeeIds"
         FROM ops_improvement_ideas i
         LEFT JOIN ops_idea_employees e ON e.idea_id = i.id
        WHERE i.${visibilityColumn} = TRUE
        GROUP BY i.id
        ORDER BY i.created_at DESC
        LIMIT 200`
    );
    res.json({ ok: true, ideas: rows });
  } catch (error) {
    console.error("OPS IDEAS READ ERROR:", error);
    res.status(500).json({ ok: false, error: error.message });
  }
});

router.get("/weekly-actions", async (req, res) => {
  const surface = surfaceOf(req);
  const visibilityColumn = surface === "extension" ? "visibility_extension" : "visibility_web";
  try {
    const { rows } = await db.query(
      `SELECT a.id, a.title, a.description, a.expected_result AS "expectedResult", a.due_date AS "dueDate",
              a.priority, a.status, a.completed_at AS "completedAt",
              COALESCE(array_agg(e.user_id) FILTER (WHERE e.user_id IS NOT NULL), '{}') AS "employeeIds"
         FROM ops_weekly_actions a
         LEFT JOIN ops_weekly_action_employees e ON e.action_id = a.id
        WHERE a.${visibilityColumn} = TRUE
        GROUP BY a.id
        ORDER BY a.due_date ASC
        LIMIT 200`
    );
    const withOverdue = rows.map((row) => ({
      ...row,
      overdue: isActionOverdue(row),
    }));
    res.json({ ok: true, actions: withOverdue });
  } catch (error) {
    console.error("OPS WEEKLY ACTIONS READ ERROR:", error);
    res.status(500).json({ ok: false, error: error.message });
  }
});

export default router;
