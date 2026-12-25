/* ------------------------------------------------ */
/* ODIN OPERATIONS – TV DISPLAY API                  */
/* /api/operations/display/*                        */
/* Read-only, central TV password + session cookie (never the admin    */
/* login). Returns one pre-filtered, pre-paginated    */
/* payload per request so the TV never has to decide  */
/* what it is allowed to see.                         */
/* ------------------------------------------------ */

import express from "express";
import db from "../db.js";
import { requireTvSession } from "../middleware/requireTvSession.js";
import { getKpiOverview } from "../services/operationsKpi.js";
import { getShiftOverview } from "../services/operationsShiftOverview.js";
import {
  getTvSettings, verifyTvPassword, createTvSession, revokeTvSession, verifyTvSession,
} from "../services/operationsTvAccess.js";
import { parseCookies, buildTvSessionCookie, buildClearTvSessionCookie, TV_SESSION_COOKIE } from "../lib/tvSessionCookie.js";
import { createTvLoginLimiter } from "../lib/tvLoginLimiter.js";
import { getWeatherSnapshot, FALLBACK_LOCATION } from "./odinGo.js";
import { getEqixQuote } from "./market.js";
import { normalizeStatusBarConfig, buildShiftGroups, buildSingleShiftSlots } from "../lib/tvDisplayExtras.js";
import { isActionOverdue } from "../lib/operationsOverdue.js";
import { listMeetingTopicsForTv } from "../services/operationsMeetings.js";
import { listOpenShiftBookEntries, shiftBookEntryForTv } from "../services/shiftBook.js";

const router = express.Router();
const loginLimiter = createTvLoginLimiter();

/* ———— Anmeldung (öffentlich, ohne Sitzung) ———— */

// Status für die Oberfläche: ist eine gültige Sitzung vorhanden und ist der TV-Modus aktiv?
router.get("/session", async (req, res) => {
  try {
    const settings = await getTvSettings();
    const raw = parseCookies(req.headers.cookie)[TV_SESSION_COOKIE];
    const authenticated = Boolean(raw) && settings.enabled && await verifyTvSession(raw);
    res.json({ ok: true, enabled: settings.enabled, authenticated });
  } catch (error) {
    console.error("TV SESSION STATUS ERROR:", error);
    res.status(500).json({ ok: false, error: "TV_AUTH_CHECK_FAILED" });
  }
});

router.post("/login", async (req, res) => {
  const ip = req.ip || req.socket?.remoteAddress || "unknown";
  const retryAfter = loginLimiter.check(ip);
  if (retryAfter) {
    res.set("Retry-After", String(retryAfter));
    return res.status(429).json({ ok: false, error: "TV_LOGIN_LOCKED", retryAfterSeconds: retryAfter });
  }
  try {
    const settings = await getTvSettings();
    if (!settings.enabled) return res.status(503).json({ ok: false, error: "TV_DISABLED" });

    const password = typeof req.body?.password === "string" ? req.body.password : "";
    const valid = await verifyTvPassword(password);
    if (!valid) {
      loginLimiter.recordFailure(ip);
      return res.status(401).json({ ok: false, error: "TV_PASSWORD_INVALID" });
    }

    loginLimiter.recordSuccess(ip);
    const raw = await createTvSession();
    res.set("Set-Cookie", buildTvSessionCookie(raw));
    res.set("Cache-Control", "no-store");
    res.json({ ok: true });
  } catch (error) {
    console.error("TV LOGIN ERROR:", error);
    res.status(500).json({ ok: false, error: "TV_LOGIN_FAILED" });
  }
});

router.post("/logout", async (req, res) => {
  try {
    const raw = parseCookies(req.headers.cookie)[TV_SESSION_COOKIE];
    if (raw) await revokeTvSession(raw);
  } catch (error) {
    console.warn("TV LOGOUT WARNING:", error?.message || error);
  }
  res.set("Set-Cookie", buildClearTvSessionCookie());
  res.json({ ok: true });
});

