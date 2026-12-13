# Remaining work

- Replace the local shared organizer token with real authentication, authorization and per-organizer ownership.
- Configure a real model provider, evaluate its classification and recommendation quality against the keyword baseline, and create a Jev-specific adapter if selected.
- Add cancellation, waitlist notifications, registration verification and abuse prevention before public use.
- Add tracked database migrations, backups, recovery procedures and privacy controls.
- Choose the GCP project, region, Cloud SQL configuration and budget; prepare secrets and apply reviewed migrations as an explicit release step.
- Deploy and verify direct SSR responses, registration and failure handling in the actual environment.
