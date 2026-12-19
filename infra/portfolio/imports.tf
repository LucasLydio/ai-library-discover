import {
  to = google_cloud_run_v2_service.web
  id = var.adoption_ids["google_cloud_run_v2_service.web"]
}

import {
  to = google_cloud_run_v2_job.worker
  id = var.adoption_ids["google_cloud_run_v2_job.worker"]
}

import {
  to = google_cloud_run_v2_job.migrator
  id = var.adoption_ids["google_cloud_run_v2_job.migrator"]
}

import {
  to = google_sql_database_instance.catalog
  id = var.adoption_ids["google_sql_database_instance.catalog"]
}

import {
  to = google_sql_database.books
  id = var.adoption_ids["google_sql_database.books"]
}

import {
  to = google_artifact_registry_repository.images
  id = var.adoption_ids["google_artifact_registry_repository.images"]
}

import {
  to = google_service_account.scheduler
  id = var.adoption_ids["google_service_account.scheduler"]
}

import {
  to = google_service_account.migrator
  id = var.adoption_ids["google_service_account.migrator"]
}

import {
  to = google_service_account.indexer
  id = var.adoption_ids["google_service_account.indexer"]
}

import {
  to = google_service_account.deployer
  id = var.adoption_ids["google_service_account.deployer"]
}

import {
  to = google_service_account.runtime
  id = var.adoption_ids["google_service_account.runtime"]
}

import {
  to = google_secret_manager_secret.book_catalog_reader_password
  id = var.adoption_ids["google_secret_manager_secret.book_catalog_reader_password"]
}

import {
  to = google_secret_manager_secret.library_auth_database_url
  id = var.adoption_ids["google_secret_manager_secret.library_auth_database_url"]
}

import {
  to = google_secret_manager_secret.library_curator_database_url
  id = var.adoption_ids["google_secret_manager_secret.library_curator_database_url"]
}

import {
  to = google_secret_manager_secret.library_index_database_url
  id = var.adoption_ids["google_secret_manager_secret.library_index_database_url"]
}

import {
  to = google_secret_manager_secret.library_migration_database_url
  id = var.adoption_ids["google_secret_manager_secret.library_migration_database_url"]
}

import {
  to = google_secret_manager_secret.library_openai_api_key
  id = var.adoption_ids["google_secret_manager_secret.library_openai_api_key"]
}

import {
  to = google_secret_manager_secret.library_search_database_url
  id = var.adoption_ids["google_secret_manager_secret.library_search_database_url"]
}

import {
  to = google_iam_workload_identity_pool.github
  id = var.adoption_ids["google_iam_workload_identity_pool.github"]
}

import {
  to = google_iam_workload_identity_pool_provider.github
  id = var.adoption_ids["google_iam_workload_identity_pool_provider.github"]
}

import {
  to = google_cloud_scheduler_job.indexer
  id = var.adoption_ids["google_cloud_scheduler_job.indexer"]
}

import {
  to = google_storage_bucket.migrations
  id = var.adoption_ids["google_storage_bucket.migrations"]
}

import {
  to = google_project_iam_member.indexer_cloudsql_client
  id = var.adoption_ids["google_project_iam_member.indexer_cloudsql_client"]
}

import {
  to = google_project_iam_member.migrator_cloudsql_client
  id = var.adoption_ids["google_project_iam_member.migrator_cloudsql_client"]
}

import {
  to = google_project_iam_member.runtime_cloudsql_client
  id = var.adoption_ids["google_project_iam_member.runtime_cloudsql_client"]
}

import {
  to = google_project_iam_member.deployer_run_developer
  id = var.adoption_ids["google_project_iam_member.deployer_run_developer"]
}

import {
  to = google_project_iam_member.deployer_run_sourceDeveloper
  id = var.adoption_ids["google_project_iam_member.deployer_run_sourceDeveloper"]
}

import {
  to = google_project_iam_member.deployer_serviceusage_serviceUsageConsumer
  id = var.adoption_ids["google_project_iam_member.deployer_serviceusage_serviceUsageConsumer"]
}

import {
  to = google_service_account_iam_member.migrator_iam_serviceAccountUser_0
  id = var.adoption_ids["google_service_account_iam_member.migrator_iam_serviceAccountUser_0"]
}

import {
  to = google_service_account_iam_member.indexer_iam_serviceAccountUser_0
  id = var.adoption_ids["google_service_account_iam_member.indexer_iam_serviceAccountUser_0"]
}

import {
  to = google_service_account_iam_member.deployer_iam_serviceAccountTokenCreator_0
  id = var.adoption_ids["google_service_account_iam_member.deployer_iam_serviceAccountTokenCreator_0"]
}

import {
  to = google_service_account_iam_member.deployer_iam_workloadIdentityUser_0
  id = var.adoption_ids["google_service_account_iam_member.deployer_iam_workloadIdentityUser_0"]
}

import {
  to = google_service_account_iam_member.runtime_iam_serviceAccountUser_0
  id = var.adoption_ids["google_service_account_iam_member.runtime_iam_serviceAccountUser_0"]
}

import {
  to = google_secret_manager_secret_iam_member.book_catalog_reader_password_runtime
  id = var.adoption_ids["google_secret_manager_secret_iam_member.book_catalog_reader_password_runtime"]
}

import {
  to = google_secret_manager_secret_iam_member.library_auth_database_url_runtime
  id = var.adoption_ids["google_secret_manager_secret_iam_member.library_auth_database_url_runtime"]
}

import {
  to = google_secret_manager_secret_iam_member.library_curator_database_url_runtime
  id = var.adoption_ids["google_secret_manager_secret_iam_member.library_curator_database_url_runtime"]
}

import {
  to = google_secret_manager_secret_iam_member.library_index_database_url_indexer
  id = var.adoption_ids["google_secret_manager_secret_iam_member.library_index_database_url_indexer"]
}

import {
  to = google_secret_manager_secret_iam_member.library_migration_database_url_migrator
  id = var.adoption_ids["google_secret_manager_secret_iam_member.library_migration_database_url_migrator"]
}

import {
  to = google_secret_manager_secret_iam_member.library_openai_api_key_indexer
  id = var.adoption_ids["google_secret_manager_secret_iam_member.library_openai_api_key_indexer"]
}

import {
  to = google_secret_manager_secret_iam_member.library_openai_api_key_runtime
  id = var.adoption_ids["google_secret_manager_secret_iam_member.library_openai_api_key_runtime"]
}

import {
  to = google_secret_manager_secret_iam_member.library_search_database_url_runtime
  id = var.adoption_ids["google_secret_manager_secret_iam_member.library_search_database_url_runtime"]
}

import {
  to = google_storage_bucket_iam_member.migration_importer
  id = var.adoption_ids["google_storage_bucket_iam_member.migration_importer"]
}

import {
  to = google_cloud_run_v2_service_iam_member.web_public
  id = var.adoption_ids["google_cloud_run_v2_service_iam_member.web_public"]
}

import {
  to = google_cloud_run_v2_job_iam_member.worker_scheduler
  id = var.adoption_ids["google_cloud_run_v2_job_iam_member.worker_scheduler"]
}

import {
  to = google_artifact_registry_repository_iam_member.registry_deployer
  id = var.adoption_ids["google_artifact_registry_repository_iam_member.registry_deployer"]
}
