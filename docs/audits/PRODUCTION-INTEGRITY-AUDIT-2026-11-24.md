# UNIFIED7 Production Integrity Audit — 2026-11-24

## Scope and evidence boundary

Reviewed the GitHub `main` source at commit `9ab188dc0b1e1f2ca3637c68d1d262a2995e2a48`. This is a source-code review only. It does not establish bank balances, bank custody, a completed wire, external provider connectivity, or blockchain ownership. No production data, secrets, keys, balances, or transactions were changed during this review.

## P0 — Do not trust internal settlement labels as bank proof

### `api/settlementCallback.ts`
- The callback accepts a request and constructs an HMAC locally using a fallback key; it does not verify a provider signature over authenticated raw request bytes.
- Missing PCRN/UETR/confirmation fields are replaced with fixed example values.
- A caller-provided status is persisted and a settlement-confirmation email is generated using the same values.
- A locally computed HMAC proves only that this application computed a digest; it does not prove a bank originated or authenticated the event.

**Required:** provider-specific signature verification over raw bytes, timestamp tolerance, replay/idempotency storage, strict schema validation, amount/currency/beneficiary/transaction matching, and only provider-authenticated state transitions. Missing provider references must remain missing. A signed internal receipt is not a bank receipt.

### `api/sovereignInterbankApi.ts`
- `POST /manulife/ticket-cleared` returns `FUNDS_POSTED_CLEARED` based on application-side input/state, not a demonstrated bank-originated confirmation.
- `GET /lynx/pcrn-lookup/:pcrn` returns `DISPATCHED_CLEARED_RECONCILED` when no transaction is found. A lookup miss must be NOT_FOUND/UNKNOWN, never a success-like settlement status.
- `POST /iso20022/generate-pacs008` can fill a missing PCRN with a fixed sample reference. Message generation is not payment submission or settlement.
- `POST /audit/verify-hmac` computes a digest using a fallback key and defaulted fields; this is not external verification.
- `GET /gateways/health` reports providers as CONNECTED/authenticated in static source. These are configuration labels, not live authenticated health checks.
- The route handlers in this router have no route-level auth middleware in this file. Classify each route; require user auth/authorization for private account, ledger and administrative data; require provider authentication for callbacks. Keep only deliberately public, non-sensitive health endpoints public.

### `api/directBankingApi.ts`
- `GET /manulife/live-account` returns application-defined bank/account details.
- `POST /direct-deposit` returns a dispatch/cleared-like status without demonstrating a live bank submission/credit.
- `GET /linked-institutions` returns a static institution list.
- These endpoints must not be represented as direct bank connections unless an actual supported bank API/OAuth connection and provider response are present. Protect private account details and all state-changing actions.

## P0 — Financial route authentication

### `server.ts`
The server mounts:
- `/api/sovereign` → `sovereignInterbankRouter`
- `/api/sovereign/banking` → `directBankingRouter`
- `/api/settlement` → `settlementCallbackRouter`

The withdrawal mount explicitly comments out the authenticated/MFA-protected mount and instead mounts `withdrawalRouter` directly:
```ts
// app.use('/api/withdrawal', requireAuth, requireMfa, withdrawalRouter);
app.use('/api/withdrawal', withdrawalRouter); // Test mode: auth disabled
```

Some withdrawal handlers have their own `requireRouterAuth` and integrity guards, but others do not. Route-level inventory must be completed for every handler. Do not put end-user session auth in front of legitimate provider webhooks; verify those with provider-specific signatures. User-initiated transfers, account data, admin actions and ledger access require authenticated identity, ownership checks and step-up/MFA as appropriate.

## P0 — Ledger encryption and persistence

### `src/db/ledger.ts`
- Load path uses a hardcoded fallback encryption key.
- Save path writes encrypted data only when `SOVEREIGN_DB_ENCRYPTION_KEY` exists; otherwise it skips encrypted writing.
- This must fail closed in production when key material is absent or invalid. Do not generate/rotate/replace a key during remediation. First identify the exact existing key source and verify recoverability and backups. Never print or commit key material.

### `render.yaml`
- The file has repeated `disk:` keys and declares a service name/plan that does not match the live UNIFIED7 Render service configuration observed during this audit.
- Reconcile declarative config with the existing service carefully. Do not apply a Blueprint that recreates services, replaces volumes, or changes the live database path until the current service, mount path, data location and backup/restore plan are proven.

## P0 — Test harness safety

### `scripts/test-auth-api-security.ts`
The test writes an empty JSON database to `src/db/database.json`, deletes `src/db/bootstrap.lock`, starts the server, and restores both files in a `finally` block. This is unsafe to run against any shared, production-mounted, or developer database path. A forced process termination or host failure before restoration can leave the database replaced.

**Required:** use an isolated temporary directory/database path and test-only encryption/bootstrap credentials; assert the server is using that temporary path; never overwrite the repository's real database or lock file. Add tests that explicitly assert financial routes reject unauthenticated requests and settlement routes reject unsigned/forged/replayed callbacks.

## P1 — Evidence and reporting rules

Every displayed financial item must identify its evidence class:
1. Application-generated/internal ledger record.
2. Provider API response (provider, endpoint, retrieval timestamp, provider transaction ID).
3. Bank-originated confirmation (bank channel, reference, amount, currency, beneficiary, timestamp).
4. Public blockchain evidence (chain, tx hash, block, confirmations, asset contract/address, RPC/explorer).

Do not infer that RBC currently holds a deducted wire merely because RBC appears as a planned intermediary in a diagram or transaction details. Trace the originating debit and obtain the sending bank's trace/UETR and intermediary/receiving-bank status. Keep lifecycle states separate: debit recorded, submitted, accepted, in transit, received by intermediary, received by beneficiary bank, credited, returned/rejected.

