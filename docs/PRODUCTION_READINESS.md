# Production readiness

LendLoop is a local engineering assessment. The tested stack uses a single Convex database, verified-identity authorization logic, a durable outbox, directional signatures and simulated notifications. The local relay, development identities and local operator scripts must stay out of production.

## Before inviting users

1. Provision isolated development, staging and production environments. Host Next.js behind TLS with trusted proxy headers. Validate the Clerk production issuer, token audience, secure cookies, redirects, session expiry, per-user caching, CSP and HSTS in actual browsers. Require MFA and regular access reviews for administrators.
2. Keep the n8n editor on a private network. Publish only the signed webhook through a TLS reverse proxy with request size limits. Run the pinned image on managed compute such as ECS/Fargate with isolated task runners, restricted egress, durable storage and health probes. Move keys to a secrets manager backed by KMS. Use distinct service roles, rotation windows and emergency revocation.
3. Rate-limit by account and source, set per-lender and per-tool budgets, and monitor unsolicited requests. Load-test contested approvals, indexed scans and overdue batches. Replace capped personal lists with stable pagination. Persist daily continuation beyond the current batch limit and bound retry concurrency. Review terminal events before a controlled replay.
4. Keep email and messaging disabled until recipients opt in and verify contact details. Isolate routing data and enforce retention rules. Use provider idempotency keys and reconcile uncertain sends against provider records. A timeout after a successful send can still cause duplicates without provider cooperation.

## Operations and release criteria

- Collect redacted structured traces with correlation IDs. Alert on oldest queued event, terminal failures, missed daily runs, unusually high denial rates, webhook rejections and n8n health. A proposed starting objective is to record 99% of eligible notifications within five minutes. Establish baselines before setting paging thresholds. No measured service level is claimed.
- Back up Convex and the n8n database, configuration and encryption keys separately. Test restoration in isolation, including replay suppression and overdue catch-up. Agree recovery time and data loss budgets with the operator. Define deletion schedules, minimal audit exports, tamper protection and incident response ownership.
- Protect the release branch. Require clean CI, secret scanning, dependency and container scanning, real staging authentication and workflow smoke tests, rollback rehearsal and reviewed infrastructure as code. Keep credentials out of untrusted pull requests.
- Data minimization and object-level authorization also matter in sensitive domains. Healthcare deployment would require separate legal, organizational, vendor and technical assessment. This product makes no healthcare or compliance claim.
