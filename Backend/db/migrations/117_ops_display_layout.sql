-- 117: TV-Layout (Zonen, Teilungen, eigene Slide-Zeiten je Zone). Additiv, nicht destruktiv.
-- NULL = bisheriges Verhalten (eine Vollbild-Rotation aus slide_config).
ALTER TABLE ops_display_profiles
  ADD COLUMN IF NOT EXISTS layout_config JSONB;
