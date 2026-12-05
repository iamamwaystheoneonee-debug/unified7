# UNIFIED7 Wallet & Digital Assets — Coverage and Evidence Matrix

**Evidence date:** 2026-11-28  
**Inspected source base:** `0dc7a0d6737a78db896c176508512bd665440764`  
**Review branch:** `agent/wallet/address-evidence-2026-11-28`  
**Mode:** read-only. No signing, broadcast, trade, transfer, or ledger mutation.

## Address provenance

| Source | Classification | Scan/valuation rule |
|---|---|---|
| Wallet record returned for the authenticated user | `AUTHENTICATED_USER_WALLET_RECORD` | Public chain reads may be performed. This is user-record association, not cryptographic proof of key control. |
| Registered public watch address (wallet record prefixed `watch-` / `blockchainLinked=false`) | `UNVERIFIED_PUBLIC_WATCH_ADDRESS` | Read-only observations may be displayed, but excluded from owner-bound valuation. |
| Imported Unified6 address registry | `IMPORTED_REGISTRY_UNVERIFIED` | Candidate-only; only included under an explicit owner binding; excluded from valuation when not paired with an authenticated user-wallet record. |
| Conflicting duplicate rows | Downgraded to unverified | Order-independent conservative evidence merge. |
| Cached observations predating evidence schema | Watch IDs downgraded; ambiguous legacy evidence marked `LEGACY_UNVERIFIED` | Recomputed valuation excludes ambiguous evidence; encrypted file is not rewritten by the API read. |

No public address or exchange label alone proves ownership, signing authority, custody, or spendability.

## Network coverage

| Network | Read method | Token coverage | Scan status / gaps |
|---|---|---|---|
| Ethereum (chain 1) | Native balance + ERC-20 balance at a pinned block | Alchemy-compatible indexed discovery, paginated up to 100 pages × 100 rows; configured token contracts fallback | Supported in source; no live owner-bound scan verified. |
| Optimism (10) | Native balance + ERC-20 at pinned block | Same indexed-RPC requirement / configured token fallback | Supported; no live scan verified. |
| Arbitrum One (42161) | Native balance + ERC-20 at pinned block | Same indexed-RPC requirement / configured token fallback | Supported; no live scan verified. |
| Base (8453) | Native balance + ERC-20 at pinned block | Same indexed-RPC requirement / configured token fallback | Supported; no live scan verified. |
| Polygon (137) | Native balance + ERC-20 at pinned block | Same indexed-RPC requirement / configured token fallback | Supported; no imported registry target in inspected source. |
| BNB Smart Chain (56) | Native balance + ERC-20 at pinned block | Same indexed-RPC requirement / configured token fallback | Supported; no imported registry target in inspected source. |
| Bitcoin mainnet/testnet | Esplora UTXO/address stats; tip height/hash checked during audit | Confirmed UTXOs only; unconfirmed outputs reported separately | Read-only; addresses come from wallet rows. No live scan verified. |
| Solana mainnet-beta/devnet | `getBalance`, legacy SPL `getTokenAccountsByOwner`, Token-2022 program | Native SOL + parsed SPL accounts, including Token-2022 | Read-only; one RPC per scan. No NFT metadata catalogue or live scan verified. |

**Coverage limitations:** ERC-721/ERC-1155 NFT discovery is not implemented in this scanner; EVM indexed discovery requires an Alchemy-compatible RPC; without it only configured contracts are scanned. Solana results contain mint identifiers and parsed token balances but no metadata/price catalogue. Bitcoin scans report confirmed UTXOs, not spendability.

## Provider / RPC capability

| Provider | Purpose | Evidence and limitations |
|---|---|---|
| Configured EVM RPC (`EVM_RPC_URL_<chainId>`) | Chain ID, block, native/token reads | Explicit endpoint is used when configured. |
| Public EVM RPC fallback matrix | Fallback URLs | Scanner currently selects the first sorted endpoint; this path does not demonstrate active latency probing or failover. `probeRpcLatency` is not verified as called by this scanner. |
| Alchemy-compatible indexed method | ERC-20 token enumeration | `alchemy_getTokenBalances` pagination uses pageKey and maxCount 100; incomplete pages retain received rows and report an explicit partial error. Indexed results are hints; balances are re-read via ERC-20 calls at the pinned block. If method unavailable, configured watch contracts only. See [Alchemy Token API](https://www.alchemy.com/docs/data/token-api/token-api-endpoints/alchemy-get-token-balances). |
| mempool.space Esplora | Bitcoin address/UTXO reads | Confirmed UTXOs, chain-stat consistency, tip recheck. Single provider; no live health/failover evidence. |
| Solana JSON-RPC | Native/SPL observations | Single configured URL or first public fallback; failures yield partial/failed status. No live health/failover evidence. |
| Wise live API | Provider-held fiat observation | Included only when owner ID/email binding matches and live response succeeds. Render diagnostics report Secret Manager 0/23; no live provider balance verified. |
| Price provider | USD enrichment | Partial/rate-limited data; missing prices stay null. Valuation is on-chain only and excludes internal-ledger/provider fiat. |

## Authenticated API boundary

- `GET /api/assets/unified`: source is authenticated and read-only; response is private/no-store and uses the requesting session user ID to read their encrypted snapshot or their scoped wallet rows. Runtime authentication is not proven on current Render because the shared session registry work is in Core PR #124.
- `POST /api/assets/wallet-addresses`: stores submitted public addresses on watch-only wallet rows, explicitly labels them unverified and reports that balances are unchanged. Format validation is not ownership proof.
- The asset endpoint currently performs scans synchronously. Large address/token inventories may be slow or rate-limited; a durable per-user scan queue is not deployed.

## Snapshot and live runtime evidence

- Snapshot ciphertext uses AES-256-GCM and a key obtained from Secrets Manager; it does not use a plaintext fallback.
- Default snapshot path is `/data/unified7-asset-snapshots.enc`; when writing that path fails, the worker may use encrypted `/tmp/unified7-asset-snapshots.enc`.
- The classifier distinguishes `DATA_MOUNT_PRESENT_DURABILITY_UNVERIFIED`, `DATA_PATH_NOT_MOUNTED`, and `EPHEMERAL_INSTANCE`. Mount presence alone is not proof of persistence or backup/restore.
- Live Render service `srv-dandh86gekts738k9tpg` was Free and not suspended at inspection. Logs at 2026-11-28 07:01 UTC reported 0 users, 0 wallets and 0 transactions in the active JSON-ledger path, no `/data` mount, and a worker failure `UNIFIED_ASSET_SYNC_NO_AUTHENTICATED_USERS` with previous cache retained. This is the active runtime file only; other archives/recovery sources were not inferred empty.
- No authenticated wallet inventory, live RPC health, external custody, persistent snapshot, or successful provider connection is established.

## Validation and release gate

- Wallet Asset Observation CI and other GitHub Actions workflows for the PR head failed before steps were created; job `steps=null`, `logs_url=null`. A shallow clone also failed because the environment could not resolve github.com.
- No lint, TypeScript check, focused wallet test, full test suite, or build was executed in this environment.
- PR #129 remains draft/unmerged. Do not merge or deploy until CI runs successfully and review is complete.
- Rollback is a Git revert of the PR commits. No production database, wallet, key, secret, profile/KYC lock, audit history or financial record was changed.
