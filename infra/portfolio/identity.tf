resource "google_service_account" "migrator" {
  account_id      = "book-discovery-migrator"
  deletion_policy = "DELETE"
  disabled        = false
  display_name    = "Book discovery migration"
  project         = var.project_id
}

resource "google_service_account" "runtime" {
  account_id      = "book-discovery-runtime"
  deletion_policy = "DELETE"
  description     = "Cloud Run runtime identity with no application API permissions yet"
  disabled        = false
  display_name    = "Book discovery runtime"
  project         = var.project_id
}

resource "google_iam_workload_identity_pool" "github" {
  deletion_policy           = "DELETE"
  disabled                  = false
  display_name              = "GitHub portfolio releases"
  project                   = data.google_project.current.number
  workload_identity_pool_id = "github"
}

resource "google_iam_workload_identity_pool_provider" "github" {
  attribute_condition = format("assertion.repository_owner_id == '%s' && assertion.repository_id == '%s' && assertion.ref == 'refs/heads/main' && assertion.workflow_ref == '%s/.github/workflows/ci.yml@refs/heads/main'", var.github_owner_id, var.github_repository_id, var.github_repository)
  attribute_mapping = {
    "attribute.repository_id" = "assertion.repository_id"
    "google.subject"          = "assertion.sub"
  }
  deletion_policy                    = "DELETE"
  disabled                           = false
  display_name                       = "Main branch release workflow"
  project                            = data.google_project.current.number
  workload_identity_pool_id          = google_iam_workload_identity_pool.github.workload_identity_pool_id
  workload_identity_pool_provider_id = "github-actions"
  oidc {
    allowed_audiences = []
    issuer_uri        = "https://token.actions.githubusercontent.com"
  }
}

resource "google_service_account" "scheduler" {
  account_id      = "book-discovery-scheduler"
  deletion_policy = "DELETE"
  disabled        = false
  display_name    = "Book discovery scheduler"
  project         = var.project_id
}

resource "google_service_account" "deployer" {
  account_id      = "book-discovery-deployer"
  deletion_policy = "DELETE"
  description     = "Least-privilege Cloud Run source deployment identity"
  disabled        = false
  display_name    = "Book discovery deployer"
  project         = var.project_id
}

resource "google_service_account" "indexer" {
  account_id      = "book-discovery-indexer"
  deletion_policy = "DELETE"
  disabled        = false
  display_name    = "Book discovery worker"
  project         = var.project_id
}
