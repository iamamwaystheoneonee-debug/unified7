# Blockers and unknowns

- PR #208 was merged as 49ce56a06d0b43917f49fb30ce2b5e68c809c5be; no longer an open-PR blocker.
- Open PR count is 50 at 2026-12-12 UTC. PR #215 is currently merge-conflicting and has failing diagnostic/security checks; it is not approved for merge or deployment.
- Current CircleCI, local head and Render deployment synchronization: unknown, not a proven failure.
- The sovereigns.ca HTTPS and `/api/health` probes both timed out after 20 seconds on 2026-12-12 UTC; live reachability and deployed commit remain unknown.
- Sign-in email MFA is implemented and locally integration-tested, but real delivery is not configured or verified. The current local environment has no MailerSend/SMTP credentials, GitHub secret-name inspection returned HTTP 403, and the supplied Codespaces API endpoint returns an empty HTTP 404; the configured Render and sovereigns.ca health endpoints timed out. Configure a verified sender and provider credentials in the production secret manager, deploy the change, then run a consented delivery test. Do not provide credentials in chat.
- Production ledger restore and live provider settlement: historical pending reports; reconcile newer evidence before reopening.
- Avery live interaction and installer acceptance: obtain latest evidence; do not repeat completed redesign.
- Record actual failures with owner, evidence, next action and timestamp. Separate unavailable access from failures.
- 2026-12-12: The local `test:auth-api-security` integration suite did not complete within 240 seconds and returned a headers timeout; it was retried once and stopped by the Copilot SDK. This is a local runner timing observation, not evidence of a passing or failing auth assertion.
