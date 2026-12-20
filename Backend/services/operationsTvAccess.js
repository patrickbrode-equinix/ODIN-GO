/* ------------------------------------------------ */
/* ODIN OPERATIONS – ZENTRALE TV-AUTHENTIFIZIERUNG  */
/* Ein einziges TV-Passwort (bcrypt-gehasht), völlig */
/* unabhängig von ODIN-Benutzerkonten. Persistente   */
/* Sitzungen laufen über einen Zufallswert im Cookie, */
/* gespeichert wird nur dessen SHA-256-Hash.          */
/* ------------------------------------------------ */

import crypto from "node:crypto";
import bcrypt from "bcrypt";
import db from "../db.js";

export const TV_DEFAULT_PASSWORD = "root";
export const TV_MIN_PASSWORD_LENGTH = 8;
export const TV_SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60; // 30 Tage
const BCRYPT_ROUNDS = 12;

const hashSessionToken = (raw) => crypto.createHash("sha256").update(raw, "utf8").digest("hex");

/** Liest die TV-Einstellungszeile; legt sie beim ersten Zugriff mit dem Standardpasswort an. */
export async function getTvSettings() {
  const { rows } = await db.query(
    `SELECT enabled, refresh_interval_seconds AS "refreshIntervalSeconds", profile_id AS "profileId",
            is_default_password AS "isDefaultPassword", password_changed_at AS "passwordChangedAt"
       FROM ops_tv_settings WHERE id = 1`
  );
  if (rows[0]) return rows[0];

  const defaultHash = await bcrypt.hash(TV_DEFAULT_PASSWORD, BCRYPT_ROUNDS);
  await db.query(
    `INSERT INTO ops_tv_settings (id, password_hash, is_default_password) VALUES (1, $1, TRUE)
     ON CONFLICT (id) DO NOTHING`,
    [defaultHash]
  );
  return getTvSettings();
}

/** Prüft das TV-Passwort. Der Hash wird nie zurückgegeben. */
export async function verifyTvPassword(candidate) {
  if (typeof candidate !== "string" || candidate.length === 0 || candidate.length > 200) return false;
  await getTvSettings(); // stellt sicher, dass die Zeile existiert
  const { rows } = await db.query(`SELECT password_hash AS "passwordHash" FROM ops_tv_settings WHERE id = 1`);
  return bcrypt.compare(candidate, rows[0].passwordHash);
}

/**
 * Setzt ein neues TV-Passwort. Alle bestehenden TV-Sitzungen werden dabei widerrufen.
 * Gibt die Anzahl widerrufener Sitzungen zurück.
 */
export async function setTvPassword(newPassword, actor) {
  const validationError = validateNewTvPassword(newPassword);
  if (validationError) throw new TvAccessError(validationError, 400);

  await getTvSettings();
  const hash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
  await db.query(
    `UPDATE ops_tv_settings
        SET password_hash = $1, is_default_password = FALSE, password_changed_at = NOW(),
            updated_by = $2, updated_at = NOW()
      WHERE id = 1`,
    [hash, actor || null]
  );
  return revokeAllTvSessions();
}

export function validateNewTvPassword(password) {
  if (typeof password !== "string") return "PASSWORD_REQUIRED";
  if (password.length < TV_MIN_PASSWORD_LENGTH) return "PASSWORD_TOO_SHORT";
  if (password.length > 200) return "PASSWORD_TOO_LONG";
  if (password === TV_DEFAULT_PASSWORD) return "PASSWORD_IS_DEFAULT";
  return null;
}

/** Einstellungen (Aktiv, Aktualisierungsintervall, Profil). Undefined-Felder bleiben unverändert. */
export async function updateTvSettings({ enabled, refreshIntervalSeconds, profileId }, actor) {
  await getTvSettings();
  await db.query(
    `UPDATE ops_tv_settings SET
        enabled = COALESCE($1, enabled),
        refresh_interval_seconds = CASE WHEN $2::boolean THEN $3::integer ELSE refresh_interval_seconds END,
        profile_id = CASE WHEN $4::boolean THEN $5::integer ELSE profile_id END,
        updated_by = $6, updated_at = NOW()
      WHERE id = 1`,
    [
      typeof enabled === "boolean" ? enabled : null,
      refreshIntervalSeconds !== undefined,
      refreshIntervalSeconds ?? null,
      profileId !== undefined,
      profileId ?? null,
      actor || null,
    ]
  );
  if (enabled === false) await revokeAllTvSessions();
  return getTvSettings();
}

/** Legt eine persistente Sitzung an. Liefert den Rohwert, der nur ins Cookie gehört. */
export async function createTvSession() {
  const raw = crypto.randomBytes(32).toString("base64url");
  await db.query(`DELETE FROM ops_tv_sessions WHERE expires_at < NOW()`);
  await db.query(
    `INSERT INTO ops_tv_sessions (token_hash, expires_at) VALUES ($1, NOW() + ($2 || ' seconds')::interval)`,
    [hashSessionToken(raw), String(TV_SESSION_MAX_AGE_SECONDS)]
  );
  return raw;
}

/** true, wenn die Sitzung gültig, nicht abgelaufen ist und der TV-Modus aktiv ist. */
export async function verifyTvSession(raw) {
  if (!raw || typeof raw !== "string" || raw.length > 200) return false;
  const { rows } = await db.query(
    `SELECT s.id
       FROM ops_tv_sessions s
       JOIN ops_tv_settings t ON t.id = 1
      WHERE s.token_hash = $1 AND s.expires_at > NOW() AND t.enabled = TRUE`,
    [hashSessionToken(raw)]
  );
  if (!rows[0]) return false;
  db.query(`UPDATE ops_tv_sessions SET last_seen_at = NOW() WHERE id = $1`, [rows[0].id]).catch(() => {});
  return true;
}

export async function revokeTvSession(raw) {
  if (!raw || typeof raw !== "string") return;
  await db.query(`DELETE FROM ops_tv_sessions WHERE token_hash = $1`, [hashSessionToken(raw)]);
}

export async function revokeAllTvSessions() {
  const result = await db.query(`DELETE FROM ops_tv_sessions`);
  return result?.rowCount ?? 0;
}

export async function countActiveTvSessions() {
  const { rows } = await db.query(`SELECT COUNT(*)::int AS n FROM ops_tv_sessions WHERE expires_at > NOW()`);
  return rows[0]?.n ?? 0;
}

export class TvAccessError extends Error {
  constructor(code, status) {
    super(code);
    this.code = code;
    this.status = status;
  }
}
