# UNIFIED6 → UNIFIED7 Recovery and Integration Register

**Status:** Working inventory; not a migration approval, proof of balances, or declaration that external providers are live.
**Target branch:** `hardening/bitcoin-utxo-verifier-2026-11-24`
**Source repository:** `whenwerisee-spec/UNIFIED6`
**Target repository:** `whenwerisee-spec/unified7`

## Non-negotiable preservation rules

- Keep UNIFIED6 and UNIFIED7 histories and repositories separate. UNIFIED7 may receive reviewed functionality and compatible records, but do not overwrite, collapse, or silently rewrite either system's financial history.
- Preserve existing user/profile locks, KYC state, credentials, provider configuration, ledgers, transaction IDs, wire references, timestamps, audit trails, and active processes.
- No destructive database reset, automatic ledger repair, key rotation, credential replacement, live money movement, production deployment, or PR merge without explicit authorization.
- Never migrate private keys, WIFs, seed phrases, mnemonics, OAuth tokens, API secrets, or signing credentials into source control or chat.
- Every migrated item must be classified as source-code capability, local historical record, provider-confirmed record, independently verified chain fact, or unverified claim.

## Verified source-code comparison

| Area | UNIFIED6 evidence | UNIFIED7 evidence | Required treatment |
|---|---|---|---|
| Wise API engine | `src/lib/wise-api-engine.ts` includes profile lookup, recipient creation, direct debit, outbound transfer, conversion quote, status polling, auth health, and profile balance methods. | Same module exists with the same named public methods; implementations differ. | Diff and test both implementations. Reuse the strongest safe implementation only after reviewing auth, user isolation, idempotency, provider responses, and webhook reconciliation. Do not overwrite U7 wholesale. |
| Wise funding / transfer routes | `api/withdrawal.ts` contains live-engine code in some routes, but also explicit 501/503 disconnected boundaries for Wise deposit and transfer-from-sovereign-cash. | Same disconnected boundaries exist; other outbound code invokes the Wise engine. | Map every route and prove provider-side response. A configured token or local transfer row is not a completed deposit, payout, or settlement. |
| Wise account balances | U6 `src/App.tsx` calls `/api/wise/balances` and persists the response in browser local storage. | Route and UI wiring must be independently verified in U7. | Only display balances from authenticated provider API responses; do not fall back to fabricated profile/account numbers or hardcoded balances. Preserve existing local snapshots as historical data, not live balances. |
| Bitcoin native send | U6 `src/lib/bitcoin-native-send.ts` has PSBT construction, UTXO lookup, signing and broadcast code. | U7 version is materially shorter and does not contain the same full implementation. | Do not copy directly into production. U6 implementation uses a single WIF/P2WPKH signer, not the documented 2-of-3 cold-vault MuSig2/BIP-48 architecture. It must be redesigned around the actual vault policy, signer quorum, authenticated authorization, fee controls, replay/idempotency and test vectors. |
| Bitcoin portfolio defaults | U6 `src/App.tsx` defines `PUBLISHED_BTC_BALANCE = 1280.50` and a merge function that forces at least that balance into holdings. | U7 has historical BTC defaults and migration annotations. | Preserve the historical record but remove any behavior that manufactures or floors a live balance. Never treat the hardcoded amount as chain or custody proof. |
| Bitcoin wallet generation | U6 includes random-byte Bitcoin address construction in `src/lib/blockchain.ts` (not valid deterministic wallet derivation). | U7 had similar unsafe fallback behavior; current hardening branch disables it. | Do not migrate this code. Keep Bitcoin address generation/import disabled until a reviewed standards-compliant wallet adapter and recovery path are implemented. |
| Integrations marketplace | U6 and U7 `src/components/IntegrationsHub.tsx` were byte-identical at the compared revisions. | Same file. | Marketplace UI parity is not proof of connected providers. Audit each adapter, route, credential source, webhook and external account response. |
| Ledger schema | U6 `src/db/ledger.ts` includes wallet, transaction, Wise withdrawal and yield destination records. | U7 has its own ledger schema and active hardening changes. | Compare schemas and historical database contents before any additive migration. No destructive schema rewrite or balance copy without row-level reconciliation. |

## Bitcoin address provenance exceptions — preserve, quarantine, do not merge

The following literal source values are retained here as provenance. This table is not an ownership registry and does not authorize migration into an active wallet.

