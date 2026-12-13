BEGIN;
CREATE TABLE IF NOT EXISTS reader_searches (
  id uuid PRIMARY KEY,
  reader_id uuid NOT NULL REFERENCES reader_accounts(id) ON DELETE CASCADE,
  query varchar(500) NOT NULL CHECK(char_length(query) BETWEEN 3 AND 500),
  model varchar(200) NOT NULL,
  policy_version integer NOT NULL,
  result_slugs text[] NOT NULL CHECK(cardinality(result_slugs) BETWEEN 1 AND 5),
  result_snapshot jsonb NOT NULL CHECK(jsonb_typeof(result_snapshot)='array'),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now()+interval '30 days'
);
CREATE INDEX IF NOT EXISTS reader_searches_expiry ON reader_searches(expires_at);
CREATE INDEX IF NOT EXISTS reader_searches_reader ON reader_searches(reader_id,created_at);
CREATE TABLE IF NOT EXISTS recommendation_feedback (
  search_id uuid NOT NULL REFERENCES reader_searches(id) ON DELETE CASCADE,
  book_slug varchar(100) NOT NULL,
  verdict text NOT NULL CHECK(verdict IN ('helpful','not_fit')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(search_id,book_slug)
);
COMMIT;