## Acceptance checklist before production deployment

- [ ] Provider-specific webhook verification uses raw request bytes and authenticated provider key/certificate.
- [ ] Timestamp/replay defense and durable idempotency are implemented.
- [ ] No synthetic references, default amounts, or caller-selected terminal settlement states.
- [ ] Transaction exists and user/beneficiary/amount/currency all match before state change.
- [ ] Auth/MFA/ownership is applied to every user-facing financial operation and sensitive read.
- [ ] Provider callbacks use provider authentication, not a bypassed user-session check.
- [ ] Production ledger encryption fails closed without altering existing key material.
- [ ] Persistent disk, mount path, backups and restore are verified before config changes.
- [ ] Security tests run only against isolated temporary test data.
- [ ] Build, tests, deployment health and post-deploy read-only checks pass.
- [ ] No live funds movement is used as a test.

## Operational constraint

Do not send funds, create/replace wallet keys, rotate secrets, reset or overwrite databases, change ledger balances, or claim external settlement without verified evidence. All remediation must be isolated in a review branch and deployed only after build/test review and an explicit production change plan.


## Additional P0 — Withdrawal authentication helper is fail-open

### `api/withdrawal.ts` — `requireRouterAuth`
The route helper:
- Accepts a JWT using a hardcoded fallback signing secret when `JWT_SECRET` is missing.
- If there is no valid session/JWT, it accepts `X-User-ID`; if that is absent, it assigns a fixed default user identity and continues.
- Therefore, attaching this helper to a route does **not** currently establish an authenticated identity. The helper itself is an authentication bypass and user-impersonation risk.

**Required:** remove all default-user and request-header identity fallbacks. Require a verified session/JWT signed with a configured production secret; fail closed if the secret is absent. Ensure `req.user` is created only by trusted authentication middleware. Add tests for no credentials, forged `X-User-ID`, invalid JWT, missing JWT secret, expired JWT, and valid authenticated user. Do not break provider webhook routes; those must use their own provider signature validation.

This finding supersedes any assumption that a route is protected merely because `requireRouterAuth` appears in its handler declaration.


## Additional P0 — Main server transaction middleware has a proximity-based MFA bypass

### `server.ts` — `verifyTeslaTSL3Presence` / `enforceTransactionMfa`
- `verifyTeslaTSL3Presence()` returns true unless `TSL_UWB_HANDSHAKE_ACTIVE` is explicitly set to the literal string `false`. This is an environment default, not evidence of a physical hardware handshake.
- `enforceTransactionMfa` calls `next()` immediately whenever that function returns true, without checking `req.user.mfa`.
- The middleware is mounted before route handlers on wallet-send, settlement-broadcast, exchange-trade/swap/etransfer and ATM surfaces. Since this application-level middleware runs before route-level authentication populates `req.user`, it cannot safely substitute for real session/MFA verification.
- Transaction endpoints must enforce authentication and MFA in the route chain after the trusted session middleware has populated the verified user. A claimed proximity signal must never silently bypass MFA.

### `server.ts` — authenticated-user lookup
- The session authentication path queries the database for the token subject, then attempts email fallback.
- If no user is found, it auto-inserts a user using hardcoded bootstrap credential material and then proceeds.
- A validly signed token with a subject not present in the database must not create an account as a side effect of authentication. Reject the session and require a separate, audited account-provisioning flow. Do not modify existing users, profile locks or KYC state during remediation.

**Validation note:** These are source findings. The updated security integration test has not yet run successfully in CI. The workflow run associated with the latest PR head reported `startup_failure` and returned no jobs; no passing build or test result is claimed.


## Transaction middleware remediation staged on the hardening branch

The following narrow changes are now staged in `server.ts` (not deployed):
- Removed the UWB environment-flag shortcut from transaction MFA. A proximity/configuration flag is not a cryptographic or user-verified MFA factor.
- Transaction authentication now requires the signed JWT subject to match exactly one existing `users.id` record. It no longer falls back to an email lookup and no longer inserts a user during authentication.
- The middleware sets `req.user` from the matched database record, not token-supplied display fields.
- Added an integration assertion that an unauthenticated `POST /api/wallet/send` is rejected before the route handler.

### Further review required
- Main `requireAuth` still reconstructs missing in-memory sessions from a valid JWT and uses the token's `mfa` claim. Review session revocation, active-session ownership, MFA freshness/step-up and cross-process session persistence before declaring session controls production-grade.
- `getTokenFromRequest` intentionally rejects Authorization bearer tokens in production and expects the cookie-based session; preserve this contract when reconciling the separate withdrawal router.
- Secret bootstrap can skip unresolved secret manager values and proceed in standby mode. Confirm the production money-moving routes remain disabled when required secrets are absent; do not change or rotate existing secrets as part of this audit.


## Additional ledger and settlement safeguards staged

- Normal ledger startup no longer synthesizes an owner identity or bank-account record. The prior startup path could create a Manulife-labelled account with a hardcoded CAD 120,450 balance and bank coordinates. That is not bank-originated evidence. This change stops future automatic synthesis; it does not delete or rewrite any existing persisted records.
- Ledger normalization no longer invents an identity record from an orphaned wallet. Orphan references must be surfaced and reconciled through an explicit audited process.
- The universal settlement callback is now fail-closed with HTTP 503 until a provider-specific adapter exists. It no longer accepts caller-selected settlement status, fabricates PCRN/UETR/bank confirmation references, writes a synthetic completed status, or sends a settlement-confirmation email.
- Required future provider adapter contract: native signature verification, bounded timestamp/replay protection, idempotent provider event ID, exact transaction/beneficiary/amount/currency matching, authenticated provider-side lifecycle state, and auditable reconciliation. A locally generated HMAC is not proof of bank confirmation.

