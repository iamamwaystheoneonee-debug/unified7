# UNIFIED7 integration adapters and webhook inbox

## API surface

- `GET /api/integrations/status` — authenticated + MFA; reports adapter configuration, read-only connectivity checks where implemented (Wise, Stripe, Coinbase, EVM RPC), and whether the durable inbox schema is initialized.
- `POST /api/integrations/webhooks/:provider` — public provider callback; requires the raw JSON body and an HMAC-SHA256 signature in `X-Webhook-Signature: sha256=<hex>` (or `X-Provider-Signature`). The provider secret is `<PROVIDER>_WEBHOOK_SECRET`, uppercased with non-alphanumeric characters replaced by underscores.
- `POST /api/integrations/internal-events` — authenticated + MFA; dispatches only to an explicitly registered internal event handler.
- `POST /api/integrations/worker/process` — worker endpoint protected by `Authorization: Bearer <INTEGRATION_WORKER_TOKEN>`; processes durable inbox events only when a provider-specific handler has been registered.

## Required runtime configuration

- `DATABASE_URL`: PostgreSQL connection string for the durable webhook inbox. No JSON-file or in-memory fallback is used for financial webhook delivery.
- `INTEGRATION_WORKER_TOKEN`: random secret of at least 32 characters, stored only in Render environment variables.
- Per-provider webhook signing secrets, using the environment variable convention above.

Do not copy secrets into source control, logs, PDFs, or chat. Configure them directly in the Render dashboard.

## Delivery and safety semantics

- Webhook payloads are accepted only after signature verification and durable PostgreSQL insertion.
- The unique constraint on (provider, event_id) makes receipt idempotent.
- A 202 response means **durably received**, not that a payment, transfer, balance, or ledger entry was settled.
- The inbox worker uses row locks with SKIP LOCKED, bounded retries, and explicit processed/failed states.
- Provider-specific handlers must independently validate event schemas, verify provider state through the provider API where appropriate, and be idempotent by provider + event ID before changing any financial state.
- No built-in handler currently credits/debits balances or executes transfers. Unhandled events remain unprocessed.
- The generic HMAC verifier is an adapter contract, not a claim that every provider uses HMAC-SHA256. Stripe's signed webhook format and any Wise/JWS-specific signature scheme require provider-native verification before production activation.

## Adapter inventory

The initial registry identifies Wise, Stripe, Coinbase, Kraken, EVM RPC, Bitcoin RPC, internal ledger, and internal audit capabilities. `configured` means required environment variables are present only; it does not mean authentication, API reachability, account ownership, or live balance reconciliation has succeeded.

## Deployment gate

Do not point the existing production service at a new database until the current account database and ledger have been backed up, the encryption keys have been confirmed unchanged, and a migration/reconciliation plan has been reviewed. Do not deploy these adapters to production until PostgreSQL, the worker token, and provider-specific verifiers/handlers are configured and the build and tests pass.
