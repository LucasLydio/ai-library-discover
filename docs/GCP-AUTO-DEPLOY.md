# CI-gated portfolio deployment

## Implemented release flow

The [CI workflow](../.github/workflows/ci.yml) validates every push/PR. On a push to
`main`, it saves the Docker image that passed CI. A dependent deployment job downloads
that exact image, authenticates with keyless Workload Identity Federation, pushes it
to Artifact Registry, runs additive migrations, updates the indexing job and deploys
a candidate web revision with no traffic. A smoke check verifies SSR, DB access,
catalog response, enabled reader authentication, anonymous admin/search rejection and
disabled legacy endpoints. Only then does the script move traffic to the candidate.

Sprint 2 makes this an **image-only application release**: existing jobs/services
are updated, not created or reconfigured. Terraform owns environment variables,
secret references, service accounts, network, limits and scheduler configuration.
Infrastructure has a [separate protected workflow](../infra/README.md#protected-infrastructure-ci).

CI also audits production dependencies for high/critical advisories. Development-tool
advisories are reviewed separately; this gate does not certify the entire toolchain
as vulnerability-free and does not automatically upgrade Angular across major versions.

Deployment is opt-in through `GCP_DEPLOY_ENABLED=true`. Until bootstrap is completed,
CI still runs but deployment is skipped. No workflow can provision missing secrets,
IAM permissions, database logins or a user account simply from the public template.

Deployments are serialized, not cancelled mid-migration; a queued superseded commit
is skipped before touching release state. A candidate failing smoke receives no
production traffic. Additive migrations are not undone by switching revisions.

## One-time bootstrap (required)

Use an existing Cloud Run service with public HTTPS catalog access, Cloud SQL with
pgvector and Artifact Registry. Enable the Cloud Run, SQL Admin, Artifact Registry,
IAM Credentials, STS and Cloud Scheduler APIs. Do not publish secret files.

1. Configure repository branch protection: require PRs and the `validate` check for
   `main`, restrict bypass permissions, and disallow force pushes. The workflow does
   not modify GitHub branch protection or automatically merge PRs.
2. Create a GitHub environment named `portfolio`. For automatic deployment, do not
   configure required manual reviewers. Restrict deployment branches to `main`.
3. Bind a Workload Identity Provider to this exact GitHub repository and main-branch
   workflow, not arbitrary forks or pull requests. Grant impersonation of a dedicated
   deployer only. Avoid Owner/Editor and downloaded service-account JSON keys.
4. Provision distinct web, indexing and migration service accounts. All need Cloud
   SQL Client; grant Secret Manager access to each identity only for its own secrets.
   The web identity must not read the indexing or migration database secret.
5. Give the deployer Artifact Registry Writer on the chosen repository, Cloud Run
   Developer on only the existing service and two jobs, and Service Account User on only those
   three runtime identities. Limit WIF issuance by repository, ref and workflow.
6. Apply [release migrations](../db/migrate-release.mjs) once using a controlled
   migration identity. It needs schema/extension permissions and permission to create
   the NOLOGIN groups. Provision separate DB LOGINs and grant:
   - search login: `catalog_search`;
   - auth login: `catalog_auth`;
   - curator login: `catalog_curator`;
   - worker login: `book_indexer`.
   No runtime login should own the schema or receive the migration login's privileges.
7. Create the Secret Manager secrets below, storing complete PostgreSQL connection
   URLs (including the Cloud SQL Unix socket query parameter or private network host).
   Runtime identity access, not repository files, supplies secret values.

| Secret | Accessible to |
| --- | --- |
| `library-search-database-url` | Web |
| `library-auth-database-url` | Web |
| `library-curator-database-url` | Web |
| `library-openai-api-key` | Web, worker |
| `library-index-database-url` | Worker |
| `library-migration-database-url` | Migration job only |

8. Provision a real admin account using the existing scrypt hash format. Set
   `is_admin=true` explicitly through the controlled migration/admin connection.
   Never expose a public endpoint that grants admin privileges. Do not reuse the
   published local demo email/password or run local provisioning helpers on GCP.
9. Create the scheduled worker trigger described below, then enable deployment.

## GitHub variables

Set these repository/environment **variables**, not arbitrary shell command strings:

| Variable | Value |
| --- | --- |
| `GCP_DEPLOY_ENABLED` | `true` only after bootstrap |
| `GCP_PROJECT_ID` | Existing project ID |
| `GCP_REGION` | For example `southamerica-east1` |
| `GCP_ARTIFACT_REPOSITORY` | Existing Docker Artifact Registry repository name |
| `GCP_SERVICE` | Existing Cloud Run web service name |
| `PUBLIC_ORIGIN` | Canonical HTTPS web origin, without trailing slash |
| `GCP_WORKLOAD_IDENTITY_PROVIDER` | Full WIF provider resource name |
| `GCP_DEPLOY_ACCOUNT` | Keyless deployer service-account email |

Terraform configures both advertised Cloud Run URL formats and candidate hosts in
Angular's exact host allowlist. Application delivery generates a verification-only
host inventory; it does not upload new runtime environment settings. If advertised
URLs change, review/update Terraform inputs and configuration before releasing.
Alternate page URLs
redirect to the canonical `PUBLIC_ORIGIN`, preserving path/query, so sign-in always
uses the correct cookie and CSRF origin. Reader/admin POST requests still require
that exact origin. Candidate URLs are not redirected: release checks must exercise
the candidate revision itself. Missing advertised URL inventory stops deployment
instead of silently generating an incomplete allowlist. Both public URL formats
are checked after promotion.

## Automatic queue processing on GCP

Terraform provisions Cloud Run Job `SERVICE-indexer`; releases update its image. It processes one durable
import per execution, with one task, no automatic retry and a 30-minute timeout.
Configure Cloud Scheduler to invoke it once a minute using an OAuth service account:

- Method: `POST`.
- URI: `https://run.googleapis.com/v2/projects/PROJECT/locations/REGION/jobs/SERVICE-indexer:run`.
- Body: `{}`; content type `application/json`.
- OAuth scope: `https://www.googleapis.com/auth/cloud-platform`.
- Grant the scheduler identity `roles/run.invoker` on this job only; do not give it
  database secrets, web admin credentials or job-configuration permissions.
- Disable Scheduler retries; the next tick resumes interrupted work. Database locks
  reject overlaps without spending embedding credit. Idle executions make no model
  calls but still incur infrastructure overhead; adjust cadence for a small demo.

Without this trigger (or an explicitly running local worker), uploads stay queued.
The application does not launch unawaited background tasks in the web container.

## Operations and rollback

- Keep Cloud SQL backups/recovery enabled; verify restore separately before public use.
- Configure Cloud Monitoring alerts for web 5xx errors and failed jobs; inspect logs
  without printing environment variables. Budget alerts are notifications, not hard caps.
- Worker quota and reader quotas are independent. Manual CLI jobs and infrastructure
  costs are outside them. The adopted web configuration has a revision maximum of
  two and a service maximum of five; Terraform preserves these existing settings.
- Use `gcloud run services update-traffic SERVICE --to-revisions PREVIOUS_REVISION=100`
  with the correct project/region to roll back web traffic. Previously running worker
  executions and additive database changes are not rolled back automatically.
- The pipeline updates the worker job before web smoke checks; it is not a transactional
  rollback of all cloud resources. Keep migration/worker changes backward-compatible.
- Secret references use `latest`; intentional secret rotation can affect later job
  executions and revisions. Pin versions if a stricter reproducible release is needed.

Implementation references: [GitHub WIF authentication](https://github.com/google-github-actions/auth),
[Cloud Run job execution](https://docs.cloud.google.com/run/docs/execute/jobs),
[candidate revisions and traffic rollback](https://docs.cloud.google.com/run/docs/rollouts-rollbacks-traffic-migration).
