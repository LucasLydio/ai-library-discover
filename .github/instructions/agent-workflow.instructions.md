---
description: User preferences for command authorization and safe pull-request delivery.
applyTo: '**'
---

# Agent workflow preferences

- Read-only checks are authorized without additional conversational confirmation. Run status/diff/log inspection, CI status checks, configuration validation, tests, and non-applying Terraform plans as needed; do not repeatedly ask the user for permission to check results. Preserve secrets and follow enforced sandbox/tool approval requirements; this authorization does not bypass them or authorize unrelated mutations.
- Push a development branch and wait for its CI to pass at the latest commit **before opening a new pull request**.
- After opening or updating a pull request, review the diff and wait for all required checks on the latest revision to pass **before merging**. Required checks must be present; pending, failed, cancelled, missing, or stale results are not a pass. Intentionally skipped conditional jobs, such as PR cloud plan/apply jobs, are acceptable only when expected by the workflow.
- Never bypass main-branch protection or weaken checks to merge. Authorization for checks alone is not authorization to apply infrastructure, deploy, or merge; use the user's separate authorization for those actions.
