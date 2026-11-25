# Provider integration implementation matrix

This document is the implementation contract for rail adapters. It intentionally does not invent bank endpoints, message profiles, credentials, or provider acknowledgements. Obtain each institution's current production onboarding pack and certify against its test environment before enabling a write capability.

## Common request/response lifecycle

1. Authenticate the application user and enforce tenant/account authorization, MFA and payment policy.
2. Validate beneficiary, currency, amount, limits, sanctions/AML gates, funding availability and approval policy.
3. Create an immutable payment intent and idempotency key in a database transaction. Reserve funds using the existing double-entry ledger workflow; do not mark them settled.
4. Build the institution-specific message from a versioned schema/profile. Persist the exact outbound payload digest and correlation identifiers.
5. Submit only through the rail adapter's allow-listed provider endpoint, using mTLS/signing/token rules from the provider onboarding pack.
6. Persist transport response separately from application acknowledgement. HTTP 2xx is not acceptance.
7. Verify provider acknowledgements against the raw bytes and institution trust chain/signature scheme before interpreting status codes.
8. Consume callbacks/webhooks only after signature/certificate validation, timestamp/replay checks and durable unique-event insertion.
9. Map provider-specific lifecycle codes to internal states without skipping transitions. A payment is settled only after a definitive provider settlement confirmation or independently reconciled statement/RTGS evidence.
10. Reconcile statements, returns, rejects, fees and reversals. Post ledger entries idempotently and preserve the original entries; corrections use compensating entries.
11. Store audit evidence: provider, environment, endpoint identifier, request/correlation IDs, message digest, signature-validation result, provider event ID, timestamps, status mapping version and operator/approval references. Never log secrets or private keys.

## Rail-specific adapter requirements

| Rail | Adapter boundary | Required provider evidence before enabling production writes |
|---|---|---|
| FedNow | mTLS client + institution-approved FedNow message gateway; ISO 20022 profile validation; signed/secured status and return handling | Sponsor/participant onboarding, certified endpoint and network route, client certificate chain/private-key custody, FedNow message profile/version, participant identifiers, test certification, provider status/acknowledgement and return specifications |
| Payments Canada Lynx | Participant gateway adapter; institution-approved ISO 20022 message profile; RTGS status and statement reconciliation | Lynx participant/sponsor authorization, network connectivity, endpoint and trust material, message implementation guidelines/profile, participant/settlement identifiers, test certification, pacs.002/status and camt statement/return semantics |
| SWIFT | Alliance Gateway/Alliance Access integration via institution's approved interface; signing and PKI validation | BIC and service entitlement, approved SAG/SWIFT interface and network path, HSM-backed signer, certificate/trust configuration, FINplus/InterAct/FileAct service profile as applicable, message validation and ACK/NAK semantics, UETR tracking and gpi status access |
| Interac | Institution/sponsor-specific API adapter; exact request signing and callback verification | Acquirer/issuer or sponsor agreement, product-specific API docs (e-Transfer, bulk disbursement, etc.), production host allow-list, OAuth/mTLS/HMAC requirements, webhook signature and replay contract, settlement/return file specification |
| FINTRAC | Reporting submission adapter; schema validation, secure transport, filing receipt and amendment workflow | Reporting-entity registration and reporting channel entitlement, current LVCTR/LVCT or other applicable report schema, submission endpoint/channel, authentication/certificate requirements, receipt/reference and rejection codes, correction/amendment rules |
| Wise | Existing read-only profile authentication; payment capabilities remain disabled until separately approved | Account/product entitlements, transfer quote/create/fund/track API permissions, webhook signing configuration, recipient/quote requirements, sandbox certification and reconciliation data |
| Stripe | Existing read-only account authentication and raw-body signature verification; payout execution remains disabled | Account/Connect/Treasury entitlement as applicable, restricted key scopes, event allow-list, webhook secret, idempotency policy, balance transaction/payout reconciliation and return/dispute mappings |

## Internal state mapping

- `CONFIGURED_UNVERIFIED`: server-side credential material exists; no provider handshake proven.
- `AUTHENTICATED`: a read-only provider API or provider-approved handshake succeeded.
- `SUBMISSION_PENDING`: an outbound request was sent; no application acceptance established.
- `PROVIDER_ACCEPTED`: a cryptographically verified application acknowledgement accepted the instruction.
- `SETTLEMENT_PENDING`: provider reports processing/clearing; no final settlement proof.
- `SETTLED`: final provider settlement evidence or independent settlement reconciliation is verified and linked to the payment.
- `PROVIDER_REJECTED` / `RETURNED`: verified provider rejection/return; follow explicit exception and reversal workflows.
- `RECONCILIATION_REQUIRED`: evidence is missing, conflicting, duplicated or outside the expected lifecycle.

## Mandatory controls

- Separate transport, application acknowledgement, payment status, settlement, and report-receipt evidence.
- Persist webhook events with a unique constraint on (rail, provider_event_id); process event and ledger effect in one database transaction or an outbox/inbox pattern with equivalent atomicity.
- Reject duplicate events and stale/out-of-window signatures; retain the exact raw body needed for signature validation.
- Use constant-time signature comparison where applicable and validate certificate chains, audience, issuer, timestamp and nonce per provider specification.
- Do not trust client-supplied user IDs, payment statuses, provider references, settlement timestamps or account balances.
- No provider-specific endpoint, signature scheme, status code or message schema may be guessed from a credential name.
- All provider write capabilities remain disabled until the corresponding adapter passes contract tests, provider sandbox certification, security review and operator approval.
- Test connectivity and acknowledgements with provider sandbox/test fixtures only. Never issue a live wire, payout, trade, treasury sweep or regulatory filing as a connectivity test.
