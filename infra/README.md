# Portfolio infrastructure (Sprints 1-2)

This directory adopts the running portfolio environment. It does **not** create a
new GCP project, copy application data, reset database passwords, rotate secrets,
run database migrations. Sprint 2 separates infrastructure delivery from application delivery.

## Layout and state

- [bootstrap](./bootstrap/main.tf): a separate versioned state bucket, uniform
  bucket-level access, public access prevention and `prevent_destroy`.
- [portfolio](./portfolio/versions.tf): existing application infrastructure and
  additive IAM memberships, not authoritative project-wide IAM policies.
- [adoption imports](./portfolio/imports.tf): existing resource IDs come from private
  inputs. Keep import blocks as adoption history; they are inert after import.
- [plan review gate](./scripts/review-plan.mjs): fails closed on resource additions,
  updates, replacements or deletion during adoption. The explicit bootstrap mode
  permits only creation of the dedicated state bucket.

Bootstrap and portfolio use different prefixes in the same private GCS bucket:
`terraform/bootstrap` and `terraform/portfolio`. The GCS backend provides state
locking; object versioning preserves earlier state generations. State is sensitive
even when it contains only resource metadata. Never publish state, saved plans or
private input/backend files. Existing project-level IAM inheritance still applies.
Sprint 2 removes the app deployer's
project-wide Run Developer/Source Developer and legacy builder impersonation grants.
Public access prevention is not an IAM
inheritance boundary.

Terraform CLI is recorded in [.terraform-version](./.terraform-version). Commit the
provider lock files; use `init -upgrade` only in a reviewed provider-upgrade change.
No provider credentials belong in HCL or backend configuration. Use short-lived
operator credentials for adoption; CI uses the separate keyless identities below.

## Managed scope

- Cloud Run web service and two jobs: indexing and migration.
- Cloud SQL instance, `books` database, existing backup/storage/network settings.
- Artifact Registry repository and migration bucket (not bucket objects).
- Five app service accounts and their relevant project/resource IAM memberships.
- GitHub workload identity pool/provider with the current repository/ref conditions.
- Seven secret **containers and access policies**, never secret versions/values.
- The indexing schedule and job-specific invocation grant.
- Thirteen existing APIs used by the application, with disabling-on-destroy off.

Unrelated BigQuery and other project services, Google-managed identities, project
owners, billing and legacy build/source buckets are intentionally not adopted.
SQL LOGIN passwords, application accounts, book data, embeddings and schema/role
migrations stay outside Terraform. Do not add `google_secret_manager_secret_version`
or plaintext database passwords to this stack.

## Release ownership

Terraform owns resource existence, runtime configuration, secret references,
identities, IAM, network settings, schedules and limits. The application release
updates only images, runs the existing migration job and promotes verified traffic.
The [release contract test](../tests/unit/release-contract.test.mjs) executes the
release script against strict command mocks to reject infrastructure-setting flags.

The app deployer has Run Developer on exactly the web service and its two jobs,
repository-scoped Artifact Registry Writer, quota-project consumer permission and
actAs on the three runtime identities. Cloud Run IAM is not field-level: it still
permits configuration changes on those three resources. The release contract and
Terraform drift checks enforce the finer ownership boundary; this is not an IAM
guarantee that a compromised application workflow can only change images.

Application delivery owns container images, web revision IDs and traffic/tag
promotion. Targeted lifecycle exclusions cover those fields, gcloud client metadata
and legacy source-build provenance. They do **not** ignore the entire template,
environment variables, identities, network, quotas or scaling configuration.
`initial_images` establishes the imported baseline, not a mechanism to roll back
later application releases. Current limits are preserved, not silently hardened.

## First-time backend bootstrap

These instructions are for an uninitialized clone. Do not overwrite a configured
environment's private files with the examples. Use the existing GCP project and
operator authorization, with Storage/Service Usage APIs already available.

1. Copy [bootstrap inputs](./bootstrap/terraform.tfvars.example) to ignored
   `bootstrap/terraform.tfvars`, and fill the existing project, region and a globally
   unique private bucket name. Prepare `bootstrap/backend.local.hcl` from the
   [backend example](./bootstrap/backend.hcl.example), using that bucket name.
