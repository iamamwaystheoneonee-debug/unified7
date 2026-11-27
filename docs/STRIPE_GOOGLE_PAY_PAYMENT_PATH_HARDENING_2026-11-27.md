# Stripe and Google Pay Payment-Path Hardening — 2026-11-27

## Scope

Review-branch changes only. No live Stripe request, Google Pay payment, wallet mutation, production deployment, credential change, or ledger migration was performed.

## Changes committed

- Removed the earlier unsafe Google Pay processing handler. The sole remaining processing route is authenticated and fails closed with `GOOGLE_PAY_PROCESSOR_NOT_CONNECTED` until a verified provider adapter exists.
- Removed fabricated Google Pay token fallbacks from the client. The client requires an actual token from the Google Pay response and only invokes its success callback when the server explicitly returns both `success: true` and `providerConfirmed: true`.
- Hardened Stripe Checkout Session finalization: verify paid state and owner before returning an idempotent success; reject a stored transaction owned by another user.
- Hardened Stripe PaymentIntent finalization: require `succeeded` (not `processing`), require the owner from the retrieved Stripe object's metadata, check owner before idempotent success, and reject missing or invalid server-created CAD/USD amount metadata rather than guessing a credit amount.
- Corrected both finalizers to update an existing USD wallet balance rather than only calculating and logging the new value.
- Wrapped each finalizer's wallet and transaction database writes in the ledger database's begin/commit/rollback transaction.
- Added regression assertions for the Google Pay route, client token handling, Stripe provider status, ownership/idempotency, amount metadata, wallet updates, and database transaction boundaries.
- Added the Google Pay/Stripe safety test file to the standard test script.

## Remaining boundaries

1. `recordLedgerEntry` writes to a separate audit-ledger file after the SQL-style database transaction commits. The two stores are not one atomic transaction. If audit-file persistence fails after the database commit, a reconciliation/recovery mechanism is still required; this change does not claim cross-store atomicity.
2. The Google Pay processor route intentionally remains fail-closed. A real Stripe/Google Pay adapter still needs a provider-supported token processing path, server-side payment confirmation, exact amount/currency/merchant/owner validation, idempotency, and webhook reconciliation. Do not enable ledger posting merely because Google Pay returns a token.
3. The GitHub Actions run associated with the latest reviewed commit reported `startup_failure` before jobs ran. This is not a passing or failing test result. The regression suite has not yet been executed in a working runner.
4. This review branch has not been merged to `main` or deployed to Render.

## Provider integration reference

Google Pay's web integration guide says to extract the gateway token from `paymentData.paymentMethodData.tokenizationData.token` and pass it to the gateway without modification. It also warns that test-environment tokens are not chargeable. The gateway's own processing contract must therefore be implemented and verified; a locally fabricated token or client-side success flag is not payment evidence.

Reference: https://developers.google.com/pay/api/web/guides/tutorial
