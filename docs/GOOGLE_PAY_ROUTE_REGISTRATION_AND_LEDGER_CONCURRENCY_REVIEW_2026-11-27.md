# Google Pay Route Registration and Ledger Concurrency Review — 2026-11-27

## Scope and method

Read-only source inspection of `server.ts`, `src/db/ledger.ts`, and `src/lib/ledger-mutex.ts` on `main`. No payment provider calls, wallet changes, ledger writes, secret reads, deployments, or production mutations were performed.

## Confirmed route-registration defect

There are two source occurrences for `POST /api/sovereign/googlepay/process`:

1. At `server.ts:14805-14889`, an earlier active Express route is registered with `requireAuth`. It accepts client-supplied `paymentToken`, `amount`, `currency`, `label`, and `isTopUp`.
2. At `server.ts:15207`, a later fail-closed handler is present only on a single line that begins with a JavaScript line comment (`//`). The handler declaration and its `app.post(...)` registration are therefore commented out as part of that line; they are not executable code.

Consequently, the protective handler is not registered. The earlier handler is the active route in the inspected source.

## Active handler findings

The active route:

- Validates only that `Number(amount)` is truthy and positive; it does not require a finite amount or enforce a strict currency allowlist.
- Uses client-controlled `isTopUp` and `label` text to decide whether the operation is a deposit or a merchant payment.
- Attempts a Stripe PaymentIntent request only when both a token and secret key are present, but it does not check `response.ok`, validate the returned PaymentIntent status, validate the returned amount/currency/ownership against the request, or require a verified webhook. It only copies `pi.id` when present. Stripe exceptions are caught and processing continues.
- Continues to create a transaction with status `completed`, writes an `executed` ledger entry, and returns `success: true` even when no PaymentIntent ID was obtained.
- Has no idempotency key or replay protection in this handler.
- Has an empty existing-wallet branch: when a USD wallet exists, the calculated `newBal` is not persisted. If there is no USD wallet, a wallet is inserted only for the client-classified deposit path.
- Is protected by `requireAuth`, but the route does not apply `requireMfa`.

The UI's fabricated fallback-token issue is documented in the primary Google Pay review. This server-side review independently confirms that token presence alone is not proof of a completed payment.

## Ledger and transaction boundaries

The route does not call the relational ledger's `beginTransaction()`, `commit()`, or `rollback()` methods. The in-memory `RelationalLedgerDatabase` exposes snapshot transactions in `src/db/ledger.ts:633-657`, but they are not used by this route. Its wallet and transaction writes are separate calls.

The separate `recordLedgerEntry()` function in `server.ts:7913-7956` reads/decrypts the JSON ledger and constructs the updated entry list **before** acquiring `LedgerMutex.runLocked()`; only the final file write is inside the mutex. The mutex serializes writes, but because the read-modify-write preparation occurs outside the lock, concurrent callers can each prepare from an older snapshot and a later write can overwrite an earlier appended entry. This is a separate concurrency risk in the JSON ledger writer; it is not evidence that the Google Pay route is transactionally protected.

## Required correction sequence

1. Remove or disable the earlier permissive route. Ensure exactly one route registration exists for each Google Pay process path.
2. Keep the endpoint fail-closed until a verified processor adapter is implemented. A configured Stripe secret alone is not evidence that Google Pay tokenization is correctly integrated.
3. Derive operation type, user ownership, amount, currency, and idempotency key from server-controlled intent state; never trust client `isTopUp` or label text as authority.
4. Verify processor response status, intent ID, amount, currency, payment method/source, merchant context, and ownership; require webhook/retrieval confirmation before crediting.
5. Apply wallet and transaction changes atomically with durable idempotency/replay protection. Do not return a calculated balance as persisted balance.
6. Make the JSON ledger append lock cover the entire read-modify-write sequence, or replace it with a transactionally durable append mechanism after a compatibility and recovery plan.
7. Add route-level tests for missing/fabricated tokens, processor absent/error/declined/action-required states, amount/currency mismatch, client top-up spoofing, duplicate/replayed requests, existing and missing wallets, concurrent requests, and verified success.

## Current status

This is a source-review finding and remediation specification only. No application code was changed by this document. The route should not be described as safely disabled or protected by the later fail-closed handler: that handler is commented out in the inspected source. Do not represent any Google Pay request as paid, settled, or credited based on this route's current response.


## Review-branch remediation update — 2026-11-27

After this source finding, the review branch was updated (not `main`):

- Removed the earlier permissive Google Pay processing route.
- Replaced the previously commented-out fail-closed stub with one actual registration for both Google Pay process aliases.
- Applied `requireAuth` to the registered fail-closed route.
- The handler rejects missing tokens and invalid/non-finite amounts, returns an explicit configuration failure when Stripe is not configured, and otherwise returns `501 GOOGLE_PAY_PROCESSOR_NOT_CONNECTED`. It performs no provider call and contains no wallet, transaction, or JSON-ledger write.
- The client no longer fabricates either test or fallback tokens and reports success only when the server explicitly returns `providerConfirmed: true`.
- Added static safety tests for route uniqueness, fail-closed server behavior, client token handling, and success callback gating. Added `test:google-pay-safety` to the standard `npm test` chain.

**Verification limitation:** GitHub Actions runs observed for the latest review-branch commits ended with `startup_failure` and returned no jobs. Therefore the new tests have not been confirmed as executed, and no passing build/typecheck/test result is claimed. The PR remains draft/open. `main` and the deployed service were not changed.
