resource "google_cloud_run_v2_job_iam_member" "worker_scheduler" {
  location = var.region
  member   = format("serviceAccount:%s", google_service_account.scheduler.email)
  name     = google_cloud_run_v2_job.worker.id
  project  = var.project_id
  role     = "roles/run.invoker"
}

resource "google_secret_manager_secret_iam_member" "library_openai_api_key_runtime" {
  member    = format("serviceAccount:%s", google_service_account.runtime.email)
  project   = var.project_id
  role      = "roles/secretmanager.secretAccessor"
  secret_id = google_secret_manager_secret.library_openai_api_key.id
}

resource "google_secret_manager_secret_iam_member" "library_search_database_url_runtime" {
  member    = format("serviceAccount:%s", google_service_account.runtime.email)
  project   = var.project_id
  role      = "roles/secretmanager.secretAccessor"
  secret_id = google_secret_manager_secret.library_search_database_url.id
}

resource "google_service_account_iam_member" "indexer_iam_serviceAccountUser_0" {
  member             = format("serviceAccount:%s", google_service_account.deployer.email)
  role               = "roles/iam.serviceAccountUser"
  service_account_id = google_service_account.indexer.name
}

resource "google_cloud_run_v2_service_iam_member" "web_public" {
  location = var.region
  member   = "allUsers"
  name     = google_cloud_run_v2_service.web.id
  project  = var.project_id
  role     = "roles/run.invoker"
}

resource "google_service_account_iam_member" "deployer_iam_serviceAccountTokenCreator_0" {
  member             = var.bootstrap_operator_member
  role               = "roles/iam.serviceAccountTokenCreator"
  service_account_id = google_service_account.deployer.name
}

resource "google_secret_manager_secret_iam_member" "library_index_database_url_indexer" {
  member    = format("serviceAccount:%s", google_service_account.indexer.email)
  project   = var.project_id
  role      = "roles/secretmanager.secretAccessor"
  secret_id = google_secret_manager_secret.library_index_database_url.id
}

resource "google_service_account_iam_member" "migrator_iam_serviceAccountUser_0" {
  member             = format("serviceAccount:%s", google_service_account.deployer.email)
  role               = "roles/iam.serviceAccountUser"
  service_account_id = google_service_account.migrator.name
}

resource "google_secret_manager_secret_iam_member" "library_curator_database_url_runtime" {
  member    = format("serviceAccount:%s", google_service_account.runtime.email)
  project   = var.project_id
  role      = "roles/secretmanager.secretAccessor"
  secret_id = google_secret_manager_secret.library_curator_database_url.id
}

resource "google_secret_manager_secret_iam_member" "library_auth_database_url_runtime" {
  member    = format("serviceAccount:%s", google_service_account.runtime.email)
  project   = var.project_id
  role      = "roles/secretmanager.secretAccessor"
  secret_id = google_secret_manager_secret.library_auth_database_url.id
}

resource "google_project_iam_member" "deployer_serviceusage_serviceUsageConsumer" {
  member  = format("serviceAccount:%s", google_service_account.deployer.email)
  project = var.project_id
  role    = "roles/serviceusage.serviceUsageConsumer"
}

resource "google_storage_bucket_iam_member" "migration_importer" {
  bucket = google_storage_bucket.migrations.name
  member = format("serviceAccount:%s", google_sql_database_instance.catalog.service_account_email_address)
  role   = "roles/storage.objectViewer"
}

resource "google_secret_manager_secret_iam_member" "library_openai_api_key_indexer" {
  member    = format("serviceAccount:%s", google_service_account.indexer.email)
  project   = var.project_id
  role      = "roles/secretmanager.secretAccessor"
  secret_id = google_secret_manager_secret.library_openai_api_key.id
}

resource "google_secret_manager_secret_iam_member" "book_catalog_reader_password_runtime" {
  member    = format("serviceAccount:%s", google_service_account.runtime.email)
  project   = var.project_id
  role      = "roles/secretmanager.secretAccessor"
  secret_id = google_secret_manager_secret.book_catalog_reader_password.id
}

resource "google_service_account_iam_member" "deployer_iam_workloadIdentityUser_0" {
  member             = format("principalSet://iam.googleapis.com/%s/attribute.repository_id/%s", google_iam_workload_identity_pool.github.name, var.github_repository_id)
  role               = "roles/iam.workloadIdentityUser"
  service_account_id = google_service_account.deployer.name
}

resource "google_project_iam_member" "indexer_cloudsql_client" {
  member  = format("serviceAccount:%s", google_service_account.indexer.email)
  project = var.project_id
  role    = "roles/cloudsql.client"
}

resource "google_secret_manager_secret_iam_member" "library_migration_database_url_migrator" {
  member    = format("serviceAccount:%s", google_service_account.migrator.email)
  project   = var.project_id
  role      = "roles/secretmanager.secretAccessor"
  secret_id = google_secret_manager_secret.library_migration_database_url.id
}

resource "google_service_account_iam_member" "runtime_iam_serviceAccountUser_0" {
  member             = format("serviceAccount:%s", google_service_account.deployer.email)
  role               = "roles/iam.serviceAccountUser"
  service_account_id = google_service_account.runtime.name
}

resource "google_artifact_registry_repository_iam_member" "registry_deployer" {
  location   = var.region
  member     = format("serviceAccount:%s", google_service_account.deployer.email)
  project    = var.project_id
  repository = google_artifact_registry_repository.images.id
  role       = "roles/artifactregistry.writer"
}

resource "google_project_iam_member" "migrator_cloudsql_client" {
  member  = format("serviceAccount:%s", google_service_account.migrator.email)
  project = var.project_id
  role    = "roles/cloudsql.client"
}

resource "google_project_iam_member" "runtime_cloudsql_client" {
  member  = format("serviceAccount:%s", google_service_account.runtime.email)
  project = var.project_id
  role    = "roles/cloudsql.client"
}

resource "google_cloud_run_v2_service_iam_member" "app_release" {
  project  = var.project_id
  location = var.region
  name     = google_cloud_run_v2_service.web.id
  role     = "roles/run.developer"
  member   = format("serviceAccount:%s", google_service_account.deployer.email)
}

resource "google_cloud_run_v2_job_iam_member" "app_release" {
  for_each = { worker = google_cloud_run_v2_job.worker.id, migrator = google_cloud_run_v2_job.migrator.id }
  project  = var.project_id
  location = var.region
  name     = each.value
  role     = "roles/run.developer"
  member   = format("serviceAccount:%s", google_service_account.deployer.email)
}
