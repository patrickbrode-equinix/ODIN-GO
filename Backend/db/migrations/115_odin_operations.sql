-- ============================================================
-- 115_odin_operations.sql
-- ODIN Operations: KPIs (manual), Shift Handover, Escalations,
-- Continuous Improvement, Weekly Actions, TV Display Config/Auth,
-- generic Operations audit log.
-- All tables use the ops_ prefix to avoid collisions with existing,
-- unrelated features (e.g. the existing simple `shift_handovers`
-- table, which this module does not replace or touch).
-- ============================================================

-- ------------------------------------------------------------
-- KPI definitions (admin-configurable, no hardcoded KPI list)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ops_kpi_definitions (
  id                    SERIAL PRIMARY KEY,
  key                   VARCHAR(64)   UNIQUE NOT NULL,
  name                  VARCHAR(160)  NOT NULL,
  short_label           VARCHAR(40)   NOT NULL,
  description           TEXT          NOT NULL DEFAULT '',
  category              VARCHAR(16)   NOT NULL CHECK (category IN ('operational','workforce')),
  location              VARCHAR(120),
  org_unit              VARCHAR(120),
  unit                  VARCHAR(24)   NOT NULL DEFAULT 'percent'
                          CHECK (unit IN ('percent','minutes','seconds','hours','count','per_hour','custom')),
  unit_label            VARCHAR(40),                      -- display label when unit = 'custom'
  data_type             VARCHAR(16)   NOT NULL DEFAULT 'decimal' CHECK (data_type IN ('integer','decimal')),
  decimals              SMALLINT      NOT NULL DEFAULT 1,
  min_value             NUMERIC,
  max_value             NUMERIC,                          -- NULL = uncapped (percent not necessarily <= 100)
  step                  NUMERIC       NOT NULL DEFAULT 1,
  target_value          NUMERIC,
  target_range_min      NUMERIC,
  target_range_max      NUMERIC,
  warning_threshold     NUMERIC,
  critical_threshold    NUMERIC,
  evaluation_direction  VARCHAR(20)   NOT NULL DEFAULT 'none'
                          CHECK (evaluation_direction IN ('higher_better','lower_better','target_range','exact_target','none')),
  reporting_interval    VARCHAR(16)   NOT NULL DEFAULT 'monthly'
                          CHECK (reporting_interval IN ('daily','weekly','monthly','quarterly','custom')),
  data_source           VARCHAR(16)   NOT NULL DEFAULT 'manual' CHECK (data_source IN ('manual','import','external_api')),
  responsible_user_id   INTEGER       REFERENCES users(id) ON DELETE SET NULL,
  visibility_extension  BOOLEAN       NOT NULL DEFAULT TRUE,
  visibility_web        BOOLEAN       NOT NULL DEFAULT TRUE,
  visibility_tv         BOOLEAN       NOT NULL DEFAULT TRUE,
  sort_order            INTEGER       NOT NULL DEFAULT 0,
  active                BOOLEAN       NOT NULL DEFAULT TRUE,
  archived_at           TIMESTAMPTZ,
  comment               TEXT,
  created_by            VARCHAR(120),
  updated_by            VARCHAR(120),
  created_at            TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ops_kpi_definitions_category ON ops_kpi_definitions(category);
CREATE INDEX IF NOT EXISTS idx_ops_kpi_definitions_active ON ops_kpi_definitions(active);

CREATE TRIGGER trg_ops_kpi_definitions_updated_at
  BEFORE UPDATE ON ops_kpi_definitions
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ------------------------------------------------------------
-- KPI values (historical, never overwritten; corrections create
-- a new row that supersedes the previous published one)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ops_kpi_values (
  id              SERIAL PRIMARY KEY,
  kpi_id          INTEGER       NOT NULL REFERENCES ops_kpi_definitions(id) ON DELETE CASCADE,
  period_type     VARCHAR(16)   NOT NULL CHECK (period_type IN ('day','week','month','quarter','custom')),
  period_start    DATE          NOT NULL,
  period_end      DATE          NOT NULL,
  value           NUMERIC,                                 -- NULL = "no data" (never silently 0)
  numerator       NUMERIC,
  denominator     NUMERIC,
  comment         TEXT,
  status          VARCHAR(16)   NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published')),
  data_source     VARCHAR(16)   NOT NULL DEFAULT 'manual' CHECK (data_source IN ('manual','import','external_api')),
  supersedes_id   INTEGER       REFERENCES ops_kpi_values(id) ON DELETE SET NULL,
  superseded_at   TIMESTAMPTZ,
  entered_by      VARCHAR(120)  NOT NULL,
  published_at    TIMESTAMPTZ,
  created_at      TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ops_kpi_values_kpi_period ON ops_kpi_values(kpi_id, period_type, period_start);
CREATE INDEX IF NOT EXISTS idx_ops_kpi_values_status ON ops_kpi_values(status);
-- Only one open draft per KPI/period at a time; published rows accumulate as history.
CREATE UNIQUE INDEX IF NOT EXISTS uk_ops_kpi_values_draft
  ON ops_kpi_values(kpi_id, period_type, period_start)
  WHERE status = 'draft';

CREATE TRIGGER trg_ops_kpi_values_updated_at
  BEFORE UPDATE ON ops_kpi_values
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ------------------------------------------------------------
-- Escalation levels (admin-configurable, e.g. T1/T2/T3)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ops_escalation_levels (
  id          SERIAL PRIMARY KEY,
  key         VARCHAR(32)   UNIQUE NOT NULL,
  label       VARCHAR(120)  NOT NULL,
  sort_order  INTEGER       NOT NULL DEFAULT 0,
  active      BOOLEAN       NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);
CREATE TRIGGER trg_ops_escalation_levels_updated_at
  BEFORE UPDATE ON ops_escalation_levels
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

INSERT INTO ops_escalation_levels (key, label, sort_order) VALUES
  ('t1', 'T1 – Shift / COPS',   1),
  ('t2', 'T2 – Site Ops',       2),
  ('t3', 'T3 – Management',     3)
ON CONFLICT (key) DO NOTHING;

-- ------------------------------------------------------------
-- Escalations
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ops_escalations (
  id                    SERIAL PRIMARY KEY,
  title                 VARCHAR(160)  NOT NULL,
  problem_description   TEXT          NOT NULL,
  support_needed        TEXT          NOT NULL DEFAULT '',
  category              VARCHAR(64),
  priority              VARCHAR(16)   NOT NULL DEFAULT 'normal' CHECK (priority IN ('normal','high','critical')),
  level_id              INTEGER       REFERENCES ops_escalation_levels(id) ON DELETE SET NULL,
  responsible_user_id   INTEGER       REFERENCES users(id) ON DELETE SET NULL,
  status                VARCHAR(20)   NOT NULL DEFAULT 'open'
                          CHECK (status IN ('open','awaiting_support','in_progress','resolved','closed')),
  next_update_due       TIMESTAMPTZ,
  target_date           DATE,
  visibility_extension  BOOLEAN       NOT NULL DEFAULT TRUE,
  visibility_web        BOOLEAN       NOT NULL DEFAULT TRUE,
  visibility_tv         BOOLEAN       NOT NULL DEFAULT FALSE, -- confidential by default, admin opts in
  created_by            VARCHAR(120)  NOT NULL,
  resolved_at           TIMESTAMPTZ,
  closed_at             TIMESTAMPTZ,
  created_at            TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ops_escalations_status ON ops_escalations(status);
CREATE INDEX IF NOT EXISTS idx_ops_escalations_level ON ops_escalations(level_id);

CREATE TRIGGER trg_ops_escalations_updated_at
  BEFORE UPDATE ON ops_escalations
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ------------------------------------------------------------
-- Continuous Improvement: idea categories (admin-extendable)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ops_idea_categories (
  id          SERIAL PRIMARY KEY,
  key         VARCHAR(32)   UNIQUE NOT NULL,
  label       VARCHAR(120)  NOT NULL,
  sort_order  INTEGER       NOT NULL DEFAULT 0,
  active      BOOLEAN       NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);
CREATE TRIGGER trg_ops_idea_categories_updated_at
  BEFORE UPDATE ON ops_idea_categories
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

INSERT INTO ops_idea_categories (key, label, sort_order) VALUES
  ('process',             'Process',             1),
  ('safety',               'Safety',              2),
  ('quality',               'Quality',             3),
  ('tools_it',             'Tools & IT',          4),
  ('workforce',             'Workforce',           5),
  ('customer_experience',  'Customer Experience', 6),
  ('other',                 'Other',               7)
ON CONFLICT (key) DO NOTHING;

-- ------------------------------------------------------------
-- Continuous Improvement: ideas
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ops_improvement_ideas (
  id                          SERIAL PRIMARY KEY,
  title                       VARCHAR(80)   NOT NULL,
  description                 VARCHAR(300)  NOT NULL,
  implementation_suggestion   VARCHAR(500)  NOT NULL,
  category_id                 INTEGER       REFERENCES ops_idea_categories(id) ON DELETE SET NULL,
  status                      VARCHAR(20)   NOT NULL DEFAULT 'new'
                                CHECK (status IN ('new','under_review','approved','in_progress','implemented','rejected','archived')),
  responsible_user_id         INTEGER       REFERENCES users(id) ON DELETE SET NULL,
  target_date                 DATE,
  comment                     TEXT,
  visibility_extension        BOOLEAN       NOT NULL DEFAULT TRUE,
  visibility_web              BOOLEAN       NOT NULL DEFAULT TRUE,
  visibility_tv                BOOLEAN       NOT NULL DEFAULT TRUE,
  created_by                   VARCHAR(120)  NOT NULL,
  created_at                   TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  updated_at                   TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ops_ideas_status ON ops_improvement_ideas(status);

CREATE TRIGGER trg_ops_improvement_ideas_updated_at
  BEFORE UPDATE ON ops_improvement_ideas
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE IF NOT EXISTS ops_idea_employees (
  idea_id   INTEGER NOT NULL REFERENCES ops_improvement_ideas(id) ON DELETE CASCADE,
  user_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (idea_id, user_id)
);

-- ------------------------------------------------------------
-- Shift Handover (structured; distinct from the existing simple
-- `shift_handovers` table used elsewhere in ODIN GO)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ops_shift_handovers (
  id                            SERIAL PRIMARY KEY,
  title                         VARCHAR(80)   NOT NULL,
  description                   VARCHAR(400)  NOT NULL,
  next_action                   VARCHAR(200)  NOT NULL,
  source_shift                  VARCHAR(64),
  target_shift                  VARCHAR(64),                 -- specific shift label, or 'all'
  category                      VARCHAR(40)   NOT NULL
                                  CHECK (category IN ('customer_operations','cross_connects','smart_hands',
                                    'trouble_tickets','projects','safety','site_operations','access','deliveries','general')),
  priority                      VARCHAR(16)   NOT NULL DEFAULT 'normal' CHECK (priority IN ('normal','high','critical')),
  responsible_user_id           INTEGER       REFERENCES users(id) ON DELETE SET NULL,
  status                        VARCHAR(16)   NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','resolved','archived')),
  valid_until                   TIMESTAMPTZ,                  -- NULL with keep_visible_until_resolved = never auto-expires
  keep_visible_until_resolved   BOOLEAN       NOT NULL DEFAULT FALSE,
  visibility_extension          BOOLEAN       NOT NULL DEFAULT TRUE,
  visibility_web                BOOLEAN       NOT NULL DEFAULT TRUE,
  visibility_tv                  BOOLEAN       NOT NULL DEFAULT TRUE,
  created_by                     VARCHAR(120)  NOT NULL,
  resolved_at                    TIMESTAMPTZ,
  created_at                     TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  updated_at                     TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ops_handovers_status ON ops_shift_handovers(status);
CREATE INDEX IF NOT EXISTS idx_ops_handovers_priority ON ops_shift_handovers(priority);

CREATE TRIGGER trg_ops_shift_handovers_updated_at
  BEFORE UPDATE ON ops_shift_handovers
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ------------------------------------------------------------
-- Weekly Actions
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ops_weekly_actions (
  id                     SERIAL PRIMARY KEY,
  title                  VARCHAR(120)  NOT NULL,
  description            TEXT          NOT NULL DEFAULT '',
  expected_result        TEXT          NOT NULL DEFAULT '',
  due_date               DATE          NOT NULL,
  reporting_period       VARCHAR(32),                        -- e.g. '2027-W05'
  priority               VARCHAR(16)   NOT NULL DEFAULT 'normal' CHECK (priority IN ('normal','high','critical')),
  status                 VARCHAR(16)   NOT NULL DEFAULT 'open'
                           CHECK (status IN ('open','in_progress','blocked','completed','cancelled')),
  completed_at           TIMESTAMPTZ,
  completion_comment     TEXT,
  visibility_extension   BOOLEAN       NOT NULL DEFAULT TRUE,
  visibility_web         BOOLEAN       NOT NULL DEFAULT TRUE,
  visibility_tv           BOOLEAN       NOT NULL DEFAULT TRUE,
  created_by              VARCHAR(120)  NOT NULL,
  created_at              TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  updated_at              TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ops_weekly_actions_status ON ops_weekly_actions(status);
CREATE INDEX IF NOT EXISTS idx_ops_weekly_actions_due ON ops_weekly_actions(due_date);

CREATE TRIGGER trg_ops_weekly_actions_updated_at
  BEFORE UPDATE ON ops_weekly_actions
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE IF NOT EXISTS ops_weekly_action_employees (
  action_id   INTEGER NOT NULL REFERENCES ops_weekly_actions(id) ON DELETE CASCADE,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (action_id, user_id)
);

-- ------------------------------------------------------------
-- TV Display configuration (profiles shared by one or more
-- physical displays) and the displays themselves (each with its
-- own revocable access token; never the admin login)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ops_display_profiles (
  id                          SERIAL PRIMARY KEY,
  name                        VARCHAR(120)  NOT NULL,
  slide_config                JSONB         NOT NULL DEFAULT '[]'::jsonb,
  refresh_interval_seconds    INTEGER       NOT NULL DEFAULT 60,
  max_entries_per_slide       INTEGER       NOT NULL DEFAULT 4,
  max_kpis_per_slide          INTEGER       NOT NULL DEFAULT 6,
  max_names_per_slide         INTEGER       NOT NULL DEFAULT 8,
  name_display_mode           VARCHAR(20)   NOT NULL DEFAULT 'first_last_initial'
                                CHECK (name_display_mode IN ('full','first_last_initial','initials','hidden')),
  show_clock                  BOOLEAN       NOT NULL DEFAULT TRUE,
  show_last_updated           BOOLEAN       NOT NULL DEFAULT TRUE,
  show_completed_entries      BOOLEAN       NOT NULL DEFAULT FALSE,
  show_historical_info        BOOLEAN       NOT NULL DEFAULT FALSE,
  empty_slide_behavior        VARCHAR(16)   NOT NULL DEFAULT 'skip' CHECK (empty_slide_behavior IN ('skip','show_message')),
  night_mode_config           JSONB,
  status_bar_config           JSONB         NOT NULL DEFAULT '{}'::jsonb,
  created_by                  VARCHAR(120),
  created_at                  TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  updated_at                  TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);
CREATE TRIGGER trg_ops_display_profiles_updated_at
  BEFORE UPDATE ON ops_display_profiles
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE IF NOT EXISTS ops_displays (
  id            SERIAL PRIMARY KEY,
  profile_id    INTEGER       REFERENCES ops_display_profiles(id) ON DELETE SET NULL,
  name          VARCHAR(120)  NOT NULL,
  location      VARCHAR(120),
  token_hash    VARCHAR(128)  NOT NULL UNIQUE,     -- sha256 hex of the opaque access token (never stored in clear)
  revoked_at    TIMESTAMPTZ,
  last_seen_at  TIMESTAMPTZ,
  created_by    VARCHAR(120),
  created_at    TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ops_displays_profile ON ops_displays(profile_id);

CREATE TRIGGER trg_ops_displays_updated_at
  BEFORE UPDATE ON ops_displays
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ------------------------------------------------------------
-- Generic Operations audit log (who changed what, when, from
-- what value to what value) — separate from `settings_audit`
-- because entries here need a structured entity reference and
-- JSONB before/after snapshots rather than single TEXT values.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ops_audit_log (
  id                   SERIAL PRIMARY KEY,
  domain               VARCHAR(40)   NOT NULL,   -- kpi_definition | kpi_value | escalation | idea | handover | weekly_action | display | display_profile
  entity_id            INTEGER,
  action                VARCHAR(32)   NOT NULL,   -- create | update | publish | status_change | delete | revoke
  actor                 VARCHAR(120)  NOT NULL,
  old_value             JSONB,
  new_value             JSONB,
  publication_status    VARCHAR(16),
  created_at            TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ops_audit_log_domain ON ops_audit_log(domain);
CREATE INDEX IF NOT EXISTS idx_ops_audit_log_entity ON ops_audit_log(domain, entity_id);
CREATE INDEX IF NOT EXISTS idx_ops_audit_log_created_at ON ops_audit_log(created_at);