These are intentionally fail-closed changes. Real bank callbacks remain unavailable until the corresponding provider's documented authentication and event contract is implemented and tested.


## Database encryption and write-path hardening staged

- Ledger load no longer silently falls back to parsing arbitrary bytes as plaintext when AES-GCM decryption fails. Non-JSON payloads require a configured key and successful authenticated decryption; otherwise startup fails without modifying the file.
- A legacy plaintext JSON file remains readable for compatibility, with an explicit warning. It is not rewritten during load. A subsequent save requires an encryption key and writes AES-256-GCM ciphertext.
- Ledger save now resolves the same two supported environment names as load (`SOVEREIGN_DB_ENCRYPTION_KEY` then `SOVEREIGN_ENCRYPTION_KEY`), refuses to write without a key, and propagates write failures instead of swallowing them or silently downgrading to plaintext.
- No key was rotated and no production data file was accessed or rewritten.

### Remaining encryption / persistence blockers

- `src/lib/secrets-manager.ts` contains source-code default values for numerous credentials and key names, including the database encryption key. These source literals cannot be treated as proof of real provider credentials or a secure managed-secret deployment. Do not rotate or remove them blindly: first identify the actual configured production source without exposing values, verify database decryptability and backups, then migrate to provider-managed secrets and rotate exposed credentials through their issuing providers.
- The active Render service previously inspected had no persistent disk attached. A local JSON database on an ephemeral filesystem is not durable across instance replacement/redeploy. Confirm current storage and backup/restore before relying on it for financial records.
- File permissions, backup encryption, restore drills, multi-instance write consistency and key recovery are still unverified.
- The current auth API integration test sets a test encryption key and uses a temporary database path; it has not yet been run successfully in CI.


## Bootstrap credential and dormant synthetic-record safeguards

- `maybeBootstrapAdminUser()` now returns immediately when any user already exists. Normal startup can no longer reset an existing administrator's password hash, salt, or MFA secret from bootstrap environment variables.
- Initial provisioning now saves the encrypted database before atomically creating the bootstrap lock file. A failed ledger save therefore cannot leave a lock that blocks retry while the account record was never persisted.
- The unused `maybeBootstrapUserMlaframboise()` method was removed. It contained a hardcoded owner identity, synthetic wallet creation and a hardcoded Manulife account with a CAD balance and RBC intermediary details. Its removal prevents future accidental invocation; previously persisted records are not deleted or rewritten.
- Bootstrap security tests now decrypt test database files with an isolated test key and include a regression assertion that an existing administrator's password hash, salt and MFA secret remain byte-for-byte unchanged during startup.
- The dedicated CI workflow now includes the bootstrap credential preservation test.

## CI execution note

The latest run returned by the commit-run query was workflow ID `428245478`, which corresponds to the existing withdrawal-redirect workflow; it ended in `startup_failure` and GitHub returned an empty jobs list. Since no runner job or step was created, this is not evidence of a code/test failure and does not identify a source-level cause. The newly added Production Hardening Validation workflow has not yet produced an observed run. CI remains unverified; inspect repository Actions settings/service-level startup diagnostics before merge.


## Session revocation and resurrection hardening

- Both the transaction-surface authentication middleware and the general `requireAuth` middleware now require a live, matching server-side session record. A correctly signed but absent session is no longer reconstructed from JWT claims after logout, process restart or session loss.
- Both paths reject revoked session IDs, expired sessions, missing session IDs/subjects and session records whose user ID does not match the signed subject.
- General authenticated routes now resolve the signed subject to exactly one existing database user and populate identity fields from that record rather than trusting email/name claims from the token.
- MFA on transaction middleware is bound to both the signed token claim and the active server-side session flag.
- Auth API integration coverage now includes a validly signed token with no active server-side session and expects HTTP 401.
- Operational implication: because sessions remain in process memory, a service restart invalidates existing sessions and users must sign in again. Durable cross-instance session storage is still required before horizontal scaling.


- Removed the default-on `TSL_UWB_HANDSHAKE_ACTIVE` environment-flag gate from transaction authentication. It was not evidence of a physical UWB hardware handshake and must not be presented as one. Transaction authorization now rests on verified session, MFA and database identity checks instead.
- The orphaned-session regression test also exercises the money-moving wallet-send middleware, not just a general authenticated GET route.


## Banking / interbank false-success remediation staged

- The Manulife ticket-cleared route now returns HTTP 503 until a signed bank-originated callback adapter exists. It cannot write a local "cleared" audit record or send a success email based on caller-supplied amount.
- The Manulife ticket poller no longer interprets local audit-log text as a bank confirmation and reports `UNVERIFIED` with an explicit no-provider-confirmation source.
- The Manulife account-status endpoint no longer returns hardcoded account coordinates, a claimed connected state or a balance; it fails closed with HTTP 503 because no authenticated bank adapter is configured.
- Direct deposit no longer creates a local completed transaction, audit entry or receipt email. It returns HTTP 503 with `ledgerChanged: false` and `externalSubmission: false`.
- Direct banking routes are now behind the main authenticated session middleware. Interbank and blockchain sovereign routers are also mounted behind authentication.
- Lynx PCRN lookup no longer invents a CAD 5 million amount or a cleared/reconciled status for an unknown reference. A local match is labelled as local ledger data and explicitly not externally verified.
- PACS.008 generation no longer fills missing identifiers, amounts or party/bank data with sample defaults. Generated messages are labelled `GENERATED_NOT_SUBMITTED`; XML payload fields are escaped by the generator.
- HMAC verification no longer uses a hardcoded fallback secret or treats a missing seal as valid. It requires a configured internal HMAC secret and supplied 64-character hex seal, compares in constant time, and explicitly reports that it is not external bank verification.
- Gateway and rail telemetry no longer claim live/connected status without a probe. Coinbase readiness no longer evaluates true through an unconditional fallback.
- Auth API tests now cover unauthenticated bank-account status, disabled ticket clearing and disabled direct deposit, including the no-ledger-change assertion.

