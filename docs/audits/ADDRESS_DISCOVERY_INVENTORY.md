# UNIFIED7 address discovery inventory

Snapshot source: repository `whenwerisee-spec/unified7`, commit `ce2fb91f3e02760a1071f96e76e08d3216658777`.
This is a code/config discovery report, not proof of ownership or current on-chain balances.

## EVM address candidates

All EVM addresses below are candidates found in app configuration, registry, vault, or audit code. Query each independently on each chain; an EVM address is not chain-specific.

| Address | Where found / label | Chain scope indicated |
|---|---|---|
| `0x742d35Cc6634C0532925a3b844Bc454e4438f44e` | Master authority; imported registry; OP and ARB reserve records | Ethereum, Optimism, Arbitrum; app claims broader EVM |
| `0x9482F6B3814041a774Eb0E8858A8B885743C5f55` | Permanent EVM settlement registry | Ethereum indicated |
| `0x71C7656EC7ab88b098defB751B7401B5f6d1476B` | Base deposit/trading vault; also ETH audit proof address | Base and Ethereum references |
| `0x0364981E458b8C6960B49994b1087e466Ef2c412` | Yield destination / vault scripts / app address | EVM; exact chain references need verification |
| `0x47ac0Fb4F2D84898e4D9E7b4DaB3C24507a6D503` | Ethereum cold-vault config | Ethereum |
| `0x39a1D8B4eC6294D290F571bF8C28b173Fdb920a6` | Base hot-vault config; audit proof address | Base |
| `0x220866B1A2219f40e72f5c628B65D54268cA3A9D` | Base cold-vault config | Base |
| `0xBA62BCfcAaFc6622853cca2BE6Ac7d845BC0f2Dc` | Polygon hot-vault config | Polygon |
| `0x503828976D22510aad0201ac7EC88293211D23Da` | Polygon cold-vault config | Polygon |

## Bitcoin candidates

| Address | Evidence / classification |
|---|---|
| `bc1q8yyl8yq9np33jfxlhds6tl836rn3trl0762qsd` | Imported registry live BTC candidate; prior code test's provider returned HTTP 503, so balance remains unverified |
| `bc1qz8w9j7k6m5n4p3r2t1v0x9y8z7w6v5u` | Treasury candidate in registry/portfolio; prior checksum validation rejected it; do not treat as a valid deposit address |
| `bc1q9rny26szrgl26u64mdg0cuhvpt2p77jwh792ka` | Hot-vault/audit config; prior checksum validation rejected it |
| `bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh` | Legacy/permanent candidate from previous repository review; checksum/ownership unresolved |
| `34xp4vRoCGJym3xR7yCVPFHoCNxv4Twseo` | Cold-vault config; address may be a public exchange/custody address; ownership not established |
| `bc1p9057184275marcel_musig2_taproot_vault_01` | Placeholder-looking MuSig2/Taproot string in code, not a valid verified Bitcoin address |
| `bc1q9057184275marcel001` | Internal test/reference string in scripts; invalid Bitcoin address, not a receiving address |

## Solana candidates and non-wallet entries

| Address / identifier | Classification |
|---|---|
| `5tzFkiKscMRHK5ZXWBZ2M58oyDXUoxCF5NdRcxTz5W2r` | Hot-vault candidate in network config and audit fixture; ownership not established |
| `9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM` | Cold-vault candidate; user-supplied Solscan page labels it Binance 3 / exchange wallet. Treat as user-designated watch candidate only; do not infer custody control |
| `4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU` | Solana Devnet USDC mint, not a wallet; must never be used as a receive address |
| `11111111111111111111111111111111` | Solana System Program ID, not a wallet |

## XRP Ledger

| Address | Evidence / classification |
|---|---|
| `rEb8TK3gYQCfyAam7C16m6W8ZfS23nVTwk` | Hardcoded XRP receive fallback in `SendReceiveModal.tsx`; not backed by a wallet registry record or verified ownership. Disable as a receiving destination pending explicit configured account and tag/memo requirements. |

## Other configured networks and gaps

- `config/networks.ts` defines Bitcoin, Ethereum, Base, Solana, and Polygon vault addresses.
- `src/lib/blockchain.ts` additionally has read-only RPC configuration for BNB Chain, but no user BNB hot/cold address was found in the reviewed network registry.
- Token metadata mentions Avalanche, Cardano, HyperEVM, XRP Ledger, Dogecoin and several EVM assets. Token support/metadata is not evidence that a user wallet exists on those networks.
- No user wallet address was found in the reviewed registry/config for Avalanche, Cardano, Dogecoin, HyperEVM, or BNB Chain.
- Fiat routing identifiers (Wise, SEPA, GBP, Interac) are not blockchain wallet addresses and are intentionally excluded from this crypto-address inventory.

