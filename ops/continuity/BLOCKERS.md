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
- 2026-12-12: PR #219 was pushed and opened, but it is not approved for merge. Early GitHub Actions failures included missing npm scripts `test:activepieces-isolation` and `test:transactional-ledger-preservation`, plus an existing Coinbase gateway policy assertion. These failures are not proven to be caused by the SMTP/MFA change; merge remains blocked pending review and final CI reconciliation.
- 2026-12-13: PR #219 local CI repairs are implemented and targeted checks pass. Live Brevo SMTP delivery, production secret access, Render/sovereigns.ca reachability, ledger restoration evidence, and final GitHub Actions/CircleCI reconciliation remain unavailable or unverified.
- 2026-12-13: The production-hardening GitHub job failed in `test:auth-api-security` because its local fake SMTP server did not have `SMTP_REQUIRE_TLS=false`; the test transport was corrected and the suite passed locally. Final rerun and merge remain pending.
- 2026-12-13: PR #219 merge commit `6fab1ef19580a4fa69e29b1a91949d648f6f8349` is verified merged and all GitHub Actions/CircleCI checks passed. The only remaining external blocker is live production SMTP/provider credentials and production reachability; `sovereigns.ca` timed out locally after the merge.