| Source / label | Literal address or claim | Validation / evidence | Required treatment |
|---|---|---|---|
| U6 `src/data/github-unified6-data.ts`, `addr-btc-personal` | `bc1q8yyl8yq9np33jfxlhds6tl836rn3trl0762qsd` — "Live Bitcoin Wallet (whenwerisee / Marcel Laframboise)" | Bech32 mainnet checksum valid. No independent UTXO result, signed ownership challenge, or provider custody statement is recorded in this migration register. | Preserve as a historical named-wallet claim. Query it read-only through two independent providers; ownership requires signed challenge or custody proof. |
| U6 `src/data/github-unified6-data.ts`, `addr-btc-cold-reserve` | `bc1qz8w9j7k6m5n4p3r2t1v0x9y8z7w6v5u` — "Sovereign Bitcoin Cold Treasury Reserve (1,280.50 BTC)" | Fails Bech32 mainnet checksum validation. | Quarantine as invalid historical address text. Never repair by guessing or assign its reported balance to another address. |
| U7 `FintracAttestationModal.tsx` | 1,280.50 BTC attributed to `bc1q8yyl8yq9np33jfxlhds6tl836rn3trl0762qsd` | Same checksum-valid personal address, but the amount is explicitly unverified and no external Coinbase custody confirmation or on-chain balance proof is supplied. Conflicts with the U6 cold-reserve mapping above. | Keep the conflict explicit. Do not infer that the personal wallet contains 1,280.50 BTC. |
| U7 `AuditLedgerView.tsx` offline fallback | 809.55 BTC vault / 792.1 BTC liabilities / 102.2% reserve ratio, mapped to `bc1q9rny26szrgl26u64mdg0cuhvpt2p77jwh792ka` | Address fails Bech32 checksum validation; fallback had synthetic Merkle and auditor assertions. The fallback was removed in PR #26. | Historical code defect only; do not migrate these values as financial records or proof. |
| U6 `Live_Transaction_UAT_Execution_Report.md` | `bc1q8dcdbbd5d63c14fcc0422755459e9640fabc0749test` — described as a generated $1 BTC test destination | Fails Bech32 mainnet checksum validation; the report's "Generated & Ready" label is not evidence of a real wallet or broadcast. | Keep as a quarantined test artifact. Never register as a customer, vault, or ATM address. |
| U7 legacy placeholder references | `bc1q9057184275marcel001` — previously labelled as a Native SegWit wallet in scripts and reports | Only 23 characters; fails Bech32 length/checksum validation. PR #26 removed its defaults and retired the affected fake-live scripts. | Keep as a retired placeholder string in provenance only. Never use for wallet creation, balance lookup, signing, or settlement. |
| U6/U7 permanent-address reports | `bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh` | U.S. Department of Justice records identify this as the primary Bitcoin address used in the July 15, 2020 Twitter-hack giveaway scam. See https://www.justice.gov/opa/press-release/file/1300246/dl?inline= | Exclude from user, treasury, and vault ownership mappings. Preserve the historical report reference with a prohibited-address warning. |
| User-supplied prior UTXO audit | `1P5ZEDWTKTFGxQjZphgWPQUpe554WKDfHQ` | Public explorer snapshots report 0.03557311 BTC, 301 confirmed UTXOs, 0 pending; last reported balance change 2026-10-24. WalletExplorer groups it under cluster label `edd42843b3`, which is not a verified real-world identity. These are public chain facts, not proof of the user's key control. | Keep separate from the named U6 wallet and the 1,280.05 / 1,280.50 BTC claims. Do not label the cluster as the user's wallet. |
| Separately reported vault claim | 1,280.05 BTC | Not located in the U6 address registry or source files searched so far. | Remains unresolved and distinct from the 1,280.50 BTC claim and the 1P5Z address. Continue source and database inventory; do not fabricate a destination address. |

### Read-only two-provider address inventory runner

Run from a trusted development environment with network access:

```bash
npm run audit:bitcoin-address-inventory
```

The runner validates Bitcoin mainnet addresses with `bitcoinjs-lib`, then queries the two independent Esplora APIs (mempool.space and Blockstream) for the checksum-valid U6 named personal-wallet claim and the separately user-supplied 1P5Z audit address. It records provider tip height/hash, confirmed and unconfirmed UTXO counts, confirmed UTXO sums, confirmed address-statistics balances, and outpoint-set comparison.

