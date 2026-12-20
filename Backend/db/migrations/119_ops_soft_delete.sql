-- ------------------------------------------------------------
-- ODIN OPERATIONS – Soft delete für veröffentlichte KPI-Werte
-- Rein additiv: keine Daten werden gelöscht oder umgeschrieben.
-- Entwürfe werden hart gelöscht; veröffentlichte Werte erhalten
-- nur einen Zeitstempel, damit supersedes_id-Ketten intakt bleiben.
-- Alle Lesepfade filtern deleted_at IS NULL.
-- ------------------------------------------------------------
ALTER TABLE ops_kpi_values ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ NULL;

CREATE INDEX IF NOT EXISTS idx_ops_kpi_values_active
  ON ops_kpi_values(kpi_id, period_type, period_start)
  WHERE deleted_at IS NULL;
