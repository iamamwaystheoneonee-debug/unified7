# Persistent Queue — Source Audit and Safe Replacement Contract

**Observed:** 2026-11-28 against main `0dc7a0d6737a78db896c176508512bd665440764`.
**Status:** AUDIT COMPLETE / REPLACEMENT BLOCKED ON OPERATIONS-PERSISTENCE DECISION.
**Scope:** Read-only source audit. No financial DB, wallet, secrets, provider or production configuration changes.

## Verified current implementation

File: `src/lib/persistent-queue-worker.ts`.

The implementation is not persistent and does not execute work:
- Queue and dead-letter records live only in process-local arrays.
- `enqueue()` creates a job ID using wall-clock time and `Math.random()`, pushes into memory and starts processing immediately.
- `processQueue()` marks each pending job PROCESSING, increments attempts, then unconditionally marks it COMPLETED inside an empty try block. No email, webhook or RPC handler is called.
- The catch/retry/dead-letter path is therefore unreachable for the current empty handler.
- There is no durable acknowledgement, idempotency key, atomic claim, lease, heartbeat, crash recovery, retry delay, handler registry, payload schema validation, per-topic concurrency limit or observable failure state.
- The exported name and file comment overstate persistence and retry capability.

## Consumer audit

Repository code search on main found the only consumer in `scripts/test-5-advanced-optimizations.ts`. It enqueues an EMAIL_DISPATCH sample and logs the returned job status. The current test can therefore report a successful-looking job even though no email is dispatched. No production call site was found by this search; this is a bounded search result, not proof that no dynamic or indirect caller exists.

## Risk and immediate containment

- Do not use this queue for email, webhook delivery, RPC broadcasts, wallet actions, ledger operations or financial side effects.
- Do not attach the financial-record guardian to it.
- Do not wire AutoSort ingestion or worker orchestration to it.
- Treat current queue stats as in-memory demonstration counters, not operational evidence.
- No code path should report COMPLETED unless a registered handler returned successfully and its result was durably committed.

## Replacement contract

Build one queue only after PR #132's operations-store approach and PR #137's release validation have been independently reviewed. PR #58's runner console is a CI dispatch interface, not a worker runtime or durable queue.

Required contract:
1. Separate operations database and credentials; never reuse the financial ledger DB or its credentials.
2. Explicit typed job topics and runtime payload schemas; reject unknown topics and malformed payloads.
3. Caller-supplied idempotency key with a uniqueness constraint; no random ID as a substitute.
4. Atomic lease claim with owner, expiry and monotonically increasing attempt/fencing token.
5. At-least-once delivery; handlers must be idempotent. Never promise exactly-once.
6. State machine: READY → CLAIMED → RUNNING → REVIEW/ACCEPTED; exceptions BLOCKED, RETRY_WAIT, DEAD_LETTER, CANCELLED, REJECTED.
7. Mark complete only after handler success and durable result/event commit.
8. Bounded attempts, exponential backoff with jitter, per-topic concurrency, payload size caps, timeouts and provider rate limits.
9. Lease expiry and crash recovery tests; duplicate delivery and concurrent-claim tests.
10. Append-only operations events, sanitized errors, alerting and independent health reporting.
11. Financial side effects are prohibited by default. Guardian jobs are read-only and may only publish sanitized incidents to the isolated operations store.
12. No automatic schema application at application startup; disposable test database migrations only until owner-reviewed adoption.

## Acceptance tests

- Enqueue survives process restart after durable commit.
- Two workers racing for one job yield one valid lease holder.
- Expired lease is safely reclaimed with a new fencing token.
- Duplicate idempotency key is rejected or returns the original job.
- Handler failure retries within configured bound, then dead-letters.
- A handler cannot report success before durable result/event commit.
- Unknown topic, malformed payload, oversized payload and invalid lease are rejected.
- Shutdown stops claims and allows in-flight work to settle or expire safely.
- No queue/worker code imports financial ledger mutation methods or provider signing/transfer APIs.
- Synthetic tests prove no changes to financial DB, wallet state, secrets, KYC/profile locks or audit history.

## Decision

Do not patch the in-memory arrays into a pseudo-durable implementation. First select and verify the isolated operations persistence adapter, coordinate the runner/release owners, and then implement a single canonical queue with disposable-database tests.