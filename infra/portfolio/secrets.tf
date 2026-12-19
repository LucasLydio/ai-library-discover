resource "google_secret_manager_secret" "library_curator_database_url" {
  annotations         = {}
  deletion_policy     = "DELETE"
  deletion_protection = false
  labels              = {}
  project             = var.project_id
  secret_id           = "library-curator-database-url"
  version_aliases     = {}
  replication {
    auto {
    }
  }
  lifecycle { prevent_destroy = true }
}

resource "google_secret_manager_secret" "book_catalog_reader_password" {
  annotations         = {}
  deletion_policy     = "DELETE"
  deletion_protection = false
  labels              = {}
  project             = var.project_id
  secret_id           = "book-catalog-reader-password"
  version_aliases     = {}
  replication {
    auto {
    }
  }
  lifecycle { prevent_destroy = true }
}

resource "google_secret_manager_secret" "library_openai_api_key" {
  annotations         = {}
  deletion_policy     = "DELETE"
  deletion_protection = false
  labels              = {}
  project             = var.project_id
  secret_id           = "library-openai-api-key"
  version_aliases     = {}
  replication {
    auto {
    }
  }
  lifecycle { prevent_destroy = true }
}

resource "google_secret_manager_secret" "library_index_database_url" {
  annotations         = {}
  deletion_policy     = "DELETE"
  deletion_protection = false
  labels              = {}
  project             = var.project_id
  secret_id           = "library-index-database-url"
  version_aliases     = {}
  replication {
    auto {
    }
  }
  lifecycle { prevent_destroy = true }
}

resource "google_secret_manager_secret" "library_auth_database_url" {
  annotations         = {}
  deletion_policy     = "DELETE"
  deletion_protection = false
  labels              = {}
  project             = var.project_id
  secret_id           = "library-auth-database-url"
  version_aliases     = {}
  replication {
    auto {
    }
  }
  lifecycle { prevent_destroy = true }
}

resource "google_secret_manager_secret" "library_search_database_url" {
  annotations         = {}
  deletion_policy     = "DELETE"
  deletion_protection = false
  labels              = {}
  project             = var.project_id
  secret_id           = "library-search-database-url"
  version_aliases     = {}
  replication {
    auto {
    }
  }
  lifecycle { prevent_destroy = true }
}

resource "google_secret_manager_secret" "library_migration_database_url" {
  annotations         = {}
  deletion_policy     = "DELETE"
  deletion_protection = false
  labels              = {}
  project             = var.project_id
  secret_id           = "library-migration-database-url"
  version_aliases     = {}
  replication {
    auto {
    }
  }
  lifecycle { prevent_destroy = true }
}
