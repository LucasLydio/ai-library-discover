-- Run as schema owner after migration 007; no public/search role receives writes.
DO $$ BEGIN
  IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='catalog_curator') THEN CREATE ROLE catalog_curator NOLOGIN; END IF;
END $$;
GRANT USAGE ON SCHEMA public TO catalog_curator;
GRANT SELECT,INSERT ON books TO catalog_curator;
GRANT USAGE,SELECT ON SEQUENCE books_id_seq TO catalog_curator;
GRANT SELECT,INSERT,UPDATE ON catalog_import_jobs TO catalog_curator;
GRANT SELECT,INSERT ON catalog_import_items TO catalog_curator;
GRANT SELECT,UPDATE ON catalog_import_jobs TO book_indexer;
GRANT SELECT ON catalog_import_items TO book_indexer;
GRANT SELECT,INSERT,UPDATE ON catalog_index_usage TO book_indexer;
