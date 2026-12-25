/* ------------------------------------------------ */
/* WELLBEING & FAIRNESS ROUTES                      */
/* Persistent storage in DB (wellbeing_metrics)     */
/* ------------------------------------------------ */

import express from "express";
import db from "../db.js";
import { requireAuth } from "../middleware/authMiddleware.js";
import { requirePageAccess } from "../middleware/requirePageAccess.js";
import { currentShiftCode } from "../lib/legacyShiftCodes.js";
import { parseMonthLabel } from "../lib/monthParser.js";

const router = express.Router();

/* ------------------------------------------------ */
/* CONFIG                                           */
/* ------------------------------------------------ */

// GET /api/wellbeing/config
router.get("/config", requireAuth, async (req, res) => {
    try {
        const result = await db.query(
            `SELECT * FROM wellbeing_config WHERE scope = 'global'`
        );
        if (result.rows.length === 0) {
            // Return defaults if not set
            return res.json({
                night_threshold: 4,
                weekend_threshold: 2,
                streak_threshold: 7,
            });
        }
        res.json(result.rows[0]);
    } catch (err) {
        console.error("WELLBEING CONFIG ERROR:", err);
        res.status(500).json({ error: "Failed to fetch config" });
    }
});

// POST /api/wellbeing/config
router.post("/config", requireAuth, requirePageAccess("settings", "write"), async (req, res) => {
    const { night_threshold, weekend_threshold, streak_threshold } = req.body;
    try {
        await db.query(
            `
      INSERT INTO wellbeing_config (scope, night_threshold, weekend_threshold, streak_threshold)
      VALUES ('global', $1, $2, $3)
      ON CONFLICT (scope) DO UPDATE
      SET night_threshold = EXCLUDED.night_threshold,
          weekend_threshold = EXCLUDED.weekend_threshold,
          streak_threshold = EXCLUDED.streak_threshold,
          updated_at = NOW(),
          updated_by = $4
      `,
            [night_threshold || 4, weekend_threshold || 2, streak_threshold || 7, req.user?.displayName || "System"]
        );
        res.json({ success: true });
    } catch (err) {
        console.error("WELLBEING CONFIG UPDATE ERROR:", err);
        res.status(500).json({ error: "Failed to update config" });
    }
});

/* ------------------------------------------------ */
/* METRICS (GET & COMPUTE)                          */
/* ------------------------------------------------ */

// GET /api/wellbeing/metrics?year=2026&month=2
// Always calculated from the current shift plan, so later plan changes are never missing.
// Stored values are only used for months whose plan no longer exists.
router.get("/metrics", requireAuth, async (req, res) => {
    const year = Number(req.query.year);
    const month = Number(req.query.month);
    if (!year || !month) return res.status(400).json({ error: "Missing year/month" });

    try {
        const live = await calculateMetrics(db, year, month);
        if (live.length > 0) return res.json(live);
        const result = await db.query(
            `SELECT * FROM wellbeing_metrics WHERE year = $1 AND month = $2`,
            [year, month]
        );
        res.json(result.rows);
    } catch (err) {
        console.error("WELLBEING METRICS ERROR:", err);
        res.status(500).json({ error: "Failed to fetch metrics" });
    }
});

const DEFAULT_THRESHOLDS = { night_threshold: 4, weekend_threshold: 2, streak_threshold: 7 };
const NOT_WORKING = new Set(["FS", "ABW", "K", "U", "OFF", "URLAUB", "KRANK", "VACATION", "SICK", "S", "SEMINAR"]);

