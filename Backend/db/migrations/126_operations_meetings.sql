-- ============================================================
-- 126_operations_meetings.sql
-- Additive only.
-- Meeting notes in Operations: a topic belongs to the day of the meeting. Below it stand the contributions
-- (who said what) and later updates. The TV shows a topic only when somebody has switched that on.
-- ============================================================

CREATE TABLE IF NOT EXISTS ops_meeting_topics (
  id                 BIGSERIAL PRIMARY KEY,
  meeting_date       DATE         NOT NULL,
  title              VARCHAR(160) NOT NULL,
  status             VARCHAR(20)  NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done')),
  visibility_tv      BOOLEAN      NOT NULL DEFAULT FALSE,
  created_by_user_id INTEGER      REFERENCES users(id) ON DELETE SET NULL,
  created_by         VARCHAR(160) NOT NULL,
  created_at         TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ops_meeting_entries (
  id                 BIGSERIAL PRIMARY KEY,
  topic_id           BIGINT       NOT NULL REFERENCES ops_meeting_topics(id) ON DELETE CASCADE,
  kind               VARCHAR(20)  NOT NULL DEFAULT 'statement' CHECK (kind IN ('statement', 'update')),
  speaker_user_id    INTEGER      REFERENCES users(id) ON DELETE SET NULL,
  speaker_name       VARCHAR(160) NOT NULL,
  body               TEXT         NOT NULL,
  created_by_user_id INTEGER      REFERENCES users(id) ON DELETE SET NULL,
  created_by         VARCHAR(160) NOT NULL,
  created_at         TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  edited_at          TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_ops_meeting_topics_date ON ops_meeting_topics (meeting_date DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_ops_meeting_entries_topic ON ops_meeting_entries (topic_id, id);
