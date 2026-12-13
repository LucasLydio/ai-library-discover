# Sprint 1: catalog indexing

## Implemented, not yet deployed

- Additive [pgvector migration](../db/004_embeddings.sql): 1536-dimensional vectors, model identifier, input hash, timestamp, indexing errors. No generated catalog data.
- Metadata changes invalidate vectors transactionally; changing a cover does not.
- [Indexer](../db/index-books.mjs): dedicated connection string, session lock, bounded sequential requests, timeout, fail-fast behavior, explicit retries on next run, skip unchanged ready books, re-index when model identifier changes. Concurrent metadata edits cannot publish stale vectors.
- [OpenAI adapter](../db/embedding-provider.mjs): `text-embedding-3-small` by default, real API key required, strict vector validation. No mock provider available in product commands; tests inject synthetic vectors only.
- Import remains opt-in for overwrites: `--update-metadata` updates existing matching import keys; `--update-covers` updates only covers. Keep `source_id` stable across edits. Changing identity fields without a source ID may create another record. ISBN/source identity collisions remain skips; they are not merged automatically.
- Local Compose and CI use a pgvector PostgreSQL 16 image. Existing volumes are not deleted and initialization scripts do not rerun automatically.

## Local steps

1. Start Docker Desktop, then `docker compose up -d db`. Back up an existing database before changing its image. Never use `down -v` to upgrade it.
2. In PowerShell set the migration administrator connection, then run:

```powershell
$env:DATABASE_URL = 'postgresql://library:library-local-only@127.0.0.1:5434/library'
npm run db:migrate:books
npm run db:migrate:embeddings
npm run books:import -- data/free-tech-books.csv --source 'Official free tech books' --dry-run
npm run books:import -- data/free-tech-books.csv --source 'Official free tech books'
```

3. As a PostgreSQL administrator, apply [indexer-permissions.sql](../db/indexer-permissions.sql). Create a separate LOGIN role and grant it `book_indexer`. Set its password through `psql`'s interactive `\password`, not a committed SQL file:

```sql
CREATE ROLE library_indexing_job LOGIN;
GRANT book_indexer TO library_indexing_job;
```

```text
\password library_indexing_job
```

The indexer can read catalog data, write embeddings and indexing status, but cannot edit book descriptions, delete books, or perform DDL. It does not own tables. Keep the public website login read-only. Local Compose still uses its existing development administrator login for the app; do not copy that configuration to cloud.

4. Create ignored `.env.indexing` with `INDEX_DATABASE_URL`, `OPENAI_API_KEY`, `EMBEDDING_MODEL=text-embedding-3-small`, and `INDEX_MAX_BOOKS=20`, using the examples in [.env.example](../.env.example). Supply your own key locally; never send it in chat. The command loads this file automatically on Node 22.
5. Run `npm run books:index`. The first run makes paid API calls; unchanged ready books are skipped on repeat runs. Failed rows are eligible on the next manual invocation. Raising `INDEX_MAX_BOOKS` is explicit; there is no automatic endless retry loop.
6. Inspect status through your database client:

```sql
SELECT indexing_status, count(*) FROM books GROUP BY indexing_status;
SELECT model, count(*) FROM book_embeddings GROUP BY model;
```

The adapter follows the [official embeddings API](https://developers.openai.com/api/reference/resources/embeddings/methods/create). Book metadata is sent to that provider; source text is never executed as instructions. Keys are not needed by the public catalog and no key has been deployed.

## Verification and release gates

```powershell
npm run test:catalog
npm run lint
# A disposable pgvector test database only; fixtures live in a temporary schema.
$env:INDEX_TEST_DATABASE_URL = 'postgresql://library:library-local-only@127.0.0.1:5434/library'
npm run test:indexing
```

The integration suite checks real SQL, repeat runs, provider failure/retry, model changes, and invalidation/concurrent edits with a test-only provider. It skips without INDEX_TEST_DATABASE_URL. CI supplies that variable and the pgvector service.

Local unit tests, TypeScript checks, and the production build passed. After Docker Desktop was restarted, the database integration suite passed against a disposable pgvector PostgreSQL 16 container (one integration test, zero skips). It verified migration execution, repeat-run skipping, metadata invalidation, provider failure/retry, model changes, and stale-result protection. The subsequent real-provider smoke test passed after billing activation (see below). No staging migration or deployment was performed.

Before calling Sprint 1 complete:

- Real API smoke test passed after billing activation: one book (Pro Git, Second Edition) indexed locally with text-embedding-3-small; stored vector has 1536 dimensions and status ready. The library_indexing_job identity was verified unable to delete books or edit descriptions, while allowed to update indexing status. No key or vector values were logged. Remaining catalog indexing is still manual and bounded.
- Verify least-privilege indexer execution in the target database.
- Expand the seven-book catalog with human-verified source attribution; import only metadata that the librarian has reviewed. No invented records or automatic scraping have been added.
- Apply the migration as an administrator in staging and provision a separate indexing identity. Preserve the website's read-only login. Keep indexing keys out of the web service; a later Cloud Run Job can use its own identity and Secret Manager access.

AI search is deliberately not public in this sprint. Account quotas, atomic global AI-call allowances, and abuse tests belong to Sprint 2 before exposing it.