/** Values of one employee for one month; `days` maps the day of the month to the shift code. */
export function metricsOfMonth(days, year, month, config = DEFAULT_THRESHOLDS) {
    let nightCount = 0, weekendCount = 0, earlyCount = 0, lateCount = 0, currentStreak = 0, maxStreak = 0;
    const daysInMonth = new Date(year, month, 0).getDate();
    for (let day = 1; day <= daysInMonth; day++) {
        const shift = currentShiftCode(String(days[day] || "").trim().toUpperCase());
        const isWork = Boolean(shift) && !NOT_WORKING.has(shift);
        currentStreak = isWork ? currentStreak + 1 : 0;
        maxStreak = Math.max(maxStreak, currentStreak);
        if (!isWork) continue;
        if (shift === "N") nightCount++;
        if (shift.startsWith("E")) earlyCount++;
        if (shift.startsWith("L")) lateCount++;
        if ([0, 6].includes(new Date(year, month - 1, day).getDay())) weekendCount++;
    }
    let score = 0;
    if (nightCount > config.night_threshold) score += (nightCount - config.night_threshold) * 10;
    if (weekendCount > config.weekend_threshold) score += (weekendCount - config.weekend_threshold) * 5;
    if (maxStreak > config.streak_threshold) score += (maxStreak - config.streak_threshold) * 5;
    return { night_count: nightCount, weekend_count: weekendCount, early_count: earlyCount, late_count: lateCount, max_streak: maxStreak, score };
}

async function calculateMetrics(client, year, month) {
    const configRes = await client.query(`SELECT * FROM wellbeing_config WHERE scope = 'global'`);
    const config = configRes.rows[0] || DEFAULT_THRESHOLDS;
    const monthRows = await client.query(`SELECT DISTINCT month FROM shifts WHERE month LIKE $1`, [`%${year}`]);
    const labels = monthRows.rows.map((row) => String(row.month || "")).filter((label) => {
        const parsed = parseMonthLabel(label);
        return parsed?.year === year && parsed?.month === month;
    });
    if (labels.length === 0) return [];
    const { rows } = await client.query(`SELECT employee_name, day, shift_code FROM shifts WHERE month = ANY($1::text[])`, [labels]);
    const byEmployee = new Map();
    for (const row of rows) {
        if (!byEmployee.has(row.employee_name)) byEmployee.set(row.employee_name, {});
        byEmployee.get(row.employee_name)[row.day] = row.shift_code;
    }
    return [...byEmployee].map(([employee_name, days]) => ({
        employee_name, year, month,
        ...metricsOfMonth(days, year, month, config),
        details: { nightThreshold: config.night_threshold },
    }));
}

/** Stores the calculated values (history for months whose plan is removed later). */
router.post("/compute", requireAuth, async (req, res) => {
    const { year, month } = req.body;
    const yearNum = Number(year);
    const monthNum = Number(month);

    if (!yearNum || !monthNum) return res.status(400).json({ error: "Invalid year/month" });

    const client = await db.connect();
    try {
        const metrics = await calculateMetrics(client, yearNum, monthNum);
        await client.query("BEGIN");
        for (const entry of metrics) {
            await client.query(
                `
            INSERT INTO wellbeing_metrics
              (employee_name, year, month, night_count, weekend_count, early_count, late_count, max_streak, score, details)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
            ON CONFLICT (employee_name, year, month)
            DO UPDATE SET
              night_count = EXCLUDED.night_count,
              weekend_count = EXCLUDED.weekend_count,
              early_count = EXCLUDED.early_count,
              late_count = EXCLUDED.late_count,
              max_streak = EXCLUDED.max_streak,
              score = EXCLUDED.score,
              details = EXCLUDED.details,
              updated_at = NOW()
            `,
                [entry.employee_name, yearNum, monthNum, entry.night_count, entry.weekend_count, entry.early_count, entry.late_count, entry.max_streak, entry.score, JSON.stringify(entry.details)]
            );
        }

        await client.query("COMMIT");
        res.json({ success: true, count: metrics.length });

    } catch (err) {
        await client.query("ROLLBACK").catch(() => {});
        console.error("WELLBEING COMPUTE ERROR:", err);
        res.status(500).json({ error: "Computation failed" });
    } finally {
        client.release();
    }
});

export default router;
