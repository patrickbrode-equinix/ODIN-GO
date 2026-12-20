/* ------------------------------------------------ */
/* TV SESSION COOKIE                                 */
/* HttpOnly + Secure + SameSite=Strict, nur für den  */
/* TV-API-Pfad gültig. Kein Token in URL/LocalStorage.*/
/* ------------------------------------------------ */

import { TV_SESSION_MAX_AGE_SECONDS } from "../services/operationsTvAccess.js";

export const TV_SESSION_COOKIE = "odin_tv_session";
export const TV_COOKIE_PATH = "/api/operations/display";

export function parseCookies(header) {
  const out = {};
  if (typeof header !== "string" || !header) return out;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx < 0) continue;
    const name = part.slice(0, idx).trim();
    if (!name || name in out) continue;
    let value = part.slice(idx + 1).trim();
    try { value = decodeURIComponent(value); } catch { /* keep raw value */ }
    out[name] = value;
  }
  return out;
}

export function buildTvSessionCookie(rawToken) {
  return [
    `${TV_SESSION_COOKIE}=${encodeURIComponent(rawToken)}`,
    `Path=${TV_COOKIE_PATH}`,
    `Max-Age=${TV_SESSION_MAX_AGE_SECONDS}`,
    "HttpOnly",
    "Secure",
    "SameSite=Strict",
  ].join("; ");
}

export function buildClearTvSessionCookie() {
  return [
    `${TV_SESSION_COOKIE}=`,
    `Path=${TV_COOKIE_PATH}`,
    "Max-Age=0",
    "HttpOnly",
    "Secure",
    "SameSite=Strict",
  ].join("; ");
}
