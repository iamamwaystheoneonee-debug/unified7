# Worker Capacity Implementation Plan

**Status:** Planning artifact; no production runtime is enabled by this document.
**Branch:** ops/100-builder-execution-charter-2026-11-28

## Phase A — Isolated operations store

1. Use a dedicated PostgreSQL database identified only by OPS_DATABASE_URL. Never reuse DATABASE_URL, LEDGER_DB_PATH, wallet stores or financial DB credentials.
2. Add a versioned schema for worker registry, assignments, jobs, job events, heartbeats, incidents and scoped memory documents/chunks.
3. Use transaction-scoped claims with SELECT FOR UPDATE SKIP LOCKED, lease expiry and unique idempotency keys.
4. Enforce payload size limits, schema validation, tenant/project scope and retention limits.
5. Schema installation must be an explicit operator command against the isolated operations database. No startup auto-migration.
6. If OPS_DATABASE_URL is absent, report OPS_STORE_DISABLED; do not create a local SQLite file or silently claim persistence.

Acceptance: tests prove two workers cannot claim the same active lease; expired leases can be reclaimed; duplicate enqueue is idempotent; malformed payloads are rejected; operations store failure does not touch or block financial ledger state.

## Phase B — Worker supervisor

1. Define typed worker contracts and explicit capability scopes.
2. Run bounded pools with per-pool concurrency, memory/CPU limits and provider rate limits.
3. Record heartbeat, process version, job lease and bounded resource telemetry.
4. Implement graceful shutdown, lease release/expiry, retry backoff, circuit breakers and dead-letter review.
5. Start with read-only and non-financial jobs only. No wallet signing, payment, payout, trade, ledger mutation or credential operations.

Acceptance: process-kill/restart tests prove jobs recover without duplicate side effects; worker memory/CPU limits and shutdown are measured; queue depth and oldest-job age are observable.

## Phase C — Project memory

1. Store versioned documents and chunks in the operations database, with source URI/path, content hash, observed timestamp, confidence and supersession links.
2. Redact secrets and sensitive financial details before indexing.
3. Enforce project and role access in the query layer; never trust a client-supplied project ID without authorization.
4. Start with Postgres full-text search. Add vector indexing only after a benchmark demonstrates a material retrieval improvement and the storage/cost impact is accepted.
5. Apply quotas and retention separately to raw logs, summaries, task context and long-lived policy.

Acceptance: tests cover cross-project isolation, redaction, provenance, stale-fact supersession, retention and quota enforcement.

## Phase D — Autonomous repair

Allow automatic remediation only for reversible, non-financial operations such as retrying safe read-only jobs, restarting crashed workers and rebuilding disposable indexes. All changes to production code go through an isolated branch, tests, independent review and owner-approved release. All financial, identity, secret, database migration, storage replacement and money movement actions remain approval-gated.

## Phase E — Capacity scaling

Measure queue depth, oldest job age, throughput, job duration, CPU, RSS memory, storage use, DB connections and backup restore time. Increase concurrency only when measured load requires it and the verified host has headroom. A configured maximum is not proof of available resources. Keep a strict zero-unapproved-spend ceiling.

## Immediate blockers before implementation can be activated

- Live Render inventory records a Free web service and no verified persistent worker host or attached durable disk at the last observation.
- The current mainline queue is in-memory and does not execute real handlers.
- render.yaml conflicts with live service configuration and repeats the disk key; do not apply it.
- GitHub Actions jobs previously failed before runner steps started, so tests have not been demonstrated by CI.
- Existing PRs overlap on auth, ledger, integrations and storage; coordinate before touching shared modules.

## Release sequence

Review this plan → implement isolated operations schema → run isolated DB tests → implement worker supervisor → load/recovery tests → independent security review → owner approval → staged runtime activation → production deployment approval.

No production database, wallet, secrets, KYC/profile state or financial configuration is modified by this plan.