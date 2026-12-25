/* ———————————————— */
/* USERS – MANAGEMENT API (POLICY-ONLY)            */
/* Root is technical & protected via is_root       */
/* Simplified RBAC: user + admin                   */
/* ———————————————— */

import { hasSubmittedEmployeePreferences } from "../lib/employeePreferenceInput.js";
import express from "express";
import crypto from "node:crypto";
import db from "../db.js";
import { requireAuth } from "../middleware/authMiddleware.js";
import {
  groupExists,
  normalizeGroupKey,
} from "../db/initSchema.js";
import { requirePageAccess } from "../middleware/requirePageAccess.js";
import { syncEmployeeContacts } from "../lib/employeeContactsSync.js";
import { loadWishSettings } from "../lib/wishSettings.js";
import {
  deletePreferences, describePreferenceConflicts, loadPreferenceContext, loadQuotaProgress, loadPreferenceRow, parsePreferenceInput, readNewPreferenceFields, savePreferences,
} from "../services/employeePreferences.js";
import { provisionUsersFromShiftplan } from "../services/shiftUserProvisioning.service.js";
import { logActivity } from "./activity.js";
import { buildBaseAccessPolicy } from "../auth/accessControl.js";
import { resolveUserRole } from "../auth/accessControl.js";
import { isLoginNameConflictError } from "../lib/loginName.js";
import { createVacationRouter } from "./userVacations.js";
import { areEquivalentEmployeeNames, chooseCanonicalEmployeeName, generateEmailFromName } from "../lib/employeeIdentity.js";

const router = express.Router();
const query = (text, params) => db.query(text, params);
router.use('/:userId/vacations', createVacationRouter(db));
const EQUINIX_EMAIL = /^[^\s@]+@(?:[a-z0-9-]+\.)*equinix\.com$/i;

/* ———————————————— */
/* HELPERS                                          */
/* ———————————————— */

function normalizeEmail(value) {
  return String(value || "").toLowerCase().trim();
}

function normalizeGroup(value) {
  return normalizeGroupKey(value);
}

function sanitizeAccessOverride(input) {
  const override = input && typeof input === "object" ? input : {};
  const next = {};

  for (const [pageKey, rawLevel] of Object.entries(override)) {
    if (rawLevel === "none" || rawLevel === "view" || rawLevel === "write") {
      next[pageKey] = rawLevel;
    }
  }

  return next;
}

function buildLoginNameErrorResponse(code) {
  if (code === "LOGIN_NAME_EXISTS") {
    return {
      status: 409,
      body: {
        code,
        message: "Diese automatisch erzeugte SSO-E-Mail ist bereits einem Mitarbeiter zugeordnet.",
      },
    };
  }

  return {
    status: 400,
    body: {
      code,
      message: "Die SSO-E-Mail konnte nicht aus Vor- und Nachname erzeugt werden.",
    },
  };
}

function getUserEmployeeName(row = {}) {
  return String(row.provisionedEmployeeName || `${row.firstName || ""} ${row.lastName || ""}`).trim();
}

function preferCanonicalUserRow(left, right) {
  const leftName = getUserEmployeeName(left);
  const rightName = getUserEmployeeName(right);
  const canonical = chooseCanonicalEmployeeName([leftName, rightName]);
  if (canonical) {
    if (areEquivalentEmployeeNames(rightName, canonical) && rightName.length >= leftName.length) return right;
    if (areEquivalentEmployeeNames(leftName, canonical)) return left;
  }

  if (right.hasShiftPreferences && !left.hasShiftPreferences) return right;
  return left.id <= right.id ? left : right;
}

function latestTimestamp(...values) {
  return values
    .filter(Boolean)
    .sort((left, right) => new Date(right).getTime() - new Date(left).getTime())[0] || null;
}

function dedupeUserRows(rows = []) {
  const groups = [];

  for (const row of rows) {
    const rowName = getUserEmployeeName(row);
    const group = groups.find((entry) => {
      const groupName = getUserEmployeeName(entry.row);
      return rowName && groupName && areEquivalentEmployeeNames(rowName, groupName);
    });

    if (!group) {
      groups.push({ row: row, mergedIds: [row.id] });
      continue;
    }

    const previousRow = group.row;
    group.row = {
      ...preferCanonicalUserRow(previousRow, row),
      hasShiftPreferences: Boolean(group.row.hasShiftPreferences || row.hasShiftPreferences),
      monthlyDeviationCount: Math.max(Number(group.row.monthlyDeviationCount) || 0, Number(row.monthlyDeviationCount) || 0),
      lastLogin: latestTimestamp(previousRow.lastLogin, row.lastLogin),
    };
    group.mergedIds.push(row.id);
  }

  return groups.map((group) => ({
    ...group.row,
    duplicateUserIds: group.mergedIds.length > 1 ? group.mergedIds : undefined,
  }));
}

