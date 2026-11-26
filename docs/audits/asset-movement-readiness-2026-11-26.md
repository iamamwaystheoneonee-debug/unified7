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
4. Secret inventory and startup count are inconsistent across code paths; reconcile inventory names, source, status, and count. Never return secret values.
5. Wise adapter currently reports disabled in production.
6. Withdrawal/provider requests must be labeled pending until provider response and independent reconciliation evidence establish completion.
7. Address Hub browser-local key/seed storage must not be used for production custody; remove/disable unsafe key export/storage paths and recommend hardware-backed or server-side custody.
8. Bitcoin address generation must be reviewed against standard derivation and tested vectors before production deposit use.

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
- Secret inventory returns metadata only and reconciles source and missing status.
- Withdrawal status state machine distinguishes requested, provider-accepted, submitted, confirmed, failed, and externally settled.
- Bitcoin transaction test vectors and testnet-only integration tests; broadcast remains disabled by default.
- Independent review of all changes before merging or deployment.