/* ———— Ab hier: nur mit gültiger TV-Sitzung ———— */
// Das TV zeigt immer das zentral gewählte Profil; ohne Auswahl das erste vorhandene Profil.
async function getTvProfile(profileIdOverride) {
  if (profileIdOverride) {
    const { rows } = await db.query(`SELECT * FROM ops_display_profiles WHERE id = $1`, [profileIdOverride]);
    if (rows[0]) return camelizeRow(rows[0]);
  }
  const { rows } = await db.query(`SELECT * FROM ops_display_profiles ORDER BY id ASC LIMIT 1`);
  return rows[0] ? camelizeRow(rows[0]) : defaultProfile();
}

async function getProfile() {
  const settings = await getTvSettings();
  const profile = await getTvProfile(settings.profileId);
  // Das zentral eingestellte Aktualisierungsintervall hat Vorrang vor dem Profilwert.
  if (settings.refreshIntervalSeconds) profile.refreshIntervalSeconds = settings.refreshIntervalSeconds;
  return profile;
}

function defaultProfile() {
  return {
    slideConfig: [],
    refreshIntervalSeconds: 60,
    maxEntriesPerSlide: 4,
    maxKpisPerSlide: 6,
    maxNamesPerSlide: 8,
    nameDisplayMode: "first_last_initial",
    showClock: true,
    showLastUpdated: true,
    showCompletedEntries: false,
    showHistoricalInfo: false,
    emptySlideBehavior: "skip",
    screensaverMode: "off",
    layoutConfig: null,
    statusBarConfig: {},
  };
}

/** Split a list into fixed-size pages so a slide never has to shrink its font to fit more content. */
function paginate(items, pageSize) {
  const pages = [];
  for (let i = 0; i < items.length; i += pageSize) pages.push(items.slice(i, i + pageSize));
  return pages;
}

router.get("/config", requireTvSession, async (req, res) => {
  try {
    const profile = await getProfile();
    res.json({ ok: true, display: { id: null, name: profile.name || "ODIN Operations", location: null }, profile });
  } catch (error) {
    console.error("OPS DISPLAY CONFIG ERROR:", error);
    res.status(500).json({ ok: false, error: "DISPLAY_CONFIG_FAILED" });
  }
});

/* Oberleiste: Wetter und EQIX-Kurs nur laden, wenn sie im Profil aktiviert sind.
   Ein Ausfall eines Dienstes darf die TV-Daten nie blockieren. */
async function settleOrNull(task) {
  try {
    return await task();
  } catch (error) {
    console.warn("[ops-display] top bar source unavailable", error?.message || error);
    return null;
  }
}

async function buildTopBarPayload(rawConfig) {
  const config = normalizeStatusBarConfig(rawConfig);
  if (!config.enabled) return null;
  const [weather, stock] = await Promise.all([
    config.showWeather ? settleOrNull(() => getWeatherSnapshot(FALLBACK_LOCATION)) : null,
    config.showStock ? settleOrNull(() => getEqixQuote()) : null,
  ]);
  return { config, weather, stock };
}

