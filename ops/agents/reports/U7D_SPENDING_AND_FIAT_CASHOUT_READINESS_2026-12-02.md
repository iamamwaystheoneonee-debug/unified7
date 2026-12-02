# U7D Spending and CAD/USD Cashout Readiness Review

**Date:** 2026-12-02  
**Workstream:** Core Banking & Security  
**Branch inspected:** `agent/core/transactional-ledger-schema-preservation-2026-11-28`  
**Scope:** Read-only inspection of wallet and withdrawal code plus user-supplied local SQLite evidence.

## Executive result

**Real-money spending and bank cashout are NOT enabled or verified by this review.** No transfer, payout, ledger mutation, key change, secret read, migration, merge or deployment was performed.

## Owner-supplied local ledger evidence

The user supplied read-only Termux output from `sovereigns_interbank_vault.db`:

- `accounts` contains `acc-u7d`, `acc-usdf`, and `acc-usdt`.
- `balances` stores `available_minor`, `reserved_minor`, and `decimals`; it does not contain pending, locked or settled buckets.
- Reported U7D available: 2,000,000 units at 18 decimals.
- Reported USDF reserved: 2,000,000 units at 18 decimals.
- The user-reported `PRAGMA foreign_key_check` returned no rows.
- The supplied U7D signer statement was verified locally with ethers `verifyMessage`; recovered address matched `0x4d88CBF1dcBc0eC58799EE7C3eDB3F554B52cfB7`.

These are owner-supplied local database and signature-verification results. The repository reviewer did not access the local phone database or independently verify on-chain holdings, reserve custody, or redeemability.

## Wallet send path

Inspected `src/components/BlockchainWalletComponent.tsx` (blob `81d6fc42eb1b9d86523ea746d8cca20a81824a1c`).

- The component uses ethers and a supported-network configuration with public EVM RPC endpoints.
- The inspected source excerpt does not establish the U7D token contract address, its chain, deployed bytecode, decimals, signer binding, or a verified wallet token balance.
- U7D must not be added as a spendable token by guessing a contract address or treating the internal SQLite balance as an on-chain balance.
- Before enabling sends, establish the canonical chain ID, contract address from an authoritative deployment record, bytecode, token decimals, wallet `balanceOf`, signer-to-owner binding, gas availability, and a simulation result. Require explicit owner confirmation before any broadcast.

## CAD/USD cashout path

Inspected `api/withdrawal.ts` (blob `6c8e7a87ac702a1332717916c8f0ca9c3143d639`).

- `POST /crypto-payout/:txId` requires router auth, MFA, ledger-integrity checks and idempotency; it verifies transaction ownership and pending status.
- That payout route invokes `dispatchStripeCryptoPayout`, whose implementation in `src/lib/stripe-crypto.ts` sends USDC through Stripe's outbound-transfer API on Polygon or Ethereum. It is not a U7D/USDF redemption implementation.
- `POST /wise/transfer-from-sovereign-cash` currently returns HTTP 501 `WISE_TRANSFER_NOT_CONNECTED` and explicitly says no transfer ID, ledger debit or executed status was created.
- `POST /initiate` currently returns the label `AUTHORIZED_LIVE_CONNECTED` after a local authorization/redirect flow; source inspection did not establish an actual bank authorization handshake. Do not use this status as proof of bank connectivity or settlement.
- A CAD settlement route exists, but route existence does not prove a configured, eligible live provider account, a successful provider execution, or bank receipt.
- The local SQLite account balances supplied by the owner are not demonstrated to be the same ledger store used by the repository withdrawal router. Reconcile data ownership and source-of-truth before enabling payouts.

## Provider constraints

Stripe's current published terms distinguish fiat outbound transfers from stablecoin services, and stablecoin payout features may depend on preview/partner eligibility. Stripe Treasury stablecoin accounts have separate onboarding and eligibility requirements. Do not assume a Canadian account is eligible or that the existing USDC adapter can redeem U7D/USDF.

## Required gates before activation

1. Verify U7D deployment on the intended chain: chain ID, contract address, bytecode, decimals, verified ABI and token balance at the owner-bound signer address.
2. Verify signer custody through the app's approved signer integration; never read, log, commit or expose private keys or seed phrases. Review/remove unsafe browser-local private-key handling before high-value sends.
3. Verify USDF token contract and on-chain reserve/custody balance independently. Internal reserved balance is not external custody evidence.
4. Identify the authoritative production ledger for cashout and reconcile it to the owner's SQLite ledger without copying or rewriting balances.
5. Verify provider account status, legal eligibility, supported CAD/USD rails, verified recipient ownership and destination account details using provider dashboard/API metadata only. Never accept credentials through request bodies.
6. Replace misleading synthetic authorization statuses with truthful pending/unsupported states; require provider-signed callbacks, durable idempotency and owner-bound reconciliation before marking settled.
7. Add isolated tests for signer-owner mismatch, wrong chain/contract, decimals mismatch, insufficient gas, duplicate payout, provider timeout/replay, wrong recipient, and no-ledger-mutation on failed provider execution.
8. Run lint, focused tests, full regression suite and build on a functioning runner. No test pass is claimed by this inspection.
9. Obtain explicit owner approval for a small real-money test transaction only after all prior gates pass. No such transaction was initiated here.

## Safety and change record

- Read-only source inspection only.
- No production endpoint called.
- No provider credentials or secret values read.
- No wallet key, ledger balance, financial record, KYC/profile lock or audit history changed.
- No schema migration, database restore, merge or deployment performed.
- Backup durability/restore was not verified by this review.

**Status:** Internal ledger allocation reported by owner; signer-message signature locally verified; U7D on-chain spending and CAD/USD bank cashout remain blocked pending the gates above.