2. Temporarily create ignored `bootstrap/backend.local_override.tf` containing:

   ```hcl
   terraform {
     backend "local" {}
   }
   ```

3. Run from the repository root, with short-lived Google credentials available:

   ```powershell
   terraform '-chdir=infra/bootstrap' init
   terraform '-chdir=infra/bootstrap' plan '-out=bootstrap.tfplan'
   terraform '-chdir=infra/bootstrap' show -json bootstrap.tfplan
   ```

   Save plan JSON privately and run `node infra/scripts/review-plan.mjs PATH --bootstrap`.
   Review exactly one bucket creation, no existing resource changes, then apply
   **that saved plan**. Do not use a broad `apply -auto-approve` against the app stack.
4. Delete only the temporary backend override, then migrate the bootstrap state:

   ```powershell
   terraform '-chdir=infra/bootstrap' init -migrate-state '-backend-config=backend.local.hcl'
   ```

   Confirm the state copy when prompted. It moves Terraform bookkeeping, not the
   application database. Preserve any local state backup until the remote copy is
   verified; keep all such files ignored and private.

## Adopt the existing portfolio

1. Copy [portfolio inputs](./portfolio/terraform.tfvars.json.example) to ignored
   `portfolio/terraform.tfvars.json`, replacing every placeholder with the existing
   resource identifiers, deployment hosts and images. These are metadata, not passwords.
   `adoption_ids` includes canonical IDs for resource and IAM imports. Reference the
   current environment inventory rather than guessing service-agent identities.
2. Prepare `portfolio/backend.local.hcl` from its [example](./portfolio/backend.hcl.example).
3. Initialize and create a plan (the lower concurrency avoids bursts of IAM reads):

   ```powershell
   terraform '-chdir=infra/portfolio' init '-backend-config=backend.local.hcl'
   terraform '-chdir=infra/portfolio' validate
   terraform '-chdir=infra/portfolio' plan -parallelism=3 '-out=adoption.tfplan'
   terraform '-chdir=infra/portfolio' show -json adoption.tfplan
   ```

4. Save the JSON privately and run `node infra/scripts/review-plan.mjs PATH`.
   Expected: **58 imports, zero creates, zero updates, zero deletes** for this baseline.
   Investigate any difference; never hide it with `ignore_changes = all` or remove
   protection just to make a plan green.
5. Apply only that reviewed import-only saved plan. This records existing resources
   in remote state; it must not call create/update/delete for them. Then run:

   ```powershell
   terraform '-chdir=infra/portfolio' plan -parallelism=3 -detailed-exitcode
   ```

   Exit `0` means no changes; `2` means a diff to review; `1` means an error. Verify
   the live catalog, sign-in availability and active web revision are unchanged.

Use the same backend and private inputs when rerunning. Do not import the same
resource into another state. Do not change import IDs to point at a new project and
apply this adoption stack as if it were a fresh-install wizard. Fresh environments
also need external secret values and the separate schema/bootstrap workflow.

## Checks

```powershell
terraform fmt -check -recursive infra
terraform '-chdir=infra/bootstrap' validate
terraform '-chdir=infra/portfolio' validate
node --test tests/unit/terraform-plan.test.mjs
```

## Protected infrastructure CI

CI orchestration lives directly in the [workflow YAML](../.github/workflows/infrastructure.yml):
backend initialization, private plan generation, JSON safety checks and approved
saved-plan execution. A YAML anchor reuses the exact plan/review commands for the
apply job's re-plan. The inline Node check uses the project's existing Node runtime;
there are no separate CI wrapper scripts. The strict operator-only bootstrap/adoption
guard remains in [review-plan.mjs](./scripts/review-plan.mjs), not the release path.

The [infrastructure workflow](../.github/workflows/infrastructure.yml) validates
both roots without cloud credentials on infrastructure PRs, including same-repository
PRs and forks. After reviewed code is merged to protected `main`, cloud planning runs
automatically without an environment approval. A manual workflow run can also plan
the `main` ref only. PRs and other branches cannot authenticate to either infrastructure
identity, even if they modify the workflow's job condition.
Branch review is the trust checkpoint: executable code merged to main can read
sensitive state and provider metadata. A separate WIF pool binds immutable repository IDs,
workflow path, ref and environment. Its Google principal is derived from the
repository ID and environment claims, not a hardcoded GitHub `sub` string. This
supports GitHub's immutable-subject format without weakening the trust conditions.
Separate environment principals prevent the planner from impersonating the apply
identity; the separate pool prevents impersonation through the app's existing pool.

