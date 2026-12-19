output "service_uri" { value = google_cloud_run_v2_service.web.uri }
output "database_connection_name" { value = google_sql_database_instance.catalog.connection_name }
output "worker_name" { value = google_cloud_run_v2_job.worker.id }
output "github_identity_provider" { value = google_iam_workload_identity_pool_provider.github.name }
