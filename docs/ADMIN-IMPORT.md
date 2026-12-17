# Administrator CSV import and automatic indexing

The portfolio scope is CSV upload, preview, confirmation, bounded automatic indexing,
status and explicit retry. There is no public registration, arbitrary file storage,
catalog editor or institutional borrowing integration.

## Local setup

Complete the existing indexing and reader setup in the [README](../README.md) first.
The helpers below target only the original local Compose database on port 5434.
They must never be pointed at a cloud database. Worktrees do not automatically have
the ignored configuration files from the original checkout; configure them privately.

```powershell
npm run admin:setup:local
npm run web:docker:prepare
docker compose --profile admin up --build -d app worker
```

The explicit admin setup creates `admin@example.test` only if absent, preserving an
existing password and privileges. Credentials for a newly created account are in
ignored `.env.admin-reader`. It does not promote ordinary reader accounts. It rotates
the local curator database password, so regenerate Compose configuration afterward.
The worker receives only its indexing credentials and provider key; the web container
does not receive the indexing login or migration credentials.

Visit `/admin/books`, sign in, supply a source label and choose a CSV. Required columns
are `title,author,description`; the existing optional CSV columns remain supported.
Preview is read-only and makes no provider calls. Confirmation commits new catalog
records and job items in the same transaction. Duplicate records are skipped, not
overwritten or automatically reindexed. Only new records from that job are indexed.

For host development, `npm run web:local` reads optional `.env.admin`. Run the worker
separately with `npm run catalog:worker:local`. This makes real paid embedding calls.
The ignored `.env.worker` contains a snapshot of the indexing key/login; rerun admin
setup and Compose preparation after intentional key/indexer rotation. Do not rerun
setup on every restart.

## Limits and recovery

- Maximum 1 MB CSV, 100 books; JSON transport is capped at 2 MB.
- CSV validation applies field lengths, ISBN checks and HTTPS URL requirements.
- At most five queued/running imports; administrator POST requests are limited to
  ten per administrator and twenty globally per minute, backed by PostgreSQL.
- A persistent request UUID makes retransmission idempotent. A UUID reused with a
  different payload is rejected. Queue admission is serialized across web instances.
- One worker processes the queue at a time, independently of web request lifetimes.
  A session advisory lock prevents overlapping executions. A later worker resumes
  an interrupted running job, skipping compatible embeddings already saved.
- The default worker allowance is 100 provider calls per UTC day, configurable as
  `INDEX_DAILY_LIMIT` (1–1000). It is separate from reader discovery quotas. Reservations
  happen before provider calls and are not refunded on failure. Manual CLI indexing
  is **not** covered by this allowance; only the queued worker is.
- Provider failures stop the current job and expose only sanitized error codes.
  Retry is explicit, with at most three attempts per job. After daily exhaustion,
  wait until midnight UTC before retrying. Indexing is not promised to be immediate.
- Import history shows the latest twenty jobs. Durable metadata is retained; no
  scheduled import-history deletion or account-deletion workflow is implemented.

The server requires enabled accounts with `is_admin=true`, checked against the
database on every admin request. Reader cookie, Origin and CSRF protections apply;
the upload is authenticated before its JSON body is buffered. SQL is parameterized
and Angular renders imported text through escaped interpolation. Uploaded URLs are
not fetched by the import server. No model-generated SQL, commands or HTML execute.

The curator database role can insert catalog entries and queue jobs, not edit
accounts or embeddings. The worker can update indexing fields and embeddings, not
titles or account privileges. The separate migration identity owns schema changes.
Administrators remain trusted to upload authorized, accurate catalog metadata.

## Verification

```powershell
# A disposable PostgreSQL/pgvector database only; never production.
$env:INDEX_TEST_DATABASE_URL = 'postgresql://TEST_USER:TEST_PASSWORD@localhost:5432/TEST_DATABASE'
npm run test:admin
npm run lint
npm run build
npm run test:e2e
```

Integration tests exercise actual restricted database roles, ownership checks,
malicious metadata, validation, idempotency, daily reservations, failure/retry,
disabled accounts and interrupted-job recovery. The browser tests cover the mobile
upload/preview/confirmation/retry experience and escaped malicious titles. All new
tests use synthetic embedding providers or intercepted requests, never paid calls.