/* ———————————————— */
/* GET – LIST USERS                                 */
/* view access                                      */
/* ———————————————— */

router.get(
  "/",
  requireAuth,
  requirePageAccess("user_management", "view"),
  async (req, res) => {
    try {
      const result = await db.query(
        `
        SELECT
          u.id,
          u.first_name AS "firstName",
          u.last_name  AS "lastName",
          u.login_name AS "loginName",
          u.email,
          u.ibx,
          u.department,
          u.user_group AS "group",
          u.approved,
          u.is_admin   AS "isAdmin",
          u.is_root    AS "isRoot",
          u.provisioned_from_shiftplan AS "provisionedFromShiftplan",
          u.shiftplan_manual AS "shiftplanManual",
          u.provisioned_employee_name AS "provisionedEmployeeName",
          u.created_at AS "createdAt",
          COALESCE(u.last_login, u.last_seen_at) AS "lastLogin",
          to_jsonb(ep) AS "preferenceRow",
          -- Months in which the employee asked for different shifts than usual.
          COALESCE((
            SELECT COUNT(*)::int
              FROM jsonb_each(CASE WHEN jsonb_typeof(ep.monthly_preferences) = 'object' THEN ep.monthly_preferences ELSE '{}'::jsonb END) AS months(month_key, month_value)
             WHERE jsonb_array_length(CASE WHEN jsonb_typeof(months.month_value->'preferred_shifts') = 'array' THEN months.month_value->'preferred_shifts' ELSE '[]'::jsonb END) > 0
                OR jsonb_array_length(CASE WHEN jsonb_typeof(months.month_value->'unwanted_shifts') = 'array' THEN months.month_value->'unwanted_shifts' ELSE '[]'::jsonb END) > 0
          ), 0) AS "monthlyDeviationCount"
        FROM users u
        LEFT JOIN employee_preferences ep ON ep.user_id = u.id
        WHERE u.is_root = false
        ORDER BY u.id ASC
        `
      );

      const rows = result.rows.map(({ preferenceRow, ...row }) => ({ ...row, hasShiftPreferences: hasSubmittedEmployeePreferences(preferenceRow) }));
      res.json(dedupeUserRows(rows));
    } catch (err) {
      console.error("USERS LIST ERROR:", err);
      res.status(500).json({ message: "Server error" });
    }
  }
);

/* ———————————————— */
/* POST – CREATE USER                               */
/* write access                                     */
/* ———————————————— */

router.post(
  "/",
  requireAuth,
  requirePageAccess("user_management", "write"),
  async (req, res) => {
    const { firstName, lastName } = req.body;

    if (!firstName || !lastName) {
      return res.status(400).json({ message: "Vorname und Nachname sind erforderlich." });
    }

    try {
      const normalizedEmail = normalizeEmail(generateEmailFromName(`${firstName} ${lastName}`));
      if (!/^[^\s@]+@(?:[a-z0-9-]+\.)*equinix\.com$/i.test(normalizedEmail || "")) {
        return res.status(400).json({ message: "Für Jarvis SSO ist eine gültige Equinix-E-Mail-Adresse erforderlich." });
      }
      const existingEmail = await db.query(
        `SELECT 1 FROM users WHERE LOWER(email) = LOWER($1)`,
        [normalizedEmail]
      );
      if (existingEmail.rowCount > 0) {
        return res.status(409).json({ message: "Diese SSO-E-Mail ist bereits einem Mitarbeiter zugeordnet.", code: "EMAIL_EXISTS" });
      }

      const username =
        firstName.trim().charAt(0).toLowerCase() +
        lastName.trim().toLowerCase();

      const passwordHash = `SSO_ONLY_${crypto.randomBytes(32).toString("hex")}`;

      const result = await db.query(
        `
        INSERT INTO users (
          first_name,
          last_name,
          username,
          login_name,
          email,
          password_hash,
          approved,
          is_admin,
          is_root,
          must_change_password,
          shiftplan_manual
        )
        VALUES ($1,$2,$3,$4,$5,$6,true,false,false,false,true)
        RETURNING id, email
        `,
        [
          firstName,
          lastName,
          username,
          normalizedEmail,
          normalizedEmail,
          passwordHash,
        ]
      );

      res.status(201).json({ id: result.rows[0].id, email: result.rows[0].email, shiftplanManual: true });
    } catch (err) {
      if (isLoginNameConflictError(err)) {
        const response = buildLoginNameErrorResponse("LOGIN_NAME_EXISTS");
        return res.status(response.status).json(response.body);
      }
      console.error("USER CREATE ERROR:", err);
      res.status(500).json({ message: "Server error" });
    }
  }
);

