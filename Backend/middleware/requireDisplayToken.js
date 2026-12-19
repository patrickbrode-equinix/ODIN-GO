/* ———————————————————————————————— */
/* RBAC – TV DISPLAY ACCESS                          */
/* Separate from requireAuth/requirePageAccess on     */
/* purpose: a TV is never an admin or employee        */
/* session, only a revocable per-display token.        */
/* ———————————————————————————————— */

import { verifyDisplayToken } from "../services/operationsDisplayAuth.js";

export async function requireDisplayToken(req, res, next) {
  try {
    const token = String(req.headers["x-odin-display-token"] || req.query?.token || "");
    if (!token) {
      return res.status(401).json({ ok: false, error: "DISPLAY_TOKEN_REQUIRED" });
    }
    const display = await verifyDisplayToken(token);
    if (!display) {
      return res.status(401).json({ ok: false, error: "DISPLAY_TOKEN_INVALID_OR_REVOKED" });
    }
    req.display = display;
    next();
  } catch (err) {
    console.error("OPS DISPLAY AUTH ERROR:", err);
    res.status(500).json({ ok: false, error: "DISPLAY_AUTH_CHECK_FAILED" });
  }
}
