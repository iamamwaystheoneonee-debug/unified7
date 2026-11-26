# UNIFIED7 Asset-Movement Readiness Audit
Date: 2026-11-26
Baseline: 863c189cd8df2e7d627455d7a4b808858d831adf
Scope: Read-only source and production inspection. No secrets, balances, ledgers, or live transaction state accessed or modified.

## Confirmed production observations
- Render service `unified7` is live on the latest deployment at baseline commit.
- Runtime logs indicate safe standby: `MARSHALL_WALLET_PRIVATE_KEY`, exchange credentials, and `SOVEREIGN_ADMIN_EMAILS` are missing.
- Runtime logs report Secrets Manager client not initialized because no explicit credential source is configured.
- Public read-only health endpoint reports Wise integration disabled.
- No live secrets were read or revealed.

## Source-level findings requiring remediation
1. Generic EVM send path uses native-coin amount encoding; token selections must not be routed through native ETH send. Add asset-type-specific transfer construction and fail-closed guards.
2. Network and chain-id validation must be mandatory before any signing or broadcast.
3. Bitcoin native broadcast is explicitly gated by `BTC_ENABLE_BROADCAST=true` and requires `BTC_SIGNING_WIF` and `BTC_SOURCE_ADDRESS`; source address is checked against the key.
4. Secret inventory and startup count were inconsistent (23 startup keys versus 18 displayed keys); this branch now uses one 30-key canonical registry and returns metadata only, without masked value fragments.
5. The original Secrets UI was a static placeholder backed by INITIAL_SOVEREIGN_SECRETS. This branch replaces it with an authenticated metadata-only view backed by /api/secrets/inventory; no reveal/copy/rotation of credential values is offered.
6. Production secret bootstrap can fall back to a deterministic seed for missing encryption/JWT keys. Ledger encryption also falls back to plaintext when its key is absent, and decryption tries hard-coded fallback keys. This is a critical custody/data-confidentiality issue requiring a separately planned, state-preserving remediation. Do not rotate keys or alter encrypted ledger state as part of this audit.
7. Wise adapter currently reports disabled in production.
8. Withdrawal/provider requests must be labeled pending until provider response and independent reconciliation evidence establish completion.
9. Address Hub browser-local key/seed storage must not be used for production custody; remove/disable unsafe key export/storage paths and recommend hardware-backed or server-side custody.
10. Bitcoin address generation must be reviewed against standard derivation and tested vectors before production deposit use.

## Non-goals for this audit branch
- No live transaction signing or broadcast.
- No real provider payout/withdrawal.
- No secret rotation or replacement.
- No ledger/database migration, reset, or balance edit.
- No production deployment or merge.

## Acceptance gates for subsequent implementation
- Unit tests for native EVM transfers and ERC-20 transfers (including decimals and wrong-chain rejection).
- Tests that token transfer requests cannot reach native-coin handler.
- Signing key never returned by any UI/API/log.
- Secret inventory returns metadata only, uses one canonical key registry, and reconciles source and missing status.
- Secrets UI reads the authenticated server inventory and never renders credential values.
- Missing production encryption/authentication keys cannot silently fall back to deterministic or plaintext behavior; any remediation must preserve access to existing encrypted data.
- Withdrawal status state machine distinguishes requested, provider-accepted, submitted, confirmed, failed, and externally settled.
- Bitcoin transaction test vectors and testnet-only integration tests; broadcast remains disabled by default.
- Independent review of all changes before merging or deployment.
