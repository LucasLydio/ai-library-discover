#!/usr/bin/env bash
set -euo pipefail

for key in GCP_PROJECT_ID GCP_REGION GCP_ARTIFACT_REPOSITORY GCP_SERVICE GCP_WEB_ACCOUNT GCP_WORKER_ACCOUNT GCP_MIGRATION_ACCOUNT GCP_SQL_INSTANCE PUBLIC_ORIGIN GITHUB_SHA; do
  if [[ -z "${!key:-}" ]]; then echo "Missing deployment setting: $key" >&2; exit 1; fi
done
[[ "$PUBLIC_ORIGIN" == https://* ]] || { echo 'PUBLIC_ORIGIN must use HTTPS'; exit 1; }

registry="$GCP_REGION-docker.pkg.dev"
image="$registry/$GCP_PROJECT_ID/$GCP_ARTIFACT_REPOSITORY/library:$GITHUB_SHA"
revision="$GCP_SERVICE-g${GITHUB_SHA:0:12}"
worker="$GCP_SERVICE-indexer"
migrator="$GCP_SERVICE-migrate"
common=(--project "$GCP_PROJECT_ID" --region "$GCP_REGION" --quiet)

# Reject a superseded queued release before it touches migrations or service configuration.
latest_main=$(git ls-remote origin refs/heads/main | cut -f1)
[[ "$latest_main" == "$GITHUB_SHA" ]] || { echo 'Skipping superseded main commit'; exit 0; }

gcloud auth configure-docker "$registry" --quiet
docker load -i /tmp/library-image.tar
docker tag angular-rendering-lab:ci "$image"
docker push "$image"

# These jobs have different identities and secret access. Migrations run before
# the web revision; failure stops the release without moving web traffic.
gcloud run jobs deploy "$migrator" "${common[@]}" --image "$image" \
  --service-account "$GCP_MIGRATION_ACCOUNT" --set-cloudsql-instances "$GCP_SQL_INSTANCE" \
  --command node --args db/migrate-release.mjs --tasks 1 --parallelism 1 --max-retries 0 --task-timeout 300s \
  --set-secrets MIGRATION_DATABASE_URL=library-migration-database-url:latest
gcloud run jobs execute "$migrator" "${common[@]}" --wait

gcloud run jobs deploy "$worker" "${common[@]}" --image "$image" \
  --service-account "$GCP_WORKER_ACCOUNT" --set-cloudsql-instances "$GCP_SQL_INSTANCE" \
  --command node --args db/catalog-worker.mjs --tasks 1 --parallelism 1 --max-retries 0 --task-timeout 1800s \
  --set-env-vars INDEX_DAILY_LIMIT=100,EMBEDDING_MODEL=text-embedding-3-small \
  --set-secrets INDEX_DATABASE_URL=library-index-database-url:latest,OPENAI_API_KEY=library-openai-api-key:latest

# Generate an environment file without evaluating variable contents as shell code.
export CLOUD_RUN_URL
CLOUD_RUN_URL=$(gcloud run services describe "$GCP_SERVICE" "${common[@]}" --format='value(status.url)')
node --input-type=module -e '
import {writeFileSync} from "node:fs";
const origin=new URL(process.env.PUBLIC_ORIGIN);
if(origin.protocol!=="https:"||origin.origin!==process.env.PUBLIC_ORIGIN)throw Error("Invalid public origin");
const host=new URL(process.env.CLOUD_RUN_URL).hostname;
writeFileSync("/tmp/library-web-env.json",JSON.stringify({BOOK_ONLY:"true",ENABLE_AI_SEARCH:"true",ENABLE_ADMIN_IMPORT:"true",PUBLIC_ORIGIN:origin.origin,NG_ALLOWED_HOSTS:[origin.hostname,host,`candidate---${host}`].join(","),AI_GLOBAL_DAILY_LIMIT:"50",AI_READER_DAILY_LIMIT:"10"}));'

gcloud run deploy "$GCP_SERVICE" "${common[@]}" --image "$image" \
  --service-account "$GCP_WEB_ACCOUNT" --set-cloudsql-instances "$GCP_SQL_INSTANCE" \
  --max-instances 2 --port 8080 --timeout 60 --revision-suffix "g${GITHUB_SHA:0:12}" \
  --env-vars-file /tmp/library-web-env.json --no-traffic --tag candidate \
  --set-secrets DATABASE_URL=library-search-database-url:latest,SEARCH_DATABASE_URL=library-search-database-url:latest,AUTH_DATABASE_URL=library-auth-database-url:latest,CATALOG_ADMIN_DATABASE_URL=library-curator-database-url:latest,OPENAI_API_KEY=library-openai-api-key:latest

gcloud run services describe "$GCP_SERVICE" "${common[@]}" --format=json > /tmp/library-service.json
candidate=$(node --input-type=module -e 'import{readFileSync}from"node:fs";const s=JSON.parse(readFileSync("/tmp/library-service.json"));const t=s.status.traffic.find(t=>t.tag==="candidate");if(!t?.url)process.exit(1);process.stdout.write(t.url);')
# No paid searches or private uploads during release verification.
node deploy/smoke-release.mjs "$candidate"
gcloud run services update-traffic "$GCP_SERVICE" "${common[@]}" --to-revisions "$revision=100"
echo "Released $revision. Earlier revisions remain available for rollback."
