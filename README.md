# AI Library Discover

Discover real books by describing what you want to learn.

AI Library Discover is an Angular SSR application that combines a curated book catalog with natural-language semantic search. Readers can browse books without signing in, then sign in to find relevant titles and give feedback on the recommendations. Results come from stored catalog records—not invented books or AI-generated reading lists.

The deployed staging demo contains **94 indexed books**, spanning programming, design patterns, AI, clean code, software architecture and entrepreneurship. A fresh installation starts with an empty database; the included CSV files let you reproduce that catalog.

## Live demo

**[Open AI Library Discover](https://book-discovery-staging-bqgoeb6y7q-rj.a.run.app/)**

Catalog browsing and book pages are public. AI discovery requires a provisioned reader account; CSV import is administrator-only. Public registration and password recovery are not implemented. This is a bounded portfolio demonstration, not an unrestricted public AI service.

![Real semantic-search results in the deployed application. Account identifiers are hidden for the recording.](docs/images/discovery-preview.png)

## Features

- **Server-rendered catalog and book pages:** titles, authors, descriptions, subjects, covers and official reading/publisher links.
- **Natural-language discovery:** OpenAI embeddings and PostgreSQL/pgvector cosine retrieval over indexed book metadata.
- **Relevance filtering:** up to five results, without padding the list with weak matches; a dedicated empty state when no close match is found.
- **Protected reader access:** operator-provisioned accounts, password hashing, cookie-based sessions and sign-out.
- **Discovery allowance:** per-reader and shared daily quotas, rate/concurrency limits, and visible remaining allowance/reset time.
- **Recommendation feedback:** “Helpful / Not a fit” votes linked to the reader's actual search results. Changing a vote updates it; feedback uses no AI calls or discoveries.
- **Administrator CSV ingestion:** validated preview, duplicate detection, durable import jobs, bounded automatic indexing, progress and explicit retry. CLI tools also support catalog maintenance and explicit indexing.
- **Local Docker workflow:** one web container and a persistent PostgreSQL database, with an optional catalog-only mode that requires no AI key.
- **CI-gated GCP delivery:** Terraform-managed infrastructure, separate IAM identities, keyless GitHub authentication, candidate smoke checks and automatic image-only application releases.

Commercial books are catalog entries linking to official sources, not free downloads. Free-to-read titles link to their reading sources. Covers are referenced by external URLs and can depend on third-party availability.

## How discovery works

```text
Catalog maintenance
Admin CSV -> validate/preview -> confirm import -> durable queue
          -> bounded indexing worker -> PostgreSQL + pgvector

Reader discovery
Sign in -> describe a learning goal -> embed the query
        -> cosine retrieval over ready, compatible book embeddings
        -> relevance filter -> stored book records -> optional feedback
```

The default embedding model is `text-embedding-3-small`, using 1,536-dimensional vectors. Search embeds the request and retrieves existing records; there is no chat-generation or reranking model in the current book discovery flow. Similarity is a ranking signal, **not a confidence percentage**.

Importing metadata does not make provider calls. Indexing sends book metadata to OpenAI; eligible searches send the reader's request. Feedback is stored for analysis, not automatic model training or immediate ranking changes.

CLI imports and indexing remain available for controlled local maintenance. Queued cloud indexing runs through a scheduled worker, independently of web requests.

## Technology

| Layer | Implementation |
| --- | --- |
| Frontend | Angular 21, TypeScript, SCSS |
| Rendering and HTTP | Angular SSR with an Express 5 server |
| Storage | PostgreSQL 16 with pgvector |
| AI retrieval | OpenAI embeddings and exact cosine search |
| Authentication | scrypt password hashes and server-backed opaque sessions |
| Local runtime | Node.js 22, npm and Docker Compose |
| Verification | Node test runner, Angular/Vitest and Playwright |
| Cloud runtime | Cloud Run web service and jobs, Cloud SQL and Artifact Registry |
| Infrastructure and delivery | Terraform, GitHub Actions and Workload Identity Federation |

## Prerequisites

- **Node.js 22.22.3** (the version used by Docker and CI) and npm.
- Docker Desktop with Docker Compose **2.24 or newer** for optional environment-file support.
- An OpenAI API key with available API credit **only for indexing and AI search**. Catalog browsing/import does not require one.

Commands below use PowerShell and run from the project root. After cloning your repository, open its `ai-library-discover` directory and install dependencies:

```powershell
npm ci
```

### 1. Start the local database

```powershell
docker compose up -d db
```

The local database is `library` at `127.0.0.1:5434`. Compose initializes the book and embedding schemas on a new volume. Its public development-only credentials must not be reused in production.

For an existing volume that predates those schemas, apply the additive migrations:

```powershell
$env:DATABASE_URL = 'postgresql://library:library-local-only@127.0.0.1:5434/library'
npm run db:migrate:books
npm run db:migrate:embeddings
```

### 2. Import the included catalog

A fresh database contains no books. Import all three datasets to reproduce the current 94-title catalog:

```powershell
$env:DATABASE_URL = 'postgresql://library:library-local-only@127.0.0.1:5434/library'

npm run books:import -- data/free-tech-books.csv --source 'Official free tech books'
npm run books:import -- data/open-tech-books.csv --source 'Open Textbook Library'
npm run books:import -- data/focused-books.csv --source 'Verified Author and Publisher Catalog'
```

These imports add seven original titles, 72 Open Textbook Library titles and 15 focused additions. Repeating the same imports skips duplicates. No embeddings are included in the repository; imported books need indexing before semantic search can find them.

### 3. Choose a runtime mode

#### Option A: catalog only—no API key

```powershell
docker compose up --build -d app
```

Open **[http://localhost:8088](http://localhost:8088/)** to browse the catalog and individual books. With no generated AI runtime configuration, discovery is disabled.

If you previously enabled AI mode, Compose will reuse the ignored `.env.compose` overrides. This option describes a fresh catalog-only setup, not a switch that disables an existing AI configuration.

#### Option B: authenticated AI discovery

First create a local, ignored `.env.indexing` file with the following contents, replacing the key placeholder privately:

```dotenv
OPENAI_API_KEY=YOUR_LOCAL_API_KEY
EMBEDDING_MODEL=text-embedding-3-small
INDEX_MAX_BOOKS=20
```

Provision separate local indexer and read-only search database logins:

```powershell
node db/setup-local-indexer.mjs
```

The helper applies the local migrations and writes generated `INDEX_DATABASE_URL` and `SEARCH_DATABASE_URL` values into `.env.indexing` without displaying them.

Index the imported books explicitly:

```powershell
npm run books:index
```

This command makes paid embedding requests, processing at most `INDEX_MAX_BOOKS` books per invocation. Repeat it until the catalog is ready; unchanged ready books are skipped. With a limit of 20, a fresh 94-book catalog needs five successful invocations. Provider failures stop the run; review the failure before retrying manually.

Then create the local reader/authentication configuration and prepare the container runtime:

```powershell
npm run web:setup:local
npm run web:docker:prepare
docker compose up --build -d app
```

Open **[http://localhost:8088](http://localhost:8088/)**, sign in using the locally generated credentials in `.env.reader`, and try a request such as:

> I want a beginner-friendly introduction to artificial intelligence.

The reader setup applies the authentication and feedback migrations. It creates the demo reader if absent and preserves an existing reader password.

**Setup helpers rotate database login passwords.** Run them for initial setup or intentional rotation, not every restart. After rotation or an API-key change, regenerate `.env.compose` and recreate the app container with `docker compose up -d app`.

### Existing setup: restart or rebuild

```powershell
docker compose up -d
# After application changes:
docker compose up --build -d app
```

No import or indexing is needed just to rebuild the UI. Compose uses a stable project name, `book-discovery-local`, so the folder rename does not create a different database volume. `docker compose down` preserves data; **`docker compose down -v` deletes the database volume**.

## Develop with the web process on the host

After completing the AI configuration above, you can run the production SSR build directly on Node while PostgreSQL stays in Docker:

```powershell
docker compose stop app
docker compose up -d db
npm run build
npm run web:local
```

Open **http://localhost:8088**. The launcher reads the local indexing/web configuration and passes only runtime credentials to the web process. Stop it before restarting the app container; both use port 8088.

For Angular development with live reload, `npm start` starts the Angular development server. The documented full-stack discovery workflow above uses the built Express/SSR server; do not assume the Angular development server provides the same API runtime.

The project folder/product is named **AI Library Discover**. Internal Angular targets, package identifiers and build output still use `angular-rendering-lab` to keep existing server, Docker and test paths consistent.

## Import your own books

Use a UTF-8 CSV with these columns:

| Columns | Rules |
| --- | --- |
| `title`, `author`, `description` | Required |
| `source_id` | Optional; use a stable identifier across updates |
| `isbn` | Optional ISBN-10 or ISBN-13; validated and normalized to ISBN-13 |
| `subjects` | Optional semicolon-separated subjects |
| `language`, `publication_year` | Optional language and year metadata |
| `cover_url`, `source_url` | Optional HTTPS URLs |

```powershell
$env:DATABASE_URL = 'postgresql://library:library-local-only@127.0.0.1:5434/library'
npm run books:import -- ./my-books.csv --source 'My Library' --dry-run
npm run books:import -- ./my-books.csv --source 'My Library'
```

Validation reports invalid rows and writes nothing if any row fails. Files are limited to 20 MB. Existing records are not silently overwritten; use `--update-metadata` or `--update-covers` intentionally. Duplicate detection uses source identity, ISBN, or a title/author/year fingerprint. Keep source labels and IDs consistent across imports.

Metadata changes invalidate embeddings; cover-only changes do not. After importing or updating metadata, run `npm run books:index` to process pending/failed records. The local-only `npm run books:index:pending:local` is an alternative with a fixed limit of **100 books**, independent of `INDEX_MAX_BOOKS`, and also makes paid calls.

Inspect readiness using a database client:

```sql
SELECT indexing_status, count(*) FROM books GROUP BY indexing_status;
SELECT model, count(*) FROM book_embeddings GROUP BY model;
```

A visible catalog record is not necessarily searchable: it needs a ready embedding for the configured model. The catalog endpoint currently returns at most 100 books plus the total count; pagination is not implemented.

## Useful commands

| Command | Purpose |
| --- | --- |
| `npm run books:search -- "I want to learn Git"` | Local semantic CLI search; can make one paid embedding call and has no web account quotas |
| `npm run feedback:report:local` | Aggregate real votes without exporting reader identities or query text |
| `npm run reader:reset:local` | Explicit local discovery-counter reset for development |
| `npm run db:migrate:feedback:local` | Upgrade an existing local auth database for feedback without rotating its login |
| `docker compose ps` | Inspect container status |
| `docker compose logs --tail 100 app` | Inspect application logs |
| `docker compose stop` | Stop the stack without deleting its data |

## Configuration, quotas and privacy

[.env.example](.env.example) documents shareable placeholders. It is not loaded automatically by every command; follow the specific file/launcher instructions above.

| Local file | Purpose |
| --- | --- |
| `.env.indexing` | Provider key, model, job bound, indexer and read-only search credentials |
| `.env.web` | Authentication DB credentials and daily quota configuration |
| `.env.reader` | Generated local demo reader email/password |
| `.env.compose` | Generated container runtime secrets; excludes indexer credentials and reader password |

These files are ignored by Git and excluded from the image build context. Keys stay server-side; never put them in frontend code or commit private configuration. Consult the [GitHub publication check](docs/GITHUB-PUBLICATION-CHECK.md) before publishing.

Default web discovery limits are **10 calls per reader per UTC day** and **50 globally**, with additional minute and concurrency limits. For local development, change `AI_READER_DAILY_LIMIT` / `AI_GLOBAL_DAILY_LIMIT` in `.env.web`, then regenerate the container configuration. Cloud runtime limits are managed through reviewed Terraform changes. Allowance is reserved before a provider call; provider failures are not refunded. Web quotas do not cover manual indexing, CLI searches or all infrastructure costs.

Sessions use HttpOnly, SameSite=Strict cookies, CSRF protection and configured-Origin checks. Production HTTPS adds Secure cookies. Reader accounts are operator-provisioned; public self-registration and password recovery are not implemented.

Nonempty successful searches store the query and returned books for feedback. Search history expires after 30 days, with startup/hourly/request-driven cleanup; votes are deleted with their search history. Do not enter confidential information in search requests. See the [feedback guide](docs/RECOMMENDATION-FEEDBACK.md) for exact retention behavior.

## HTTP endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/health` | Process liveness; not a database-readiness check |
| GET | `/api/books` | Catalog records and total count |
| GET | `/api/books/:slug` | One stored book |
| GET | `/books/:slug` | Server-rendered book page |
| GET | `/api/reader/session` | Feature availability and current reader/quota state |
| POST | `/api/reader/login` | Reader sign-in |
| POST | `/api/reader/logout` | Revoke the current session |
| POST | `/api/reader/search` | Authenticated natural-language discovery |
| POST | `/api/reader/feedback` | Rate a book actually returned to that reader |

Reader POST endpoints exist when AI discovery is enabled; logout, search and feedback require a session-bound CSRF token. Book data comes from PostgreSQL: an empty connected database returns an empty catalog, while an unavailable database returns `503`, not fabricated records.

## Verification

Fast checks that do not make paid provider calls:

```powershell
npm run lint
npm run test:catalog
npm test -- --watch=false
npm run build
```

Database integration suites require initialized **disposable test databases**, not a production database:

```powershell
# Replace with your disposable PostgreSQL/pgvector database URL.
$env:DATABASE_URL = 'postgresql://TEST_USER:TEST_PASSWORD@localhost:5432/TEST_DATABASE'
$env:INDEX_TEST_DATABASE_URL = $env:DATABASE_URL
npm run db:init
npm run test:integration
npm run test:security
npm run test:indexing
```

Database-dependent suites skip tests when the required connection variables are absent. Integration embedding providers are test fixtures, not paid OpenAI calls.

For end-to-end tests, build first, initialize the disposable database, install Chromium with `npx playwright install chromium`, then run `npm run test:e2e`. The [CI workflow](.github/workflows/ci.yml) provisions its own pgvector database and checks unit tests, types, the build, integration tests, browser tests and the Docker image.

Additional scripts under [tests/manual/](tests/manual/) cover layout, quota and feedback states. Some intercept API requests; others make real paid searches. Read each script before running it.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Empty catalog after first start | Import the CSV files; Docker does not seed books automatically |
| Books browse correctly but do not appear in discovery | Check indexing status and embedding model; run the explicit indexer |
| Discovery is disabled | Complete AI setup, generate `.env.compose`, then recreate the app container |
| Sign-in/search fails after rotating credentials | Regenerate `.env.compose`; rebuild/recreate or restart the appropriate runtime |
| Port 8088 is occupied | Stop either the standalone `web:local` process or the Compose app |
| Origin/CSRF errors | Open exactly `http://localhost:8088` for the generated local configuration, then sign in again |
| Provider error | Check key/credit/network and sanitized error codes; do not print or share secret files |
| `/health` works but catalog returns `503` | Check database connectivity, migrations and runtime credentials |

## Project layout

| Location | Contents |
| --- | --- |
| [src/app/](src/app/) | Angular catalog, search, sessions, quotas and feedback UI |
| [src/server.ts](src/server.ts) | Express APIs and Angular SSR host |
| [src/server/](src/server/) | Protected discovery, reader security and feedback endpoints |
| [db/](db/) | SQL migrations, CSV import, embedding jobs and local setup helpers |
| [data/](data/) | Curated catalog CSVs and provenance |
| [tests/](tests/) | Unit, integration, end-to-end and manual checks |
| [deploy/](deploy/) | Image-release workflow commands, runtime host handling and smoke checks |
| [infra/](infra/) | Terraform roots, scoped IAM, remote-state setup and infrastructure operations |
| [docs/](docs/) | Architecture, implementation notes and operational guides |

## Deployment status and next steps

The staging deployment serves the 94-book catalog with authenticated semantic search, recommendation feedback and the protected [administrator import workflow](docs/ADMIN-IMPORT.md). Imports use a durable queue and a scheduled, separately privileged indexing worker.

The [application CI workflow](.github/workflows/ci.yml) checks tests, types, production builds, browser behavior and the container image. After main passes, it releases that verified image through keyless GCP authentication, executes the migration job, updates the worker and verifies a no-traffic web candidate before promoting traffic. See the [deployment guide](docs/GCP-AUTO-DEPLOY.md) for release and rollback boundaries.

[Terraform](infra/README.md) owns resource configuration, IAM, identities, secret references, limits and scheduling. Application releases update images and traffic without rewriting those settings. The [infrastructure workflow](.github/workflows/infrastructure.yml) validates PRs without cloud credentials, automatically plans on protected main, and requires approval before applying infrastructure changes. No-change plans skip apply.

Private inputs, credentials, state and full plans are not committed or published as public CI artifacts. A fresh clone still requires its own authorized GCP configuration and secret values; local setup helpers target the Compose database, not staging.

Remaining work includes reader provisioning/recovery improvements, migration version tracking, monitoring alerts and restore exercises, plus independent human-labeled relevance evaluation. Reranking/Jev remains deferred; the current relevance regression probes are not an independent benchmark.

Legacy event functionality remains in the source for migration history. Local Compose enables `BOOK_ONLY=true`, blocking legacy routes/APIs; it is not part of the book discovery product.

## Further reading

- [Product brief](docs/BOOK-PRODUCT.md)
- [Catalog expansion and verification](docs/CATALOG-EXPANSION.md)
- [Focused book additions](docs/FOCUSED-CATALOG-ADDITIONS.md)
- [Indexing implementation](docs/SPRINT-1.md)
- [Local semantic search](docs/LOCAL-SEMANTIC-SEARCH.md)
- [Protected web discovery and quotas](docs/SPRINT-2.md)
- [Search relevance correction](docs/SEARCH-RELEVANCE-FIX.md)
- [Recommendation feedback](docs/RECOMMENDATION-FEEDBACK.md)

Some linked sprint documents retain historical milestone notes; the setup flow and deployment summary above describe the current local and staging implementation.
