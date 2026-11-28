# UNIFIED7 Project Continuity Record

**Purpose:** Durable handoff and source of truth for future engineering sessions. Update this file and the shared status board whenever verified project state changes.
**Last verified:** 2026-11-28 20:05 UTC
**Repository:** `whenwerisee-spec/unified7`

## Owner requirements and hard safety boundaries

- Treat UNIFIED7 as the principal-controlled Sovereign Wealth & Unified Finance Hub, not merely a dashboard.
- Inspect repository, open PRs, runtime evidence and existing data paths before changing anything.
- Preserve all existing financial records, ledger/database state, wallet addresses/balances/keys, credentials, secrets, KYC/profile locks and audit history.
- No database reset/recreation, destructive migration, ledger rewriting, key/credential rotation or replacement, secret disclosure, profile/KYC changes, signing, broadcasting, trading, payouts, or money movement without separate explicit approval.
- No paid services, plan upgrades, infrastructure charges, or production configuration changes without explicit approval.
- Do not merge/deploy unvalidated code. Distinguish code support, configured credentials, authenticated provider access, provider acknowledgement and external settlement confirmation.
- Never claim a task, worker, backup, test, merge or deploy completed without exact evidence.
- Keep financial ledger and AutoSort organizer metadata/blob storage separate.
- Wallet discovery is read-only and owner-bound; public addresses are not presumed to belong to the owner. AutoSort wallet detection must never auto-import; require explicit owner confirmation and watch-only status.
- Prefer additive, reversible changes and isolated branches/PRs with tests, risks and rollback.

## Current workstreams and exact state

### AutoSort
- PR #138: https://github.com/whenwerisee-spec/unified7/pull/138
- Branch: `feature/autosort-organizer-integration-2026-11-28`
- Latest known commit: `ddf6c54` (confirm current head before relying on it).
- PR was changed from draft to ready-for-review on 2026-11-28.
- Latest described changes: dedicated authenticated/rate-limited 20 MiB parser; Google Drive Bearer parsing correction; exclusive lock around index mutations; lock visibility in status endpoint.
- Not merged or deployed. CI has not successfully executed test steps.
- Critical outstanding: concurrency tests; safe lock/crash recovery; encryption-key continuity with backward compatibility for existing U7AS1 envelopes; orphan blob reconciliation; persistent mount verification; upload/error hardening.
- Fail-closed stale lock behavior is deliberate; do not auto-delete a possibly live lock.
- Do not state Google Drive sync is live. Existing UI/API wiring previously appeared to lack matching backend handlers.
- Recovered source archive SHA-256 recorded in PR #136 comment: `8c47f3d23c384a03d960bb55089dc64c96a44cebdea4d605e52e01312bb15cc4`.

### Worker charter and financial-record guardian
- PR #136: https://github.com/whenwerisee-spec/unified7/pull/136
- Branch: `ops/100-builder-execution-charter-2026-11-28`
- Head at last inspection: `51e58c8981b96f2b5ab97b93abcd46c15a5f863a`.
- Contains 100 specialist role definitions, a worker capacity/memory architecture, queue audit/implementation plan, and read-only financial-record guardian foundation/tests.
- 100 roles are definitions, not 100 independent running workers.
- Guardian is not scheduled, supervised, durably alerting or deployed. It must remain read-only and alert to an isolated operations store, never the financial ledger audit log.
- PR #136 is draft and not merged. Tests not verified due CI runner failure before steps.

### Persistent queue reality
- `src/lib/persistent-queue-worker.ts` was audited on main: in-memory arrays; no durable ack, atomic claim, lease, heartbeat, crash recovery, real handler registry, retry delay or durable failure state; marks jobs complete without executing a handler.
- Do not connect this queue to AutoSort, guardian, email, webhooks, RPC broadcasts, wallet or financial operations.
- A replacement needs an isolated operations database/store (not financial ledger), typed allowlisted job topics, schema validation, caller-supplied idempotency key, atomic lease with fencing token, at-least-once delivery, idempotent handlers, bounded retry/backoff, dead-letter handling, restart recovery, observability and tests.
- Select storage only after inspecting existing PR #132 and the actual hosting/persistence constraints. No new paid resources.

### Other PRs / coordination
- PR #137: CI/Render release workflow; open, no successful runner steps observed.
- PR #134: specialist workstream charters; draft.
- PR #132: owner-hosted PostgreSQL starter; draft; not production-adopted.
- PR #131: live Render hosting/wallet sync inventory; draft.
- PR #129: wallet provenance/snapshot safety; draft.
- PR #124: shared authentication/session registry; draft; coordinate before auth/schema changes.
- PR #126: Interac webhook credits; draft; review fail-closed wrapper behavior.
- Check actual PR heads and status before each action; do not assume these summaries remain current.

### Scheduled automations
Three enabled scheduled tasks exist:
- Lead Integrator: `6b099195bba48191988d4c9121001859`
- Core Security: `6b09932a73c48191aacb977719a18eeb`
- Wallet Agent: `6b09932989b48191b3a3cc2985449e62`
They are scheduled ChatGPT automations, not persistent Render workers or 100 independent agents. A run-now call can return an inline prompt to execute in the current conversation; it does not by itself prove an independent process is running. Preserve their scopes and coordinate overlapping changes.

## Render and CI known baseline (recheck before any action)

- Previously observed Render service `unified7`, ID `srv-dandh86gekts738k9tpg`, Free plan, one instance, auto-deploy from `main`, commands `bun install` / `bun run start`.
- Previously observed live deploy `dep-dc52m53bc2fs73afm540` at main commit `0dc7a0d6737a78db896c176508512bd665440764`.
- Prior inspection found no attached persistent disk; do not claim persistence until verified.
- `render.yaml` previously had repeated disk keys and disagreed with live service settings. Do not apply blindly.
- GitHub Actions workflows on PR #136/#137/#138 repeatedly failed before any job steps; one job reported runner_id 0 and zero steps. This is not a test failure; no tests/build pass is established. Investigate runner allocation/workflow config without buying runners.

