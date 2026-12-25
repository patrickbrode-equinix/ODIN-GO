-- ============================================================
-- 122_special_planning_rules.sql
-- Binding planning rules for single employees (additive).
-- rule_type 'monthly_block': N complete Monday-Friday weeks of config.block_shift per calendar month,
-- all other regular weekdays config.base_shift, no regular weekend duty.
-- The person is identified by user_id; employee_name is only the fallback until the account exists.
-- ============================================================

CREATE TABLE IF NOT EXISTS shiftplan_special_rules (
  id            SERIAL PRIMARY KEY,
  rule_key      VARCHAR(80) UNIQUE,
  user_id       INT REFERENCES users(id) ON DELETE SET NULL,
  employee_name VARCHAR(160) NOT NULL,
  rule_type     VARCHAR(40) NOT NULL DEFAULT 'monthly_block',
  config        JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_system     BOOLEAN NOT NULL DEFAULT FALSE,
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  note          TEXT,
  created_by    VARCHAR(160) NOT NULL DEFAULT 'system',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by    VARCHAR(160),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_shiftplan_special_rules_user ON shiftplan_special_rules (user_id);

-- The account is linked only when the match is unambiguous (spellings Hadic / Hadzic / Hadžić).
INSERT INTO shiftplan_special_rules (rule_key, user_id, employee_name, rule_type, config, is_system, note, created_by)
SELECT
  'armin-hadic-monthly-l2',
  CASE WHEN COUNT(*) = 1 THEN MIN(matches.id) ELSE NULL END,
  CASE WHEN COUNT(*) = 1 THEN MIN(matches.plan_name) ELSE 'Armin Hadic' END,
  'monthly_block',
  '{"block_shift":"L2","base_shift":"E1","blocks_per_month":1,"allow_weekend":false}'::jsonb,
  TRUE,
  'Feste Regel: je Kalendermonat genau eine vollständige Woche L2 (Mo-Fr), sonst E1, kein regulärer Wochenenddienst.',
  'migration-122'
FROM (
  SELECT u.id,
         COALESCE(NULLIF(TRIM(u.provisioned_employee_name), ''), NULLIF(TRIM(CONCAT_WS(' ', u.first_name, u.last_name)), ''), 'Armin Hadic') AS plan_name
    FROM users u
   WHERE u.is_root = FALSE
     AND LOWER(CONCAT_WS(' ', u.first_name, u.last_name, u.provisioned_employee_name)) LIKE '%armin%'
     AND LOWER(CONCAT_WS(' ', u.first_name, u.last_name, u.provisioned_employee_name)) ~ 'had(z|ž)?i(c|ć|č)'
) AS matches
ON CONFLICT (rule_key) DO NOTHING;
