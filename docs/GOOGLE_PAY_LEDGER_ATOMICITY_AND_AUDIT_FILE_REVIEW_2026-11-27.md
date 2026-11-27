# Google Pay Ledger Atomicity and Audit-File Integrity Review — 2026-11-27

## Scope

Read-only source review of the canonical UNIFIED7 `main` branch:
- `server.ts` Google Pay handler at `POST /api/sovereign/googlepay/process` (approximately lines 14805–14889 at review time)
- `server.ts` `recordLedgerEntry` helper (approximately lines 7913 onward)
- `src/db/ledger.ts` transaction support and SQL-style persistence
- `src/components/GooglePayButton.tsx` token submission/fallback behavior

No provider calls, payment attempts, ledger writes, database changes, deployments, or secret reads were performed.

## Additional confirmed findings

### 1. The unsafe handler is registered before a later fail-closed handler\n\nA second registration of the same Google Pay process path appears later in `server.ts` (approximately line 15207) and returns fail-closed responses when Stripe is not configured or no verified processor adapter is connected. The earlier handler at approximately line 14806 handles the request first and does not call `next()` on its normal success/error paths. The later handler therefore does not protect requests already handled by the earlier registration. Keep only one authoritative registration and test route ordering.\n\n### 2. Google Pay handler does not use available database transaction support

The relational ledger class exposes `beginTransaction()`, `commit()`, and `rollback()`. The Google Pay handler does not call any of them. Instead, it performs separate operations:
1. reads the USD wallet;
2. optionally attempts a Stripe PaymentIntent request;
3. inserts a wallet only in the no-existing-wallet deposit case;
4. inserts a transaction row marked `completed`;
5. calls `recordLedgerEntry` to write a separate ledger file;
6. returns `success: true`.

There is no atomic commit boundary spanning these steps. A failure between writes can leave the transaction table, wallet state, and audit file inconsistent. The handler's existing-wallet branch is empty, so the calculated `newBal` is not persisted for an existing USD wallet.

### 3. The database snapshot transaction cannot make the separate audit file atomic

`src/db/ledger.ts` transaction methods snapshot the in-memory relational state and save it on commit. `recordLedgerEntry` writes a separate file selected by `SOVEREIGN_LEDGER_PATH` (default `./ledger_db.json`) under `LedgerMutex`. It is not part of the relational database snapshot. Even if the route were wrapped in the database transaction alone, that would not create a single atomic commit across both stores.

### 4. Audit-file recovery path can overwrite evidence after a parse/decrypt error

`recordLedgerEntry` starts with an empty `{ entries: [] }` value. If the audit file exists but reading/decryption/parsing throws, the catch logs “Failed to parse ledger on record, resetting.” and continues. It then appends the new entry and writes the resulting file. This can replace an unreadable existing audit file with a new one-entry file. This is not safe recovery behavior for an audit record store.

The read/parse step also occurs before acquiring `LedgerMutex`; only the final atomic file write is locked. Concurrent calls can therefore each read the same prior snapshot and then serialize writes that overwrite one another's appended entries. The mutex does not protect the complete read-modify-write sequence.

### 5. The stronger transactional-ledger implementation is not called by this route\n\nThe repository also contains `src/lib/transactional-ledger.ts`, with a separate transaction/mutex/idempotency implementation. The Google Pay handler does not call that engine either. Its existence elsewhere in the repository is not evidence that this endpoint benefits from those protections.\n\n### 6. No route-level idempotency protection was found

The Google Pay handler generates a fresh random transaction ID on every request and does not check for a prior provider payment, request idempotency key, or previously processed payment token. Repeated submissions can create multiple local completed rows. This compounds the missing provider confirmation described in `GOOGLE_PAY_PAYMENT_PATH_SAFETY_REVIEW_2026-11-27.md`.

### 7. Frontend fallback still fabricates a payment token

The Google Pay component submits the literal test token when the Google Pay response has no token and also has a direct fallback token based on the current timestamp after a UI failure. Neither is evidence of an authorized card payment. These client paths must be removed; the server must fail closed when verified provider payment evidence is absent.

## Required remediation sequence

1. Remove the earlier unsafe route registration; ensure exactly one route registration remains and it fails closed until the payment flow is rebuilt and tested. Do not infer that it is disabled in production from this source review.
2. Remove all fabricated/test/direct fallback tokens. Do not allow a client boolean or label to decide whether money is deposited or debited.
3. Use a server-created payment intent or other explicitly supported Stripe Google Pay flow. Verify the provider's final status, amount, currency, account/merchant context, and server-bound authenticated user before recording any financial effect. Do not treat `processing` as final settlement.
4. Require a stable provider object ID and idempotency constraint before any local posting. A replay must return the prior result, not create another posting.
5. Design a durable posting state machine (for example: `payment_pending`, `provider_confirmed`, `ledger_posted`, `failed`) with reconciliation for partial failures. Keep provider confirmation separate from internal ledger posting.
6. Add a transaction-safe wallet update for existing rows and a uniqueness guarantee for one user/asset wallet; never create replacement wallet addresses as a side effect of a payment.
7. Redesign audit-file handling to fail closed on unreadable existing data; never replace it with an empty ledger. Lock the complete read-validate-append-write operation or use a transactional append-only store with integrity verification.
8. Add tests for missing/fabricated token, Stripe unconfigured/error/declined/processing/succeeded states, mismatched amount/currency/user, repeated webhook/request replay, existing wallet update, absent wallet behavior, DB failure after provider confirmation, audit-file corruption, concurrent append, and rollback/reconciliation.

## Status and limitations

- This is a source-level review, not a live endpoint test.
- No payment was initiated and no financial records were changed.
- No test/build result is claimed.
- This review does not establish whether the route is currently reachable or enabled in the deployed Render environment.
- Do not merge or deploy a payment-path rewrite until its provider lifecycle, persistence model, and regression tests are reviewed.