router.get(
  "/:id/access-override",
  requireAuth,
  requirePageAccess("user_management", "write"),
  async (req, res) => {
    const targetUserId = Number(req.params.id);

    try {
      const result = await db.query(
        `
        SELECT
          id,
          login_name AS "loginName",
          email,
          user_group AS "group",
          is_root,
          is_admin,
          access_override AS "accessOverride"
        FROM users
        WHERE id = $1
        `,
        [targetUserId]
      );

      if (result.rowCount === 0) {
        return res.status(404).json({ message: "User not found" });
      }

      const user = result.rows[0];
      const role = resolveUserRole(user);

      return res.json({
        id: user.id,
        loginName: user.loginName,
        email: user.email,
        group: user.group,
        role,
        basePolicy: buildBaseAccessPolicy(role),
        accessOverride: sanitizeAccessOverride(user.accessOverride || {}),
      });
    } catch (err) {
      console.error("USER ACCESS OVERRIDE READ ERROR:", err);
      return res.status(500).json({ message: "Server error" });
    }
  }
);

router.get(
  "/:id/preferences",
  requireAuth,
  requirePageAccess("user_management", "view"),
  async (req, res) => {
    const targetUserId = Number(req.params.id);

    try {
      const { rows: users } = await db.query(
        `SELECT id, login_name AS "loginName", email, first_name AS "firstName", last_name AS "lastName", is_root
           FROM users
          WHERE id = $1`,
        [targetUserId]
      );
      if (users.length === 0) return res.status(404).json({ message: "User not found" });

      const { rows } = await db.query(
        `SELECT
           preferred_shifts AS "preferredShifts",
           unwanted_shifts AS "unwantedShifts",
           preferred_holidays AS "preferredHolidays",
           max_nights_per_month AS "maxNightsPerMonth",
           preferred_days AS "preferredDays",
           blocked_days AS "blockedDays",
           avoid_colleagues AS "avoidColleagues",
           workload_preference AS "workloadPreference",
           monthly_preferences AS "monthlyPreferences",
           max_weekends_per_month AS "maxWeekendsPerMonth",
           shift_quotas AS "shiftQuotas",
           week_preferences AS "weekPreferences",
           weekend_late_preferred AS "weekendLatePreferred",
           COALESCE((
             SELECT json_agg(json_build_object('id', colleague.id, 'name', concat_ws(', ', colleague.last_name, colleague.first_name)) ORDER BY colleague.last_name, colleague.first_name)
               FROM users colleague
              WHERE colleague.id IN (SELECT value::int FROM jsonb_array_elements_text(COALESCE(employee_preferences.preferred_colleagues, '[]'::jsonb)))
           ), '[]'::json) AS "preferredColleagues",
           notes,
           updated_at AS "updatedAt"
         FROM employee_preferences
         WHERE user_id = $1`,
        [targetUserId]
      );

      const { colleaguesEnabled, blockedDaysEnabled } = await loadWishSettings((text, params) => db.query(text, params));

      const stored = await loadPreferenceRow(query, targetUserId);
      const context = await loadPreferenceContext(query, targetUserId);

      res.json({
        user: users[0],
        preferences: rows[0] ? { ...rows[0], shiftQuotas: readNewPreferenceFields(stored).shift_quotas, weekPreferences: readNewPreferenceFields(stored).week_preferences } : null,
        hasWishes: hasSubmittedEmployeePreferences(stored),
        preferredColleaguesEnabled: colleaguesEnabled,
        blockedDaysEnabled,
        specialRule: context.specialRule,
        rules: context.rules,
        conflicts: describePreferenceConflicts(stored, context),
        quotaProgress: await loadQuotaProgress(query, targetUserId, stored?.shift_quotas, { weekendCounts: context.rules.weekendLateCountsToQuota }),
      });
    } catch (err) {
      console.error("USER PREFERENCES READ ERROR:", err);
      res.status(500).json({ message: "Server error" });
    }
  }
);

