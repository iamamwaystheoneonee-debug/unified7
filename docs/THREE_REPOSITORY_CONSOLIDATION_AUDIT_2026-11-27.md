# Three-Repository Consolidation Audit — 2026-11-27

## Objective

Treat the following repositories as one UNIFIED7 product ecosystem. `whenwerisee-spec/unified7` remains the canonical application and deployment target. The source repositories are component sources, not independent production systems to merge wholesale.

## Repositories inspected

| Repository | Role supplied by owner | Inspected default-branch commit |
|---|---|---|
| `mlaframboisemm-dotcom/paydirect` | Crypto / financial rail gates | `43b776de4b8fda542c339e94f678ec531df77c94` |
| `mlaframboisemm-dotcom/sovereigns` | Asset management | `8bdffbf5755e47f962d716442bdecbaa7449bfee` |
| `mlaframboisemm-dotcom/unified2` | Unified application / integration platform | `c377a35cfe511188d4d1f27486a4afff5cf7e7f1` |
| `whenwerisee-spec/unified7` | Canonical UNIFIED7 application | `aaf40c9bfbffd4ed5355cd8ff3c958fd4ec70e94` |

The three source repositories are public and readable through the connected GitHub integration. That integration reports `pull=true` and `push=false` for those source repositories. The connected integration reports push access to the canonical UNIFIED7 repository.

## Existing UNIFIED7 capabilities found on main

The canonical repository already contains substantial related implementation. The current tree includes:

- Multi-chain asset registry, pricing, snapshot store, sync worker and asset inventory UI.
- EVM token watch configuration, Solana wallet scanning, Bitcoin UTXO audit and multi-chain watch-sync tests.
- Blockchain wallet, cross-chain control center, asset inventory, live blockchain watcher and RPC optimizer.
- Persistent queue worker, audit-seal worker, secrets manager, integration registry and ledger integrity tooling.
- Wise live integration, ledger routes, Stripe/Plaid dependencies, and production environment validation.
- Asset sync and ledger backup scripts, plus Render build/deployment configuration.

The root package scripts include `assets:sync`, `test:asset-observations`, `test:ledger-integrity`, `test:production-suite`, `test:final-comprehensive`, `lint` and `build`.

The root `.env.example` already documents credential *names* for payment providers, wallet providers, RPC endpoints, asset ownership binding and encrypted asset snapshots. Values must remain in the deployment secret store, not source control.

## Source-repository findings

### paydirect

Inspected `server.ts`, `api/withdrawal.ts` and transaction-security test code. The server imports a broad set of financial controls and provider bridges, including a ledger, Wise withdrawal router, Stripe sync, Plaid, Coinbase bridge, request validation, login protection and distributed rate limiting. The withdrawal router contains Wise webhook signature verification, replay protection and transaction matching.

**Integration disposition:** evaluate and selectively port isolated, tested provider adapters or security helpers only after comparing them with UNIFIED7's existing modules. Do not transplant the entire server or ledger; it duplicates core application responsibilities.

**Review item:** its transaction-security test script snapshots and restores local JSON database/bootstrap files. Tests must run only in an isolated checkout/test environment, never against a production data directory.

### sovereigns

Inspected `src/lib/cdpWallet.ts` and its tests. The wallet helper currently calls Base RPC `eth_getBalance` for one native ETH balance and formats wei. Its tests cover address shortening, native-balance formatting and malformed balance handling.

**Integration disposition:** this is a small Base-native-balance helper, not a complete multi-chain/token discovery implementation. Reuse only if the existing UNIFIED7 Base adapter lacks equivalent behavior; do not represent it as an all-assets scanner.

### unified2

Inspected `server.ts` and `src/db/ledger.ts`. The server includes Bitcoin, Wise, Stripe, Coinbase, yield-routing and gateway integrations. The ledger file defines user, wallet, transaction, bank-account and yield-destination state, with optional encrypted file persistence and a bootstrap guard.

**Integration disposition:** compare unique Bitcoin/provider adapters and tests against UNIFIED7 before selective porting. Do not replace UNIFIED7's ledger with the unified2 ledger: their persistence models and data paths differ, and a wholesale replacement risks existing records and identity locks.

**Critical review item:** the inspected unified2 server has a fallback SQLite adapter whose query methods return empty results when native sqlite is unavailable. This must not be copied into any production path that could make an unavailable database appear healthy.

## Consolidation rules

1. UNIFIED7 remains the canonical app, ledger, identity boundary, wallet inventory, secrets manager and Render deployment target.
2. Never overwrite, reset, migrate, re-encrypt or reinitialize existing financial data as part of a code import.
3. Never copy credentials, private keys, mnemonics, API tokens, webhook secrets, passwords or deploy-hook values from source repositories into code, documentation, commits or logs.
4. Import only code/assets with clear provenance and compatible licenses; retain required notices and record source commit and original path.
5. Prefer adapters behind existing UNIFIED7 interfaces. Preserve current ownership binding, read-only asset observation, external-proof requirements, idempotency and audit logging.
6. Keep source-provider status distinct from local ledger state and external settlement confirmation.
7. Run focused tests, `npm run lint`, `npm run build` and the applicable financial/security suites before proposing a merge or deployment.
8. No production deployment, provider credential mutation, wallet signing, transaction broadcast or financial-state mutation is authorized by this code-consolidation audit.

## Next engineering sequence

1. Compare each candidate source adapter against the corresponding UNIFIED7 implementation and tests.
2. Identify only genuinely missing capabilities; avoid duplicate modules and duplicate secrets.
3. Port one isolated adapter at a time with source attribution and regression tests.
4. Verify builds and tests in an isolated environment.
5. Open focused pull requests for review; do not merge directly to `main` or trigger production deployment as part of the import.

## Verification status

This document records a source inspection only. It does not claim that the three source applications were built, tested, deployed, or connected to live provider accounts. No financial records, production secrets, wallet keys or provider credentials were read or changed.
