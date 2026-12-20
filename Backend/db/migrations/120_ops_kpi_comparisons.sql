-- ------------------------------------------------------------
-- ODIN OPERATIONS – KPI-Vergleiche (Jahr vs. Jahr, Quartal vs. Quartal)
-- Rein additiv. Ein Vergleich legt zwei Zeiträume fest (A = Basis,
-- B = Vergleich). Die Werte werden zur Laufzeit aus den veröffentlichten
-- KPI-Werten berechnet, nicht gespeichert.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ops_kpi_comparisons (
  id           SERIAL PRIMARY KEY,
  name         VARCHAR(120)  NOT NULL,
  label_a      VARCHAR(60)   NOT NULL,
  start_a      DATE          NOT NULL,
  end_a        DATE          NOT NULL,
  label_b      VARCHAR(60)   NOT NULL,
  start_b      DATE          NOT NULL,
  end_b        DATE          NOT NULL,
  sort_order   INTEGER       NOT NULL DEFAULT 0,
  active       BOOLEAN       NOT NULL DEFAULT TRUE,
  created_by   VARCHAR(120)  NULL,
  created_at   TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  CHECK (end_a >= start_a),
  CHECK (end_b >= start_b)
);
CREATE TRIGGER trg_ops_kpi_comparisons_updated_at
  BEFORE UPDATE ON ops_kpi_comparisons
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
