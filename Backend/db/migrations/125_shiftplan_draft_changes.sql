-- ============================================================
-- 125_shiftplan_draft_changes.sql
-- Additive only.
-- Everybody in the team may improve a draft. Every changed cell is recorded with the person who changed it,
-- so a change can be understood and taken back. change_group joins the cells that were saved in one step.
-- ============================================================

CREATE TABLE IF NOT EXISTS shiftplan_draft_changes (
  id                 BIGSERIAL PRIMARY KEY,
  draft_id           INTEGER      NOT NULL REFERENCES shiftplan_drafts(id) ON DELETE CASCADE,
  change_group       UUID         NOT NULL,
  employee_name      VARCHAR(160) NOT NULL,
  day                SMALLINT     NOT NULL CHECK (day BETWEEN 1 AND 31),
  previous_code      VARCHAR(20)  NOT NULL DEFAULT '',
  new_code           VARCHAR(20)  NOT NULL DEFAULT '',
  changed_by_user_id INTEGER      REFERENCES users(id) ON DELETE SET NULL,
  changed_by_name    VARCHAR(160) NOT NULL,
  created_at         TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_shiftplan_draft_changes_draft ON shiftplan_draft_changes (draft_id, id DESC);