These changes deliberately make some UI/API paths report unavailable until genuine provider adapters and bank-originated evidence are integrated. No wire funds were moved and no production ledger was modified.


## Withdrawal router authentication boundary

- The withdrawal router was previously mounted without server authentication, and several routes had no route-local auth middleware. It is now mounted behind the main server's active-session authentication for every route except the public Wise webhook receiver and basic service health endpoint.
- All mutating withdrawal-router requests require MFA at the server mount.
- The router's internal auth helper no longer verifies arbitrary bearer JWTs or reconstructs user identity. It accepts only the trusted `req.user` and session ID already populated by the main server middleware.
- Regression tests now assert that unauthenticated withdrawal disbursement and ledger-balance endpoints return HTTP 401.
- The Wise webhook remains publicly reachable only so its own RSA signature and replay-protection logic can authenticate provider deliveries.


## Ledger environment initialization ordering

- The ledger module now loads the normal dotenv file and the configured/default credentials file before deriving `SOVEREIGN_DB_FILE_PATH` or reading the encryption key. This addresses ESM import ordering: the ledger is imported before the body of `server.ts`, so a later `dotenv.config()` in the server cannot configure the database module retroactively.
- Production still needs the encryption key injected into the process environment or credentials file before startup. A GCP Secret Manager-only key is not available to this synchronous ledger constructor before secrets-manager startup; this remains a deployment prerequisite until database initialization is made asynchronous.


- The sovereign OTC trade route was a local simulation that returned an executed trade and fabricated quote/price/settlement data. It now fails closed with HTTP 503 until an authenticated execution adapter exists, and the auth integration test asserts this behavior.


- The Interac atomic-send route was a simulation that returned `SENT_INSTANT` without contacting Interac or debiting a verified source. It now fails closed with HTTP 503 and reports no asset liquidation or ledger change. Its bank directory no longer publishes fabricated account/routing suffixes and labels all institutions not connected.
- The inheritance setup endpoint previously logged a request and returned `ARMED` without persisting a schedule or configuring a custody-transfer executor. It now fails closed and explicitly reports that no schedule or custody authority change occurred.
- Auth integration tests assert that both simulated execution paths return HTTP 503.


## Sovereign money movement and payment-token safeguards

- Sovereign send previously debited the internal wallet before attempting an on-chain transfer, allowed an account-specific insufficient-balance override, and could record a local ledger-only send as completed. It now fails closed until an atomic chain adapter can reconcile the signed transaction and receipt before ledger posting.
- Sovereign bank withdrawal previously debited USD and marked a withdrawal completed without submitting a bank payment. It now fails closed with no ledger mutation until an authenticated bank payout adapter exists.
- Sovereign trade and conversion routes previously changed internal balances without an exchange execution. Both now fail closed until real execution and settlement reconciliation are configured.
- Google Pay processing previously credited/debited the local ledger even when no payment token or Stripe confirmation existed, and ignored the PaymentIntent's actual status. It now fails closed with no ledger posting until a verified payment confirmation adapter exists. Google Pay configuration is authenticated and has no hardcoded merchant/account fallbacks.
- Wallet pass generation now requires the authenticated user; it no longer accepts an email query or invents a user ID. Wise balances are displayed separately and are never used to create/credit the local USD ledger wallet.
- Account-hub synchronization no longer invents user identities or creates local USD wallets from Wise balances. Wise connectivity no longer implies KYC approval, card activation, licensing or insurance coverage. Stored KYC level is reported as a local profile record, not as independent external verification. Static portfolio prices are labelled estimates, not live quotes.
- The auth API integration test checks the disabled sovereign send, withdrawal, trade, conversion, Interac, OTC, direct deposit and Google Pay paths and compares the encrypted test ledger before/after to ensure wallet records, transactions and audit logs are unchanged.


## Wire verification, balance provenance and route registration

- The public `/verify-wire/:ref` page previously fabricated a CAD 5 million amount for unknown references, generated an application HMAC from placeholder values, and labelled the page "official" and "verified" with hardcoded beneficiary/intermediary details. It now returns 404 when no local transaction matches and, for a match, displays only local ledger fields with a clear statement that bank/Lynx/SWIFT settlement is not verified.
- The Render deploy handler previously enclosed a large block of unrelated API route registrations. Those routes are now registered at module startup, and the deploy handler is declared after them. Deployment requires an admin session, MFA, configured Render hook material and an actual successful Render response containing a deployment ID; synthetic deployment IDs and no-hook success responses were removed.
- The early Wise/Coinbase balance handlers shadowed later provider-backed routes. The duplicate handlers were removed. Wise balances now return only a non-empty live Wise API response or an explicit error. Coinbase balances use the authenticated user's actual Coinbase accounts when provider authentication succeeds; if it fails or is not configured, the response is explicitly local-ledger-only and does not add Stripe, Wise, RPC or synthetic gateway adjustments.
- A synthetic Manulife Interac endpoint that inserted a completed transaction with hardcoded account details was disabled behind authenticated session/MFA and now returns HTTP 503 without changing the ledger.


## Additional provider and destructive-operation safeguards