## Monitoring implementation gaps

- Existing `multi-chain-watch-sync.ts` supports EVM chain IDs 1, 10, 42161, and 8453 only. It reads native ETH plus ERC-20 contracts only when `EVM_WATCH_TOKENS_JSON` is configured.
- The EVM scanner does not currently cover Polygon (137), BNB Chain (56), Avalanche (43114), or HyperEVM.
- The existing Bitcoin audit reads UTXOs from mempool.space but the configured Bitcoin candidates include invalid addresses; invalid candidates must be rejected before querying and never aggregated as zero.
- No dedicated Solana SPL token-account scanner or XRP Ledger account/token scanner was found in the reviewed implementation. Solana's generic balance helper is insufficient for SPL token discovery.
- Token contract addresses in token metadata are contracts/mints, not user wallet addresses. They must be queried against each valid wallet on the matching chain.
- Do not use seeded portfolio balances or audit fixtures as chain evidence. A provider failure must remain FAILED/UNVERIFIED, never become a zero balance.
- All scans must be read-only and must not create/import wallets, sign transactions, broadcast, approve tokens, or mutate the ledger.

## Required next engineering steps

1. Consolidate valid candidate addresses into a typed registry with chain, address kind (EOA, contract, token mint, program, exchange/custodian, fiat identifier, unknown), provenance, validation status, and ownership evidence.
2. Add chain scanners for Polygon and BNB first, then Solana SPL token accounts, XRP Ledger balances/trust lines, Bitcoin UTXOs, and any further networks only when there is a valid configured address and reliable public provider.
3. Query every valid EVM address on each explicitly supported EVM chain, not just the chain label that first introduced it; preserve chain/address pairs.
4. Discover all token holdings from chain/indexer data, including unknown tokens; resolve metadata separately and avoid symbol-only matching.
5. Persist timestamp, provider, chain/block/slot/ledger index, raw units, decimals, contract/mint, and error state. Never store provider errors as zero.
6. Publish a read-only portfolio response with per-chain completeness and per-address ownership caveat. No financial operation may be enabled by this inventory.


## Additional evidence from the user's 2026-11-25 app screenshot and public explorer lookup

### App-reported Ethereum inventory (not chain-verified by this report)

The screenshot shows the active address `0x742d35Cc6634C0532925a3b844Bc454e4438f44e`, Ethereum Mainnet, displayed block `26,492,959`, and combined balance `$2,183,797,593.47`. It lists 11 token rows:
- USDC: 15,954,856.34882
- USDT: 237,120,596.99191
- DAI: 595.328763920006019382
- LINK: 652,949.03754
- SHIB: 40,000,892,027.24
- UNI: 396,346.4526
- MANA: 957.36952722
- RPL: 4.21671988
- MXC: 16,383,435.34819
- LDO: 412,446.46357
- FET: 1,698,213.17347

The screenshot also shows native ETH `571415.6524 ETH` and a displayed price of `$3,350/ETH`. These figures are app UI claims, not independent chain evidence. Do not seed or overwrite on-chain observations from this screenshot.

### Public explorer label and conflicting indexed snapshot

A public Etherscan result for this exact address identifies it as `Bitfinex 2` / `Exchange` and displays an indexed snapshot of approximately `64,476.2752 ETH`, more than `372` Ethereum tokens, and multichain assets across many networks. Another indexed snapshot differs slightly, as expected for changing data. The page could not be opened directly in this audit because the explorer returned HTTP 403; therefore this is indexed explorer evidence, not a freshly fetched RPC response.

Interpretation:
- Keep the address in the user's requested watchlist.
- Mark public label `Bitfinex 2 / Exchange` as external explorer metadata, not ownership proof.
- Do not equate an exchange omnibus/custody address with an individual user's withdrawable assets.
- Reconcile the app's 11-token/571,415 ETH figures against raw chain reads before showing them as live. The discrepancy is material.
- Require explicit provenance and custody classification (self-custody signer, exchange omnibus, exchange deposit address, smart contract, unknown) for every address. A public explorer label is a clue, not definitive proof of custody relationship.