## Next execution order

1. Refresh GitHub PR heads, workflow runs, Render service/deploy state and automation results.
2. Fix/verify CI runner startup at no cost; never equate a workflow marked failed with executed tests.
3. Finish AutoSort critical storage correctness: versioned backward-compatible envelope/key strategy without rotating existing secrets; crash-safe lock recovery; orphan reconciliation scoped only to verified AutoSort-owned files; concurrency/restart tests.
4. Review PR #132 operations-store proposal and hosting constraints. Choose a durable operations store that cannot mutate financial ledger.
5. Implement durable job queue and worker supervisor with leases, idempotency, retries, DLQ, restart recovery and truthful status. Add real handler registry; never mark complete without handler success and durable commit.
6. Schedule the financial-record guardian through the durable operations plane with isolated durable alert sink; test read-only guarantees and overlapping-run behavior.
7. Connect AutoSort ingestion/classification/indexing handlers to that queue only after storage/security tests pass.
8. Add operations UI showing actual worker process/lease/job status, last heartbeat, queue depth, errors, retries and evidence—not static green indicators.
9. Merge/deploy only after CI actually executes and passes, independent review and explicit owner release authorization.

## Reporting contract

For every work item record: stable ID, owner/role, branch and commit, scope/exclusions, status, exact tests and results, evidence URL, risks, rollback, production impact and next dependency. Keep status board and this continuity record synchronized. If uncertain, mark UNKNOWN/BLOCKED and state what evidence is missing.


## Latest verified handoff — 2026-11-28 20:23 UTC

### PR #136 latest head and front-page work
- PR #136 is OPEN, DRAFT, base `main`, and latest inspected head is `70b314645339b82980ca643f4c7b12c1fc250032`.
- The branch includes the front-page README rewrite, engineering/autonomous-operations rules, worker reward recognition/eligibility clause, 100-role charter, worker capacity plan, queue source audit and read-only financial-record guardian/tests.
- The README now describes UNIFIED7, local run, verification, production build/run, Render release gates, preservation rules and links to operating docs. This is branch-only until merge.
- Owner approved automatic distribution of rewards to workers who meet the published performance and safety criteria. Reward amount, denomination, funding source, per-worker/total cap, destination verification and distribution mechanism are not yet specified. No monetary/crypto/asset distribution is authorized until a bounded reward schedule is recorded; track verified eligibility and non-monetary recognition only meanwhile.

### Latest CI evidence for PR #136 head
- Workflow runs for exact head `70b314645339b82980ca643f4c7b12c1fc250032`:
  - Withdrawal Redirect Check: run `46185823595`, failure.
  - Runner CI: run `46185823618`, failure.
  - Automated validation: run `46185823625`, failure.
  - production-hardening-validation: run `46185823600`, failure.
- Each run exposed one failed job with no step details. Downloading the four job logs returned GitHub `BlobNotFound`. Thus the root cause is UNKNOWN and no test/typecheck/build step is proven to have run or passed. Do not state that runner allocation is definitively the cause without logs.
- No merge or Render deployment was performed; no production data/configuration was changed and no worker runtime was activated.
- The current README and policy changes are committed on the PR branch, not yet on `main`.

### Latest branch commits recorded
- README front page: `70b314645339b82980ca643f4c7b12c1fc250032`.
- Reward authorization clarification in engineering rules: `8e8bc471f0152ff0a2dee98b15bb90b786515b8a`.
- Status board refresh: `2a78d1e5f67c277d2d14d34eb16208549b49fee8`.


### Fresh Render and CI recheck — 2026-11-28 20:24 UTC
- Render workspace `My Workspace`; service `unified7`, ID `srv-dandh86gekts738k9tpg`, remains **not suspended**, Free plan, one instance, Node runtime, auto-deploy enabled for `main` on commits.
- Live Render commands are `bun install` and `bun run start`; do not overwrite them from `render.yaml`/README assumptions without a separate reconciliation.
- Latest live deployment remains `dep-dc52m53bc2fs73afm540`, commit `0dc7a0d6737a78db896c176508512bd665440764`. No PR #136 changes have reached production.
- PR #136 latest inspected head before this continuity update: `79008b229b934b0ab5ced5730caa22ac2cdaca48`; still open/draft/unmerged. No submitted review or inline review threads were returned.
- Four workflows were retriggered on that exact head and again failed before exposing any job steps: runs `46186213984`, `46186213924`, `46186214007`, `46186213999`. This is consistent with the previously documented runner-startup blocker, but current root cause remains UNKNOWN because job details/logs are unavailable.
- PR #137 is open/draft and proposes Node 22 validation-only CI while removing a duplicate Render deploy-hook path; its own description says runner allocation is still unresolved. Review separately; do not merge as a presumed fix for hosted-runner availability.
- No Render settings, service configuration, persistent disk, environment variables, secrets, financial state, or wallet state were changed during this inspection.


### CI retry result — 2026-11-28 20:26 UTC
- Requested a retry of PR #137's Production Validation Pipeline run `46179080104`; GitHub accepted the retry request.
- The retry subsequently completed **FAILURE**. Its job still has no exposed step summaries or downloadable job log. No validation command is proven to have executed.
- This rules out treating a simple one-off retry as a fix. The actual cause remains unverified; do not merge PR #136 or #137 on the basis of this retry.
- Status board updated in commit `ee5239a5b1b7e1c5cb8f92d3b344c842c589aced`.
