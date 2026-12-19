#!/usr/bin/env bash
set -euo pipefail

for key in GCP_PROJECT_ID GCP_REGION GCP_ARTIFACT_REPOSITORY GCP_SERVICE PUBLIC_ORIGIN GITHUB_SHA; do
  if [[ -z "${!key:-}" ]]; then echo "Missing deployment setting: $key" >&2; exit 1; fi
done
[[ "$PUBLIC_ORIGIN" == https://* ]] || { echo 'PUBLIC_ORIGIN must use HTTPS'; exit 1; }

registry="$GCP_REGION-docker.pkg.dev"
image="$registry/$GCP_PROJECT_ID/$GCP_ARTIFACT_REPOSITORY/library:$GITHUB_SHA"
revision="$GCP_SERVICE-g${GITHUB_SHA:0:12}"
worker="$GCP_SERVICE-indexer"
migrator="$GCP_SERVICE-migrate"
common=(--project "$GCP_PROJECT_ID" --region "$GCP_REGION" --quiet)
release_tmp="${RUNNER_TEMP:-/tmp}"

# Reject a superseded queued release before it touches migrations or service configuration.
latest_main=$(git ls-remote origin refs/heads/main | cut -f1)
[[ "$latest_main" == "$GITHUB_SHA" ]] || { echo 'Skipping superseded main commit'; exit 0; }

gcloud auth configure-docker "$registry" --quiet
docker load -i /tmp/library-image.tar
docker tag angular-rendering-lab:ci "$image"
docker push "$image"

# These jobs have different identities and secret access. Migrations run before
# the web revision; failure stops the release without moving web traffic.
# Existing resources only. Terraform owns identities, secrets, env, commands,
# networking and limits. IAM scopes the deployer to these three resources;
# Cloud Run IAM does not provide field-level restrictions on template updates.
gcloud run jobs update "$migrator" "${common[@]}" --image "$image"
gcloud run jobs execute "$migrator" "${common[@]}" --wait

gcloud run jobs update "$worker" "${common[@]}" --image "$image"

# Generate an environment file without evaluating variable contents as shell code.
gcloud run services describe "$GCP_SERVICE" "${common[@]}" --format=json > "$release_tmp/library-existing-service.json"
node deploy/web-runtime-env.mjs "$release_tmp/library-existing-service.json" "$release_tmp/library-web-env.json"

gcloud run services update "$GCP_SERVICE" "${common[@]}" --image "$image" \
  --revision-suffix "g${GITHUB_SHA:0:12}" --no-traffic --tag candidate

gcloud run services describe "$GCP_SERVICE" "${common[@]}" --format=json > "$release_tmp/library-service.json"
candidate=$(node --input-type=module -e 'import{readFileSync}from"node:fs";const s=JSON.parse(readFileSync(process.argv[1]));const t=s.status.traffic.find(t=>t.tag==="candidate");if(!t?.url)process.exit(1);process.stdout.write(t.url);' "$release_tmp/library-service.json")
# No paid searches or private uploads during release verification.
node deploy/smoke-release.mjs "$candidate"
gcloud run services update-traffic "$GCP_SERVICE" "${common[@]}" --to-revisions "$revision=100"
node deploy/smoke-aliases.mjs "$release_tmp/library-web-env.json"
echo "Released $revision. Earlier revisions remain available for rollback."