router.put(
  "/:id/preferences",
  requireAuth,
  requirePageAccess("user_management", "write"),
  async (req, res) => {
    const targetUserId = Number(req.params.id);
    if (!Number.isInteger(targetUserId) || targetUserId <= 0) return res.status(400).json({ message: "Invalid user id" });

    const parsed = parsePreferenceInput(req.body || {}, { userId: targetUserId });
    if (parsed.error) return res.status(400).json({ message: parsed.error });

    try {
      const { rows: users } = await db.query(
        "SELECT id, login_name, email, is_root FROM users WHERE id = $1",
        [targetUserId]
      );
      if (users.length === 0) return res.status(404).json({ message: "User not found" });
      if (users[0].is_root) return res.status(403).json({ message: "Root user cannot be modified" });

      const { row, changed } = await savePreferences({
        query, userId: targetUserId, values: parsed.values, actor: req.user.email || req.user.username || "admin",
        note: `Schichtwünsche von ${users[0].login_name || users[0].email} durch Administration geändert`,
      });

      await logActivity(
        req.user.id,
        req.user.email,
        "EMPLOYEE_PREFERENCES_UPDATED_BY_ADMIN",
        "user_management",
        "employee_preferences",
        String(targetUserId),
        null,
        { targetLoginName: users[0].login_name, targetEmail: users[0].email, fields: changed }
      );

      const context = await loadPreferenceContext(query, targetUserId);
      return res.json({ success: true, userId: targetUserId, changed, conflicts: describePreferenceConflicts(row, context) });
    } catch (err) {
      console.error("USER PREFERENCES UPDATE ERROR:", err);
      return res.status(500).json({ message: "Server error" });
    }
  }
);

router.delete(
  "/:id/preferences",
  requireAuth,
  requirePageAccess("user_management", "write"),
  async (req, res) => {
    const targetUserId = Number(req.params.id);
    if (!Number.isInteger(targetUserId) || targetUserId <= 0) return res.status(400).json({ message: "Invalid user id" });
    try {
      const { rows: users } = await db.query("SELECT id, login_name, email, is_root FROM users WHERE id = $1", [targetUserId]);
      if (users.length === 0) return res.status(404).json({ message: "User not found" });
      if (users[0].is_root) return res.status(403).json({ message: "Root user cannot be modified" });
      const { changed } = await deletePreferences({
        query, userId: targetUserId, actor: req.user.email || req.user.username || "admin",
        note: `Alle Schichtwünsche von ${users[0].login_name || users[0].email} durch Administration gelöscht`,
      });
      await logActivity(
        req.user.id,
        req.user.email,
        "EMPLOYEE_PREFERENCES_DELETED_BY_ADMIN",
        "user_management",
        "employee_preferences",
        String(targetUserId),
        null,
        { targetLoginName: users[0].login_name, targetEmail: users[0].email, fields: changed }
      );
      return res.json({ success: true, changed });
    } catch (err) {
      console.error("USER PREFERENCES DELETE ERROR:", err);
      return res.status(500).json({ message: "Server error" });
    }
  }
);

router.put(
  "/:id/preferences/notes",
  requireAuth,
  requirePageAccess("user_management", "write"),
  async (req, res) => {
    const targetUserId = Number(req.params.id);
    const notes = String(req.body?.notes || "").trim().slice(0, 5000) || null;

    try {
      const { rows: users } = await db.query(
        'SELECT id, login_name, email, is_root FROM users WHERE id = $1',
        [targetUserId]
      );
      if (users.length === 0) return res.status(404).json({ message: "User not found" });
      if (users[0].is_root) return res.status(403).json({ message: "Root user cannot be modified" });

      const { rows } = await db.query(
        `INSERT INTO employee_preferences (user_id, notes, updated_at)
         VALUES ($1, $2, NOW())
         ON CONFLICT (user_id) DO UPDATE SET notes = EXCLUDED.notes, updated_at = NOW()
         RETURNING notes, updated_at AS "updatedAt"`,
        [targetUserId, notes]
      );

      await logActivity(
        req.user.id,
        req.user.email,
        "EMPLOYEE_NOTES_UPDATED",
        "user_management",
        "employee_preferences",
        String(targetUserId),
        null,
        { targetLoginName: users[0].login_name, targetEmail: users[0].email, hasNotes: Boolean(notes) }
      );

      return res.json({ success: true, preferences: rows[0] });
    } catch (err) {
      console.error("USER NOTES UPDATE ERROR:", err);
      return res.status(500).json({ message: "Server error" });
    }
  }
);

