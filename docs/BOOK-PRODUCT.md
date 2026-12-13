# Book discovery product brief

## Outcome

A reader describes a kind of book in natural language and receives real catalog books that fit. The first public release is discovery, not borrowing. Librarians supply catalog data through a validated CSV import command; the catalog starts empty. No generated or fictional book records are seeded.

## First usable release

- Import a CSV containing title, author, and description, with optional ISBN, subjects, language, publication year, cover URL, and source attribution.
- Reject invalid rows with line numbers; detect duplicates by source ID or ISBN when available. Re-importing the same file must not silently duplicate records.
- Generate embeddings for accepted books using a configured embedding provider. Track pending, ready, and failed indexing states and the model/version used.
- A reader submits a natural-language request. The backend embeds it, retrieves a bounded candidate set from PostgreSQL/pgvector, and asks Jev to rank that set. Only stored book IDs may be returned.
- Show recommendations and direct SSR book pages. Explain empty catalog, unindexed books, missing keys, provider timeout, and no suitable results.
- Store provider keys server-side. Local testing uses ignored environment variables; automated tests use mock providers.

## Deliberately later

Librarian dashboard, accounts, borrowing, reservations, notifications, agents, and a second cloud deployment. The first import is a command-line workflow. A full dashboard becomes worthwhile after the discovery loop is useful.

## Engineering decisions to evaluate

1. Candidate retrieval: use exact pgvector similarity initially. Measure recall and latency on the imported catalog before adding an approximate index.
2. Decision stage: compare vector-only ordering with Jev ranking on a human-labeled set of reader requests. Report relevance in the top five, latency, and cost. Do not assume Jev improves every query.
3. Failure behavior: if Jev fails, return vector-ranked candidates with a visible fallback label. If embedding fails, do not fabricate recommendations; show a useful error.
4. Data provenance: record where each book came from. Model-generated text cannot overwrite catalog facts.

## Milestones and gates

1. **Deployable shell:** book-branded Angular SSR page, health endpoint, container build, CI, Cloud Run staging deployment, logs and rollback instructions. The page honestly says the catalog is empty.
2. **Catalog:** additive migration, CSV import, validation, provenance, and direct SSR book pages. No existing event data is deleted; no book rows are seeded.
3. **Semantic retrieval:** pgvector extension, embeddings, indexing worker/command, exact vector query, local-key test, and empty/error states.
4. **Jev evaluation:** dedicated native API adapter, bounded candidate ranking, strict response validation, fallback, and benchmark cases judged by humans.
5. **Public release:** authentication for any librarian web workflow, usage limits, secrets, database backups, deployment smoke tests, and measured results in the README.

The first cloud deployment requires a GCP project ID, region, billing access, and authorization for the external deployment. Cloud SQL and AI-provider resources are introduced only when their respective milestones need them.
