# Existing-environment Terraform adoption (Sprint 1)

This directory adopts the running portfolio environment. It does **not** create a
new GCP project, copy application data, reset database passwords, rotate secrets,
run database migrations or replace the release pipeline.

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
private input/backend files. Existing project-level IAM inheritance still applies;
Sprint 2 must review legacy build/source-deployer permissions when separating the
infrastructure and application identities. Public access prevention is not an IAM
inheritance boundary.

Terraform CLI is recorded in [.terraform-version](./.terraform-version). Commit the
provider lock files; use `init -upgrade` only in a reviewed provider-upgrade change.
No provider credentials belong in HCL or backend configuration. Use short-lived
operator credentials for adoption; keyless CI identities are separated in Sprint 2.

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

## Release ownership during adoption

Terraform records the current runtime configuration without changing it. The
existing application workflow still writes that configuration; stopping that
overlap and reducing its permissions is explicitly Sprint 2 work.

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

Infrastructure CI plans/applies, dedicated least-privilege infrastructure credentials,
and the complete release-ownership split are deferred to Sprint 2. Migration version
tracking and operational restore exercises remain Sprints 3 and 4 respectively.
