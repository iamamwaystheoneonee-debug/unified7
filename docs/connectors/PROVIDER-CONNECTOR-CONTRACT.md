# UNIFIED7 Provider Connector Contract

Status: implementation contract; not evidence that any provider is connected or authorized.
Scope: all inbound and outbound financial integrations. This document does not authorize live transfers, change credentials, alter ledger data, or deploy infrastructure.

## 1. Non-negotiable truth model

A connector must report independent dimensions rather than one ambiguous `connected` flag:

- `configured`: required non-secret configuration exists.
- `authenticated`: provider authentication succeeded recently and is still valid.
- `capabilities`: provider-documented operations supported for this account and environment.
- `readiness`: account permissions, limits, compliance and prerequisites permit the requested operation.
- `last_successful_sync_at`: timestamp of the last successful provider read.
- `last_error`: sanitized error code and correlation ID; never include credentials or full account secrets.

A configured key is not authentication. Authentication is not transaction capability. A successful API request is not settlement. A locally generated receipt, reference, HMAC, or status is not provider confirmation.

## 2. Canonical connector interface

Each provider adapter must implement the equivalent of:

- `health()`: authenticate and perform a documented, non-mutating provider health/account read.
- `capabilities()`: declare provider-supported operations, currencies, networks, account types, limits and environment.
- `listAccounts()` and `getBalances()`: return provider-originated balances with provider account IDs, currency/network, available/held amounts, source timestamp and raw-response audit reference.
- `listTransactions(cursor)` / `getTransaction(providerId)`: retrieve provider-originated transaction state and references.
- `prepareTransfer(input)`: validate ownership, destination, amount, currency, limits, fees and provider requirements; must not move funds.
- `submitTransfer(authorizedIntent)`: execute only an explicitly authorized intent, with a stable idempotency key and provider-supported duplicate protection.
- `getTransfer(providerId)`: refresh authoritative provider-side state.
- `verifyWebhook(rawBody, headers)`: verify native provider signature, timestamp and event identity before parsing/mutating state.
- `reconcile()`: compare provider-side accounts and transactions against internal ledger entries and emit discrepancies; never silently overwrite them.

Unsupported capabilities must be explicitly unavailable. Never substitute a simulated, static, sandbox, or local-ledger result for a live provider response.

## 3. Canonical transaction lifecycle

Use provider-specific raw states mapped into these internal states:

`DRAFT -> VALIDATED -> AUTHORIZED -> SUBMITTED -> PROVIDER_PENDING -> PROVIDER_CONFIRMED -> RECONCILED`

Additional terminal or exception states:

- `REJECTED`: provider explicitly rejected the request.
- `FAILED`: provider confirms failure.
- `CANCELLED`: provider confirms cancellation.
- `RETURNED`: funds returned, supported by provider evidence.
- `UNKNOWN`: state cannot currently be established; never convert lookup misses/timeouts into success.
- `RECONCILIATION_REQUIRED`: provider and ledger disagree.

Only a verified provider response or verified provider event can advance provider lifecycle states. Internal authorization and submission records must remain distinct from provider confirmation and reconciliation.

## 4. Money-movement controls

Every transfer intent must bind to the authenticated user and owned provider account server-side. Reject caller-supplied user IDs, account ownership, provider status, settlement status, fees, bank references or transaction IDs as authority.

Before submission:
1. Require a valid, non-revoked session and recent step-up MFA for the specific action.
2. Re-check account ownership, destination allowlist/verification, provider capability, limits, currency and available balance.
3. Persist an immutable intent and idempotency key before calling the provider.
4. Require explicit user confirmation of the final amount, currency, destination and fees.
5. Submit once; retries must reuse the same idempotency key and must not create a second payment.
6. Persist provider request/response metadata with secrets and sensitive personal data redacted.

Never infer custody location from a debit. A source-account debit proves only that the source ledger/account recorded a debit; funds location and beneficiary credit require traceable provider/bank evidence.

## 5. Webhook and callback security

Webhook routes are not protected by end-user cookie auth as a substitute for provider authentication. They must:

