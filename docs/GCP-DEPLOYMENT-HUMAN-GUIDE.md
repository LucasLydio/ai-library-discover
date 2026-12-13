# Book Discovery: GCP deployment guide

This is the **successful setup**, reordered for a person to repeat. The live result is an Angular SSR **empty-catalog shell**, not the book database or AI search.

- **Project:** `YOUR_GCP_PROJECT_ID`
- **Region:** `southamerica-east1` (São Paulo)
- **Cloud Run service:** `YOUR_SERVICE_NAME`
- **URL:** `https://YOUR_CLOUD_RUN_HOST`
- **Verified revision:** `YOUR_REVISION_ID`

Replace the uppercase placeholders with values from **your own** Google Cloud project. No credential, private key, account email, or live project identifier is included here.

## What Cloud Run does

You do **not** create a VM or container manually. `gcloud run deploy --source .` builds the repository's `Dockerfile` with Cloud Build, stores the image in Artifact Registry, and creates or updates the managed Cloud Run service. Region is selected for the service, not for the entire GCP project.

## One-time setup

1. Enable billing and set a budget alert in Google Cloud Console. **Budget alerts do not automatically stop spending.**
2. Install Google Cloud CLI on Windows, then open a new PowerShell terminal:

   ```powershell
   winget install --id Google.CloudSDK --exact --source winget
   gcloud --version
   ```

3. Create a separate CLI profile so your default project remains unchanged:

   ```powershell
   gcloud config configurations create book-discovery --no-activate
   gcloud auth login --configuration book-discovery
   gcloud config set project YOUR_GCP_PROJECT_ID --configuration book-discovery
   gcloud config set run/region southamerica-east1 --configuration book-discovery
   ```

4. Prepare the build. Cloud Run and Artifact Registry APIs were already enabled in this project; Cloud Build was enabled explicitly:

   ```powershell
   gcloud services enable cloudbuild.googleapis.com --configuration book-discovery
   gcloud artifacts repositories create cloud-run-source-deploy --repository-format=docker --location=southamerica-east1 --configuration book-discovery
   ```

5. Give the initial human deployer Service Usage Consumer and the default Cloud Build account Cloud Run Builder. These grants were needed before the first build:

   ```powershell
   $Project = 'YOUR_GCP_PROJECT_ID'
   $OwnerEmail = (gcloud auth list --configuration book-discovery --filter='status:ACTIVE' --format='value(account)')
   $Builder = (gcloud builds get-default-service-account --configuration book-discovery)
   gcloud projects add-iam-policy-binding $Project --member="user:$OwnerEmail" --role=roles/serviceusage.serviceUsageConsumer --configuration book-discovery --quiet
   gcloud projects add-iam-policy-binding $Project --member="serviceAccount:$Builder" --role=roles/run.builder --configuration book-discovery --quiet
   ```

6. An administrator performs the **first** public deployment. This command created the service; `--allow-unauthenticated` was a one-time public-access setting:

   ```powershell
   $Service = 'YOUR_SERVICE_NAME'
   gcloud run deploy $Service --source . --configuration book-discovery --allow-unauthenticated --max-instances 2 --set-env-vars BOOK_ONLY=true --quiet
   ```

`$Builder` resolves to the build service account for **your** project; its address contains a project-specific number.

## Limited-permission deployment identity

We created **two keyless service accounts**:

| Identity | Purpose and permissions |
| --- | --- |
| `book-discovery-deployer@YOUR_GCP_PROJECT_ID.iam.gserviceaccount.com` | `roles/run.sourceDeveloper` and `roles/serviceusage.serviceUsageConsumer` on this project; Service Account User on only the build and app runtime identities. No Owner or Editor role. |
| `book-discovery-runtime@YOUR_GCP_PROJECT_ID.iam.gserviceaccount.com` | Runs the application. It has no project roles yet. |

The human owner has Token Creator **on the deployer account**, allowing short-lived impersonation. No JSON key was downloaded. The `book-discovery` gcloud profile was configured to impersonate the deployer automatically; the default profile was left unchanged.

### Commands that created and authorized these identities

Run this **once as the human project administrator, before setting impersonation**. The account names are service accounts, not new Google Workspace users. The commands grant predefined IAM roles; no custom role or service-account key was created.

