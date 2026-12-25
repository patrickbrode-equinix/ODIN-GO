-- ============================================================
-- 123_planning_limits_and_staffing_targets.sql
-- Additive only.
--  * shiftplan_employee_limits: individual limits per employee (quotas, barred shifts, weekend exception)
--  * target_count: optional target staffing between the existing minimum and maximum (NULL = no target)
-- The general optimisation settings live in app_settings (key 'shiftplan.optimization', JSON). No row is created
-- here: without a row the documented defaults of lib/optimizationSettings.js apply.
-- ============================================================

CREATE TABLE IF NOT EXISTS shiftplan_employee_limits (
  user_id     INT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  limits      JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_by  VARCHAR(160),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE staffing_rules      ADD COLUMN IF NOT EXISTS target_count INT;
ALTER TABLE staffing_day_limits ADD COLUMN IF NOT EXISTS target_count INT;
