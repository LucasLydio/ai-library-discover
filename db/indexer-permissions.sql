-- Run explicitly as an administrator after 004_embeddings.sql.
-- Group role only: no login, password, cloud IAM grants, or schema ownership.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='book_indexer') THEN
    CREATE ROLE book_indexer NOLOGIN;
  END IF;
END $$;
GRANT USAGE ON SCHEMA public TO book_indexer;
GRANT SELECT ON books TO book_indexer;
GRANT UPDATE (indexing_status, indexing_error) ON books TO book_indexer;
GRANT SELECT, INSERT, UPDATE ON book_embeddings TO book_indexer;
-- Administrator: GRANT book_indexer TO your_dedicated_indexer_login;
-- Never grant this role to the public website's book_reader login.
