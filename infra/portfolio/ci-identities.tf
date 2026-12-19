locals {
  infra_read_permissions = [
    "artifactregistry.repositories.get", "artifactregistry.repositories.getIamPolicy",
    "cloudscheduler.jobs.get", "cloudsql.databases.get", "cloudsql.instances.get",
    "iam.roles.get", "iam.serviceAccounts.get", "iam.serviceAccounts.getIamPolicy",
    "iam.googleapis.com/workloadIdentityPools.get", "iam.googleapis.com/workloadIdentityPoolProviders.get",
    "iam.workloadIdentityPools.getAttestationRules",
    "resourcemanager.projects.get", "resourcemanager.projects.getIamPolicy",
    "run.jobs.get", "run.jobs.getIamPolicy", "run.services.get", "run.services.getIamPolicy",
    "secretmanager.secrets.get", "secretmanager.secrets.getIamPolicy",
    "serviceusage.services.get", "serviceusage.services.list", "serviceusage.services.use", "serviceusage.operations.get",
    "run.operations.get",
    "storage.buckets.get", "storage.buckets.getIamPolicy", "storage.objects.list",
  ]
  infra_write_permissions = [
    "artifactregistry.repositories.create", "artifactregistry.repositories.update", "artifactregistry.repositories.delete", "artifactregistry.repositories.setIamPolicy",
    "cloudscheduler.jobs.create", "cloudscheduler.jobs.update", "cloudscheduler.jobs.delete", "cloudscheduler.jobs.pause", "cloudscheduler.jobs.enable",
    "cloudsql.databases.create", "cloudsql.databases.update", "cloudsql.databases.delete", "cloudsql.instances.create", "cloudsql.instances.update", "cloudsql.instances.delete",
    "iam.roles.create", "iam.roles.update", "iam.roles.delete", "iam.roles.undelete",
    "iam.serviceAccounts.create", "iam.serviceAccounts.update", "iam.serviceAccounts.delete", "iam.serviceAccounts.setIamPolicy",
    "iam.googleapis.com/workloadIdentityPools.create", "iam.googleapis.com/workloadIdentityPools.update", "iam.googleapis.com/workloadIdentityPools.delete",
    "iam.googleapis.com/workloadIdentityPoolProviders.create", "iam.googleapis.com/workloadIdentityPoolProviders.update", "iam.googleapis.com/workloadIdentityPoolProviders.delete",
    "resourcemanager.projects.setIamPolicy", "run.jobs.create", "run.jobs.update", "run.jobs.delete", "run.jobs.setIamPolicy",
    "run.services.create", "run.services.update", "run.services.delete", "run.services.setIamPolicy",
    "secretmanager.secrets.create", "secretmanager.secrets.update", "secretmanager.secrets.delete", "secretmanager.secrets.setIamPolicy",
    "serviceusage.services.enable", "storage.buckets.create", "storage.buckets.update", "storage.buckets.delete", "storage.buckets.setIamPolicy",
  ]
}

resource "google_service_account" "infra_plan" {
  project      = var.project_id
  account_id   = "book-discovery-infra-plan"
  display_name = "Read-only Terraform planning"
}
resource "google_service_account" "infra_apply" {
  project      = var.project_id
  account_id   = "book-discovery-infra-apply"
  display_name = "Approved main-branch Terraform applies"
}
resource "google_project_iam_custom_role" "infra_plan" {
  project     = var.project_id
  role_id     = "bookDiscoveryInfraPlan"
  title       = "Book discovery infrastructure read"
  permissions = local.infra_read_permissions
}
resource "google_project_iam_custom_role" "infra_apply" {
  project     = var.project_id
  role_id     = "bookDiscoveryInfraApply"
  title       = "Book discovery reviewed infrastructure changes"
  permissions = concat(local.infra_read_permissions, local.infra_write_permissions)
}
resource "google_project_iam_member" "infra_plan" {
  project = var.project_id
  role    = google_project_iam_custom_role.infra_plan.name
  member  = format("serviceAccount:%s", google_service_account.infra_plan.email)
}
resource "google_project_iam_member" "infra_apply" {
  project = var.project_id
  role    = google_project_iam_custom_role.infra_apply.name
  member  = format("serviceAccount:%s", google_service_account.infra_apply.email)
}
resource "google_service_account_iam_member" "infra_runtime_act_as" {
  for_each           = { web = google_service_account.runtime.name, worker = google_service_account.indexer.name, migrator = google_service_account.migrator.name }
  service_account_id = each.value
  role               = "roles/iam.serviceAccountUser"
  member             = format("serviceAccount:%s", google_service_account.infra_apply.email)
}

