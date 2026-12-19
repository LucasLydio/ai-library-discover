variable "project_id" {
  description = "Existing GCP project; no project or billing account is created."
  type        = string
}

variable "region" {
  description = "Region of the existing portfolio environment."
  type        = string
}

variable "adoption_ids" {
  description = "Canonical import IDs for the existing resources. No credentials or secret versions."
  type        = map(string)
}

variable "service_name" { type = string }
variable "database_instance_name" { type = string }
variable "database_zone" { type = string }
variable "migration_bucket_name" { type = string }
variable "state_bucket_name" {
  description = "Existing private backend bucket; its lifecycle remains in the bootstrap stack."
  type        = string
}
variable "bootstrap_operator_member" { type = string }
variable "github_owner_id" { type = string }
variable "github_repository_id" { type = string }
variable "github_repository" { type = string }
variable "initial_images" {
  description = "Existing immutable images used only to establish the baseline; releases own subsequent image updates."
  type        = object({ web = string, worker = string, migrator = string })
}
variable "runtime_hosts" {
  description = "Current canonical origin and exact advertised Cloud Run host inventory; no wildcard hostnames."
  type        = object({ public_origin = string, allowed_hosts = string, redirect_hosts = string })
}

data "google_project" "current" { project_id = var.project_id }
