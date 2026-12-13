# Recommendation feedback (local)

Readers can mark each returned book **Helpful** or **Not a fit**. Run a new discovery at http://localhost:8088/ to see the controls; results generated before this feature have no feedback search ID.

## Behavior

- Successful searches with results store a server-generated search ID, authenticated reader ID, original query, embedding model, retrieval-policy version and the actual returned books (slug, title, rank and similarity).
- Feedback records reference that search and one returned book. Changing a vote updates the existing record; repeated votes do not accumulate.
- Feedback does not call an AI provider, repeat the search or consume a discovery. It has separate rate and concurrency limits.
- Votes are evidence for later retrieval improvements, not automatic model training or immediate changes to ranking.
- No fake reviews or production votes are seeded. The aggregate report is empty until readers actually submit feedback.

## Security and retention

The feedback endpoint requires an authenticated session, matching Origin, JSON content and CSRF token. It validates the verdict and identifiers and only accepts books actually returned to that reader. Foreign, expired and unknown searches share the same not-found response. SQL values are parameterized.

The auth database role receives only the additional table and column permissions needed for history, voting and cleanup; it does not gain catalog editing or DDL privileges. Queries are private application data, not exposed by a public history endpoint. Avoid including personal or confidential information in reading requests.

Search history expires after 30 days. Expired searches immediately stop accepting votes. Deleting history cascades to its feedback. Physical cleanup runs at server startup, hourly while the process runs, and on successful nonempty searches. An offline or suspended process cannot guarantee deletion at the exact expiry instant; strict production deletion deadlines need a scheduled maintenance job.

## Local operations

For an existing local database, apply the additive migration before starting the updated app:

```powershell
npm.cmd run db:migrate:feedback:local
docker compose build app
docker compose up -d app
```

Fresh local reader setup also applies the migration and grants. Do not rerun reader setup just for this upgrade, because it rotates the database login password.

View real aggregate feedback without exporting reader identities or search text:

```powershell
npm.cmd run feedback:report:local
```

Definitions: [migration](../db/006_recommendation_feedback.sql), [role grants](../db/feedback-permissions.sql), [HTTP endpoints](../src/server/book-search.mjs) and [UI controls](../src/app/recommendation-feedback.ts).

## Verification

The existing [database integration suite](../tests/integration/reader-security.test.mjs) covers authentication, CSRF, Origin, ownership, returned-book validation, duplicate/update semantics, quota independence, expiration and cascade deletion using a temporary schema and stub embedding provider.

The [browser check](../tests/manual/feedback-ui-smoke.mjs) verifies successful saves, changing votes, duplicate-click suppression, recoverable errors, unchanged allowance and mobile touch targets using intercepted requests. Neither check makes paid AI calls or adds votes to the real catalog.

This feature is available in the local container only. Cloud staging has not been migrated or deployed. The independent relevance evaluation dataset was intentionally deferred at the user's request.