router.put(
  "/:id/access-override",
  requireAuth,
  requirePageAccess("user_management", "write"),
  async (req, res) => {
    const targetUserId = Number(req.params.id);
    const sanitizedOverride = sanitizeAccessOverride(req.body?.accessOverride);

    try {
      const current = await db.query(
        `SELECT id, login_name AS "loginName", email, is_root, access_override AS "accessOverride" FROM users WHERE id = $1`,
        [targetUserId]
      );

      if (current.rowCount === 0) {
        return res.status(404).json({ message: "User not found" });
      }

      if (current.rows[0].is_root) {
        return res.status(403).json({ message: "Root user cannot be modified" });
      }

      await db.query(
        `UPDATE users SET access_override = $2::jsonb WHERE id = $1`,
        [targetUserId, JSON.stringify(sanitizedOverride)]
      );

      await logActivity(
        req.user.id,
        req.user.email,
        "USER_ACCESS_OVERRIDE_UPDATED",
        "user_management",
        "users",
        String(targetUserId),
        null,
        {
          previous: sanitizeAccessOverride(current.rows[0].accessOverride || {}),
          next: sanitizedOverride,
          targetLoginName: current.rows[0].loginName,
          targetEmail: current.rows[0].email,
        }
      );

      return res.json({ success: true, accessOverride: sanitizedOverride });
    } catch (err) {
      console.error("USER ACCESS OVERRIDE WRITE ERROR:", err);
      return res.status(500).json({ message: "Server error" });
    }
  }
);

router.post(
  "/provision-from-shifts",
  requireAuth,
  requirePageAccess("user_management", "write"),
  async (req, res) => {
    const dryRun = req.body?.dryRun === true;

    try {
      let contactSync = null;
      try {
        contactSync = await syncEmployeeContacts();
      } catch (contactErr) {
        console.warn("USER PROVISIONING CONTACT SYNC ERROR:", contactErr.message);
      }

      const result = await provisionUsersFromShiftplan({ dryRun });

      await logActivity(
        req.user.id,
        req.user.email,
        dryRun ? "USER_PROVISIONING_DRY_RUN" : "USER_PROVISIONING_SYNC",
        "user_management",
        "users",
        null,
        null,
        { contactSync, ...result }
      );

      res.json({ success: true, contactSync, ...result });
    } catch (err) {
      console.error("USER PROVISIONING ERROR:", err);
      res.status(500).json({ message: "User provisioning failed" });
    }
  }
);

/* ———————————————— */
/* PATCH – UPDATE USER                              */
/* write access                                     */
/* ———————————————— */

