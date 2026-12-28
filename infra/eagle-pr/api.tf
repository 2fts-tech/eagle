# What the API needs in every PR environment.

# The account the API runs as.
resource "google_service_account" "api" {
  provider     = google-beta
  account_id   = "eagle-api"
  display_name = "EAGLE API"

  depends_on = [google_project_service.api]
}

resource "google_project_iam_member" "api_uses_databases" {
  provider = google-beta
  project  = var.project
  role     = "roles/datastore.user"
  member   = google_service_account.api.member
}

# Only the secret's name is here. Its value is typed in by hand, so it never
# ends up in Terraform's records.
resource "google_secret_manager_secret" "clerk" {
  provider  = google-beta
  secret_id = "clerk-secret-key"

  replication {
    user_managed {
      replicas {
        location = local.region
      }
    }
  }

  depends_on = [google_project_service.api]
}

resource "google_secret_manager_secret_iam_member" "api_reads_clerk" {
  provider  = google-beta
  secret_id = google_secret_manager_secret.clerk.id
  role      = "roles/secretmanager.secretAccessor"
  member    = google_service_account.api.member
}

# Where the API's containers are stored.
resource "google_artifact_registry_repository" "eagle" {
  provider      = google-beta
  location      = local.region
  repository_id = "eagle"
  format        = "DOCKER"

  cleanup_policies {
    id     = "delete-after-30-days"
    action = "DELETE"
    condition {
      older_than = "30d"
    }
  }

  depends_on = [google_project_service.api]
}
