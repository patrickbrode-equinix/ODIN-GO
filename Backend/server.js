/* ------------------------------------------------ */
/* OES BACKEND – MAIN ENTRY POINT (ROBUST)          */
/* ------------------------------------------------ */

// NOTE: do NOT add 'import dotenv/config' — config/index.js handles it.
import { config } from "./config/index.js";
import express from "express";
import cors from "cors";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

// DB
import { testConnection, checkHealth, query as dbQuery } from "./db.js";

// DB Migrations
import { runMigrations } from "./db/migrations/runner.js";
import { seedDefaultAdmin } from "./db/seed.js";
import { provisionUsersFromShiftplan } from "./services/shiftUserProvisioning.service.js";

// Routes
import healthRoutes from "./routes/health.js";
import metricsRoutes from "./routes/metrics.js";
import marketRoutes from "./routes/market.js";
import userSettingsRoutes from "./routes/userSettings.js";
import activityRoutes from "./routes/activity.js";
import schedulesRoutes from "./routes/schedules.js";
import statusRoutes from "./routes/status.js";
import adminUsersRoutes from "./routes/adminUsers.js";
import statsRoutes from "./routes/stats.js";
import payrollRoutes from "./routes/payroll.js";
import holidaysRoutes from "./routes/holidays.js";
import competenciesRoutes from "./routes/competencies.js";
import projectsRoutes from "./routes/projects.js";
import appSettingsRoutes from "./routes/appSettings.js";
import sseRoutes from "./routes/sse.js";
import feedbackRoutes from "./routes/feedback.js";
import shiftplanControlRoutes from "./routes/shiftplanControl.js";
import shiftConfigRoutes from "./routes/shiftConfig.js";
import standaloneAdminRoutes, { resetStandaloneAdminPasswordIfRequested } from "./routes/standaloneAdmin.js";
import standaloneIdentityRoutes from "./routes/standaloneIdentity.js";
import ssoAuthRoutes from "./routes/ssoAuth.js";
import jarvisNotificationsRoutes from "./routes/jarvisNotifications.js";
import odinGoRoutes from "./routes/odinGo.js";
import shiftHandoverRoutes from "./routes/shiftHandovers.js";
import teamHandoverRoutes from "./routes/teamHandovers.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/* ------------------------------------------------ */
/* CONFIG                                           */
/* ------------------------------------------------ */

const app = express();
const PORT = config.PORT;

// Behind reverse proxy (Portal / Nginx / Ingress) — trust X-Forwarded-* headers.
app.set("trust proxy", true);

/* ------------------------------------------------ */
/* MIDDLEWARE                                       */
/* ------------------------------------------------ */

// CORS: proxy-mode aware.
// If CORS_ORIGINS env var is NOT explicitly set → proxy mode assumed → allow all origins.
// If CORS_ORIGINS IS set → strict CSV whitelist.
// Blocked origins return 403 (callback(null,false)), NEVER 500 (never throw Error).
const CORS_ORIGINS_EXPLICIT = !!(process.env.CORS_ORIGINS || process.env.CORS_ORIGIN);
if (!CORS_ORIGINS_EXPLICIT) {
  console.warn("[CORS] CORS_ORIGINS not set — allowing all origins (proxy mode). Set CORS_ORIGINS=<comma-separated URLs> to enable strict whitelist.");
} else {
  console.log(`[CORS] Strict whitelist active: ${config.CORS_ORIGINS.join(", ")}`);
}

app.use(cors({
  origin: function (origin, callback) {
    // Always allow: no origin header (curl, healthchecks, server-to-server)
    if (!origin) return callback(null, true);

    // Always allow Chrome extensions (OES Crawler background service worker)
    if (origin.startsWith('chrome-extension://')) return callback(null, true);

    // Proxy mode: no explicit whitelist → allow all
    if (!CORS_ORIGINS_EXPLICIT) return callback(null, true);

    // Strict whitelist check
    if (config.CORS_ORIGINS.includes(origin)) return callback(null, true);

    // Blocked — 403, NOT 500: use callback(null, false), never throw Error
    console.warn(`[CORS] Blocked origin: ${origin} (not in whitelist: ${config.CORS_ORIGINS.join(", ")})`);
    callback(null, false);
  },
  credentials: true,
}));
app.use(express.json({ limit: "50mb" }));