router.get("/data", requireTvSession, async (req, res) => {
  try {
    const profile = await getProfile();
    const pageSize = profile.maxEntriesPerSlide || 4;

    const [kpisRaw, notes, shiftBook, escalations, ideas, weeklyActionsRaw, shiftOverview, meetingTopics] = await Promise.all([
      getKpiOverview({ surface: "tv" }),
      fetchHandoversForTv(profile.showCompletedEntries),
      settleOrNull(() => listOpenShiftBookEntries({ limit: 24 })),
      fetchEscalationsForTv(),
      fetchIdeasForTv(),
      fetchWeeklyActionsForTv(profile.showCompletedEntries),
      getShiftOverview(),
      settleOrNull(() => listMeetingTopicsForTv()),
    ]);
    const meeting = (meetingTopics || []).map((topic) => meetingTopicForTv(topic, profile.nameDisplayMode));
    const kpis = kpisRaw.map(sanitizeKpiForTv);
    const handovers = [...notes, ...(shiftBook || []).map(shiftBookEntryForTv)];
    const weeklyActions = weeklyActionsRaw.map((row) => ({
      ...row,
      overdue: isActionOverdue(row),
      employeeNames: (row.employeeNames || []).map((name) => formatEmployeeName(name, profile.nameDisplayMode)).filter(Boolean),
    }));

    const shiftEntries = [...shiftOverview.active, ...shiftOverview.upcoming].map((entry) => ({
      ...entry,
      employeeName: formatEmployeeName(entry.employeeName, profile.nameDisplayMode),
    }));
    const shiftGroups = buildShiftGroups(shiftEntries);
    const nextDayEntries = (shiftOverview.nextDay || []).map((entry) => ({
      ...entry,
      employeeName: formatEmployeeName(entry.employeeName, profile.nameDisplayMode),
    }));
    const singleShifts = buildSingleShiftSlots(shiftGroups, nextDayEntries);

    res.json({
      ok: true,
      generatedAt: new Date().toISOString(),
      topBar: await buildTopBarPayload(profile.statusBarConfig),
      kpis: {
        // All of them: the TV splits them into pages (maxKpisPerSlide), so none gets lost.
        operational: kpis.filter((k) => k.kpi.category === "operational"),
        workforce: kpis.filter((k) => k.kpi.category === "workforce"),
      },
      shiftOverview: {
        asOf: shiftOverview.asOf,
        timeZone: shiftOverview.timeZone,
        counts: shiftOverview.counts,
        groups: shiftGroups,
        singleShifts,
        pages: shiftGroups.length ? [shiftGroups] : [],
        total: shiftEntries.length,
      },
      handovers: { pages: paginate(handovers, pageSize), total: handovers.length },
      escalations: { pages: paginate(escalations, pageSize), total: escalations.length },
      ideas: { pages: paginate(ideas, pageSize), total: ideas.length },
      weeklyActions: { pages: paginate(weeklyActions, pageSize), total: weeklyActions.length },
      // Topics carry longer texts than the other lists: at most two on one slide.
      meeting: { pages: paginate(meeting, 2), total: meeting.length },
    });
  } catch (error) {
    console.error("OPS DISPLAY DATA ERROR:", error);
    res.status(500).json({ ok: false, error: "DISPLAY_DATA_FAILED" });
  }
});

/** "Gast (Aufzugsfirma)": the addition in brackets is no name, so it stays whole unless names are hidden. */
function speakerForTv(name, nameMode) {
  const [, person, addition] = /^(.*?)\s*(\(.*\))?$/.exec(String(name || "").trim()) || [];
  const shown = formatEmployeeName(person || "", nameMode);
  return shown && addition ? `${shown} ${addition}` : shown;
}

/** A topic with its latest contributions. Names follow the setting of the screen; internal ids stay on the server. */
export function meetingTopicForTv(topic, nameMode) {
  const shown = topic.entries.slice(-3);
  return {
    id: topic.id,
    title: topic.title,
    meetingDate: topic.meetingDate,
    more: topic.entries.length - shown.length,
    entries: shown.map((entry) => ({ kind: entry.kind, speaker: speakerForTv(entry.speakerName, nameMode), body: entry.body, createdAt: entry.createdAt })),
  };
}

// Admin-internal notes (KPI definition/value "comment", responsible/entered-by/created-by) can
// reference confidential incidents or customers — they must never reach the TV, only the number,
// its label/unit and the computed status/trend.
export function sanitizeKpiForTv(entry) {
  const { kpi, currentPeriod, status, trend, stale, history } = entry;
  return {
    kpi: {
      id: kpi.id,
      key: kpi.key,
      name: kpi.name,
      shortLabel: kpi.shortLabel,
      description: kpi.description || "", // the public one-sentence explanation, not the internal comment
      category: kpi.category,
      unit: kpi.unit,
      unitLabel: kpi.unitLabel,
      decimals: kpi.decimals,
      targetValue: kpi.targetValue,
      targetRangeMin: kpi.targetRangeMin,
      targetRangeMax: kpi.targetRangeMax,
      evaluationDirection: kpi.evaluationDirection,
    },
    currentPeriod: currentPeriod ? { value: currentPeriod.value, periodStart: currentPeriod.periodStart, periodEnd: currentPeriod.periodEnd } : null,
    status,
    trend,
    stale,
    history: (history || []).map(({ periodStart, value }) => ({ periodStart, value })),
  };
}

