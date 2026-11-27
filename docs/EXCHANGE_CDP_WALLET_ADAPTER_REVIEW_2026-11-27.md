# Exchange and CDP wallet source review — 2026-11-27

## Scope

Static review of:
- `sovereigns/src/lib/cdpWallet.ts`
- `sovereigns/src/lib/cdpWallet.test.ts`
- `sovereigns/src/components/CdpWalletAccess.tsx`
- `paydirect/scripts/fetch_coinbase.ts`
- `paydirect/scripts/fetch_real_exchanges.ts`
- `paydirect/scripts/reconcile_coinbase.js`
- `paydirect/src/lib/coinbase55-bridge.ts`
- UNIFIED7 `package.json`

No exchange credentials were used, no external API calls were made, and no wallet or financial data was accessed.

## Findings and reuse decisions

### Coinbase CDP wallet UI (sovereigns)

The CDP component is a useful optional identity/address-discovery adapter:
- It uses CDP hooks for authenticated EVM, EVM smart-account, and Solana account discovery.
- It deduplicates EVM addresses and displays Solana addresses.
- It explicitly avoids seed phrases/private keys and delegated signing.

However, its balance reader only calls the public Base RPC `eth_getBalance` (native ETH only). It has no timeout/abort handling, no chain/token registry integration, no token balances, no pagination, no provider failover, and no persisted sync cursor. Solana addresses are displayed but no Solana balances are read. Its “Verified session” label describes CDP sign-in, not ownership of every address in UNIFIED7 or proof of balances on all networks.

**Decision:** do not import the component wholesale. Consider a CDP address-source adapter only if CDP is an explicitly configured provider for the authenticated UNIFIED7 principal. Feed discovered addresses into the existing multi-chain watcher as *candidate addresses* with provider provenance; require owner confirmation before attaching them to the principal inventory. Do not change existing wallet addresses or signing permissions.

### Coinbase Advanced Trade script (paydirect)

The script constructs a short-lived ES256 JWT and requests `/api/v3/brokerage/accounts`, but:
- It prints non-zero account names, currencies and balances to process logs.
- It has no explicit request timeout or pagination loop.
- It returns after API errors without structured machine-readable status.
- It does not bind returned accounts to an authenticated UNIFIED7 principal or persist a reconciliation cursor.
- Its credential parser and fallback signing attempts belong in a reviewed server-side adapter, not a one-off script.

**Decision:** useful API endpoint reference only. Do not run or port as-is. Any production adapter must use the existing central secret provider, redacted logs, strict owner mapping, bounded timeouts, pagination, rate-limit handling, and read-only scopes unless a separate explicit trading authorization is approved.

### Exchange probe script (paydirect)

The script reads an environment file from a machine-specific absolute path and prints selected configuration values, including an address and exchange key identifier. It then queries Coinbase and Kraken and prints returned balances. It has no explicit timeout, and its Kraken signature helper accepts a URL path argument that it does not incorporate into the signature calculation.

**Decision:** reject the script as an operational tool. Do not execute it, copy its environment-file behavior, or expose its output in logs. Build separate, tested provider adapters from official API specifications if Kraken support is required.

### Coinbase55 remote ledger bridge (paydirect)

The bridge:
- Enables itself when a base URL exists, even if the API key is absent.
- Sends an API key header only when present.
- Has no request timeout/abort signal.
- Fetches only the first 200 transactions (offset 0).
- Accepts broad unvalidated response objects and exposes remote wallet and transaction data without an owner-scoped query parameter or verified owner binding.
- Returns upstream error text to callers.

**Decision:** do not import as-is. The concept of a remote read-only reconciliation adapter may be useful, but it needs mandatory service authentication, authenticated principal binding, bounded pagination, schema validation, timeouts, redaction, and explicit separation of remote observations from local ledger authority.

### Existing UNIFIED7 capability

UNIFIED7 already depends on `ethers`, `viem`, Firebase, Stripe, and Google Cloud Secret Manager, and has a dedicated multi-chain asset registry, wallet watchers, Solana scanner, Bitcoin audit, snapshot store, and asset sync/test scripts. The CDP UI does not justify adding another parallel balance inventory or duplicating these dependencies.

## Recommended next steps

1. Keep existing UNIFIED7 multi-chain inventory as the canonical asset observation pipeline.
2. Add an optional CDP identity/address adapter only after owner-consent and provenance design is agreed.
3. Add Coinbase/Kraken read-only exchange adapters only after secret-manager integration, principal scoping, pagination, timeout, and redaction tests exist.
4. Keep exchange balances as provider observations; never merge them into spendable ledger cash or claim settlement from an account-balance read.
5. Do not use any source script that prints balances, addresses, key identifiers, tokens, or raw provider errors in production logs.

## Verification status

- Static source inspection: completed for the listed files.
- External provider calls / credential use: not performed.
- Tests, build, and deployment: not run.
- Production data, wallet state, secrets, and ledger: unchanged.
