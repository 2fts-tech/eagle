# Google Cloud setup

Terraform is a tool that reads these files and makes Google Cloud match them.
`terraform plan` shows what it would change. `terraform apply` changes it.

| Folder | What it sets up | Who runs it |
| --- | --- | --- |
| `eagle-pr/` | The project that hosts the PR environments: accounts, permissions, storage | The project's owner, by hand |
| `pull-request/` | One PR's API and database | [GitHub Actions](../.github/workflows/pr-environment.yml) |

## PR environments

Opening a PR into `dev` puts up its own site, API and database with sample data.
The link is in the PR's checks, under **Open this PR's site**. Closing the PR deletes
it all.

- **Anyone with the link can open the site.** Only use made-up data and test users.
- **PRs from forks get nothing**, because the repository is public.
- **Anyone who can push a branch controls the PR project**, because a PR can change its
  own workflow. The project has no access to the test or production projects.
- **Sign-in uses the same Clerk Development instance as the test site.** So anyone who
  can push a branch can also get a key that changes the test site's users.
- **After closing and reopening a PR**, wait five minutes. Google does not let a
  database name be used again sooner.
- **Closing a PR that has a merge conflict deletes nothing**, because GitHub does not
  run workflows for it. The owner deletes it by hand:

  ```bash
  cd infra/pull-request
  terraform init -reconfigure -backend-config="bucket=PROJECT-pr-tfstate" -backend-config="prefix=pr-NUMBER"
  terraform destroy -var project=PROJECT -var pr=NUMBER -var image=none -var clerk_issuer=https://none
  ```

## Setting up the PR project

This is done once, before the first PR. Replace `PROJECT` with the project's ID.

1. Create the Google Cloud project and link it to billing.
2. In it, create a storage bucket called `PROJECT-tfstate` in `europe-west2`, with
   public access prevented and object versioning on. Terraform keeps its records there.
3. Install [Terraform](https://developer.hashicorp.com/terraform/install) and the
   [gcloud tool](https://docs.cloud.google.com/sdk/docs/install), then sign in as the
   owner with `gcloud auth application-default login`.
4. Check the plan, then apply it:

   ```bash
   cd infra/eagle-pr
   terraform init -backend-config="bucket=PROJECT-tfstate"
   terraform plan -var project=PROJECT -out setup.tfplan
   terraform apply setup.tfplan
   ```

   If it says the Hosting site already exists, Google made it first. Run this, then plan
   and apply again:

   ```bash
   terraform import -var project=PROJECT google_firebase_hosting_site.this projects/PROJECT/sites/PROJECT
   ```

5. In Clerk's Development instance, add a second secret key for the PR environments, so
   it can be deleted without breaking the test site. In the project's Secret Manager,
   open `clerk-secret-key` and add that key as a new version.
6. Add three repository variables on GitHub. None of them is secret. The site also uses
   `VITE_CLERK_PUBLISHABLE_KEY`, which the test site already needs.
   - `PR_PROJECT` and `PR_WORKLOAD_IDENTITY_PROVIDER`, which `terraform apply` prints
   - `CLERK_ISSUER`, the Development instance's Frontend API URL, with no slash at the end
