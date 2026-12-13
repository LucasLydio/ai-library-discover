# GitHub publication check

## Changes made

- Replaced the live GCP project ID, project number, Cloud Run hosts, migration bucket and revision ID in public documentation and deployment configuration with placeholders.
- Preserved the original deployment environment only in ignored `deploy/staging-env.local.yaml`. The committed [template](../deploy/staging-env.yaml) is intentionally not ready to deploy without substitution; see [deployment instructions](BOOK-DEPLOYMENT.md).
- Added exclusions for private keys, common cloud credential exports, logs, database backups and private staging configuration. Docker and GCP source-upload ignores also exclude private credential artifacts and the local staging file.
- Kept local development and CI fixture passwords. They belong to disposable local/test databases, not deployed systems. Local Compose ports bind to loopback. Never reuse these public example passwords for production.

## Check result

The publication candidate file set was scanned for provider tokens, private-key blocks, credential JSON, personal filesystem paths, cloud identifiers, credential URLs and assigned secrets. Findings remaining in source were reviewed as placeholders, local-only credentials, test fixtures or code that reads credentials from environment variables.

Actual secret values were loaded privately from the four local environment files and compared against publication candidates. **No matches were found.** No secret values were printed. This is a working-tree check, not a Git-history audit; no project repository was initialized or pushed as part of this work.

## Keep private

- `.env.indexing`: AI provider key and database credentials.
- `.env.web`: authentication database credentials.
- `.env.reader`: local reader password.
- `.env.compose`: generated runtime secrets.
- `deploy/staging-env.local.yaml`: environment-specific cloud identifiers.
- Local screenshots, request output and generated artifacts under ignored `tmp/`, `test-results/` and `dist/`.

Keep these files on your machine. Do not force-add ignored files or upload a ZIP containing the entire project directory. The repository's [environment example](../.env.example) is safe to share and contains placeholders/local-only defaults.

## Before your manual first commit

After initializing Git yourself and staging the desired files, inspect the actual staged set:

```powershell
git status --short
git diff --cached --name-only
git check-ignore .env.indexing .env.web .env.reader .env.compose deploy/staging-env.local.yaml
```

All five private files should be reported as ignored and absent from the staged file list. Review the staged diff locally without sharing secret-bearing output. If you later discover a credential was published, revoke/rotate it; removing the current file does not remove prior Git history.

The requested folder name is `ai-library-discover`. Internal Angular build target/output names remain unchanged to preserve the existing Docker and test paths. The Compose project name also stays stable so renaming the checkout does not create a second database volume.