router.patch(
  "/:id",
  requireAuth,
  requirePageAccess("user_management", "write"),
  async (req, res) => {
    const targetUserId = Number(req.params.id);
    const { group, department, ibx, firstName, lastName, email, approved, isAdmin } = req.body;

    try {
      const current = await db.query(
        `SELECT is_root, login_name, email, upn, first_name, last_name FROM users WHERE id = $1`,
        [targetUserId]
      );

      if (current.rowCount === 0) {
        return res.status(404).json({ message: "User not found" });
      }

      if (current.rows[0].is_root) {
        return res
          .status(403)
          .json({ message: "Root user cannot be modified" });
      }

      const fields = [];
      const values = [];
      let idx = 1;

      if (group !== undefined || department !== undefined) {
        const g = normalizeGroup(department || group);
        if (!(await groupExists(g))) {
          return res.status(400).json({ message: "Invalid group" });
        }
        fields.push(`user_group = $${idx++}`);
        values.push(g);
        fields.push(`department = $${idx++}`);
        values.push(g);
      }

      if (ibx !== undefined) {
        fields.push(`ibx = $${idx++}`);
        values.push(ibx);
      }

      if (firstName !== undefined) {
        fields.push(`first_name = $${idx++}`);
        values.push(firstName);
      }

      if (lastName !== undefined) {
        fields.push(`last_name = $${idx++}`);
        values.push(lastName);
      }

      if (email !== undefined) {
        const normalizedEmail = normalizeEmail(email);
        if (!EQUINIX_EMAIL.test(normalizedEmail)) {
          return res.status(400).json({ message: "Für Jarvis SSO ist eine gültige Equinix-E-Mail-Adresse erforderlich." });
        }

        const duplicateEmail = await db.query(
          `SELECT 1
             FROM users
            WHERE id <> $1
              AND (
                LOWER(COALESCE(email, '')) = LOWER($2)
                OR LOWER(COALESCE(upn, '')) = LOWER($2)
                OR LOWER(COALESCE(login_name, '')) = LOWER($2)
              )`,
          [targetUserId, normalizedEmail]
        );
        if (duplicateEmail.rowCount > 0) {
          return res.status(409).json({ message: "Diese SSO-E-Mail ist bereits einem Mitarbeiter zugeordnet.", code: "EMAIL_EXISTS" });
        }

        fields.push(`email = $${idx++}`);
        values.push(normalizedEmail);
        fields.push(`login_name = $${idx++}`);
        values.push(normalizedEmail);

        // Imported users commonly use their previous e-mail as UPN. Keep a
        // distinct corporate UPN intact, but correct this mirrored identity.
        const currentEmail = normalizeEmail(current.rows[0].email);
        const currentUpn = normalizeEmail(current.rows[0].upn);
        if (!currentUpn || currentUpn === currentEmail) {
          fields.push(`upn = $${idx++}`);
          values.push(normalizedEmail);
        }
      } else if (firstName !== undefined || lastName !== undefined) {
        const nextFirstName = firstName ?? current.rows[0].first_name;
        const nextLastName = lastName ?? current.rows[0].last_name;
        const normalizedEmail = normalizeEmail(generateEmailFromName(`${nextFirstName} ${nextLastName}`));
        if (!EQUINIX_EMAIL.test(normalizedEmail)) {
          return res.status(400).json({ message: "Aus dem Namen konnte keine gültige SSO-E-Mail erzeugt werden." });
        }
        const duplicateEmail = await db.query(
          `SELECT 1 FROM users WHERE id <> $1 AND LOWER(email) = LOWER($2)`,
          [targetUserId, normalizedEmail]
        );
        if (duplicateEmail.rowCount > 0) {
          return res.status(409).json({ message: "Diese SSO-E-Mail ist bereits einem Mitarbeiter zugeordnet.", code: "EMAIL_EXISTS" });
        }

        fields.push(`email = $${idx++}`);
        values.push(normalizedEmail);
        fields.push(`login_name = $${idx++}`);
        values.push(normalizedEmail);
      }

      if (approved !== undefined) {
        fields.push(`approved = $${idx++}`);
        values.push(Boolean(approved));
      }

      if (isAdmin !== undefined) {
        fields.push(`is_admin = $${idx++}`);
        values.push(Boolean(isAdmin));
      }

      if (!fields.length) {
        return res.status(400).json({ message: "Nothing to update" });
      }

      values.push(targetUserId);

      const updated = await db.query(
        `UPDATE users
            SET ${fields.join(", ")}
          WHERE id = $${idx}
        RETURNING id, email, login_name AS "loginName"`,
        values
      );

      res.json({ success: true, user: updated.rows[0] });
    } catch (err) {
      if (isLoginNameConflictError(err)) {
        const response = buildLoginNameErrorResponse("LOGIN_NAME_EXISTS");
        return res.status(response.status).json(response.body);
      }
      console.error("USER UPDATE ERROR:", err);
      res.status(500).json({ message: "Server error" });
    }
  }
);

/* ———————————————— */
/* DELETE – DELETE USER                             */
/* write access                                     */
/* ———————————————— */

router.delete(
  "/:id",
  requireAuth,
  requirePageAccess("user_management", "write"),
  async (req, res) => {
    const targetUserId = Number(req.params.id);

    try {
      const result = await db.query(
        `SELECT is_root FROM users WHERE id = $1`,
        [targetUserId]
      );

      if (result.rowCount === 0) {
        return res.status(404).json({ message: "User not found" });
      }

      if (result.rows[0].is_root) {
        return res
          .status(403)
          .json({ message: "Root user cannot be deleted" });
      }

      if (req.user.id === targetUserId) {
        return res
          .status(403)
          .json({ message: "You cannot delete your own account" });
      }

      await db.query(`DELETE FROM users WHERE id = $1`, [targetUserId]);

      res.json({ success: true });
    } catch (err) {
      console.error("USER DELETE ERROR:", err);
      res.status(500).json({ message: "Server error" });
    }
  }
);

export default router;
