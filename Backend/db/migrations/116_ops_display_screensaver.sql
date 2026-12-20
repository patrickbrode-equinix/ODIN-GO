-- 116: Bildschirmschoner-Modus fuer TV-Anzeige (additiv, nicht destruktiv)
ALTER TABLE ops_display_profiles
  ADD COLUMN IF NOT EXISTS screensaver_mode VARCHAR(16) NOT NULL DEFAULT 'off';

ALTER TABLE ops_display_profiles
  DROP CONSTRAINT IF EXISTS ops_display_profiles_screensaver_mode_check;

ALTER TABLE ops_display_profiles
  ADD CONSTRAINT ops_display_profiles_screensaver_mode_check
  CHECK (screensaver_mode IN ('off','when_empty','always'));
