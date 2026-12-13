BEGIN;
CREATE EXTENSION IF NOT EXISTS vector;
CREATE TABLE IF NOT EXISTS book_embeddings (
  book_id bigint PRIMARY KEY REFERENCES books(id) ON DELETE CASCADE,
  embedding vector(1536) NOT NULL,
  model text NOT NULL,
  content_hash char(64) NOT NULL,
  indexed_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE books ADD COLUMN IF NOT EXISTS indexing_error varchar(80);
CREATE OR REPLACE FUNCTION invalidate_book_embedding() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF ROW(NEW.title, NEW.author, NEW.description, NEW.subjects, NEW.language)
     IS DISTINCT FROM ROW(OLD.title, OLD.author, OLD.description, OLD.subjects, OLD.language) THEN
    DELETE FROM book_embeddings WHERE book_id=NEW.id;
    NEW.indexing_status := 'pending';
    NEW.indexing_error := NULL;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS books_embedding_invalidation ON books;
CREATE TRIGGER books_embedding_invalidation BEFORE UPDATE ON books
FOR EACH ROW EXECUTE FUNCTION invalidate_book_embedding();
COMMIT;
