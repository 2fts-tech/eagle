# Lets GitHub Actions put up and take down PR environments, without a stored key.
#
# Anyone who can push a branch can change what a PR's workflow does, so assume
# they can do everything this account can. That is why it has no access to any
# other project, or to the bucket that holds this folder's state.

resource "google_iam_workload_identity_pool" "github" {
  provider                  = google-beta
  workload_identity_pool_id = "github"

  depends_on = [google_project_service.api]
}

# Only PRs into dev, from a branch of this repository. GitHub gives PRs from forks no token.
resource "google_iam_workload_identity_pool_provider" "pull_requests" {
  provider                           = google-beta
  workload_identity_pool_id          = google_iam_workload_identity_pool.github.workload_identity_pool_id
  workload_identity_pool_provider_id = "eagle-pull-requests"

  attribute_mapping = {
    "google.subject" = "assertion.sub"
  }
  attribute_condition = join(" && ", [
    "assertion.repository_id == '1261109115'",
    "assertion.event_name == 'pull_request'",
    "assertion.base_ref == 'dev'",
  ])

  oidc {
    issuer_uri = "https://token.actions.githubusercontent.com"
  }
}

resource "google_service_account" "github" {
  provider     = google-beta
  account_id   = "github-pr"
  display_name = "GitHub Actions, for PR environments"

  depends_on = [google_project_service.api]
}

resource "google_service_account_iam_member" "github_signs_in" {
  provider           = google-beta
  service_account_id = google_service_account.github.name
  role               = "roles/iam.workloadIdentityUser"
  member = join("", [
    "principal://iam.googleapis.com/",
    google_iam_workload_identity_pool.github.name,
    "/subject/repo:2fts-tech@371858917/eagle@1261109115:pull_request",
  ])
}

resource "google_project_iam_member" "github" {
  provider = google-beta
  for_each = toset([
    "roles/datastore.owner",                   # make, fill and delete databases
    "roles/firebasehosting.admin",             # put up the site
    "roles/firebaserules.admin",               # lock each database to browsers
    "roles/run.admin",                         # make, open and delete APIs
    "roles/serviceusage.serviceUsageConsumer", # needed by the Firebase tool
  ])

  project = var.project
  role    = each.key
  member  = google_service_account.github.member
}

resource "google_artifact_registry_repository_iam_member" "github_uploads" {
  provider   = google-beta
  location   = google_artifact_registry_repository.eagle.location
  repository = google_artifact_registry_repository.eagle.name
  role       = "roles/artifactregistry.writer"
  member     = google_service_account.github.member
}

# Each API is started as the API's account, so GitHub has to be allowed to use it.
resource "google_service_account_iam_member" "github_runs_api" {
  provider           = google-beta
  service_account_id = google_service_account.api.name
  role               = "roles/iam.serviceAccountUser"
  member             = google_service_account.github.member
}

# Terraform's record of what each PR has, so that closing the PR can delete it.
resource "google_storage_bucket" "pull_requests" {
  provider                    = google-beta
  name                        = "${var.project}-pr-tfstate"
  location                    = local.region
  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"

  versioning {
    enabled = true
  }
  lifecycle_rule {
    condition {
      days_since_noncurrent_time = 30
    }
    action {
      type = "Delete"
    }
  }
}

resource "google_storage_bucket_iam_member" "github_keeps_records" {
  provider = google-beta
  bucket   = google_storage_bucket.pull_requests.name
  role     = "roles/storage.objectAdmin"
  member   = google_service_account.github.member
}

output "PR_PROJECT" {
  description = "GitHub repository variable."
  value       = var.project
}

output "PR_WORKLOAD_IDENTITY_PROVIDER" {
  description = "GitHub repository variable."
  value       = google_iam_workload_identity_pool_provider.pull_requests.name
}
