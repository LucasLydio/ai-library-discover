# GCP staging deployment

## Public template and private configuration

Project IDs, service hosts, revision IDs and bucket names below are placeholders for publication. The committed [environment template](../deploy/staging-env.yaml) must be customized before deployment. This checkout preserves the original environment values in ignored `deploy/staging-env.local.yaml`; never add that local file to Git.

For your existing deployment, use `--env-vars-file deploy/staging-env.local.yaml` and supply your own project ID in command arguments. For a new checkout, copy the template to that local filename and replace its uppercase placeholders. These edits do not change the deployed service or CLI configuration.

The public `/` route renders the book catalog through Angular SSR. The prior events app remains local at `/legacy/*`; `BOOK_ONLY=true` blocks its legacy routes and APIs on staging, while `/api/books` remains available. Cloud SQL is connected and currently holds seven verified free-to-read technology books from [the curated CSV](../data/free-tech-books.csv). No AI keys have been deployed.

## Current staging target

- Project: `YOUR_GCP_PROJECT_ID`
- Region: `southamerica-east1` (São Paulo)
- Service: `book-discovery-staging`, public URL: `https://YOUR_CLOUD_RUN_HOST`
- Maximum instances: 2; port: 8080; health: `/health`
- Current verified revision: `YOUR_REVISION_ID` (catalog/SSR code with verified cover images and image-error fallback)
- Database: `book-catalog-staging`, PostgreSQL 16, zonal shared-core `db-f1-micro`, `books` database, 10 GB SSD with a 20 GB growth limit, deletion protection enabled.
- Website database login: `book_reader`, granted only schema usage and table SELECT. Its password is Secret Manager secret `book-catalog-reader-password`, version 1; the runtime service account can access only this secret and has Cloud SQL Client. No database password or service-account key is stored in the repository.
- Billing and a budget alert were enabled by the project owner. Alerts do not necessarily cap spending.

## Deployment identities

The `book-discovery` gcloud configuration impersonates the keyless `book-discovery-deployer@YOUR_GCP_PROJECT_ID.iam.gserviceaccount.com` account. The human owner has Token Creator on this account for short-lived impersonation; the default CLI configuration was not changed.

The deployer has Cloud Run Source Developer and Service Usage Consumer on this project, plus Service Account User on only this app's runtime identity and the default Cloud Build identity. It has no Owner or Editor role. The runtime identity, `book-discovery-runtime@YOUR_GCP_PROJECT_ID.iam.gserviceaccount.com`, has no project roles yet. Cloud Build uses the Compute Engine default service account, which has Cloud Run Builder. No service-account key was created.

Source Developer is a project-level role and can create or update more Cloud Run resources than this service. It is narrower than Owner but not a per-service custom role. Creating an entirely new GCP project is **not** included; that requires separate organization/folder-level Project Creator and billing permissions.

## Deploy future revisions

Open a new PowerShell terminal and run from the repository root. The named configuration selects the project and region and impersonates the deployer. Do not pass `--allow-unauthenticated` on routine updates; public access was configured during bootstrap.

```powershell
gcloud run deploy book-discovery-staging --source . --configuration book-discovery --service-account book-discovery-runtime@YOUR_GCP_PROJECT_ID.iam.gserviceaccount.com --env-vars-file deploy/staging-env.yaml --add-cloudsql-instances YOUR_GCP_PROJECT_ID:southamerica-east1:book-catalog-staging --set-secrets DB_PASS=book-catalog-reader-password:1 --max-instances 2 --quiet
$Url = gcloud run services describe book-discovery-staging --configuration book-discovery --format='value(status.url)'
Invoke-WebRequest "$Url/health"
Invoke-WebRequest $Url
```

The [staging environment file](../deploy/staging-env.yaml) includes both Cloud Run URL formats observed for this service and the Cloud SQL socket path. If either resource is recreated or renamed, update those values. Verify `/api/books` returns `200` with the expected catalog count (currently 7); `/api/events` and `/legacy/events` return `404`. Save the revision ID after each deployment. This is a catalog/SSR release, **not** a functioning AI book search. Cloud SQL runs continuously and incurs charges even when the catalog is empty; the existing budget alert is not a spending cap.

## Next release gates

1. Verify lint, unit tests, build, integration checks, and container build in CI.
2. Import only verified, properly sourced records. The additive [book migration](../db/003_books.sql) was applied explicitly through the dedicated `YOUR_MIGRATION_BUCKET` bucket; do not run migrations on container startup. The seven sourced books were validated from [free-tech-books.csv](../data/free-tech-books.csv), converted with `npm run books:export-sql -- data/free-tech-books.csv --source 'Official free tech books' --output <temporary-file.sql> --update-covers`, and imported through Cloud SQL's administrative SQL import. That command is idempotent and updates only cover URLs on existing rows. The runtime login is intentionally read-only; future curator imports need a controlled import identity or the same administrator-operated import workflow.
3. Add embedding and Jev keys as secrets, test against the staging catalog, and evaluate before promoting a public demo.
4. Document logs, rollback, and model-failure behavior. A revision traffic switch cannot undo database migrations.

Google's [source deployment](https://docs.cloud.google.com/run/docs/deploying-source-code), [instance limits](https://docs.cloud.google.com/run/docs/configuring/max-instances), and [service-account impersonation](https://docs.cloud.google.com/iam/docs/service-account-impersonation) document this approach.
