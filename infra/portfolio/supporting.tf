resource "google_cloud_scheduler_job" "indexer" {
  attempt_deadline = "60s"
  deletion_policy  = "DELETE"
  description      = "Process the durable catalog import queue"
  name             = "book-discovery-indexer-tick"
  paused           = false
  project          = var.project_id
  region           = var.region
  schedule         = "* * * * *"
  time_zone        = "Etc/UTC"
  http_target {
    body = "e30="
    headers = {
      Content-Type = "application/json"
    }
    http_method = "POST"
    uri         = format("https://run.googleapis.com/v2/%s:run", google_cloud_run_v2_job.worker.id)
    oauth_token {
      scope                 = "https://www.googleapis.com/auth/cloud-platform"
      service_account_email = google_service_account.scheduler.email
    }
  }
  retry_config {
    max_backoff_duration = "3600s"
    max_doublings        = 5
    max_retry_duration   = "0s"
    min_backoff_duration = "5s"
    retry_count          = 0
  }
}

resource "google_artifact_registry_repository" "images" {
  cleanup_policy_dry_run = false
  deletion_policy        = "DELETE"
  description            = "Cloud Run source deployments"
  format                 = "DOCKER"
  labels                 = {}
  location               = var.region
  mode                   = "STANDARD_REPOSITORY"
  project                = var.project_id
  repository_id          = "cloud-run-source-deploy"
  vulnerability_scanning_config {
  }
}

resource "google_storage_bucket" "migrations" {
  default_event_based_hold    = false
  deletion_policy             = "DELETE"
  enable_object_retention     = false
  force_destroy               = false
  labels                      = {}
  location                    = upper(var.region)
  name                        = var.migration_bucket_name
  project                     = var.project_id
  public_access_prevention    = "inherited"
  requester_pays              = false
  storage_class               = "STANDARD"
  uniform_bucket_level_access = true
  hierarchical_namespace {
    enabled = false
  }
  soft_delete_policy {
    retention_duration_seconds = 604800
  }
  lifecycle { prevent_destroy = true }
}
