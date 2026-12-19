terraform {
  required_version = ">= 1.10, < 2.0"
  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 7.0"
    }
  }
  # Initialize locally for the first bucket creation, then migrate this state
  # into the bucket using backend.local.hcl. Never commit local state.
  backend "gcs" {}
}

variable "project_id" { type = string }
variable "region" { type = string }
variable "state_bucket_name" { type = string }

provider "google" {
  project               = var.project_id
  billing_project       = var.project_id
  user_project_override = true
}

resource "google_storage_bucket" "state" {
  name                        = var.state_bucket_name
  project                     = var.project_id
  location                    = var.region
  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"
  force_destroy               = false
  versioning { enabled = true }
  lifecycle { prevent_destroy = true }
}

output "state_bucket" { value = google_storage_bucket.state.name }