- Verify the provider's documented signature over the exact raw request bytes before JSON parsing.
- Enforce provider timestamp tolerance and durable replay protection.
- Require a stable provider event ID and unique database constraint for idempotency.
- Match the event to a known provider transaction and the exact account, amount, currency and beneficiary where supplied/required.
- Reject unknown, mismatched, stale, duplicate or invalid events without ledger mutation.
- Make processing atomic: event receipt, state transition, ledger posting and outbox record commit together.
- Return retryable failures for transient database/provider errors; never acknowledge unprocessed financial events as completed.

Do not use a locally computed HMAC as proof of a bank/provider-originated event.

## 6. Ledger and reconciliation invariants

- Use durable transactional storage and database constraints for idempotency.
- Use integer minor units or a decimal type; never binary floating point for money.
- Post balanced double-entry journal entries atomically.
- A provider event may post at most once.
- Preserve original entries; corrections use linked reversals/adjustments, not destructive edits.
- Store provider IDs, account IDs, currency, amount, event ID, timestamps and evidence references.
- Reconciliation compares provider-originated balances/transactions to the ledger and reports differences; it does not fabricate missing provider activity or silently force balances to match.
- Keep internal ledger balances clearly separate from externally confirmed provider balances.

## 7. Provider onboarding matrix

For each integration (Wise, Manulife/open-banking provider, RBC/wire tracking, Interac, Stripe, Plaid, Bitcoin RPC, EVM RPC and exchange providers), record:

| Required field | Evidence |
|---|---|
| Provider and product/API | Official provider documentation and product eligibility |
| Environment | Production or sandbox, never ambiguous |
| Credential source | Secret-manager reference only; never credential value |
| Account authorization | Provider account/consent identity and granted scopes |
| Read capabilities | Successful redacted live read with timestamp/request ID |
| Write capabilities | Provider-documented operation plus explicit account permission |
| Webhook contract | Signature algorithm, raw-body rules, timestamp and event IDs |
| Idempotency | Provider guarantee and internal unique constraint |
| Limits and compliance | Provider-confirmed account-specific limits and restrictions |
| Test evidence | Automated contract tests and redacted production-read evidence |
| Operational owner | Alerting, expiry, revocation and incident runbook |

Do not claim a bank connection from a directory listing, generated ISO 20022 message, Plaid link stub, static account object or manually configured institution label. For banks without a supported API, use an authorized aggregator or bank-provided statement/confirmation workflow and label its actual evidence level accurately.

## 8. Evidence and observability

Every displayed balance and transaction must expose its source class:

- `PROVIDER_LIVE`: fetched from an authenticated production provider API.
- `CHAIN_VERIFIED`: independently read from the relevant public chain/RPC, with network and block height.
- `BANK_CONFIRMED`: supported by a bank-originated confirmation or trace result.
- `INTERNAL_LEDGER`: recorded only in UNIFIED7's own ledger.
- `SANDBOX`, `STALE`, `UNAVAILABLE`, `UNVERIFIED`: never presented as live settled funds.

Record correlation IDs, provider request IDs, event IDs, transaction hashes/UTXOs, block heights, confirmations, sync timestamps and reconciliation results. Redact access tokens, private keys, full bank details and personal identifiers from logs.

## 9. Production acceptance gates

A connector is not production-ready until all applicable gates pass:

- Authenticated production read tested against the actual authorized account.
- Account ownership isolation and revoked/expired credential tests pass.
- Read/write capabilities match provider documentation and granted scopes.
- Forged, unsigned, stale, replayed, duplicate and mismatched webhooks cause no mutation.
- Concurrent duplicate submissions produce one provider-side transfer and one ledger posting.
- Provider timeouts and ambiguous responses are safely recoverable by querying provider state with the same idempotency key.
- Ledger commit/rollback and reconciliation discrepancy tests pass against isolated durable test storage.
- Backup, restore, encryption-key continuity and multi-instance session/idempotency persistence are verified.
- Human-readable evidence report includes exact tested environment, timestamps, provider request IDs and limitations.

No connector may be labeled LIVE/READY based only on build success, unit tests, static configuration or a green dashboard.

## 10. Current hardening branch blockers

The current audit records unresolved blockers: CI startup failure with no passing validation; production database key injection/continuity; in-memory session persistence; durable cross-instance webhook idempotency; provider fixture and retry/concurrency tests; and verified durable production storage/backups. These must be resolved before enabling money movement or deploying this hardening branch.

Do not merge or deploy this document or the hardening changes as a substitute for those operational gates.
