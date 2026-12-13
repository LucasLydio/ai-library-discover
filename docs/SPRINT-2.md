# Sprint 2: protected local web discovery

## Implemented and verified locally

- Natural-language discovery at the top of the existing book homepage, with sign-in and useful error/empty states.
- Administrator-created reader accounts; no self-registration, shared browser API key, or fabricated recommendations.
- Separate database identities for authentication, read-only retrieval, and indexing. No cloud resources changed.
- Salted scrypt password hashes (N=32768,r=8,p=3), opaque 256-bit session cookies, hashed session tokens in PostgreSQL, eight-hour expiry, session rotation on login, revocation on logout, and enabled-account checks.
- HttpOnly, SameSite=Strict cookies; HTTPS uses Secure and a __Host- prefix. HTTP is allowed only on loopback origins outside Cloud Run.
- Exact configured Origin checks, JSON-only POST bodies capped at 4 KB, and session-bound CSRF tokens on search/logout. Sessions/credentials are never stored in browser localStorage or SSR transfer state.
- Shared PostgreSQL counters and leases enforce the following defaults across instances and changing IP addresses:

| Operation | Limit |
| --- | --- |
| AI search, all accounts | 50 calls per UTC day |
| AI search, each reader | 10 calls per UTC day |
| AI search, all accounts | 10 calls per fixed minute |
| AI search, each reader | 3 calls per fixed minute |
| Concurrent AI searches | 2 globally, 1 per reader |
| Login attempts, all identities | 20 per fixed minute |
| Login attempts, normalized email | 5 per fixed 15-minute window |
| Concurrent password verification | 2 globally, 1 per normalized email |

These limits use fixed windows, not sliding windows. Near a window boundary, traffic can use both windows' allowances. Defaults can be tuned after measurement; they are intentionally conservative for a small demonstration.

The daily AI limits can be configured with AI_GLOBAL_DAILY_LIMIT and AI_READER_DAILY_LIMIT. A transaction-level advisory lock and conditional counter updates reserve allowance **before** calling the provider. Provider failures are not refunded. The allowance covers web embedding calls, not manual indexing, CLI searches, database costs or all cloud spending. Login throttling is not keyed only by IP. HTTP 429 stops excess work; provider/DB failures fail closed.

Leases expire after 60 seconds to recover from a crashed process. The provider timeout is 15 seconds, SQL statements time out after five seconds, and there is no automatic provider retry. Expired sessions/counters/leases are pruned during normal requests.

## Test it yourself

The demo is currently available at http://localhost:8088/ while the local server is running.

1. Open ignored [.env.reader](../.env.reader) locally for the generated email/password. These are local demo credentials only. Do not commit, screenshot, or publish the file.
2. Open the homepage, expand **Sign in to use AI discovery**, and sign in.
3. Try: "I want a beginner-friendly book about automating everyday tasks with Python".
4. The verified first match is **Automate the Boring Stuff with Python (Third Edition)**. Each search makes one paid embedding call.
5. Sign out when finished. Anonymous visitors can still browse SSR book pages.

Restart workflow:

```powershell
docker compose up -d db
# Only for first setup or intentional local auth-DB password rotation:
npm run web:setup:local
npm run build
npm run web:local
```

The local launcher binds to 127.0.0.1:8088 and reads the embedding key/read-only database URL from ignored [.env.indexing](../.env.indexing), and authentication settings from ignored [.env.web](../.env.web). It does not pass indexing credentials or the generated reader password into the web process. Always open **http://localhost:8088**, matching PUBLIC_ORIGIN. The Compose app container is not configured for AI search; do not start that app on the same port while this launcher is running.

The local setup helper creates the reader only if absent. It preserves an existing reader password; it rotates only the local authentication database login password and rewrites .env.web. Never use these local setup helpers against staging.

## Verification

- Six catalog/provider unit tests passed.
- Real PostgreSQL/pgvector indexing/retrieval integration passed.
- Security integration passed: anonymous access denied, foreign Origin rejected, missing CSRF rejected, invalid input causes no provider call, session expiration/logout, quotas shared across accounts/IP headers, and provider failures sanitized and charged against allowance.
- Twenty concurrent quota reservations with a limit of three admitted exactly three; independent concurrency-lease rejection was also verified.
- Production build and TypeScript checks passed.
- The opt-in [browser smoke test](../tests/manual/reader-browser-smoke.mjs) passed real sign-in/search, mobile layout at 390 pixels, session restoration and logout. It makes one paid request and is not run in CI.

