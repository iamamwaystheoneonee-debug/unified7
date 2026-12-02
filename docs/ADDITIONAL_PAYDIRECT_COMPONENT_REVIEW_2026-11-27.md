# Additional Component Review: Unique Paydirect Candidates — 2026-11-27

## Summary

Several files in `mlaframboisemm-dotcom/paydirect` do not have same-path equivalents in UNIFIED7. Some may offer useful functionality, but source presence is not production validation. The modules were reviewed read-only and not imported.

## Candidate functionality

### 1. Coinbase55 remote ledger bridge — candidate, needs hardening

File: `src/lib/coinbase55-bridge.ts`

Provides:
- External ledger summary retrieval.
- Remote wallet list retrieval.
- Paginated transaction endpoint parameters (the current helper requests a single page of up to 200).
- Refresh routine that groups summary, wallets and transactions into one state object.

Potential value: a separate external ledger reconciliation feed, if Coinbase55 is a real, authorized endpoint we use.

Risks/gaps observed:
- API key is optional and the bridge still sends requests if no key is configured.
- Requests do not show a timeout or abort signal.
- The bridge trusts the remote response shape by casting JSON to TypeScript types.
- It requests only one transaction page (200 items).
- It does not itself reconcile remote records against the UNIFIED7 ledger, prove asset ownership or prove external settlement.

**Disposition:** do not enable or import until endpoint ownership, authentication policy, response schema, pagination, bounded timeouts, owner binding, read-only reconciliation and audit logging are added and tested.

### 2. CAD spend helper — useful math, but not authoritative balance logic

File: `src/lib/cad-spend.ts`

Contains amount normalization, USD-to-CAD conversion and a helper summing balances across Wise/Plaid/Stripe/ledger inputs.

Potential value: small tested-style utility for currency formatting and rounding.

Risk: summing balances from multiple sources can double-count funds or mix available, pending, ledger and provider balances. This must not become a spendable-balance authority.

**Disposition:** if needed, use only for display calculations with explicit source/provenance and a reconciliation model; never for transfer authorization.

### 3. Shared USD/CAD display resolver — simple reusable UI logic

File: `src/lib/shared-balance.ts`

Selects preferred balances, then fallback values, and derives CAD from USD if CAD is missing.

Potential value: UI display fallback logic.

Risk: the file's default FX rate is a static constant; calculated balances are estimates and cannot be labeled live or spendable.

**Disposition:** could be ported as a display-only helper with live FX timestamps, source labels, and stale-rate warnings. Not a critical missing capability.

### 4. Treasury display formatter — UI-only

File: `src/lib/treasury-display.ts`

Formats USD/CAD labels and summary text.

Potential value: lightweight UI utility.

**Disposition:** low priority; not an infrastructure gap.

### 5. Asset operations helper — do NOT port as written

File: `src/lib/asset-operations.ts`

Includes symbol merging and address-format validation, but also embeds hard-coded wallet addresses mapped to symbols and a default address for unknown symbols.

Risks:
- Static address-to-symbol mapping is not trustworthy for ownership or destination selection.
- One EVM address is reused for multiple symbols, which does not represent token contracts or unique user-owned wallets.
- Unknown symbols are mapped to a hardcoded address.
- Address validation is format-only; it cannot verify network, checksum/chain, destination ownership or token contract.

**Disposition:** reject the hardcoded address mapping. If asset transfer form logic is needed, implement from UNIFIED7's authoritative owner-bound wallet registry and chain-specific validation libraries.

### 6. Live provider bridge — do NOT port without redesign

File: `src/lib/live-provider-bridge.ts`

Aggregates Wise, Stripe, local DB treasury data and a Google Wallet pass into a snapshot.

Risks:
- Generates a wallet address from user ID bytes instead of a real chain-derived wallet address.
- Combines unrelated provider and ledger balances in summary fields, risking double-counting.
- Includes personally identifying user data in wallet-pass payload.
- On failure, uses fallback data and still returns aggregate structures; UI must clearly distinguish live vs fallback and never infer spendable funds.

**Disposition:** do not port as a whole. UNIFIED7's existing owner-bound provider adapters and explicit source/proof separation are preferable. If a snapshot is useful, create a new read-only aggregator using explicit source provenance, unique account identities, freshness timestamps, non-overlapping balances and real wallet-registry addresses only.

### 7. Live wallet configuration — do NOT port

File: `src/lib/live-wallet-config.ts`

Reads bundled `database.json` and selects a primary Ethereum address.

Risks:
- Reads static bundled data rather than an authoritative live owner-bound registry.
- Treats token rows from the JSON file as a live wallet snapshot.
- Uses fallback labels and balances in ways that can misrepresent data source freshness.

**Disposition:** do not port; UNIFIED7's wallet registry and sync workers should remain authoritative.

## Final decision

No unique Paydirect component is ready for direct import into production. The only plausible additions are the Coinbase55 read-only reconciliation bridge and small display utilities, and they require safety/validation work first. The existing UNIFIED7 code is already more mature in wallet ownership binding, timeout controls, secrets validation, production readiness checks and explicit provider status.

No code was copied or changed. This review adds candidate decisions and avoids introducing duplicate or unsafe financial logic.
