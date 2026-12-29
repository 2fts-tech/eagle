# Google Cloud setup

Terraform is a tool that reads these files and makes Google Cloud match them.
`terraform plan` shows what it would change. `terraform apply` changes it.

| Folder | What it sets up | Who runs it |
| --- | --- | --- |
| `eagle-pr/` | The project that hosts the PR environments: accounts, permissions, storage | The project's owner, by hand |
| `pull-request/` | One PR's API and database | [GitHub Actions](../.github/workflows/pr-environment.yml) |

## PR environments

Opening a PR into `dev` puts up its own site, API and database with sample data.
The link is in the PR's checks, under **Open this PR's site**, and expires 30 days after
the last push. Closing the PR deletes everything except the API's containers, which
Google deletes after 30 days.

- **Anyone with the link can open the site.** Only use made-up data and test users.
- **PRs from forks get nothing**, because the repository is public.
- **Anyone who can push a branch controls the PR project**, because a PR can change its
  own workflow. The project has no access to the test or production projects.
- **Sign-in uses the same Clerk Development instance as the test site.** So anyone who
  can push a branch can also get a key that changes the test site's users.
- **Wait five minutes before reopening a closed PR.** Google does not let a database
  name be used again sooner. If you were too quick, wait, then re-run the failed job.
- **Some PRs leave their environment behind when they close:** those with a merge
  conflict, and those whose base was changed from `dev`. To see what is left, run
  `gcloud firestore databases list --project PROJECT`. The owner deletes it by hand:

  ```bash
  cd vikingwinch-frontend
  npx firebase-tools hosting:channel:delete pr-NUMBER --site PROJECT --project PROJECT
  cd ../infra/pull-request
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

   Then open the project's IAM page. If "Compute Engine default service account" has the
   Editor role, remove that role. Nothing here uses it.

5. In Clerk's Development instance, add a second secret key for the PR environments, so
   it can be deleted without breaking the test site. In the project's Secret Manager,
   open `clerk-secret-key` and add that key as a new version.
   To sign in, use a made-up user with a first and last name, and the public metadata
   `{"operator_sn": "TEST001", "squadron_id": "testvgs"}`. The sample data has two more
   made-up people in that squadron to add as a trainee, `TEST002` and `TEST003`.
6. Add three repository variables on GitHub. None of them is secret. The site also uses
   `VITE_CLERK_PUBLISHABLE_KEY`, which the test site already needs.
   - `PR_PROJECT`, which `terraform apply` prints
   - `CLERK_ISSUER`, the Development instance's Frontend API URL, with no slash at the end
   - `PR_WORKLOAD_IDENTITY_PROVIDER`, which `terraform apply` also prints. Add it last,
     because it switches the PR environments on.