| Identity | Access |
| --- | --- |
| Infrastructure plan | Infrastructure metadata, quota-project consumption, portfolio state/inputs read; append-only private plan reports |
| Infrastructure apply | Managed infrastructure and IAM changes; portfolio state/locks and private reports read/write; inputs read |
| Application deploy | Existing web/jobs, image repository and runtime actAs; no project IAM administration or state payload access |

The planner has no infrastructure mutation or state-write permissions. It does
have `storage.objects.create` under `plans/` solely for private report publication.
Metadata listing is project-wide; object payload reads are prefix-restricted.
The apply identity has powerful project IAM management and can indirectly grant
additional permissions. It is **not** a secret-exfiltration-proof sandbox. Neither
custom role directly grants secret-version access or service-account key creation.
The operator retains short-lived impersonation for recovery; no static CI keys.

### One-time CI setup

After reviewing and applying the identity/grant changes with the existing operator:

1. Configure the two environments from [github-environments.json](./github-environments.json)
   using GitHub's environment and deployment-branch policy settings. Both environments
   allow only `main`. The plan environment has **no required reviewer**; the apply
   environment requires the repository owner. The single-maintainer portfolio allows self-review
   so the owner can approve their own run; this is a manual checkpoint, not independent
   two-person approval. Application environment `portfolio` stays automatic/main-only.
   Verify these settings before enabling cloud plans, and after changing repository settings.
2. Upload the ignored, metadata-only `portfolio/terraform.tfvars.json` to
   `gs://STATE_BUCKET/config/portfolio.tfvars.json` using operator credentials. Do not
   upload credentials or secret values. The bucket and inputs are private, not GitHub artifacts.
3. Configure repository variables `TF_STATE_BUCKET`,
   `GCP_INFRA_WORKLOAD_IDENTITY_PROVIDER`, `GCP_INFRA_PLAN_ACCOUNT` and
   `GCP_INFRA_APPLY_ACCOUNT` from the state bucket and Terraform outputs. Enable
   `INFRA_CI_ENABLED=true` only once environment protection and IAM are verified.

The bootstrap stack remains operator-managed; CI only accesses the portfolio state.
Provider upgrades and changes to these trust boundaries need explicit review.

### Plan review and apply

Plans use `-lock=false` with a read-only identity. Full JSON and diagnostics are
stored privately at `gs://STATE_BUCKET/plans/RUN_ID/SHA-ATTEMPT/`; public logs show
only action counts and a fingerprint. Retrieve `ci.tfplan.json` locally with an
authorized operator and inspect its resource/value changes before approval.
Do not publish JSON, binary plans, logs, state, or private inputs in GitHub artifacts.

PRs never plan against GCP or apply. Main creates its own plan automatically. The
trade-off is that the actual infrastructure diff is first available after merge,
but before any apply. When the plan has changes, the protected
`portfolio-infra-apply` environment requires approval. The apply job
replans main with state locking, compares the complete resource-change fingerprint,
checks main has not advanced, and applies that exact **local** saved plan. Changed
values or destructive/replacement actions fail closed. No-change plans skip apply.
The apply job never downloads or executes a PR-produced binary plan.

Terraform workflow runs are serialized. Infrastructure applies and application
releases also share the `portfolio-gcp-deploy` concurrency group, so CI does not
update a Cloud Run template concurrently with an image release. Apply configuration
prerequisites in a separate infrastructure change before releasing app code that
depends on them; two independent workflows do not guarantee prerequisite ordering.
A concurrent external operator change can
still invalidate a saved plan; investigate and rerun rather than force-applying or
automatically retrying. Controlled deletion/replacement requires an out-of-band
reviewed operator plan, not disabling the gate in a random PR. Read private failed
apply diagnostics and refresh state before retrying a partial operation.

Migration version tracking and operational restore exercises remain Sprints 3 and 4.
