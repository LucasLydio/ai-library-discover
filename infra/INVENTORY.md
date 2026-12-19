# Infrastructure ownership inventory

The existing environment baseline is represented by **58 resources** in the
portfolio state. The separate bootstrap state manages one newly created state
bucket. Project-specific IDs, operator email, image references and hostname inputs
are private local configuration, not this inventory.

| Resource class | Existing resources | Definition |
| --- | ---: | --- |
| Cloud Run web service and jobs | 3 | [cloud-run.tf](./portfolio/cloud-run.tf) |
| Cloud SQL instance and books database | 2 | [database.tf](./portfolio/database.tf) |
| Application service accounts | 5 | [identity.tf](./portfolio/identity.tf) |
| GitHub workload identity pool and provider | 2 | [identity.tf](./portfolio/identity.tf) |
| Secret containers (no values) | 7 | [secrets.tf](./portfolio/secrets.tf) |
| Artifact Registry repository | 1 | [supporting.tf](./portfolio/supporting.tf) |
| Existing migration bucket | 1 | [supporting.tf](./portfolio/supporting.tf) |
| Indexing schedule | 1 | [supporting.tf](./portfolio/supporting.tf) |
| Additive project/resource IAM memberships | 23 | [iam.tf](./portfolio/iam.tf) |
| Existing required APIs | 13 | [apis.tf](./portfolio/apis.tf) |

## Deliberately preserved settings

This is an adoption baseline, not an infrastructure-hardening apply. It preserves
the existing region/zone, shared-core PostgreSQL tier, storage/growth limits, seven
retained automated backups, Cloud SQL deletion protection, networking, runtime
identities, quotas, schedule and public web invocation. Cloud Run currently has a
service-level maximum of five and a revision-level maximum of two; adoption does
not silently reconcile that distinction. Operational policy changes belong in a
separate reviewed plan.

Sprint 2 removes the app deployer's project-wide Run Developer and Source Developer
roles and its legacy builder actAs binding. Source-build provenance remains a
targeted lifecycle exclusion, not active source-build authorization. Non-app project IAM bindings, default
project bucket grants and Google-managed service agents remain outside the stack.

## Sprint 2 additions

- Two infrastructure service accounts, two custom roles and their project grants.
- A separate WIF pool/provider, environment-specific federation, operator
  impersonation and apply-only runtime actAs grants.
- Four conditional backend-bucket memberships for portfolio state/inputs and
  private reports. The bootstrap state is not readable by the planner.
- Three resource-scoped application release grants replacing two project grants.
- GitHub environment settings are recorded in [github-environments.json](./github-environments.json)
  and configured through repository administration, not the Google provider.

The grant-before-revoke handoff imports the legacy builder membership before
removing it. Its generated private configuration is not a committed dependency.
No service, database, book data, scheduler cadence or runtime limit is changed by
that IAM handoff. The 58-resource table above remains the historical adoption
baseline, not the current post-Sprint-2 resource count.

## Not Terraform-managed

- Actual API keys, database password values and secret versions.
- SQL LOGIN/application account provisioning or password rotation.
- Database schema migration history (Sprint 3).
- Book rows, embeddings, query history and recommendation feedback.
- Cloud Run application image releases and web traffic/revision promotion.
- Project creation, billing, unrelated APIs and legacy source-upload buckets.

Import and baseline-plan verification records must stay private: JSON plans/state
can include project and identity metadata even when secret values are excluded.
The repeatable validation and adoption procedures are in [README.md](./README.md).
