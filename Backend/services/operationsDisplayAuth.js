/* ------------------------------------------------ */
/* ODIN OPERATIONS – TV DISPLAY ACCESS               */
/* A TV display is never an admin session. Each      */
/* physical display gets its own opaque, revocable    */
/* token (shown once at creation), hashed at rest.     */
/* ------------------------------------------------ */

import crypto from "node:crypto";
import db from "../db.js";
import { logOperationsChange } from "./operationsAudit.js";

function hashToken(token) {
  return crypto.createHash("sha256").update(token, "utf8").digest("hex");
}

function generateRawToken() {
  return crypto.randomBytes(32).toString("base64url");
}

/**
 * Create a new display. Returns the raw token exactly once — only its hash
 * is ever persisted, mirroring how no other credential in this app is stored
 * in clear text.
 */
export async function createDisplay({ name, location, profileId, createdBy }) {
  const token = generateRawToken();
  const tokenHash = hashToken(token);
  const { rows } = await db.query(
    `INSERT INTO ops_displays (name, location, profile_id, token_hash, created_by)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, name, location, profile_id AS "profileId", created_at AS "createdAt"`,
    [name, location || null, profileId || null, tokenHash, createdBy || null]
  );
  const display = rows[0];
  await logOperationsChange("display", display.id, "create", createdBy, null, { name, location, profileId });
  return { display, token };
}

/**
 * Issue a brand-new token for an existing display, invalidating the old one
 * immediately (used when a display is thought to be compromised or simply
 * needs re-pairing).
 */
export async function rotateDisplayToken(displayId, actor) {
  const token = generateRawToken();
  const tokenHash = hashToken(token);
  const { rows } = await db.query(
    `UPDATE ops_displays SET token_hash = $1, revoked_at = NULL WHERE id = $2
     RETURNING id, name`,
    [tokenHash, displayId]
  );
  if (!rows[0]) return null;
  await logOperationsChange("display", displayId, "update", actor, null, { rotated: true });
  return { display: rows[0], token };
}

export async function revokeDisplay(displayId, actor) {
  const { rows } = await db.query(
    `UPDATE ops_displays SET revoked_at = NOW() WHERE id = $1 AND revoked_at IS NULL RETURNING id`,
    [displayId]
  );
  if (!rows[0]) return false;
  await logOperationsChange("display", displayId, "revoke", actor, null, { revoked: true });
  return true;
}

/**
 * Verify a raw token presented by a TV client. Returns the display row
 * (with its profile id) when the token is valid and not revoked, else null.
 * Never throws on a bad token — that is an expected, frequent case.
 */
export async function verifyDisplayToken(rawToken) {
  if (!rawToken || typeof rawToken !== "string") return null;
  const tokenHash = hashToken(rawToken);
  const { rows } = await db.query(
    `SELECT id, name, location, profile_id AS "profileId", revoked_at AS "revokedAt"
       FROM ops_displays WHERE token_hash = $1`,
    [tokenHash]
  );
  const display = rows[0];
  if (!display || display.revokedAt) return null;

  db.query(`UPDATE ops_displays SET last_seen_at = NOW() WHERE id = $1`, [display.id]).catch((err) => {
    console.warn("[OPS DISPLAY] last_seen_at update failed:", err.message);
  });

  return display;
}
