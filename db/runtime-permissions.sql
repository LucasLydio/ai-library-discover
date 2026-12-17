-- Stable NOLOGIN groups; bootstrap grants each group to a separate runtime login.
DO $$ BEGIN
  IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='catalog_auth') THEN CREATE ROLE catalog_auth NOLOGIN; END IF;
  IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='catalog_search') THEN CREATE ROLE catalog_search NOLOGIN; END IF;
END $$;
GRANT USAGE ON SCHEMA public TO catalog_auth,catalog_search;
GRANT SELECT ON books,book_embeddings TO catalog_search;
GRANT SELECT ON reader_accounts TO catalog_auth;
GRANT SELECT,INSERT,UPDATE,DELETE ON reader_sessions,ai_usage_buckets,ai_request_leases TO catalog_auth;
GRANT SELECT,INSERT,DELETE ON reader_searches TO catalog_auth;
GRANT SELECT,INSERT ON recommendation_feedback TO catalog_auth;
GRANT UPDATE(verdict,updated_at) ON recommendation_feedback TO catalog_auth;
