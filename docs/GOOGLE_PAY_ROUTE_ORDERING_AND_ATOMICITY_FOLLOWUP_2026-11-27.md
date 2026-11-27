# Google Pay Route Ordering and Atomicity Follow-up — 2026-11-27

## Scope

Read-only source inspection of `server.ts`, `src/db/ledger.ts`, and `src/lib/transactional-ledger.ts` on `main`. No payment request was submitted, no provider account was contacted, and no wallet, transaction, ledger, credential, or production state was changed.

## Findings

### 1. Two POST registrations target the same Google Pay paths

The earlier registration at approximately `server.ts:14806` is:

- `POST /api/sovereign/googlepay/process`
- Middleware: `requireAuth`
- It accepts client-provided `isTopUp`, `label`, amount, currency, and token fields.
- It can continue to ledger writes even when Stripe is not configured, the token is absent, or Stripe returns an error.
- It sets the internal transaction status to `completed` and ledger entry status to `executed` without checking the PaymentIntent's `status`, amount, currency, or payment-method confirmation.
- Its catch block returns an HTTP error rather than calling `next()`.

A later registration at approximately `server.ts:15207` registers the same sovereign path (and `/api/googlepay/process`) with a fail-closed handler. That handler validates token/amount, returns 503 when Stripe is not configured, and otherwise returns 501 without creating ledger records because no verified processor adapter is connected.

With Express's normal route dispatch, the earlier handler sends a response on its handled paths and does not call `next()`; therefore the later fail-closed registration does not protect requests that are handled by the earlier route. The duplicate route is a routing-order defect, not proof that the safe handler is active.

### 2. The earlier route does not atomically update the wallet

At approximately `server.ts:14816-14817`, it reads the USD wallet balance. At `14854-14860`, the existing-wallet branch is empty. For a new deposit it inserts a wallet, but for an existing USD wallet it never persists `newBal`. It can still insert a transaction and report `success: true` with a calculated `newLedgerBalance` that was not written to that wallet.

The transaction row is inserted at approximately `14865-14868`; the JSON ledger audit call follows at `14870-14872`. These writes are not enclosed in a single database transaction or rollback boundary in this handler.

### 3. The ledger helpers that have stronger controls are not used by this route

- `src/db/ledger.ts` exposes snapshot-style `beginTransaction()`, `commit()`, and `rollback()` methods, but the Google Pay route does not call them.
- `src/lib/transactional-ledger.ts` has a separate SQL transaction, a mutex, and uniqueness checks for transaction/idempotency identifiers. The Google Pay route does not call `TransactionalLedgerEngine.recordTransaction()`.
- The `recordLedgerEntry()` function in `server.ts` reads/decrypts its JSON ledger file before entering `LedgerMutex.runLocked()`; only the final file write is inside that mutex. It creates a random ID, not a stable request idempotency key. This is not an atomic transaction spanning the wallet, transaction row, and audit file.

Consequently, the existence of a transactional ledger implementation elsewhere in the repository must not be treated as evidence that this payment route uses it.

## Safe remediation sequence

1. Remove or disable the earlier unsafe route registration so there is exactly one authoritative route registration for both Google Pay process paths. Keep the fail-closed handler as the only active boundary until a verified processor adapter is implemented.
2. Add a route-registration test proving both aliases resolve to the fail-closed handler and that no legacy handler can run first.
3. Keep the processor disabled until the Google Pay token format is handled by a supported Stripe integration and server-side provider confirmation is verified. Do not treat the presence of a PaymentIntent ID as payment success; require an allowed final provider status and exact amount/currency/merchant/owner metadata match.
4. Derive operation type from server-created intent/session state, never client `isTopUp` or `label`.
5. Introduce a stable server-generated or validated idempotency key and replay protection. In one durable transaction, update the correct user wallet, transaction record, and ledger entry; rollback all internal writes on any failure.
6. Add tests for missing/fabricated token, absent Stripe configuration, provider timeout/error/decline/action-required, amount/currency/owner mismatch, duplicate webhook/replay, top-up flag tampering, existing-wallet balance persistence, and confirmed success.
7. Preserve all existing wallet and ledger rows. Remediation must not reset, recreate, migrate, or rewrite historical financial records.

## Verification status

This is a source-level review only. No local test runner or production runtime was invoked in this inspection. The findings above are not a claim that the route is reachable in the current deployment, that a live payment was attempted, or that any external payment settled.

## Review-branch mitigation status — 2026-11-27

The review branch now removes the legacy ledger-writing POST handler from the Google Pay route section and retains one shared fail-closed handler for both URL aliases. The shared registration applies `requireAuth`. The client component no longer fabricates fallback tokens and only invokes its success callback when the server returns explicit `providerConfirmed: true`.

Focused Vitest coverage was added for the server route boundary and client token/success behavior, and `test:google-pay-safety` was added to the main `npm test` chain. Static source checks confirm one sovereign processing route registration, authentication middleware on the shared route, the fail-closed 501 response, and no ledger writes in that handler.

**Execution status:** the PR-triggered GitHub Actions run for the current branch head ended with `startup_failure` and returned no job records. The focused Vitest suite, TypeScript check, production build, and full test chain have therefore not been verified as passing. Do not merge or deploy on the basis of static source checks alone.
