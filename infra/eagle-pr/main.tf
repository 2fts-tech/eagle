# The lasting parts of the project that hosts the PR environments.
# Run by hand, by a project owner. Each PR's own parts are in ../pull-request.

terraform {
  required_version = "~> 1.17"

  required_providers {
    google-beta = {
      source  = "hashicorp/google-beta"
      version = "~> 8.12"
    }
  }

  # This bucket is made by hand, and only the owner can open it.
  backend "gcs" {}
}

variable "project" {
  description = "ID of the Google Cloud project for the PR environments."
  type        = string

  validation {
    condition     = !contains(["eagle-1626d", "eagle-test-10401"], var.project)
    error_message = "This must be the project for PR environments, not production or test."
  }
}

locals {
  region = "europe-west2"
}

# Counts API use against this project. Firebase's APIs refuse calls without it.
provider "google-beta" {
  project               = var.project
  region                = local.region
  billing_project       = var.project
  user_project_override = true
}

# Only for turning APIs on, because that has to work before the project can count anything.
provider "google-beta" {
  alias                 = "setup"
  project               = var.project
  user_project_override = false
}

resource "google_project_service" "api" {
  provider = google-beta.setup
  for_each = toset([
    "artifactregistry.googleapis.com",
    "cloudresourcemanager.googleapis.com",
    "firebase.googleapis.com",
    "firebasehosting.googleapis.com",
    "firebaserules.googleapis.com",
    "firestore.googleapis.com",
    "iam.googleapis.com",
    "iamcredentials.googleapis.com",
    "run.googleapis.com",
    "secretmanager.googleapis.com",
    "serviceusage.googleapis.com",
    "sts.googleapis.com",
  ])

  service            = each.key
  disable_on_destroy = false
}

# Google can give a new project an account that may edit everything. Nothing here uses it.
resource "google_project_default_service_accounts" "none" {
  provider = google-beta
  project  = var.project
  action   = "DEPRIVILEGE"

  depends_on = [google_project_service.api]
}

resource "google_firebase_project" "this" {
  provider   = google-beta
  depends_on = [google_project_service.api]
}

# Each PR gets its own link on this one site.
resource "google_firebase_hosting_site" "this" {
  provider = google-beta
  site_id  = var.project

  depends_on = [google_firebase_project.this]
}