```powershell
# Disposable database or isolated test schemas only:
$env:INDEX_TEST_DATABASE_URL = 'postgresql://library:library-local-only@127.0.0.1:5434/library'
npm run test:security
npm run test:indexing
npm run test:catalog
npm run lint
```

## Discovery UI and quota feedback update

The homepage now uses a generated library-photo hero and a compact natural-language input instead of a large textarea. Suggested prompts fill the input only; they never trigger a paid request. Search results include real catalog covers, subjects, and a clearly distinguished closest match. The [hero asset notes](../public/images/README.md) record the generation method and prompt.

Signed-in readers see actual **remaining / daily limit** and a remaining-allowance progress bar, reset time in their browser's time zone, and low/empty states. Daily shared exhaustion is reported separately, so personal remaining allowance is not mistaken for service availability. GET session, login, search success and failed/quota-limited search responses carry fresh database quota snapshots. Daily 429 responses include an accurate Retry-After instead of always saying 60 seconds. The UI refreshes on focus and once a minute, with no provider calls.

Backend tests cover initial quota, decrement, failed-call accounting, personal exhaustion, shared exhaustion and reset metadata. The real browser smoke test checks prompt selection does not spend allowance and a search decrements it by exactly one. The UI-only quota test mocks empty, low and shared-exhausted snapshots without modifying real counters or spending API credit.

```powershell
# Running local web server required; no paid calls:
node tests/manual/quota-ui-smoke.mjs
```

## Public deployment boundary

### Simplified discovery layout

The search is now a rounded input with a 46px icon-only submit control, followed by a compact suggested-request list. Sign-out and account identity are in the header, backed by shared client session state. The daily allowance is a separate right-hand card on desktop and stacks below search on mobile. Recommendation covers fill their entire panels using proportional `object-fit: cover`, with no padded thumbnail frame; cropping is intentional rather than stretching the artwork.

After Docker recovered, the local catalog returned 200 with all seven books. TypeScript checks and the no-cost browser checks passed for desktop/mobile layout, the header sign-out, quota position and states, full-panel cover sizing, and clearing results on sign-out. All reader/search/logout test requests were intercepted; no model requests or real quota writes occurred during this UI verification.

```powershell
node tests/manual/discovery-layout-smoke.mjs
node tests/manual/quota-ui-smoke.mjs
```

## Cloud release status

### Protected local Docker container

The web container can now run the protected discovery UI, not just the public catalog:

```powershell
npm run web:docker:prepare
docker compose up --build -d app
```

The prepare command reads the existing local indexing/web configuration and writes ignored `.env.compose` with only the runtime credentials needed by the web app. It rewrites the two local database addresses to `db:5432` for the Compose network. It never includes indexing credentials or the demo reader password. The file is excluded from Docker build context, Git, and GCP source uploads. Regenerate it after rotating local credentials or the provider key.

Compose loads a catalog-only development fallback first and then the protected runtime overrides if `.env.compose` exists. Only runtime environment variables receive the key; no secrets are baked into the image. The public address remains http://localhost:8088/. Preserve the existing volume; never run `down -v` just to update the UI. Stop the standalone `web:local` server before starting the container on the same port.

The AI feature defaults **off** unless ENABLE_AI_SEARCH=true. No staging migration, secret upload, or deployment was performed.

Remaining work: a reviewed cloud release of the authentication migration, cloud-scoped identities/secrets, HTTPS configuration and rollback checks; reader provisioning/recovery or a managed identity-provider migration; edge bot protection and load-balancer ingress restrictions for broad public access; monitoring and a larger human-labeled relevance evaluation. These application limits limit AI calls but do not eliminate distributed denial of service or guarantee availability under attack. Cloud Armor/CAPTCHA have not been configured.

Password and session decisions follow [OWASP password storage](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) and [OWASP session management](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html). Similarity remains a ranking signal, not a confidence percentage. Jev/reranking is still deferred until evaluated against the vector-only baseline.
