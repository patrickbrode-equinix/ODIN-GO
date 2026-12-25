-- ============================================================
-- 121_shift_wish_periods_and_week_exceptions.sql
-- Additive only. Existing wishes keep their meaning: the defaults below mean "no such wish".
--
-- shift_quotas            { "night": { "period": "month"|"quarter", "amount": n }, "late": { ... } }
--                         One entry per shift type, so a monthly and a quarterly wish can never count side by side.
-- week_preferences        { "<Monday YYYY-MM-DD>": { preferred_shifts, unwanted_shifts, blocked_days, weekend } }
--                         The Monday is the key, so a week that crosses two months exists exactly once.
-- weekend_late_preferred  "If I work on a weekend, I prefer the late shift."
-- ============================================================

ALTER TABLE employee_preferences
  ADD COLUMN IF NOT EXISTS shift_quotas JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE employee_preferences
  ADD COLUMN IF NOT EXISTS week_preferences JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE employee_preferences
  ADD COLUMN IF NOT EXISTS weekend_late_preferred BOOLEAN NOT NULL DEFAULT FALSE;