app.use("/api/standalone-admin", standaloneAdminRoutes);
app.use("/api/standalone-identity", standaloneIdentityRoutes);
app.use("/api/auth/sso", ssoAuthRoutes);

/* ------------------------------------------------ */
/* STATIC FILES                                     */
/* Serve /uploads/* directly (images etc.)          */
/* ------------------------------------------------ */
// Uploaded files are user content: never let a browser sniff or execute them
// (e.g. an .html/.svg stored under a spoofed image Content-Type).
const SAFE_INLINE_UPLOAD_TYPES = /^\.(png|jpe?g|gif|webp|pdf)$/i;
app.use("/uploads", express.static(path.join(__dirname, "uploads"), {
  setHeaders(res, filePath) {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Security-Policy", "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox");
    if (!SAFE_INLINE_UPLOAD_TYPES.test(path.extname(filePath))) {
      res.setHeader("Content-Disposition", "attachment");
    }
  },
}));

/* ------------------------------------------------ */
/* ROUTES                                           */
/* ------------------------------------------------ */

// 1. Health + Metrics (proper route files with error handling)
app.use("/api/health", healthRoutes);
app.use("/api/metrics", metricsRoutes);
app.use("/api/market", marketRoutes);

// 2. Jarvis / ODIN GO
app.use("/api/jarvis-notifications", jarvisNotificationsRoutes);
app.use("/api/odin-go", odinGoRoutes);
app.use("/api/shift-handovers", shiftHandoverRoutes);
app.use("/api/team-handovers", teamHandoverRoutes);

// 7. User settings + meta
app.use("/api", userSettingsRoutes);

// 8. Activity log
app.use("/api/activity", activityRoutes);

// 9. Schedules
app.use("/api/schedules", schedulesRoutes);

// 10. Status
app.use("/api/status", statusRoutes);

// 13. Admin
app.use("/api/admin/users", adminUsersRoutes);

// 17. Statistics (shift hours)
app.use("/api/stats", statsRoutes);
app.use("/api/payroll", payrollRoutes);

// 17b. Holidays (public, for Schichtplan)
app.use("/api/holidays", holidaysRoutes);

// 18. Wellbeing
import wellbeingRoutes from "./routes/wellbeing.js";
app.use("/api/wellbeing", wellbeingRoutes);

// 19. Shift Validation
import shiftValidationRoutes from "./routes/shiftValidation.js";
app.use("/api/shiftValidation", shiftValidationRoutes);

// 20. Coverage & Skills
import coverageRoutes from "./routes/coverage.js";
app.use('/api/coverage', coverageRoutes);
// 21. Staffing
import staffingRoutes from "./routes/staffing.js";
app.use('/api/staffing', staffingRoutes);

// 22. Absences
import absencesRoutes from "./routes/absences.js";
import constraintsRoutes from "./routes/constraints.js";
import reportsRoutes from "./routes/reports.js";
import shiftplanDataRoutes from "./routes/shiftplanData.js"; // [NEW]

app.use('/api/absences', absencesRoutes);
app.use("/api/constraints", constraintsRoutes);
app.use("/api/reports", reportsRoutes);
app.use("/api/shiftplan", shiftplanDataRoutes); // [NEW]

// New modules
app.use("/api/competencies", competenciesRoutes);
app.use("/api/projects", projectsRoutes);
app.use("/api/app-settings", appSettingsRoutes);
app.use("/api/sse", sseRoutes);

