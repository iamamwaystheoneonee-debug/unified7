# Blockers and unknowns

- PR #208 was merged as 49ce56a06d0b43917f49fb30ce2b5e68c809c5be; no longer an open-PR blocker.
- Open PR count is 48 at 2026-12-12 UTC after direct GitHub API observation.
- PR #215 merge conflicts were resolved locally on 2026-12-12, with its Dockerfile and Node 22 workflow retained in the merge result. The Docker image builds successfully; isolated startup fails closed because no production ledger database is present. PR #215 is not approved for deployment until ledger recovery evidence exists.
- Current CircleCI, local head and Render deployment synchronization: unknown, not a proven failure.
- The sovereigns.ca HTTPS and `/api/health` probes both timed out after 20 seconds on 2026-12-12 UTC; live reachability and deployed commit remain unknown.
- Production ledger restore and live provider settlement: historical pending reports; reconcile newer evidence before reopening.
- Avery live interaction and installer acceptance: obtain latest evidence; do not repeat completed redesign.
- Record actual failures with owner, evidence, next action and timestamp. Separate unavailable access from failures.
