-- Additive migration; administrator privileges must be granted explicitly.
BEGIN;
ALTER TABLE reader_accounts ADD COLUMN IF NOT EXISTS is_admin boolean NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS catalog_import_jobs (
  id uuid PRIMARY KEY,
  created_by uuid NOT NULL REFERENCES reader_accounts(id),
  request_key uuid NOT NULL,
  payload_hash char(64) NOT NULL,
  source_name varchar(120) NOT NULL,
  state text NOT NULL DEFAULT 'queued' CHECK(state IN ('queued','running','completed','failed')),
  inserted integer NOT NULL DEFAULT 0 CHECK(inserted BETWEEN 0 AND 100),
  skipped integer NOT NULL DEFAULT 0 CHECK(skipped BETWEEN 0 AND 100),
  attempts integer NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 3),
  error_code text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(created_by,request_key)
);
CREATE TABLE IF NOT EXISTS catalog_import_items (
  job_id uuid NOT NULL REFERENCES catalog_import_jobs(id) ON DELETE CASCADE,
  book_id bigint NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  PRIMARY KEY(job_id,book_id)
);
CREATE INDEX IF NOT EXISTS catalog_import_queue ON catalog_import_jobs(created_at) WHERE state IN ('queued','running');
CREATE TABLE IF NOT EXISTS catalog_index_usage (
  day date PRIMARY KEY,
  used integer NOT NULL CHECK(used>0)
);
COMMIT;