// Attendance tracking (Kommen/Gehen)
import attendanceRoutes from "./routes/attendance.js";
app.use("/api/attendance", attendanceRoutes);

// Shiftplan Control Center (Draft generation, activation, Excel)
app.use("/api/shiftplan-control", shiftplanControlRoutes);
// Understaffing warnings + replacement candidates (second router on the same prefix;
// requests unmatched by the router above fall through to it)
import understaffingSuggestionsRoutes from "./routes/understaffingSuggestions.js";
app.use("/api/shiftplan-control", understaffingSuggestionsRoutes);

// Shift Configuration (definitions, rotation rules, fairness, exclusions, preferences)
app.use("/api/shift-config", shiftConfigRoutes);

// Feedback
app.use("/api/feedback", feedbackRoutes);

// Weekplan Roles (per-employee per-day role assignments)
import weekplanRolesRoutes from "./routes/weekplanRoles.js";
app.use("/api/weekplan-roles", weekplanRolesRoutes);

// Settings Audit Log
import settingsAuditRoutes from "./routes/settingsAudit.js";
app.use("/api/admin/settings-audit", settingsAuditRoutes);

// Polls / Umfragen
import pollsRoutes from "./routes/polls.js";
app.use("/api/polls", pollsRoutes);

// ODIN Operations (KPIs, Shift Handover, Escalations, Continuous
// Improvement, Weekly Actions, TV Display). Mount order matters: the more
// specific /admin and /display prefixes must be registered before the
// general /api/operations employee-read router.
import operationsAdminRoutes from "./routes/operationsAdmin.js";
import operationsDisplayRoutes from "./routes/operationsDisplay.js";
import operationsMeetingsRoutes from "./routes/operationsMeetings.js";
import operationsRoutes from "./routes/operations.js";
app.use("/api/operations/admin", operationsAdminRoutes);
app.use("/api/operations/display", operationsDisplayRoutes);
app.use("/api/operations/meetings", operationsMeetingsRoutes);
app.use("/api/operations", operationsRoutes);

/* ------------------------------------------------ */
/* GLOBAL ERROR HANDLER                             */
/* Catches express.json() SyntaxError (malformed    */
/* JSON body) and returns structured JSON 400       */
/* instead of Express's default HTML error page.   */
/* Also catches other unhandled route errors.       */
/* ------------------------------------------------ */
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, _next) => {
  // Body-parser SyntaxError (invalid JSON)
  if (err instanceof SyntaxError && err.status === 400 && "body" in err) {
    console.warn(`[BODY PARSE] Invalid JSON from ${req.ip} ${req.method} ${req.path}: ${err.message}`);
    return res.status(400).json({
      ok: false,
      error: "json_parse_error",
      hint: "Request body is not valid JSON. Ensure Content-Type: application/json and body is valid JSON.",
    });
  }
  // Generic fallback error handler
  const status = typeof err.status === "number" ? err.status : 500;
  console.error(`[ERROR HANDLER] ${req.method} ${req.path} → ${status}:`, err.message || err);
  return res.status(status).json({
    ok: false,
    error: err.message || "Internal Server Error",
  });
});

let serverInstance = null;

