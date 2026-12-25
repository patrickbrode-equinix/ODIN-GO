-- ============================================================
-- 124_retire_short_night_shift.sql
-- The short night shift (NK, "Kurze Nachtschicht") is no longer planned.
-- No plan, no shift definition and no column is deleted: old plans stay readable, NK counts as a night shift there.
--
-- People with the short night model get the regular seven-night block. Their own upper limit was entered in steps of
-- short blocks (6 / 12 / 18 nights); below seven no night block would be possible any more, so it is raised to the next
-- full block (7 / 14 / 21). The previous values are kept in shiftplan_short_night_archive.
-- ============================================================

CREATE TABLE IF NOT EXISTS shiftplan_short_night_archive (
  user_id              INT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  night_model          VARCHAR(16) NOT NULL,
  max_nights_per_month INT,
  archived_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO shiftplan_short_night_archive (user_id, night_model, max_nights_per_month)
SELECT user_id, night_model, max_nights_per_month
  FROM employee_preferences
 WHERE night_model = 'SHORT'
ON CONFLICT (user_id) DO NOTHING;

UPDATE employee_preferences
   SET max_nights_per_month = CASE
         WHEN max_nights_per_month > 0 THEN LEAST(CEIL(max_nights_per_month / 7.0)::int * 7, 21)
         ELSE max_nights_per_month
       END,
       night_model = 'SEVEN_DAY'
 WHERE night_model = 'SHORT';

UPDATE shift_definitions SET is_active = FALSE WHERE UPPER(code) = 'NK' AND is_active = TRUE;

UPDATE shift_rotation_rules
   SET short_night_mode_enabled = FALSE, night_planning_mode = 'SEVEN_DAY_ONLY'
 WHERE short_night_mode_enabled = TRUE OR night_planning_mode <> 'SEVEN_DAY_ONLY';
