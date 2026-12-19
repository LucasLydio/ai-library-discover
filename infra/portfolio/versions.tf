terraform {
  required_version = ">= 1.10, < 2.0"
  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 7.0"
    }
  }
  backend "gcs" {}
}

provider "google" {
  project                         = var.project_id
  region                          = var.region
  billing_project                 = var.project_id
  user_project_override           = true
  add_terraform_attribution_label = false
}
