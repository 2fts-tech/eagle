# One PR's API and database. GitHub Actions runs this: see .github/workflows/pr-environment.yml.
# The site is put up by the Firebase tool, because Terraform cannot upload files to it.

terraform {
  required_version = "~> 1.17"

  required_providers {
    google-beta = {
      source  = "hashicorp/google-beta"
      version = "~> 8.12"
    }
  }

  # Each PR has its own folder in the bucket.
  backend "gcs" {}
}

variable "project" {
  description = "ID of the Google Cloud project for the PR environments."
  type        = string
}

variable "pr" {
  description = "The PR's number."
  type        = number
}

variable "image" {
  description = "The API's container."
  type        = string
}

variable "clerk_issuer" {
  description = "Address of the Clerk instance people sign in with, such as https://example.clerk.accounts.dev."
  type        = string

  validation {
    condition     = can(regex("^https://[^/]+$", var.clerk_issuer))
    error_message = "This must start with https:// and have no slash at the end."
  }
}

locals {
  region = "europe-west2"
  name   = "pr-${var.pr}"
}

provider "google-beta" {
  project               = var.project
  region                = local.region
  billing_project       = var.project
  user_project_override = true
}

resource "google_firestore_database" "this" {
  provider                = google-beta
  name                    = local.name
  location_id             = local.region
  type                    = "FIRESTORE_NATIVE"
  delete_protection_state = "DELETE_PROTECTION_DISABLED"
  deletion_policy         = "DELETE"
}

# Stops browsers from reading the database directly. Only the API may.
resource "google_firebaserules_ruleset" "this" {
  provider = google-beta

  source {
    files {
      name    = "firestore.rules"
      content = file("${path.module}/../../backend/firestore.rules")
    }
  }

  lifecycle {
    create_before_destroy = true
  }
}

resource "google_firebaserules_release" "this" {
  provider     = google-beta
  name         = "cloud.firestore/${google_firestore_database.this.name}"
  ruleset_name = google_firebaserules_ruleset.this.name
}

resource "google_cloud_run_v2_service" "api" {
  provider            = google-beta
  name                = "eagle-api-${local.name}"
  location            = local.region
  deletion_protection = false

  # Firebase Hosting can only reach a public API. The API checks who is signed in itself.
  invoker_iam_disabled = true

  scaling {
    max_instance_count = 1
  }

  template {
    service_account = "eagle-api@${var.project}.iam.gserviceaccount.com"

    containers {
      image = var.image

      dynamic "env" {
        for_each = {
          GOOGLE_CLOUD_PROJECT       = var.project
          FIRESTORE_DATABASE         = google_firestore_database.this.name
          ENVIRONMENT                = "preview"
          ADMIN_OPERATOR_SERVICE_NOS = "TEST001"
          CLERK_AUDIENCE             = "eagle_api"
          CLERK_ISSUER               = var.clerk_issuer
          CLERK_JWKS_URL             = "${var.clerk_issuer}/.well-known/jwks.json"
        }
        content {
          name  = env.key
          value = env.value
        }
      }

      env {
        name = "CLERK_SECRET_KEY"
        value_source {
          secret_key_ref {
            secret  = "clerk-secret-key"
            version = "latest"
          }
        }
      }
    }
  }
}