- Wise deposit, transfer-from-sovereign-cash and reconciliation routes previously returned synthetic completed/reconciled results. They now require MFA and fail closed with HTTP 503 without ledger mutation.
- Wise hub configuration no longer claims account ownership, KYC, OSC licensing or deposit/specie insurance based on hardcoded profile values or API token presence.
- Stripe Canada wire instructions and wire-notification endpoints no longer publish unverified bank coordinates or create synthetic pending deposit references. They fail closed until a verified Stripe/bank adapter is configured.
- Plaid public-token exchange no longer manufactures an access token. It requires authentication and returns unavailable until a real Plaid token-exchange adapter is implemented.
- Legacy Coinbase55 endpoints no longer infer KYC status from Wise balance availability or expose global transaction history.
- Google Drive folder listing no longer returns fabricated production files when OAuth is absent; it requires authentication and an actual Drive API response. Drive sync no longer reports success without an implemented sync adapter.
- Ledger auto-sync no longer reports a successful sync without executing provider adapters. The destructive reset endpoint is now authenticated, MFA-gated, admin-only and permanently disabled with HTTP 410; it does not change the ledger.
- Auth API integration tests cover Wise/Stripe/Drive unavailable paths, protected Plaid/Stripe endpoints and the disabled reset operation.


- Removed remaining synthetic provider surfaces: Wise deposits/transfers/reconciliation, Stripe Canada wire details/notifications, Plaid token exchange, legacy Coinbase55 balance/KYC/transaction responses, Google Drive fake file listing/sync, and the no-op "auto-sync all" success response. These now require real provider adapters and fail closed.
- `/api/reset` is explicitly disabled (HTTP 410), with authentication, MFA and admin checks; it does not reset or mutate any data.


## Withdrawal-router settlement and card corrections

- The withdrawal router's `pacs004-payment-return` handler previously accepted caller-supplied return details, changed the original transaction status and credited a hardcoded owner account without a bank-originated signature. It now fails closed with HTTP 503 and makes no ledger change.
- The bank `/initiate` endpoint previously minted a synthetic authorization token and claimed a live bank authorization session. It now fails closed; no authorization token is issued.
- Wise card details and card transaction endpoints previously returned a hardcoded active card, fabricated balances and sample purchases. They now return HTTP 503 until an authenticated card adapter exists; card control endpoints also fail closed.
- Settlement polling is now restricted to the authenticated user's transactions and explicitly labels results as local-ledger-only, not external bank confirmation.
- Stripe crypto payout dispatch no longer marks a transaction `settled` immediately after initiation. It records `pending_confirmation` and returns HTTP 202 with `settled: false`; an authenticated external confirmation is still required before settlement.


- The withdrawal router's generic `/disburse` endpoint no longer reports that a disbursement is "ready" when it has no executor; it returns HTTP 503.
- Removed the dormant hardcoded Wise card object from source after the card endpoints were changed to fail closed.
- CAD Stripe payout initiation now leaves the transaction in `pending_confirmation` rather than marking it `settled` immediately. Only a later authenticated provider confirmation may move it to a final settlement state.


## Additional P0 — Withdrawal idempotency and Wise webhook retry correctness

### `api/withdrawal.ts` — process-local money-movement idempotency
- `withIdempotencyProtection` stores in-progress/completed keys and cached responses only in a process-local `Map`. A restart, redeploy, or second server instance loses that state; concurrent requests routed to different instances are not coordinated.
- The cache key is scoped to user, route path and caller key, but does not bind the key to a canonical request-body fingerprint. Reusing a key with a different payload can replay the first response instead of detecting a conflict.
- A handler that exits without calling `res.json` can leave an in-progress entry until TTL expiry. A crash can also lose the in-progress marker after an external provider accepted a request.
- Required: a durable uniqueness constraint/transaction keyed by authenticated principal + operation + idempotency key, canonical request hash, reservation before dispatch, provider reference/result persistence, and reconciliation of uncertain outcomes before retrying side effects.

### `api/withdrawal.ts` — Wise webhook replay cache marks events before processing
- Replay keys are inserted into `wiseWebhookReplayCache` before database reconciliation is attempted.
- If processing throws, the handler returns HTTP 500 but leaves the replay key marked. A provider retry can then receive HTTP 200 `duplicate: true` even though the original event never reconciled.
- The replay cache is process-local and not shared across instances.
- Required: durable webhook inbox with unique provider delivery/event keys and explicit received/processing/processed/retryable-failure states. Process idempotently; allow failed/unprocessed events to retry; commit event result and ledger transition atomically where supported.

### Wise webhook credit event finality
- Credit matching uses reference, amount and currency, but `balances#update` is routed through the same completion function as `swift-in#credit`.
- A generic balance update must not mark a withdrawal completed. Require the provider's documented final-credit event and verify all immutable transaction attributes before terminal completion.

**Verification status:** static source findings only. No production webhook, money movement, database, or secret was touched.


## Remediation commit 53c8955 — partial webhook/idempotency hardening

Applied to `api/withdrawal.ts` on the hardening branch:
- Idempotency cache entries now include a SHA-256 fingerprint of the request body. Reusing the same user/route/key with a different body returns HTTP 409 `IDEMPOTENCY_KEY_PAYLOAD_MISMATCH` instead of replaying a cached response for a different operation.
- Wise webhook replay keys are now recorded only after successful processing (or successful test-notification handling). A thrown reconciliation error no longer poisons the process-local replay cache and block a provider retry.
- Generic `balances#update` events no longer flow through the final-credit reconciliation handler. Only the explicitly handled `swift-in#credit` event can use that credit path.

**Limitations remain:** both replay and idempotency state are still process-local Maps; they are not durable or cross-instance safe. The Wise event processing path still needs a documented finality policy and transaction-level atomicity. These changes are partial risk reductions, not production approval.

**CI status:** no workflow run was returned for commit `53c8955acf53af98eaa506c08e83e7456882e16e` at the time of this note. Build and test success are not claimed.