Invalid historical address strings and the law-enforcement-attributed scam address are retained in a quarantined list and are not queried. The script is read-only: it does not load keys, sign, reserve UTXOs, broadcast transactions, or mutate the ledger. Its output is public blockchain evidence only; it does not prove who controls an address and does not compare against the authenticated internal ledger. The command has been added but has not yet been executed from this review environment. An opt-in `workflow_dispatch` job is also available in `.github/workflows/production-hardening.yml`: open GitHub Actions → **Production Hardening Validation** → **Run workflow**, select this hardening branch, and enable `run_bitcoin_address_inventory`. The normal hardening test job remains separate from the optional public-chain query.

## Required integration workstreams

1. **Wise multi-currency account**
   - Compare U6 and U7 Wise engines and all mounted routes.
   - Verify authenticated profile identity, each supported currency balance, quotes, recipients, transfer creation, funding method, status polling, webhook signature/replay protection, and final settlement.
   - Keep provider transfer IDs, quotes, local ledger IDs, and settlement confirmation as distinct fields/states.
   - The reported four-currency account context is a target for verification; do not invent currency balances.

2. **Banking and Canadian payment rails**
   - Inventory Stripe CAD payout/ACSS, Interac e-Transfer, EFT, Payments Canada Lynx and associated webhook/settlement routes.
   - Preserve historical $5,000,000 CAD and $500,000 CAD wire records and their exact references.
   - A local debit, receipt, PCRN, UETR, or reference is not independently sufficient to prove intermediary receipt or beneficiary credit.

3. **Bitcoin internal sovereign vault**
   - Reconcile all registered vault addresses, not one assumed address.
   - Obtain non-secret public watch-only evidence from the vault operators: valid addresses, descriptor policy/checksum where safe, derivation paths, signer quorum metadata/public fingerprints, and custody audit events.
   - Query Bitcoin Mainnet UTXOs for every verified address and preserve txid/vout, value in satoshis, confirmation status, block height/hash, provider and timestamp.
   - Reconcile chain UTXOs to the internal vault ledger without altering historical balances.
   - The historical 1,280.50 BTC application default and the separately reported 1,280.05 BTC must remain distinct until source records explain the 0.45 BTC discrepancy.

4. **Asset and custody mappings**
   - Inventory every asset/network/provider mapping from U6 and U7.
   - Validate contract addresses, chain IDs, decimals, wallet ownership evidence, provider account IDs and read endpoints.
   - Do not promote display data, demo marketplace state, or static defaults to live custody.

5. **Historical databases and audit packages**
   - Inventory U6 `sovereigns_interbank_vault.db`, `ledger_atomic.sqlite`, `data_ledger.json`, backups, reports and PDFs.
   - Read-only inspect first; preserve original files and hashes.
   - Import records only through an additive, idempotent, traceable migration with source repository, source file/database, original primary key, timestamp and evidence classification.

## Known U6 code hazards found during inspection

- `src/App.tsx` forces a 1,280.50 BTC display floor. This is application logic, not a Bitcoin balance proof.
- `src/lib/blockchain.ts` contains random-byte Bitcoin address generation and unrelated EVM mnemonic generation. Do not use it for BTC wallet creation or recovery.
- `src/lib/bitcoin-native-send.ts` is single-WIF P2WPKH signing. It is not evidence of an operational 2-of-3 multisig vault.
- `api/withdrawal.ts` explicitly returns `WISE_DEPOSIT_NOT_CONNECTED` and `WISE_TRANSFER_NOT_CONNECTED` on specific paths. Those functions must not be represented as live funding/transfer capabilities.
- `IntegrationsHub.tsx` parity between repositories is only UI parity, not provider connectivity.

## Acceptance criteria before claiming migration complete

- A file-by-file U6/U7 diff and explicit keep/port/replace/defer decision.
- An inventory of every source database and backup, with hashes and read-only extraction logs.
- Row-level financial reconciliation with no unexplained dropped, duplicated, or rewritten entries.
- Provider-side Wise/Stripe/rail evidence with redacted identifiers and timestamps.
- Bitcoin address-by-address UTXO evidence and internal ledger reconciliation.
- Authenticated user-isolation, MFA, idempotency, webhook replay and ledger-integrity tests.
- CI build/test evidence tied to the exact PR commit.
- Explicit statement of what remains unverified.
- No production deployment or money movement as part of this inventory task.

