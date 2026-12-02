# UNIFIED7 — Worker Delivery Coordination Board

**Observed:** 2026-11-28. This is a coordination map, not approval to merge or deploy.

## Workstream ownership

| Workstream | Primary evidence/PRs | Responsibility |
|---|---|---|
| Lead coordination / worker architecture | #110, #134, #136, #58 | Dependencies, assignment protocol, runner entry point, release coordination |
| Infrastructure / persistence | #131, #132, #79, #105 | Render truth, durable operations storage design, persistent-volume truth, ledger-missing guard |
| CI / release | #137, #59 | Node 22 build/test gate, artifact/startup contract, deployment targeting |
| Core banking / data integrity | #125, #128, #124, #127 | Ledger invariants, schema preservation, session identity, owner-bound secrets inventory |
| Wallet / asset observations | #129, #64, #63, #62, #28, #26 | Read-only address provenance, durable observations, bounded scans, registry and chain verification |
| Provider integrations / security | #126, #123, #85, #83, #80, #20 | Webhook authenticity, signing authority, provider claims and adapter boundaries |
| AutoSort / document intelligence | #138 | Quarantine, file ingestion, classification, indexing, separate organizer data domain |
| Independent QA / audit | #135, #104, #98, #97, #60 | Evidence boundaries, route authorization, truthful health and regression review |

## Dependency order

1. **Establish truthful infrastructure and release gates:** review #131, #137, #79 and #59. Do not apply the currently inconsistent render.yaml or claim durable storage from directory visibility.
2. **Preserve financial data invariants:** independently review #105, #125 and #128 before any storage or queue implementation touches production paths. Operations data must use a separate database and credentials.
3. **Provide isolated operations persistence:** review #132 as a starter/reference only; verify that it is not wired to the ledger DB and that backup encryption, restore tests and cost boundaries are explicit. Do not provision paid resources without approval.
4. **Build runner and queue:** inspect #58 and existing in-memory queue before choosing one execution model. The runner must be authenticated, bounded, restart-safe and non-financial by default. Avoid creating a second competing queue.
5. **Wire specialist workstreams:** align #110 and #134 with the 100-role charter #136. Roles are not processes; only successful claimed executions with heartbeat and evidence count as active workers.
6. **Integrate AutoSort:** review #138 after storage/quarantine boundaries are confirmed. Keep organizer blobs and metadata separate from the financial ledger and require owner approval for destructive actions.
7. **Enable autonomous repair last:** only after durable queue, worker supervision, monitoring, tests, independent review and owner-approved deployment are in place.

## Coordination rules

- One owner per shared module and one canonical PR per change set. Cross-workstream edits require an explicit handoff in this board.
- Before editing a shared file, check open PRs for overlapping paths. Rebase or coordinate; do not race commits into main.
- Each assignment includes objective, allowed paths, forbidden paths, dependencies, acceptance tests, rollback and evidence links.
- Each worker reports one of: VERIFIED, BLOCKED, FAILED, or NOT RUN. Never convert missing evidence into success.
- Lead Integrator coordinates but does not self-approve. QA/release verification must be independent of the implementer.
- Production merge/deploy, paid capacity changes, schema migrations, credentials, wallet signing, and all financial actions remain owner-approval gated.
- Never alter existing financial DBs, wallet state, keys, secrets, KYC/profile locks or audit history as part of worker infrastructure work.

## Current measured state

- Open PRs #1–#138 include multiple ready and draft branches; there are overlapping proposals across persistence, runner, CI, security, wallet and organizer domains.
- PR #136 is open and draft; the worker capacity and memory architecture plus implementation plan are committed to its branch.
- PR #58 (runner console), #79 (storage truth), #105 (ledger missing guard), #106 (browser persistence), #131 (hosting inventory), #132 (PostgreSQL starter), #137 (CI/Render), and #138 (AutoSort) are all still open at the time of observation.
- The mainline persistent-queue-worker.ts uses in-memory arrays and marks jobs completed without invoking a handler. It is not a durable or functioning job processor.
- mainline system-health.ts reports storage mounted if /data merely exists; this is insufficient proof of durable storage.
- mainline render.yaml repeats the disk key three times. Do not deploy that manifest as-is.

## Financial-record guardian handler added on this branch

- `src/lib/financial-record-guardian.ts` defines a read-only guardian handler over the existing ledger integrity-report interface. It maps integrity errors to CRITICAL, warnings to WARNING, and exceptions to ERROR.
- `src/lib/financial-record-guardian.test.ts` covers healthy results, false-green and contradictory integrity reports, malformed counts, timestamp provenance, message redaction, concurrency through alert delivery, source failures and alert-sink failures.
- A review found and corrected a false-green path (`ok=false` with empty errors), contradictory source status, silent count coercion, raw ledger-message exposure, and an in-process overlap window during slow alert delivery. The alert sink receives a detached report copy.
- The handler accepts an injected alert publisher intended for the isolated operations store. It does not append to financial audit logs or modify financial records.
- This remains a handler foundation, not an always-on deployed worker. Tests/build are not yet verified after these changes. It has not been wired to a persistent scheduler/alert store; do not claim continuous protection until runtime, durable alert sink, restart behavior and deployment are verified.

## Next execution package

Create one implementation PR after coordination with #58/#132/#137 owners: isolated operations-store schema and migrations, queue contract and idempotent claim API, worker supervisor contract, heartbeat and incident event schema, and tests using a disposable operations database. No production DB connection, production deploy or paid service creation in that PR.