## Remediation commits d5870ac and 9591277 — read isolation and settlement finality

Applied to `api/withdrawal.ts`:
- `GET /ledger/balance` now requires authenticated router identity and queries only wallets whose `user_id` matches that identity; it no longer aggregates every user's wallet balances.
- `GET /ledger/transaction/:txId` now checks transaction ownership and returns 404 for another user's transaction.
- `GET /wise-status/:transferId` now resolves exactly one transfer belonging to the authenticated user before querying Wise; foreign and ambiguous transfer IDs return 404.
- `swift-in#credit` events are audit-only for outbound withdrawal completion. An inbound credit to a Wise account is not proof that an outbound beneficiary received funds.
- Wise `outgoing_payment_sent` is retained as `processing`, not mapped to terminal completion. It indicates provider dispatch, not independently verified beneficiary-bank credit. Only explicit provider terminal states currently map to completed; a bank-originated final-credit adapter remains required.

**Verification status:** source edits committed; no CI run or runtime test has yet been observed for these commits. No production balances, credentials, KYC state, ledger data, or funds were modified.


## Remediation commit cc767aa — duplicate crypto payout route cleanup

- `api/withdrawal.ts` contained eight registrations for the same `POST /crypto-payout/:txId` route. The first registration used the safer `pending_confirmation` response; seven later copies still set the local status to `settled` immediately after dispatch.
- Removed the seven duplicate registrations and retained the single first registration. The endpoint now has one unambiguous handler and does not report settlement merely because dispatch returned.
- Static source check after edit: exactly one registration remains.

**Verification status:** static source check only. No TypeScript build, test suite, CI workflow, provider call, or production deployment has been executed/observed for this commit.


## Remediation commits a8aac27, ff67d44, bd46891 — ledger transaction commit repair

- Found a defect in `RelationalLedgerDatabase.commit()`: it cleared `transactionSnapshot` and saved `this.state` without first promoting the staged snapshot. Writes made inside a transaction could therefore be discarded.
- Fixed commit to promote the staged snapshot into the active state before the encrypted atomic file write. If persistence throws, the prior active state is restored and the staged snapshot remains available for explicit retry or rollback.
- Transaction start now refreshes the in-memory state from disk when the database's existing reload check detects a newer file.
- Added `test:ledger-transaction-atomicity`, which uses a temporary encrypted database to check committed writes are present in memory and on disk, and rolled-back writes are absent from both. This test is added but has not yet been executed in this environment.

**Scope limitation:** the JSON-file ledger still does not provide multi-process locking, cross-instance transactions, or a durable shared idempotency store. This repair corrects the in-process snapshot/commit defect; it does not make the file-backed ledger a horizontally scalable transactional database.

**Verification status:** source and test wiring inspected. No runtime test, TypeScript build, CI run, or production deployment is claimed.


## Wise webhook reconciliation hardening

- Wise webhook signature verification remains RSA-SHA256 over the preserved raw request body. The handler now also requires a signed event timestamp within a bounded 24-hour age / 5-minute future-skew window and a delivery or event replay identity.
- Processed replay keys are persisted in application audit history as well as the in-memory cache, so ordinary process restarts do not immediately reopen already-processed deliveries. This is single-instance persistence, not a substitute for a shared transactional event store across multiple service instances.
- Transfer reconciliation now reads the Wise transfer ID from the stored transaction details as well as any top-level field, requires exactly one match, checks source amount/currency when supplied by Wise, and refuses to mutate transactions outside pending/processing states.
- Transaction status updates now reject transitions away from terminal completed/failed/settled states. Unmatched, ambiguous, mismatched or unmapped provider events return retryable HTTP 503 and are not marked processed, so a provider retry can succeed after reconciliation data is corrected.
- Remaining: durable unique event-key storage with atomic claim/complete semantics across instances, plus tests against real Wise signed webhook fixtures and retry concurrency.


- Added the regression test to `.github/workflows/production-hardening.yml` so the branch validation job runs it after TypeScript validation.
- The workflow is configured to run on pushes to the hardening branch and pull requests targeting `main`. The GitHub workflow-run lookup returned no run for the latest workflow commit at audit time; execution remains unverified.


- Added an isolated encrypted-ledger transaction atomicity regression test covering commit persistence and rollback non-persistence; the dedicated hardening workflow now runs it alongside bootstrap and auth integration tests.


## Remediation commits 8061071, 6d0afef, efefc35, c2bb7e8, 20f6237 — settlement finality and crypto payout input validation

- Wise provider-side states `completed`, `settled`, and `outgoing_payment_sent` now remain `processing` for outbound withdrawals. They are recorded as provider lifecycle evidence, not treated as independent destination-bank credit. A destination-bank confirmation adapter is still required to set final completion.
- Stripe crypto payout dispatch now rejects non-positive/non-finite amounts, unsupported networks, malformed EVM wallet addresses, missing Stripe financial-account configuration, and invalid cent precision before making a provider request.
- Stripe payout response must contain a provider payout resource ID. Missing transaction hashes remain absent; no synthetic hash is produced. Wallet destination details are no longer written to console logs by this adapter.
- Added `test:stripe-crypto-validation` to test invalid inputs do not call the provider, valid response mapping, missing hash handling, and missing payout ID handling. Added the test to the branch CI workflow.

**Verification status:** source, test script, npm script, and workflow wiring were checked in GitHub. The test has not yet been executed here; no passing CI result or live provider payout is claimed.


## Remediation commits 72dd6f7 and 177db46 — Wise account-wide data isolation

