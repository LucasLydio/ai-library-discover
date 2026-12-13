# Search relevance correction

## Root causes

1. The catalog held 94 books, but **87 were still pending indexing**. Search could only consider the original seven books. Displaying a new catalog entry did not make it semantically searchable.
2. Retrieval always returned the nearest five entries, even when candidates two through five were weak matches. Nearest-neighbor ranking does not imply that every neighbor is relevant.

## Changes

- Indexed the 87 pending books with the configured real embedding provider. All 94 books are now ready and use the same 1536-dimensional embedding model.
- Kept `text-embedding-3-small`; no fine-tuning, model retraining, keyword-only search, extra agents, or new provider permissions were necessary.
- Added a conservative retrieval selection policy: cosine similarity must be at least 0.30 and at least 75% of the best candidate's similarity. Return **up to** five matches, never pad with weaker entries. Similarity is not a confidence percentage.
- Added `no_match` separately from `not_indexed`, with a corresponding reader-facing message.
- Search responses now include index coverage. Results show how many books were actually searched, so future pending imports are not silently mistaken for searchable books.
- Added an explicitly local, bounded pending-index command and a local-only discovery reset tool. There is no public quota-reset endpoint.

## Observed results

For `i wanna know more about AI`, the live embeddings and local pgvector index return:

1. Artificial Intelligence: Foundations of Computational Agents (Third Edition) — 0.4504.
2. Deep Learning — 0.3639.
3. Interpretable Machine Learning — 0.3454.

The formal AI query still returns five closely matching AI/ML books. The Git query returns Pro Git alone rather than adding unrelated web/programming books. The startup query returns Entrepreneurship and Innovation Toolkit, The Lean Startup, and Zero to One. Unsupported bread-baking and romantic-fantasy requests return no match instead of unrelated technology titles.

## Evaluation boundaries

- [Ten regression probes and provisional catalog judgments](../data/search-probes.json).
- [Raw scores before relevance filtering](../data/evaluations/search-before-filtering.json): measured **after** all 94 books were indexed; not a historical seven-book baseline.
- [Results after filtering](../data/evaluations/search-after-filtering.json).

The cutoffs were calibrated on these probes. This is a small development/regression set with agent-authored relevance judgments, **not** an independent benchmark or a substitute for human evaluation. Conservative filtering can omit a useful related book; scores and cutoffs must be rechecked as the catalog/model changes. No claim of universally correct recommendations or calibrated confidence is made.

The first probe run made ten query-embedding requests. Query vectors were cached in ignored temporary files so repeated filtering checks made zero additional provider requests. The indexing job made 87 book-embedding requests. These maintenance requests use the provider account but do not consume reader discoveries. A separate explicit live-browser test uses one query request, followed by a local quota reset.

## Verification and maintenance

Unit checks verify no weak-result padding, out-of-catalog rejection, ordering, and bounded results. Real SQL integration checks distinguish no-match from unindexed results and verify coverage. Existing authentication, CSRF, shared-quota, concurrency, and failure tests continue to pass.

The local Docker image was rebuilt and restarted. A real signed-in browser test passed for the exact reported AI query and verified `94 of 94` coverage. After testing, the demo reader allowance was restored to **10 of 10**, with shared counters reset only in this single-account local database. Nine unit checks, database integration, security/concurrency checks, TypeScript validation and the container build passed.

```powershell
# Explicit paid maintenance: at most 100 unindexed/incompatible books in local DB.
npm run books:index:pending:local
# Explicit local reset: demo reader only; shared counters reset only if one account exists.
npm run reader:reset:local
# Paid only for uncached probe queries; reused vectors are local.
node db/probe-search-local.mjs
```

The reset tool validates loopback database host, local port and database name. It refuses to reset during active searches and leaves other readers' shared usage untouched when multiple accounts exist. It does not change passwords, API keys, book metadata, or cloud resources. Staging remains unchanged.
