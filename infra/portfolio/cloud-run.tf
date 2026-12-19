resource "google_cloud_run_v2_service" "web" {
  annotations          = {}
  client               = "gcloud"
  client_version       = "595.0.0"
  custom_audiences     = []
  default_uri_disabled = false
  deletion_policy      = "DELETE"
  deletion_protection  = true
  iap_enabled          = false
  ingress              = "INGRESS_TRAFFIC_ALL"
  invoker_iam_disabled = false
  labels               = {}
  launch_stage         = "GA"
  location             = var.region
  name                 = var.service_name
  project              = var.project_id
  scaling {
    manual_instance_count = 0
    max_instance_count    = 5
    min_instance_count    = 0
  }
  template {
    annotations                      = {}
    gpu_zonal_redundancy_disabled    = false
    health_check_disabled            = false
    labels                           = {}
    max_instance_request_concurrency = 80
    service_account                  = google_service_account.runtime.email
    session_affinity                 = false
    timeout                          = "60s"
    containers {
      args             = []
      command          = []
      depends_on       = []
      image            = var.initial_images["web"]
      sandbox_launcher = false
      env {
        name  = "AI_GLOBAL_DAILY_LIMIT"
        value = "50"
      }
      env {
        name  = "AI_READER_DAILY_LIMIT"
        value = "10"
      }
      env {
        name = "AUTH_DATABASE_URL"
        value_source {
          secret_key_ref {
            secret  = "library-auth-database-url"
            version = "latest"
          }
        }
      }
      env {
        name  = "BOOK_ONLY"
        value = "true"
      }
      env {
        name  = "CANONICAL_REDIRECT_HOSTS"
        value = var.runtime_hosts.redirect_hosts
      }
      env {
        name = "CATALOG_ADMIN_DATABASE_URL"
        value_source {
          secret_key_ref {
            secret  = "library-curator-database-url"
            version = "latest"
          }
        }
      }
      env {
        name = "DATABASE_URL"
        value_source {
          secret_key_ref {
            secret  = "library-search-database-url"
            version = "latest"
          }
        }
      }
      env {
        name  = "ENABLE_ADMIN_IMPORT"
        value = "true"
      }
      env {
        name  = "ENABLE_AI_SEARCH"
        value = "true"
      }
      env {
        name  = "NG_ALLOWED_HOSTS"
        value = var.runtime_hosts.allowed_hosts
      }
      env {
        name = "OPENAI_API_KEY"
        value_source {
          secret_key_ref {
            secret  = "library-openai-api-key"
            version = "latest"
          }
        }
      }
      env {
        name  = "PUBLIC_ORIGIN"
        value = var.runtime_hosts.public_origin
      }
      env {
        name = "SEARCH_DATABASE_URL"
        value_source {
          secret_key_ref {
            secret  = "library-search-database-url"
            version = "latest"
          }
        }
      }
      ports {
        container_port = 8080
        name           = "http1"
      }
      resources {
        cpu_idle = true
        limits = {
          cpu    = "1000m"
          memory = "512Mi"
        }
        startup_cpu_boost = true
      }
      startup_probe {
        failure_threshold     = 1
        initial_delay_seconds = 0
        period_seconds        = 240
        timeout_seconds       = 240
        tcp_socket {
          port = 8080
        }
      }
      volume_mounts {
        mount_path = "/cloudsql"
        name       = "cloudsql"
      }
    }
    scaling {
      max_instance_count = 2
      min_instance_count = 0
    }
    volumes {
      name = "cloudsql"
      cloud_sql_instance {
        instances = [google_sql_database_instance.catalog.connection_name]
      }
    }
  }
  lifecycle {
    prevent_destroy = true
    ignore_changes  = [client, client_version, build_config, template[0].revision, template[0].containers[0].image, traffic]
  }
}

resource "google_cloud_run_v2_job" "worker" {
  annotations         = {}
  client              = "gcloud"
  client_version      = "595.0.0"
  deletion_policy     = "DELETE"
  deletion_protection = true
  labels              = {}
  launch_stage        = "GA"
  location            = var.region
  name                = format("%s-indexer", var.service_name)
  project             = var.project_id
  template {
    annotations = {}
    labels      = {}
    parallelism = 1
    task_count  = 1
    template {
      execution_environment         = "EXECUTION_ENVIRONMENT_GEN2"
      gpu_zonal_redundancy_disabled = false
      max_retries                   = 0
      service_account               = google_service_account.indexer.email
      timeout                       = "1800s"
      containers {
        args       = ["db/catalog-worker.mjs"]
        command    = ["node"]
        depends_on = []
        image      = var.initial_images["worker"]
        env {
          name  = "EMBEDDING_MODEL"
          value = "text-embedding-3-small"
        }
        env {
          name  = "INDEX_DAILY_LIMIT"
          value = "100"
        }
        env {
          name = "INDEX_DATABASE_URL"
          value_source {
            secret_key_ref {
              secret  = "library-index-database-url"
              version = "latest"
            }
          }
        }
        env {
          name = "OPENAI_API_KEY"
          value_source {
            secret_key_ref {
              secret  = "library-openai-api-key"
              version = "latest"
            }
          }
        }
        resources {
          limits = {
            cpu    = "1000m"
            memory = "512Mi"
          }
        }
        volume_mounts {
          mount_path = "/cloudsql"
          name       = "cloudsql"
        }
      }
      volumes {
        name = "cloudsql"
        cloud_sql_instance {
          instances = [google_sql_database_instance.catalog.connection_name]
        }
      }
    }
  }
  lifecycle {
    prevent_destroy = true
    ignore_changes  = [client, client_version, template[0].template[0].containers[0].image]
  }
}

resource "google_cloud_run_v2_job" "migrator" {
  annotations         = {}
  client              = "gcloud"
  client_version      = "595.0.0"
  deletion_policy     = "DELETE"
  deletion_protection = true
  labels              = {}
  launch_stage        = "GA"
  location            = var.region
  name                = format("%s-migrate", var.service_name)
  project             = var.project_id
  template {
    annotations = {}
    labels      = {}
    parallelism = 1
    task_count  = 1
    template {
      execution_environment         = "EXECUTION_ENVIRONMENT_GEN2"
      gpu_zonal_redundancy_disabled = false
      max_retries                   = 0
      service_account               = google_service_account.migrator.email
      timeout                       = "300s"
      containers {
        args       = ["db/migrate-release.mjs"]
        command    = ["node"]
        depends_on = []
        image      = var.initial_images["migrator"]
        env {
          name = "MIGRATION_DATABASE_URL"
          value_source {
            secret_key_ref {
              secret  = "library-migration-database-url"
              version = "latest"
            }
          }
        }
        resources {
          limits = {
            cpu    = "1000m"
            memory = "512Mi"
          }
        }
        volume_mounts {
          mount_path = "/cloudsql"
          name       = "cloudsql"
        }
      }
      volumes {
        name = "cloudsql"
        cloud_sql_instance {
          instances = [google_sql_database_instance.catalog.connection_name]
        }
      }
    }
  }
  lifecycle {
    prevent_destroy = true
    ignore_changes  = [client, client_version, template[0].template[0].containers[0].image]
  }
}
