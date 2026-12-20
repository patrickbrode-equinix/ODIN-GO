/* ———————————————————————————————— */
/* RBAC – TV ACCESS                                  */
/* Eine TV-Sitzung ist ausschließlich lesend und      */
/* niemals eine ODIN-Benutzer- oder Admin-Sitzung.    */
/* Display-Tokens werden nicht mehr akzeptiert.       */
/* ———————————————————————————————— */

import { verifyTvSession } from "../services/operationsTvAccess.js";
import { parseCookies, TV_SESSION_COOKIE } from "../lib/tvSessionCookie.js";

export async function requireTvSession(req, res, next) {
  try {
    const raw = parseCookies(req.headers.cookie)[TV_SESSION_COOKIE];
    if (!raw || !(await verifyTvSession(raw))) {
      return res.status(401).json({ ok: false, error: "TV_LOGIN_REQUIRED" });
    }
    req.tvSessionToken = raw;
    next();
  } catch (err) {
    console.error("TV SESSION CHECK ERROR:", err);
    res.status(500).json({ ok: false, error: "TV_AUTH_CHECK_FAILED" });
  }
}
