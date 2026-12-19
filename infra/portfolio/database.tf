resource "google_sql_database_instance" "catalog" {
  database_version                     = "POSTGRES_16"
  deletion_policy                      = "DELETE"
  deletion_protection                  = true
  enforce_new_sql_network_architecture = true
  instance_type                        = "CLOUD_SQL_INSTANCE"
  name                                 = var.database_instance_name
  node_count                           = 0
  project                              = var.project_id
  region                               = var.region
  replica_names                        = []
  replication_cluster {
  }
  settings {
    activation_policy                = "ALWAYS"
    auto_upgrade_enabled             = false
    availability_type                = "ZONAL"
    connector_enforcement            = "NOT_REQUIRED"
    data_disk_provisioned_iops       = 0
    data_disk_provisioned_throughput = 0
    deletion_protection_enabled      = true
    disk_autoresize                  = true
    disk_autoresize_limit            = 20
    disk_size                        = 10
    disk_type                        = "PD_SSD"
    edition                          = "ENTERPRISE"
    enable_dataplex_integration      = true
    enable_google_ml_integration     = false
    pricing_plan                     = "PER_USE"
    replication_lag_max_seconds      = 31536000
    retain_backups_on_delete         = false
    tier                             = "db-f1-micro"
    user_labels                      = {}
    backup_configuration {
      binary_log_enabled             = false
      enabled                        = true
      point_in_time_recovery_enabled = false
      start_time                     = "03:00"
      transaction_log_retention_days = 7
      backup_retention_settings {
        retained_backups = 7
        retention_unit   = "COUNT"
      }
    }
    data_cache_config {
      data_cache_enabled = false
    }
    ip_configuration {
      custom_subject_alternative_names              = []
      enable_private_path_for_google_cloud_services = false
      ipv4_enabled                                  = true
      server_ca_mode                                = "GOOGLE_MANAGED_INTERNAL_CA"
      ssl_mode                                      = "ALLOW_UNENCRYPTED_AND_ENCRYPTED"
    }
    location_preference {
      zone = var.database_zone
    }
  }
  lifecycle { prevent_destroy = true }
}

resource "google_sql_database" "books" {
  charset         = "UTF8"
  collation       = "en_US.UTF8"
  deletion_policy = "DELETE"
  instance        = google_sql_database_instance.catalog.name
  name            = "books"
  project         = var.project_id
  lifecycle { prevent_destroy = true }
}