// Mirrors the display profile's configured nameDisplayMode so the TV never shows more than was configured.
// The plan stores "Nachname, Vorname"; on the screen people read "Vorname Nachname".
export function formatEmployeeName(name, mode) {
  const raw = String(name || "").trim();
  const [last, first] = raw.split(",").map((part) => part.trim());
  const trimmed = first ? `${first} ${last}` : raw;
  if (!trimmed) return "";
  if (mode === "hidden") return "";
  const parts = trimmed.split(/\s+/);
  if (mode === "initials") return parts.map((part) => part[0]?.toUpperCase() || "").join("");
  if (mode === "first_last_initial") {
    if (parts.length < 2) return trimmed;
    return `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.`;
  }
  return trimmed; // 'full'
}

async function fetchHandoversForTv(showCompleted) {
  const { rows } = await db.query(
    `SELECT id, title, next_action AS "nextAction", category, priority, status, responsible_user_id AS "responsibleUserId", created_at AS "createdAt"
       FROM ops_shift_handovers
      WHERE visibility_tv = TRUE
        AND (status IN ('open','in_progress') OR (status = 'resolved' AND $1))
      ORDER BY priority = 'critical' DESC, created_at DESC
      LIMIT 200`,
    [Boolean(showCompleted)]
  );
  return rows;
}

async function fetchEscalationsForTv() {
  const { rows } = await db.query(
    `SELECT id, title, priority, support_needed AS "supportNeeded", responsible_user_id AS "responsibleUserId",
            level_id AS "levelId", next_update_due AS "nextUpdateDue", status
       FROM ops_escalations
      WHERE visibility_tv = TRUE AND status NOT IN ('resolved','closed')
      ORDER BY priority = 'critical' DESC, next_update_due ASC NULLS LAST
      LIMIT 200`
  );
  return rows;
}

async function fetchIdeasForTv() {
  const { rows } = await db.query(
    `SELECT i.id, i.title, i.status,
            COALESCE(array_agg(e.user_id) FILTER (WHERE e.user_id IS NOT NULL), '{}') AS "employeeIds"
       FROM ops_improvement_ideas i
       LEFT JOIN ops_idea_employees e ON e.idea_id = i.id
      WHERE i.visibility_tv = TRUE AND i.status NOT IN ('rejected','archived')
      GROUP BY i.id
      ORDER BY i.created_at DESC
      LIMIT 200`
  );
  return rows;
}

async function fetchWeeklyActionsForTv(showCompleted) {
  const { rows } = await db.query(
    `SELECT a.id, a.title, a.due_date AS "dueDate", a.priority, a.status,
            COALESCE(array_agg(e.user_id) FILTER (WHERE e.user_id IS NOT NULL), '{}') AS "employeeIds",
            COALESCE(array_agg(TRIM(CONCAT(u.first_name, ' ', u.last_name))) FILTER (WHERE u.id IS NOT NULL), '{}') AS "employeeNames"
       FROM ops_weekly_actions a
       LEFT JOIN ops_weekly_action_employees e ON e.action_id = a.id
       LEFT JOIN users u ON u.id = e.user_id
      WHERE a.visibility_tv = TRUE
        AND (a.status IN ('open','in_progress','blocked') OR (a.status = 'completed' AND $1))
      GROUP BY a.id
      ORDER BY a.due_date ASC
      LIMIT 200`,
    [Boolean(showCompleted)]
  );
  return rows;
}

function camelizeRow(row) {
  const out = {};
  for (const [key, value] of Object.entries(row)) {
    out[key.replace(/_([a-z])/g, (_, c) => c.toUpperCase())] = value;
  }
  return out;
}

export default router;