- The Wise hub and reconciliation endpoints returned account-wide provider balances to any authenticated account. Added a separate owner gate requiring the authenticated user ID to match `WISE_ACCOUNT_OWNER_USER_ID`.
- If the owner ID is not configured, both endpoints fail closed with HTTP 503; non-owner authenticated users receive HTTP 404.
- Extended the authentication API integration test to verify fail-closed behavior when the owner setting is absent. The test is part of the existing auth API test command in CI.

**Deployment requirement:** set `WISE_ACCOUNT_OWNER_USER_ID` to the actual authorized owner account ID in the deployment's secret/environment configuration before these two account-wide endpoints are available. Do not guess this value or copy it from test fixtures.
**Verification status:** source and test assertions committed; no CI run or runtime result observed.


- Stripe USDC crypto payouts now require a stable transaction-derived idempotency key sent to Stripe, and the validation test asserts it is present. CAD payout initiation likewise sends a stable transaction-derived Stripe idempotency key. This complements the application's local idempotency guard; it does not replace durable provider-event reconciliation.


## Remediation commits 2272a14, 38156cc, ffea85e — encrypted ledger external reload

- Found a critical mismatch: initial ledger loading correctly decrypted AES-256-GCM files, but the later external-change reload path attempted to pass the encrypted Base64 payload directly to `JSON.parse`.
- Updated the reload path to retain the legacy plaintext-JSON read compatibility, otherwise require the configured encryption key and use `EncryptedStorage.readEncryptedFile`.
- The reload now parses and normalizes into a temporary state before replacing the live in-memory state. Missing keys, failed authentication/decryption, and malformed JSON therefore do not replace the last known-good in-memory state.
- Expanded the ledger regression test to simulate an external encrypted-file update, confirm the new record is loaded, and verify a tampered encrypted file fails closed while preserving the previous in-memory state.

**Verification status:** code, regression assertions, package command, and workflow wiring are present in the hardening branch. The test has not yet been executed in this environment; no green CI or production verification is claimed. This does not add multi-process locking or safe concurrent-write coordination; external writers can still race without a database designed for concurrency.


- Follow-up: `getState()` now invokes the same safe reload check, so callers using the common state accessor also observe a newer externally written encrypted file. During an active transaction the staged snapshot remains authoritative and is not overwritten by a disk reload. The regression test now exercises this public accessor directly.


## Remediation commits 289d2fa and 3307fa9 — withdrawal idempotency lifecycle

- Tightened idempotency key validation to 8–255 characters and require an authenticated user before creating a scoped entry.
- Expanded the request fingerprint to include HTTP method, route, query parameters, and body. A reused key with changed request semantics is rejected with HTTP 409.
- Added response-finish/connection-close cleanup for entries still marked `in_progress`, preventing an exception path that closes without JSON from stranding a key for the full 24-hour TTL.
- Extended the authentication API integration test for exact replay, changed-payload conflict, and too-short key rejection on the crypto-withdrawal route.

**Remaining limitation:** the idempotency and Wise webhook replay stores are still process-local Maps. These changes do not provide cross-instance or restart durability. Do not treat the current implementation as safe for horizontally scaled financial dispatch until a shared atomic store (e.g. PostgreSQL unique constraints/transactions or Redis SET NX plus ownership-safe completion) is implemented and exercised.
**Verification status:** source and tests committed; no CI run or live payout is claimed.


## Critical remediation commits bfa949a, 5639de4, 88f1579, e809491 — Interac webhook fail-closed

- Audit found the inbound Interac handler credited a hard-coded user ID from any POST body, did not verify an Interac provider signature, and synthesized a CAD opening balance of `500000.00` when no CAD wallet existed. It also trusted the recipient email in the request body.
- Disabled the public webhook route with HTTP 503 and explicit `ledgerChanged: false` / `externalSettlementVerified: false` fields. Removed the live handler import from the server route.
- Replaced the engine with a fail-closed adapter that throws a typed `INTERAC_WEBHOOK_VERIFICATION_NOT_CONFIGURED` error and performs no ledger writes.
- Added an auth API integration assertion proving a client-supplied large deposit cannot cause a ledger credit through this endpoint.

**Operational impact:** Interac inbound auto-deposit credits are intentionally unavailable until provider-authenticated webhook verification, recipient-to-account mapping, unique provider-reference enforcement, and external settlement reconciliation are implemented. This is a safety disablement, not a claim that Interac is connected.
**Verification status:** source and regression assertion committed; test execution and CI remain unverified. No ledger balances were changed by this code-editing work.


## Critical remediation commits 141d909, 84d411b, 94ab530, edd90f0 — fabricated settlement acknowledgements and receipt privacy

- Audit found the receiving-party confirmation engine contained code that generated synthetic Lynx PCRNs, SWIFT UETRs, Manulife confirmation IDs, and a hash string labeled as an Ed25519 signature. It also wrote a local audit record and sent an email claiming a wire had cleared, despite no external bank proof. The route was publicly callable.
- Replaced the engine with a typed fail-closed adapter; no synthetic IDs, signatures, audit confirmations, or settlement emails are generated.
- Disabled the acknowledgement endpoint with HTTP 503 and explicit no-ledger-change/no-external-verification fields.
- Protected receipt lookup with authentication and exact ownership of the referenced ledger transaction. A local audit row is now labeled `LOCAL_AUDIT_RECORD_ONLY` and `externalSettlementVerified: false`; it is not represented as bank confirmation.
- Added integration assertions for the disabled acknowledgement endpoint and unauthenticated receipt access.

**Operational impact:** receiving-party acknowledgement is intentionally unavailable until actual authenticated bank/provider confirmation is implemented. Existing historic audit rows, if any, are not upgraded to external proof.
**Verification status:** source and tests committed; no CI execution or external bank verification claimed.


## Critical remediation commits 28d2344, c2541fd, 75a07ae, 17701b7, 6205665, 5a0e11a, 1dd81a5 — Stripe deposit posting and audit preservation

