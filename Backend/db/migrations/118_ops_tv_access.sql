-- ------------------------------------------------------------
-- ODIN OPERATIONS – zentrale TV-Passwortauthentifizierung
-- Ersetzt die bisherigen Display-Tokens als Zugangsweg zum TV.
-- Rein additiv: bestehende Tabellen (ops_displays, Profile, KPIs …)
-- bleiben unverändert erhalten.
-- ------------------------------------------------------------

-- Genau eine Zeile (id = 1): zentrales TV-Passwort (bcrypt-Hash) und TV-Einstellungen.
-- Die Zeile wird beim ersten Zugriff mit dem Standardpasswort "root" angelegt
-- (siehe services/operationsTvAccess.js).
CREATE TABLE IF NOT EXISTS ops_tv_settings (
  id                        SMALLINT     PRIMARY KEY CHECK (id = 1),
  password_hash             TEXT         NOT NULL,
  is_default_password       BOOLEAN      NOT NULL DEFAULT TRUE,
  password_changed_at       TIMESTAMPTZ,
  enabled                   BOOLEAN      NOT NULL DEFAULT TRUE,
  refresh_interval_seconds  INTEGER      CHECK (refresh_interval_seconds IS NULL OR refresh_interval_seconds BETWEEN 10 AND 3600),
  profile_id                INTEGER      REFERENCES ops_display_profiles(id) ON DELETE SET NULL,
  updated_by                VARCHAR(120),
  updated_at                TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- Persistente TV-Sitzungen. Im Cookie steht nur ein Zufallswert; gespeichert wird dessen SHA-256-Hash.
CREATE TABLE IF NOT EXISTS ops_tv_sessions (
  id            SERIAL       PRIMARY KEY,
  token_hash    CHAR(64)     NOT NULL UNIQUE,
  created_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  expires_at    TIMESTAMPTZ  NOT NULL,
  last_seen_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ops_tv_sessions_expires ON ops_tv_sessions(expires_at);
