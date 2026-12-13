-- Additive catalog migration. No book rows are seeded.
BEGIN;
CREATE TABLE IF NOT EXISTS books (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  slug text NOT NULL UNIQUE,
  import_key text NOT NULL UNIQUE,
  source_name varchar(120) NOT NULL,
  source_id varchar(300),
  title varchar(300) NOT NULL,
  author varchar(300) NOT NULL,
  description text NOT NULL,
  isbn13 char(13),
  subjects text[] NOT NULL DEFAULT '{}',
  language varchar(35),
  publication_year integer,
  cover_url text,
  source_url text,
  indexing_status text NOT NULL DEFAULT 'pending' CHECK (indexing_status IN ('pending', 'ready', 'failed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT books_publication_year_check CHECK (publication_year IS NULL OR publication_year BETWEEN 1000 AND 2100)
);
CREATE UNIQUE INDEX IF NOT EXISTS books_source_identity_unique ON books (source_name, source_id) WHERE source_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS books_isbn13_unique ON books (isbn13) WHERE isbn13 IS NOT NULL;
CREATE INDEX IF NOT EXISTS books_title_author_idx ON books (title, author);
COMMIT;