```powershell
$Project = 'YOUR_GCP_PROJECT_ID'
$OwnerEmail = (gcloud auth list --configuration book-discovery --filter='status:ACTIVE' --format='value(account)')
$Builder = (gcloud builds get-default-service-account --configuration book-discovery)
$Deployer = "book-discovery-deployer@${Project}.iam.gserviceaccount.com"
$Runtime = "book-discovery-runtime@${Project}.iam.gserviceaccount.com"

gcloud iam service-accounts create book-discovery-deployer --display-name='Book discovery deployer' --project=$Project --configuration=book-discovery
gcloud iam service-accounts create book-discovery-runtime --display-name='Book discovery runtime' --project=$Project --configuration=book-discovery

gcloud projects add-iam-policy-binding $Project --member="serviceAccount:$Deployer" --role=roles/run.sourceDeveloper --configuration=book-discovery --quiet
gcloud projects add-iam-policy-binding $Project --member="serviceAccount:$Deployer" --role=roles/serviceusage.serviceUsageConsumer --configuration=book-discovery --quiet

gcloud iam service-accounts add-iam-policy-binding $Runtime --member="serviceAccount:$Deployer" --role=roles/iam.serviceAccountUser --project=$Project --configuration=book-discovery --quiet
gcloud iam service-accounts add-iam-policy-binding $Builder --member="serviceAccount:$Deployer" --role=roles/iam.serviceAccountUser --project=$Project --configuration=book-discovery --quiet
gcloud iam service-accounts add-iam-policy-binding $Deployer --member="user:$OwnerEmail" --role=roles/iam.serviceAccountTokenCreator --project=$Project --configuration=book-discovery --quiet

gcloud config set auth/impersonate_service_account $Deployer --configuration=book-discovery
```

**Why no key command?** A downloaded service-account key is a long-lived secret that must be stored and rotated. The successful setup uses `roles/iam.serviceAccountTokenCreator` to obtain short-lived credentials instead. Do not run `gcloud iam service-accounts keys create` for this workflow.

**Scope:** Cloud Run Source Developer is project-wide, so it can manage more Cloud Run resources than this one service. It is narrower than Owner, but not a per-service custom role. It cannot create entirely new GCP projects; that requires separate organization/folder and billing permissions.

## Routine deployment for future code changes

From the repository root, use the limited `book-discovery` profile:

```powershell
$Project = 'YOUR_GCP_PROJECT_ID'
$Service = 'YOUR_SERVICE_NAME'
$Runtime = "book-discovery-runtime@${Project}.iam.gserviceaccount.com"
gcloud run deploy $Service --source . --configuration book-discovery --service-account=$Runtime --env-vars-file deploy/staging-env.yaml --max-instances 2 --quiet
```

This command **succeeded using the limited deployer** and produced a new revision. The staging environment file sets `BOOK_ONLY=true` and must contain the hostnames for **your** Cloud Run service. Do not put future AI keys there; use a secrets service. Routine updates do not need `--allow-unauthenticated` again.

## Verification that succeeded

- `/` returned **200** with the empty-catalog text in the initial SSR HTML.
- `/health` returned **200**.
- `/api/events`, `/legacy/events`, and an unknown route returned **404**.
- Cloud Run reported the separate `book-discovery-runtime` service account.

To repeat the basic checks:

```powershell
$Url = 'https://YOUR_CLOUD_RUN_HOST'
$Service = 'YOUR_SERVICE_NAME'
Invoke-WebRequest "$Url/health"
Invoke-WebRequest $Url
gcloud run services describe $Service --configuration book-discovery --format='value(status.latestReadyRevisionName,spec.template.spec.serviceAccountName)'
```

For ongoing observability, use **Google Cloud Console → Cloud Run → your service** to inspect logs and revision metrics. A custom log dashboard or alert was **not** configured during this deployment.

## Official references

- [Cloud Run source deployment](https://docs.cloud.google.com/run/docs/deploying-source-code)
- [Cloud Run build service account](https://docs.cloud.google.com/run/docs/configuring/services/build-service-account)
- [Service-account impersonation](https://docs.cloud.google.com/iam/docs/service-account-impersonation)
- [Cloud Run regions](https://docs.cloud.google.com/run/docs/locations)
