BEGIN;
CREATE TABLE IF NOT EXISTS reader_accounts (
  id uuid PRIMARY KEY,
  email varchar(254) NOT NULL UNIQUE,
  password_hash text NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS reader_sessions (
  token_hash char(64) PRIMARY KEY,
  reader_id uuid NOT NULL REFERENCES reader_accounts(id) ON DELETE CASCADE,
  csrf_token char(64) NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS reader_sessions_expiry ON reader_sessions(expires_at);
CREATE TABLE IF NOT EXISTS ai_usage_buckets (
  key text NOT NULL,
  window_start bigint NOT NULL,
  used integer NOT NULL CHECK(used > 0),
  expires_at timestamptz NOT NULL,
  PRIMARY KEY(key,window_start)
);
CREATE TABLE IF NOT EXISTS ai_request_leases (
  id uuid PRIMARY KEY,
  operation text NOT NULL,
  principal text NOT NULL,
  expires_at timestamptz NOT NULL
);
COMMIT;
