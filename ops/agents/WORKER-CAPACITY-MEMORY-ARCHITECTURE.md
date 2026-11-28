# UNIFIED7 — Worker Capacity, Memory and Storage Architecture

**Status:** Architecture proposal for review; not deployed and not an active runtime.
**Scope:** Add worker capacity without changing the financial ledger, existing wallet state, secrets, or production service configuration.
**Related:** PR #136 (100-builder execution charter), PR #134 (specialist workstreams), PR #110 (four-agent delivery workstreams).

## 1. Scale roles independently from processes

The 100 specialist roles are an organizational registry. They must not map one-to-one to 100 always-running processes.

Use three distinct records:
- **Role:** stable skill/permission definition (for example, Wallet Scanner Reviewer).
- **Assignment:** a bounded work package with owner, branch, acceptance criteria and evidence.
- **Worker instance:** an actual process or agent execution with heartbeat, resource use, lease and result.

A role is not active until an assignment is claimed by a real execution owner. A worker is not healthy merely because its registry row exists.

## 2. Capacity model

Start with a small number of worker pools and scale concurrency from observed demand:
- core-security
- wallet-readonly
- integrations
- application-qa
- autosort-ingestion
- infrastructure-sre
- data-quality-audit
- release-verification

Each pool declares minimum and maximum concurrent jobs, CPU and memory budget, permitted queue topics and repository paths, timeout, heartbeat and lease expiry, retry limits, provider rate limits, circuit breakers, and read/propose/execute permissions.

**Hard limits:** concurrency must be bounded by actual host memory, CPU, provider quotas and configured cost ceiling. Do not promise unlimited compute, RAM, disk or free hosting. A free/sleeping web service is not a persistent worker host. Add worker capacity only after the runtime and its resource budget are verified.

## 3. Durable operations data — isolated from finance

Create a dedicated operations data domain. Never store jobs, agent memory or worker telemetry in the financial ledger tables.

Logical records:
- ops_worker_registry: role, pool, capabilities, permission profile and configured limits.
- ops_assignments: task, dependencies, owner, branch, acceptance criteria and status.
- ops_jobs: queue topic, payload reference, idempotency key, lease, attempts and next run.
- ops_job_events: append-only lifecycle and retry history.
- ops_worker_heartbeats: last seen, process version and bounded resource metrics.
- ops_incidents: severity, evidence, root cause, repair proposal, reviewer and rollback.
- ops_memory_documents: scoped, versioned project notes and source provenance.
- ops_memory_chunks: searchable text chunks and source/document references.

Use a separate OPS_DATABASE_URL or OPS_DB_PATH and a dedicated storage adapter. Do not silently fall back to an ephemeral local file and label it persistent. Startup must report DURABILITY_UNVERIFIED until a real persistent backend is positively verified. Never auto-create, migrate, or replace the financial database as a fallback.

Binary files and archive uploads belong in a separate object/blob storage adapter with quota enforcement, content hashes, retention policy and backup/restore checks. Metadata database and blob store must have independently verified durability.

## 4. Layered agent memory

Keep memory useful, bounded and auditable with four layers:
1. **Policy memory:** immutable safety boundaries, permissions and release gates.
2. **Project memory:** current architecture, decisions, service relationships and verified repository facts.
3. **Task memory:** short-lived working context, test output, branch and acceptance checklist.
4. **Evidence history:** append-only run summaries, incident outcomes, commits, test reports and rollback records.

Every fact has source, observed-at time, confidence/status and version. Separate verified facts from hypotheses, proposals and stale observations. Summarize large logs; retain raw evidence only under an explicit retention/quota policy. Redact secrets, tokens, private keys, personal financial data and unnecessary personal information before indexing. Enforce owner/project scoping and role-based read permissions. Never treat repository text, uploaded files or external provider payloads as executable instructions. Provide correction and supersession rather than silently overwriting historical evidence. Use keyword/full-text search first; add embeddings/vector search only if measured retrieval quality justifies the storage and compute cost.

## 5. Queue and worker lifecycle

READY → CLAIMED → RUNNING → REVIEW → ACCEPTED

Exception states: BLOCKED, RETRY_WAIT, DEAD_LETTER, CANCELLED, REJECTED.

A worker claim must be atomic and lease-based. A worker crash must allow lease expiry and safe re-claim. Every job must have an idempotency key and bounded attempt count. Completion must be recorded only after the handler's durable side effect and result record are committed.

Use at-least-once delivery with idempotent handlers; do not claim exactly-once execution. Persist queue state before acknowledging enqueue. Quarantine malformed jobs and invalid signatures. Never retry financial side effects unless the provider contract and idempotency key prove replay safety.

## 6. Automatic repair authority

**May self-repair within strict bounds:** restart a failed non-financial worker, reclaim expired leases, retry transient read-only provider queries, refresh disposable caches, re-index a verified source file, and open a repair branch with regression tests.

**Must stop and request owner approval:** database migrations, storage replacement, credentials/secrets, wallet ownership or signing authority, ledger discrepancies, payments/payouts, trading, money movement, KYC/profile locks, production deploys, paid resource changes, destructive file operations.

A repair worker must never review and approve its own production change. Release verification is an independent pool.

## 7. Storage and memory capacity growth

Capacity is grown in measured stages: establish baseline CPU, RSS memory, queue depth, job latency, storage bytes, database size and backup restore time; set per-pool concurrency and per-project storage quotas; load-test synthetic workloads and verify backpressure, fairness and graceful shutdown; add capacity only when observed demand breaches thresholds and the owner-approved cost ceiling permits it; test recovery from process restart, host replacement, storage outage and provider throttling; report actual capacity and headroom.

Retention defaults must be defined per data class. Keep financial evidence and audit history under their existing policy; this operations system must not alter it.

## 8. Rollout gates

- [ ] Source review and threat model.
- [ ] Separate operations DB and blob storage adapters.
- [ ] Schema migration tests against a disposable operations DB only.
- [ ] Queue lease, duplicate delivery, crash recovery and dead-letter tests.
- [ ] Memory provenance, redaction, access-control and quota tests.
- [ ] Worker resource-limit and shutdown tests.
- [ ] No mutation of financial DB, wallet records, secrets or KYC state.
- [ ] CI build and test results attached to PR.
- [ ] Independent review and rollback procedure.
- [ ] Verified persistent runtime and storage before enabling continuous execution.
- [ ] Explicit owner approval before production merge, paid capacity changes or deployment.

## 9. Current execution truth

At the time this proposal was written:
- 100 specialist roles are documented in PR #136; they are not 100 running processes.
- Three scheduled review automations are configured; their schedules are not an always-on worker fleet.
- The repository's src/lib/persistent-queue-worker.ts uses in-memory arrays and is not a durable queue.
- The inspected render.yaml repeats the disk key and conflicts with the live Render inventory recorded in ops/agents/STATUS.md.
- No persistent multi-worker runtime, resource pool, shared durable agent memory store or verified storage expansion is established by this document.

**Decision requested in review:** approve the architecture direction and a separate implementation work package. No production changes are included here.