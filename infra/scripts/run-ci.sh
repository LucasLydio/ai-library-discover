#!/usr/bin/env bash
set -euo pipefail
: "${TF_STATE_BUCKET:?Missing private state bucket setting}"
export TF_IN_AUTOMATION=true
case "${1:-}" in
  plan)
    [[ "${GITHUB_REF:-}" == refs/heads/main && ( "${GITHUB_EVENT_NAME:-}" == push || "${GITHUB_EVENT_NAME:-}" == workflow_dispatch ) ]] || { echo 'Cloud plans require a main push or main manual run'; exit 1; }
    # Inputs contain deployment metadata only; never secret values. WIF credentials
    # and files remain on the ephemeral runner. PRs never receive cloud credentials.
    gcloud storage cp "gs://$TF_STATE_BUCKET/config/portfolio.tfvars.json" infra/portfolio/terraform.tfvars.json >/dev/null 2>&1
    terraform -chdir=infra/portfolio init -input=false -lockfile=readonly \
      -backend-config="bucket=$TF_STATE_BUCKET" -backend-config='prefix=terraform/portfolio' >infra/portfolio/ci-init.log 2>&1
    node infra/scripts/ci-plan.mjs
    ;;
  apply)
    : "${EXPECTED_SHA:?Missing reviewed commit SHA}"
    [[ "$GITHUB_REF" == refs/heads/main && "$GITHUB_SHA" == "$EXPECTED_SHA" ]] || { echo 'Apply requires the reviewed main commit'; exit 1; }
    latest=$(git ls-remote origin refs/heads/main | cut -f1)
    [[ "$latest" == "$EXPECTED_SHA" ]] || { echo 'Reviewed plan is stale; generate a new main plan'; exit 1; }
    # Apply the exact local file just replanned and fingerprint-checked against
    # the approved plan. Never execute a binary artifact produced by PR code.
    terraform -chdir=infra/portfolio apply -input=false -lock-timeout=120s ci.tfplan >infra/portfolio/ci-apply.log 2>&1 || { echo 'Saved-plan apply failed; no automatic retry. Review state before proceeding.'; exit 1; }
    echo 'Reviewed infrastructure plan applied.'
    ;;
  *) echo 'Expected plan or apply' >&2; exit 1 ;;
esac
