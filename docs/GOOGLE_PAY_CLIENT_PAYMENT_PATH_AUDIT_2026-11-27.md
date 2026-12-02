# Google Pay client payment-path audit — 2026-11-27

## Scope and evidence

Reviewed `src/components/GooglePayButton.tsx` and `src/components/GooglePayAndPassHub.tsx` on the UNIFIED7 `main` snapshot at commit `aaf40c9bfbffd4ed5355cd8ff3c958fd4ec70e94`. This is static source inspection only. No live Google Pay, Stripe, bank, wallet, or ledger transaction was attempted.

## Confirmed client-side defects

1. **Fabricated token is sent when Google Pay returns no token.** In `onPaymentAuthorized`, the request substitutes the literal `test_gpay_sovereign_token` when the Google Pay tokenization field is absent. This must be a hard rejection, not a fallback.
2. **A non-Google-Pay fallback fabricates a token.** If `loadPaymentData` throws for a non-cancellation reason, `handleGooglePayClick` posts `gpay_sovereign_direct_token_<timestamp>` to the same payment endpoint. That path is not a Google Pay authorization and must never be treated as a payment credential.
3. **The component can call success handling twice.** `onPaymentAuthorized` invokes `onSuccess(result)` after the server response; `handleGooglePayClick` then invokes `onSuccess(paymentData)` again after observing `transactionState === 'SUCCESS'`. The caller may therefore refresh or record success twice, and receives inconsistent payload shapes.
4. **Google Pay readiness errors are treated as ready.** Both the `isReadyToPay` rejection path and initialization catch set readiness true. This can render a payment button when the API did not establish readiness.
5. **Static payment configuration is embedded in the client.** The component includes a hard-coded Stripe publishable key fallback, merchant ID, and merchant name. A publishable key is not a secret, but the fallback makes deployment configuration ambiguous and can point builds at an unintended merchant/account. Production configuration should be server-provided and explicitly validated.
6. **Client sends the full `paymentData` object to the application endpoint.** The server should receive only the minimum provider token and server-derived transaction context; avoid persisting or logging full payment payloads.

## Endpoint verification gap

A repository-wide code search for `/api/sovereign/googlepay/process`, `googlepay/process`, and the fabricated token strings found the client caller but did not identify a matching server route in the tracked UNIFIED7 source. This is not proof that no route exists at runtime (it could be supplied by an external service, proxy, or generated route). Until the actual handler is located and inspected, claims about its Stripe behavior, ledger writes, balance persistence, authentication, or idempotency remain **unverified**.

## Required safe behavior before enabling payment

- Remove both fabricated-token paths. Missing token, Google Pay cancellation, SDK error, or unavailable configuration must fail closed and must not call a payment-processing endpoint.
- Process a single canonical result per authorization; invoke success callback once and only after a verified server response.
- Server must validate authenticated owner, amount/currency, merchant configuration, token origin, provider intent status, and idempotency key.
- Credit a wallet only from a verified provider success event or server-side retrieval of the provider intent. A client response, Google Pay UI callback, generated ID, or locally-created transaction row is not settlement evidence.
- Use a database transaction with a unique provider-intent/idempotency constraint to prevent duplicate credits; reconcile asynchronous webhook events and reversals.
- Keep states distinct: `created`, `provider_pending`, `provider_succeeded`, `ledger_credited`, `failed`, `reversed`. Do not report `completed` before both provider success and durable ledger posting are verified.
- Keep provider tokens out of logs and long-lived records; retain only the provider reference and minimum audit metadata required for reconciliation.

## Recommendation

Treat this Google Pay top-up UI as **not safe for production payment processing** until the fabricated token branches are removed and the actual server endpoint is located, reviewed, and covered by integration tests. Do not import payment code from the source repositories as a shortcut. Do not modify existing wallet balances, ledger rows, credentials, or production configuration as part of this remediation.

## Verification status

- Static source inspection: completed for the two named components.
- Repository route search: caller found; matching tracked handler not found.
- Build, unit tests, provider sandbox tests, production tests: not run.
- Deployment or financial state changes: none.