async function start() {
  // 1. DB Connection with retry/backoff (max 10 attempts, 5s apart ~50s total)
  let dbOk = false;
  const DB_MAX_RETRIES = 10;
  const DB_RETRY_DELAY_MS = 5_000;

  for (let attempt = 1; attempt <= DB_MAX_RETRIES; attempt++) {
    dbOk = await testConnection();
    if (dbOk) break;
    if (attempt < DB_MAX_RETRIES) {
      console.warn(`[STARTUP] DB not ready (attempt ${attempt}/${DB_MAX_RETRIES}). Retrying in ${DB_RETRY_DELAY_MS / 1000}s...`);
      await new Promise((r) => setTimeout(r, DB_RETRY_DELAY_MS));
    }
  }

  if (!dbOk) {
    console.error("!! [STARTUP] DB Connection Failed after all retries. Server starting in DEGRADED mode.");
  } else {
    // 2. Run migrations only if DB ok. A failing migration/seed must not kill
    //    the process (restart loop); stay up in degraded mode so /api/health
    //    and the logs remain reachable.
    try {
      await runMigrations();
      // 3. Ensure master account exists with recovery-safe credentials.
      await seedDefaultAdmin();
      // 3a. Explicitly requested deployment recovery for the embedded admin lock.
      await resetStandaloneAdminPasswordIfRequested();
    } catch (startupError) {
      console.error("!! [STARTUP] Migration/seed step failed. Continuing in DEGRADED mode:", startupError?.message || startupError);
    }
    // 4. Ensure shiftplan employees exist as SSO-only identities.
    try {
      const provisioningSummary = await provisionUsersFromShiftplan({ logger: console });
      console.log(
        `[STARTUP] User provisioning summary: ${provisioningSummary.created} created, ${provisioningSummary.updated} updated, ${provisioningSummary.skipped} skipped.`
      );
    } catch (provisioningError) {
      console.error("[STARTUP] Shiftplan user provisioning failed:", provisioningError?.message || provisioningError);
    }
  }

  // 3. Listen
  // Check if already listening (should not happen in this script structure but good for safety)
  if (serverInstance) {
    console.warn("!! [SERVER] Server already running. Ignoring duplicate start call.");
    return;
  }

  // Log cleanup job: delete activity_log entries older than configured retention days (runs every 6 hours)
  const LOG_CLEANUP_MS = 6 * 60 * 60 * 1000;
  async function cleanupOldLogs() {
    try {
      const { rows } = await dbQuery(
        `SELECT value FROM app_settings WHERE key = 'log_retention_days'`
      ).catch(() => ({ rows: [] }));
      const days = parseInt(rows[0]?.value || "90");
      const result = await dbQuery(
        `DELETE FROM activity_log WHERE ts < NOW() - INTERVAL '1 day' * $1`,
        [days]
      );
      if (result.rowCount > 0) {
        console.log(`[LOG CLEANUP] Deleted ${result.rowCount} old log entries (>${days} days).`);
      }
    } catch (e) { /* ignore – DB may be transiently unavailable */ }
  }
  setInterval(cleanupOldLogs, LOG_CLEANUP_MS);
  cleanupOldLogs();

  serverInstance = app.listen(PORT, "0.0.0.0", () => {
    console.log(`\n✅ [SERVER] PID: ${process.pid}`);
    console.log(`✅ [SERVER] Listening on http://0.0.0.0:${PORT}`);
    console.log(`   Health: http://localhost:${PORT}/api/health`);
    if (!dbOk) console.warn("   ⚠️  WARNING: Database is NOT connected.");
  });

  // 4. Error Handling (EADDRINUSE)
  serverInstance.on("error", (err) => {
    if (err.code === "EADDRINUSE") {
      console.error(`\n❌ [ODIN][SERVER] Port ${PORT} already in use (EADDRINUSE). Exiting.`);
      process.exit(1);
    } else {
      console.error("\n❌ [ODIN][SERVER] Server Error:", err);
      process.exit(1);
    }
  });

  // 5. Graceful Shutdown
  const shutdown = () => {
    console.log("\n[ODIN][SERVER] Shutting down...");
    serverInstance.close(() => {
      console.log("[ODIN][SERVER] Server closed.");
      process.exit(0);
    });
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

// A single stray rejection (e.g. a failed outbound call) must not take the whole
// service down. Log it and keep serving.
process.on("unhandledRejection", (reason) => {
  console.error("!! [PROCESS] Unhandled promise rejection:", reason);
});
process.on("uncaughtException", (err) => {
  console.error("!! [PROCESS] Uncaught exception:", err);
});

// Start the server
start().catch((err) => {
  console.error("!! [STARTUP] Fatal startup error:", err);
  process.exit(1);
});