# A separate pool is essential: adding PR trust to the app pool would widen its
# existing repository-wide principalSet grant to the app deployer.
resource "google_iam_workload_identity_pool" "infrastructure" {
  project                   = var.project_id
  workload_identity_pool_id = "portfolio-infra"
  display_name              = "Isolated Terraform CI"
}
resource "google_iam_workload_identity_pool_provider" "infrastructure" {
  project                            = var.project_id
  workload_identity_pool_id          = google_iam_workload_identity_pool.infrastructure.workload_identity_pool_id
  workload_identity_pool_provider_id = "github-infrastructure"
  display_name                       = "Protected infrastructure CI"
  # GitHub may issue legacy or immutable-ID sub formats. Derive an unambiguous
  # principal from separately validated repository/environment claims instead.
  attribute_mapping   = { "google.subject" = "'repo:' + assertion.repository_id + ':environment:' + assertion.environment" }
  attribute_condition = format("assertion.repository_owner_id == '%s' && assertion.repository_id == '%s' && assertion.ref == 'refs/heads/main' && assertion.event_name in ['push', 'workflow_dispatch'] && assertion.workflow_ref == '%s/.github/workflows/infrastructure.yml@refs/heads/main' && assertion.environment in ['portfolio-infra-plan', 'portfolio-infra-apply']", var.github_owner_id, var.github_repository_id, var.github_repository)
  oidc { issuer_uri = "https://token.actions.githubusercontent.com" }
}
resource "google_service_account_iam_member" "infra_federation" {
  for_each           = { plan = { account = google_service_account.infra_plan.name, environment = "portfolio-infra-plan" }, apply = { account = google_service_account.infra_apply.name, environment = "portfolio-infra-apply" } }
  service_account_id = each.value.account
  role               = "roles/iam.workloadIdentityUser"
  member             = format("principal://iam.googleapis.com/%s/subject/repo:%s:environment:%s", google_iam_workload_identity_pool.infrastructure.name, var.github_repository_id, each.value.environment)
  lifecycle { create_before_destroy = true }
}
resource "google_storage_bucket_iam_member" "infra_plan_state" {
  bucket = var.state_bucket_name
  role   = "roles/storage.objectViewer"
  member = format("serviceAccount:%s", google_service_account.infra_plan.email)
  condition {
    title      = "PortfolioStateAndInputsOnly"
    expression = format("resource.name.startsWith('projects/_/buckets/%s/objects/terraform/portfolio/') || resource.name.startsWith('projects/_/buckets/%s/objects/config/portfolio.')", var.state_bucket_name, var.state_bucket_name)
  }
}
resource "google_storage_bucket_iam_member" "infra_apply_state" {
  bucket = var.state_bucket_name
  role   = "roles/storage.objectAdmin"
  member = format("serviceAccount:%s", google_service_account.infra_apply.email)
  condition {
    title      = "PortfolioStateAndApprovedPlansOnly"
    expression = format("resource.name.startsWith('projects/_/buckets/%s/objects/terraform/portfolio/') || resource.name.startsWith('projects/_/buckets/%s/objects/plans/')", var.state_bucket_name, var.state_bucket_name)
  }
}
resource "google_storage_bucket_iam_member" "infra_apply_inputs" {
  bucket = var.state_bucket_name
  role   = "roles/storage.objectViewer"
  member = format("serviceAccount:%s", google_service_account.infra_apply.email)
  condition {
    title      = "ReadPortfolioInputs"
    expression = format("resource.name.startsWith('projects/_/buckets/%s/objects/config/portfolio.')", var.state_bucket_name)
  }
}

resource "google_storage_bucket_iam_member" "infra_plan_reports" {
  bucket = var.state_bucket_name
  role   = "roles/storage.objectCreator"
  member = format("serviceAccount:%s", google_service_account.infra_plan.email)
  condition {
    title      = "AppendPrivatePlanReports"
    expression = format("resource.name.startsWith('projects/_/buckets/%s/objects/plans/')", var.state_bucket_name)
  }
}

resource "google_service_account_iam_member" "infra_operator" {
  for_each           = { plan = google_service_account.infra_plan.name, apply = google_service_account.infra_apply.name }
  service_account_id = each.value
  role               = "roles/iam.serviceAccountTokenCreator"
  member             = var.bootstrap_operator_member
}