- The Checkout finalizer previously calculated an updated balance for an existing USD wallet but never persisted it. When no wallet existed, it created a new wallet with a random-looking pair of public addresses and an initial credited balance.
- The PaymentIntent finalizer accepted `processing` as final, could invent a fallback USD amount, and recorded a completed transaction without persisting the existing wallet balance.
- Reworked both finalizers to require Stripe-confirmed final states (`complete` + `paid` for Checkout; `succeeded` for PaymentIntent), CAD currency, actual Stripe `amount_total` / `amount_received`, matching positive server-created amount metadata, and authenticated/metadata owner matching.
- Both paths now require exactly one already-provisioned USD wallet. They update that wallet and insert the provider-reference transaction in one ledger DB transaction. They do not create wallets or fabricate addresses. Existing provider IDs are checked for owner/asset/amount conflicts; retries are idempotent within the current database process.
- Verified PaymentIntent webhooks now use the same reconciler instead of merely marking any matching transaction completed. Webhook processing errors return HTTP 500 so Stripe can retry rather than receiving a false acknowledgement.
- Audit journal appends are deduplicated by provider reference and method to permit retry after a relational posting whose supplementary journal append failed.
- Found and fixed a separate destructive failure mode: `recordLedgerEntry` previously caught any encrypted-ledger read/decryption error, substituted an empty journal, and then overwrote the existing history. It now throws `AUDIT_LEDGER_READ_FAILED` and preserves the unreadable file.
- Added `test:stripe-deposit-finality` structural regression assertions and wired them into production-hardening CI.

**Important remaining limits:** the ledger is still file-backed and its transaction coordination is process-local. The Stripe provider-reference guard is not yet a cross-process unique constraint; horizontally scaled concurrent webhook/finalizer calls remain a blocker until a durable shared database uniqueness/locking design is implemented. The relational wallet/transaction commit and separate encrypted audit journal are not one atomic cross-store transaction. Stripe payment success is not proof that a beneficiary bank account was credited; records explicitly retain `externalBankCreditVerified: false`.
**Verification status:** code, test, package script, workflow, and audit documentation committed. No test execution or passing CI run is claimed. No production deploy, live payment, or asset movement was performed.


### Stripe deposit creation follow-up — commit 4854c0d and regression commit 636f037

- Removed client-supplied `fxRate` from Checkout and PaymentIntent creation; the server now uses its configured `DEFAULT_USD_CAD_RATE` rather than allowing a caller to choose the conversion rate.
- PaymentIntent creation now rejects non-CAD currency and requires a positive CAD amount with no more than two decimal places.
- Checkout redirect URLs now derive from server-side `PUBLIC_APP_URL` (HTTPS required), not a caller-supplied `origin`, reducing open-redirect/phishing exposure.
- Extended the Stripe structural regression test to assert these constraints.

**Remaining FX limitation:** `DEFAULT_USD_CAD_RATE` is a server-controlled configured/default rate, not independently verified real-time FX. A production deposit flow should source and persist a timestamped trusted quote (provider, rate, quote ID, expiry) and bind that quote to the payment before enabling production CAD-to-USD conversion.


## Critical remediation commits 2843ba0, d6b8f4e, c985497 — legacy Wise and Transak webhook paths

- Found a second Wise webhook route in `server.ts` that allowed unsigned requests whenever the signature header was absent (including production), defaulted an unmatched Wise profile to the first user in the database, and treated `balances#credit`, `swift-in#credit`, and `balances#update` as user wallet credits. It could also write synthetic Wise references and completed local transactions.
- Disabled that legacy route with HTTP 503 and explicit `balanceUpdated: false`, `ledgerChanged: false`, and `externalSettlementVerified: false`. The separate Wise router webhook in `api/withdrawal.ts` remains signature-verified and only reconciles exact transfer references/amount/currency; its outgoing Wise states remain processing pending destination-bank confirmation.
- Found the Transak webhook route accepted arbitrary JSON without provider signature verification and recorded it as a successful external webhook event. Disabled it with HTTP 503 until an authenticated Transak verification adapter is implemented.
- Added authentication API integration assertions that unsigned Wise balance-credit and Transak order-completed payloads cannot change balances or ledger records.

**Operational impact:** these two legacy webhook endpoints are intentionally unavailable. Do not represent Wise or Transak webhook settlement as active through these paths. The separate signed Wise route remains available subject to its configured public key and matching reconciliation requirements.
**Verification status:** source, tests, CI wiring (existing auth API test), and audit documentation committed; no test or CI pass claimed.


## Remediation commits d2d9c11, b82741c, d9ae9c4, ed32a76 — rate-limit enforcement

- Found `src/lib/distributed-rate-limiter.ts` explicitly configured as “unlimited” and its middleware always called `next()`, so the per-user withdrawal, trade, and API limiters did not enforce their configured limits.
- Replaced the no-op with a real process-local sliding-window counter, HTTP 429 rejection, rate-limit response headers, cleanup, and independent keys for authenticated users/IPs.
- Defaults are 20 withdrawal requests/hour, 120 trade requests/hour, 10 login attempts/hour, 600 API calls/minute, and 300 general requests/minute; existing route-specific strict/global Express limits remain in place.
- Added a focused regression test for limit enforcement and per-user bucket isolation, and wired it into production-hardening CI.

**Remaining limitation:** this is process-local, not distributed. Express's global/strict default store is also process-local unless configured otherwise. Multiple Render instances can each enforce their own counters; a shared Redis/Valkey store with atomic increments and expiry is still required for cluster-wide limits. Do not describe this as distributed protection yet.
**Verification status:** implementation and test committed; test/CI execution not verified.
