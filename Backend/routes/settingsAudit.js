/* ------------------------------------------------ */
/* SETTINGS AUDIT ROUTES                            */
/* /api/admin/settings-audit                        */
/* ------------------------------------------------ */

import express from "express";
import { requireAuth } from "../middleware/authMiddleware.js";
import { requirePageAccess } from "../middleware/requirePageAccess.js";
import { hasValidPeriod, INVALID_PERIOD } from "../lib/logQuery.js";
import { queryAuditLog } from "../services/settingsAudit.js";

const router = express.Router();

/** Reading needs the settings right or the separate right for the log ("protokoll"). */
export function requireLogAccess(req, res, next) {
  const mayReadLog = ["view", "write"].includes(String(req.user?.accessPolicy?.protokoll || "").trim().toLowerCase());
  return requirePageAccess(mayReadLog ? "protokoll" : "admin_settings", "view")(req, res, next);
}

/* GET /api/admin/settings-audit */
router.get("/", requireAuth, requireLogAccess, async (req, res) => {
  try {
    if (!hasValidPeriod(req.query)) return res.status(400).json(INVALID_PERIOD);
    const { domain, key, changed_by, start, end, limit = 100, offset = 0 } = req.query;
    const rows = await queryAuditLog({
      domain,
      key,
      changedBy: changed_by,
      start,
      end,
      limit,
      offset,
    });
    res.json(rows);
  } catch (err) {
    console.error("GET /admin/settings-audit error", err);
    res.status(500).json({ error: "Failed to fetch audit log" });
  }
});

export default router;
