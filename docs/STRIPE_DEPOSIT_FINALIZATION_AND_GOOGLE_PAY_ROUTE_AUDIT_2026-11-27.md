# Stripe deposit finalization and Google Pay route trace — 2026-11-27

## Scope and correction

Inspected UNIFIED7 `server.ts` on `main`, including `finalizeStripeCheckoutSession` (lines 270–357), `finalizeStripePaymentIntent` (359–450), the checkout-session routes (around 12937–13019), PaymentIntent finalization (around 13129), and Stripe webhook handling (around 13942–14127). Also searched the tracked repository for `/api/googlepay/config`, `/api/googlepay/process`, and the fabricated Google Pay token strings.

**Correction to the earlier Google Pay audit:** the prior search did not identify a matching Google Pay server handler, but the server does contain Stripe Checkout and PaymentIntent deposit finalizers and Stripe webhook routes. Those Stripe routes are not themselves proof of a dedicated Google Pay endpoint. The component calls `/api/googlepay/config` and posts to a Google Pay processing path, but a matching dedicated server route was not found in the tracked source.

## Confirmed Stripe finalization defects

### Existing USD wallet balance is calculated but not persisted

Both finalizers query an existing USD wallet, calculate `nextBalance`, and log a message saying it was credited. In the existing-wallet branch, neither function issues an `UPDATE wallets SET balance = ...` statement. Both then insert a transaction with status `completed` and append a ledger entry. Consequently, the existing wallet balance is not updated by these code paths even though transaction/ledger records may be written.

### New USD wallet path creates random blockchain-looking addresses

When no USD wallet exists, both finalizers create a USD cash wallet but populate its Ethereum and Bitcoin address columns with random bytes formatted to resemble addresses. These values are not derived from an authorized wallet/key system and are not verified on-chain addresses. A cash wallet should not manufacture crypto deposit addresses.

### PaymentIntent accepts processing but records completed

`finalizeStripePaymentIntent` accepts both `succeeded` and `processing` statuses, then inserts a transaction with status `completed` and a ledger result state `reconciled`. A processing PaymentIntent is not equivalent to succeeded/settled funds. This is a state-integrity defect.

### Amount fallback can invent a credit amount

When metadata amounts are absent or invalid, the PaymentIntent finalizer falls back to the Stripe amount (or even a minimum default of 1 USD using a synthetic 100-cent fallback). This can transform missing/invalid metadata into an inferred wallet credit. The authoritative amount/currency must be validated against the provider object and expected order record; no guessed amount should be credited.

### Idempotency check is not visibly atomic

Both finalizers first query for an existing transaction and then later insert the transaction and ledger entry. Without a demonstrated unique constraint and atomic transaction covering the idempotency check, wallet update, transaction insert, and ledger append, concurrent webhook/client retries may race. The database schema and constraints need separate verification before claiming duplicate protection.

## Google Pay route trace

- `GooglePayButton.tsx` requests `/api/googlepay/config`; no matching server route was found by repository-wide tracked-source search.
- It posts fabricated-token fallbacks to its Google Pay process endpoint; no matching dedicated handler was found.
- UNIFIED7 does have Stripe Checkout and PaymentIntent routes plus Stripe webhook handling. These must not be assumed to be a secure substitute for the missing Google Pay route.
- Do not wire the fabricated client tokens into Stripe or any other payment provider.

## Safe remediation sequence

1. Disable Google Pay top-ups until the actual intended server route and provider contract are identified; reject missing or fabricated tokens client-side and server-side.
2. Separate Stripe PaymentIntent states: only `succeeded` may be eligible for a final credit; `processing` remains pending.
3. Derive amount and currency exclusively from a verified provider object and a server-created order/intent record. Reject absent, non-finite, non-positive, or mismatched values.
4. Use a database transaction and enforced unique provider reference/idempotency constraint. Atomically update the existing cash wallet, insert the transaction, and append the ledger event.
5. Never generate blockchain addresses for a fiat wallet. Preserve existing wallet addresses; only attach crypto addresses produced by the wallet/key-management subsystem.
6. Before changing production code, inspect the ledger transaction API, schema constraints, rollback behavior, and test fixtures; add isolated tests for existing wallet, new cash wallet, pending intent, duplicate webhook, concurrency, wrong owner, amount mismatch, and rollback.
7. Keep external provider confirmation, local ledger posting, and final bank settlement as distinct states.

## Verification status

- Static source inspection: completed for finalizer functions and route references.
- Google Pay dedicated route: not found in tracked source; external routing/runtime possibility not excluded.
- DB schema uniqueness/transaction semantics: not verified in this pass.
- Provider calls, tests, build, deployment: not run.
- Existing wallet, ledger, secrets, and production state: not modified.
