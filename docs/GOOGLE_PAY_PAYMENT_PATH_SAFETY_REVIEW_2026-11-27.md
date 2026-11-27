# UNIFIED7 Google Pay Payment-Path Review — 2026-11-27

## Scope

Static review of UNIFIED7 main:
- `src/components/GooglePayButton.tsx`
- `server.ts` route `POST /api/sovereign/googlepay/process`
- comparison with the older Paydirect root `GooglePayButton.tsx` and Google Wallet pass implementation.

No endpoint was called, no payment attempted, and no ledger data changed.

## Critical finding — Google Pay UI can report a successful payment without a verified payment

The current client component has two unsafe paths:
1. When Google Pay returns no tokenization token, it substitutes the literal `test_gpay_sovereign_token`.
2. If Google Pay UI loading fails for a non-cancel error, a fallback path posts a fabricated `gpay_sovereign_direct_token_<timestamp>` value to the server and may report success based on the server response.

The server route requires app authentication and checks amount/balance, but it does not require a verified Stripe PaymentIntent before changing the ledger. Stripe processing is attempted only if a secret key exists; a Stripe error is caught and logged, and execution continues. If no usable Stripe payment intent was returned, the route still writes a transaction with status `completed`, updates ledger state, and returns `success: true`.

The route also treats a client-provided `isTopUp` flag or label text containing "top-up"/"deposit" as sufficient to classify a deposit. That is not payment evidence.

**Impact:** a caller with an authenticated app session may be able to create a ledger credit by submitting a positive amount and a fabricated token when the Stripe key is absent or Stripe processing fails. A debit path may also mark an internal ledger payment completed without proving an external merchant capture. This is a source-level finding; no exploit was run and no live ledger was touched.

## Required remediation before enabling Google Pay

1. Remove all fabricated token fallbacks from the client. If tokenization is absent, fail closed and show a payment error.
2. Treat Google Pay readiness as UI readiness only, never as payment authorization.
3. On the server, verify the provider payment using the supported Stripe Google Pay integration and validate the returned PaymentIntent/Charge state, amount, currency, merchant, and metadata before crediting a deposit.
4. For debits, distinguish an internal ledger reservation/debit from an external merchant payment. Require a real processor confirmation before marking merchant payment complete.
5. Derive deposit/payment intent from a server-created intent and signed provider result, not a client boolean or label.
6. Make all ledger changes transactional/idempotent; use a unique provider reference and reject replay.
7. If Stripe is unconfigured, times out, declines, or returns an unexpected response, do not mutate the ledger. Record a bounded failure/audit event with no payment data leakage.
8. Add tests for missing token, fake token, no Stripe key, Stripe HTTP error, declined intent, mismatched amount/currency, duplicate webhook/replay, client-supplied top-up flag, and successful verified provider confirmation.

## Comparison with the Paydirect source

The older Paydirect Google Pay button also contains a fabricated-token fallback and therefore is not a safe replacement. The canonical UNIFIED7 copy has evolved but still retains this critical behavior. No code should be imported from Paydirect for this path.

## Google Wallet pass distinction

The canonical `src/lib/google-wallet-pass.ts` is materially safer than the older Paydirect pass generator: it requires configured service-account credentials, validates issuer/service-account/private-key structure and pass data, and explicitly states that a loyalty pass does not authorize card payments or move funds. Keep this hardened implementation. A loyalty pass is not a payment card or a bank balance authority.

## Deployment decision

**Google Pay payment processing should remain disabled or fail-closed until the above remediation and tests are complete.** This review does not assert that Google Pay is currently enabled in production or that the route is reachable in the deployed environment.

No production files, credentials, wallet keys, Firebase records, ledger entries, Render settings, or external accounts were modified.
