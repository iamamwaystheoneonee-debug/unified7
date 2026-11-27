# Adapter Provenance and Diff Matrix — 2026-11-27

This is a path/blob comparison against the default-branch trees of the source repositories and UNIFIED7. Blob SHA equality means the file content is byte-identical at the inspected refs; it is not a test result.

## Exact duplicate files already present in UNIFIED7

| Source | Path | Source blob SHA | UNIFIED7 blob SHA | Disposition |
|---|---|---|---|---|
| unified2 | `src/lib/wise-api-engine.ts` | `d360af9c2f524cbab20f8fda8e153e3823211cdd` | same | Already present; do not copy. |
| unified2 | `src/lib/stripe-sync.ts` | `f1626d71ddb63687e97423f053c2c6164f15d2de` | same | Already present; do not copy. |
| unified2 | `src/lib/bitcoin-native-send.ts` | `7593d9e12b63f8a55f4a6b008c4e1095d4a693df` | same | Already present; do not copy. |
| unified2 | `src/lib/bitcoin-invoice.ts` | `c4c481cc7560b98cac019686aa9988a2fe911fd9` | same | Already present; do not copy. |
| unified2 | `src/lib/coinbase-service.ts` | `4925b1b5d802f0a3b99655aa81f90cbebf195747` | same | Already present; do not copy. |
| unified2 | `src/lib/transak-service.ts` | `624d938e29e924c7464c14b6a1ed223725f9933b` | same | Already present; do not copy. |
| unified2 | `src/lib/wise-env.ts` | `ad1f52e8e557b23f15263ab47891f92e100fad35` | same | Already present; do not copy. |

These exact matches are strong provenance evidence that key unified2 modules have already been incorporated into UNIFIED7.

## Divergent files requiring review, not blind replacement

| Path | Comparison | Finding |
|---|---|---|
| `src/lib/wise-api-engine.ts` (paydirect vs UNIFIED7) | Different blobs; paydirect 30,176 bytes, UNIFIED7 29,112 bytes | Same named Wise pay-in engine but not the same revision. The inspected header section shows different transfer-reference truncation limits (35 vs 60). Review the full diff and provider constraints before considering any change. |
| `src/lib/stripe-sync.ts` (paydirect vs UNIFIED7) | Different blobs; paydirect 6,537 bytes, UNIFIED7 6,811 bytes | UNIFIED7 includes a usable-key guard and bounded request timeouts in the inspected implementation. Keep UNIFIED7 as canonical unless a specific tested paydirect behavior is proven missing. |
| `src/lib/wise-live-integration.ts` (paydirect/unified2 vs UNIFIED7) | All three blobs differ | Review owner binding, data minimization, provider response validation and timeout behavior before any selective port. |
| `src/lib/yield-routing.ts` (unified2 vs UNIFIED7) | Different blobs; unified2 7,171 bytes, UNIFIED7 7,864 bytes | UNIFIED7 adds collection-mode metadata. The inspected unified2 version includes default yield-source configuration when the environment variable is absent; do not import that default behavior without explicit owner configuration and evidence. |
| `src/lib/wise-websocket-server.ts` (unified2 vs UNIFIED7) | Different blobs; unified2 5,314 bytes, UNIFIED7 2,362 bytes | The inspected unified2 implementation includes hardcoded personal/provider account metadata and exposes a WebSocket path without an authenticated owner handshake. UNIFIED7 deliberately closes unauthenticated clients and directs callers to an owner-bound REST endpoint. Do not port the unified2 WebSocket balance implementation or its embedded data. |

## paydirect overlap

The paydirect tree contains `src/lib/wise-api-engine.ts`, `src/lib/wise-live-integration.ts`, `src/lib/stripe-sync.ts`, `src/lib/wise-auth-provider.ts` and `src/lib/wise-env.ts`. UNIFIED7 already has same-path Wise and Stripe implementations. Their presence in the source repo is not evidence that they are newer or safer. Compare behavior and tests, not names or file sizes.

## sovereigns wallet helper

The inspected `sovereigns/src/lib/cdpWallet.ts` uses the public Base RPC endpoint to request `eth_getBalance` for native ETH only. It does not enumerate ERC-20 token balances or scan multiple chains. Treat it as a narrow native-balance example, not an asset-discovery subsystem.

## Safe next actions

- Preserve UNIFIED7 versions of exact-match modules.
- Review full diffs and relevant tests only for divergent behavior that solves a documented gap.
- Keep the unauthenticated Wise WebSocket closed; do not reintroduce personal or provider account details in source.
- Keep yield sources explicitly configured and owner-bound; never synthesize a portfolio from defaults.
- Do not expose credentials or private financial data in GitHub issues, commits, tests, logs or docs.
- Verify all candidate changes in an isolated checkout before proposing code changes or deployment.
