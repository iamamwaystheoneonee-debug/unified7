# Sovereigns Server and Yield-Claim Safety Review — 2026-11-27

## Scope

Reviewed the `sovereigns` main-branch `server.ts`, `src/components/SovereignIntelligenceView.tsx`, `src/lib/blockchain.ts`, and `firebase-blueprint.json`. This is static source inspection only; no endpoint was invoked and no credential or external account was accessed.

## Critical finding A — the yield sweep UI fabricates transaction evidence

In `SovereignIntelligenceView.tsx`, `handleSweepYield`:
- emits staged console messages claiming RPC connections, Coinbase Prime custody data, Kraken proof-of-reserves validation, quorum validation, ledger reconciliation, and successful disbursement;
- generates a random transaction hash and random block number locally;
- calculates a payout estimate from UI state and hard-coded percentage assumptions;
- writes the generated record with status `SUCCESS` into yield history;
- writes an audit entry saying the sweep was executed and verified.

The inspected handler does not submit a blockchain transaction, call a custody/yield provider, verify a Merkle proof, collect quorum signatures, or query a chain receipt before marking success.

**Disposition: reject this implementation and its yield-history records as operational evidence.** Do not port it into UNIFIED7. Any useful replacement must model explicit states such as estimate, provider-requested, submitted, confirmed, failed, and externally reconciled. A success state must require a real provider or chain receipt verified against the intended chain, transaction, asset, amount, destination, and confirmations. Estimated yield must be labeled as a projection and never create a transaction hash.

## Critical finding B — server startup writes environment secrets into a local .env file

The inspected `server.ts` contains startup logic that, when `.env` is missing or empty, writes selected values from `process.env` into a new `.env` file. The list includes AI, exchange, wallet, RPC, JWT, encryption, and email-related environment variables. This duplicates deployment-injected secrets onto the service filesystem and undermines the separation between managed environment configuration and application data. It also includes a hard-coded fallback email-provider token in source.

**Disposition: do not port this server bootstrap or its credential-handling approach.** UNIFIED7 should continue using its central secrets manager / deployment environment without writing secret values to disk. Remove any hard-coded provider token from source and revoke that exposed token at its provider; this recommendation is specific to the exposed token only and does not authorize changing unrelated credentials. Audit repository history and deployment logs for prior exposure before considering this source safe.

## High-risk finding C — Firebase schema blueprint allows sensitive credential fields

The Sovereigns `firebase-blueprint.json` includes fields for encrypted private keys and also plaintext-shaped provider credential fields in a general sovereign-data entity. The blueprint is not proof that data is currently stored in Firestore, but it defines an unsafe schema surface if used without strict rules and server-side encryption.

**Disposition: do not copy the schema.** Keep provider secrets in the existing secrets manager, never in user-readable Firestore documents. Wallet key material should remain outside general profile documents and require a separately audited custody design.

## Additional review notes

- `server.ts` initializes a Gemini client from an environment API key and contains retry/model-fallback/cache logic. It is potentially reusable only after endpoint-level authentication, rate limits, request-size controls, output handling, quota budgeting, and cache isolation are verified. No such integration is recommended from this partial static review.
- `blockchain.ts` includes public RPC endpoints and hard-coded fallback asset prices. Such fallback values may be useful for non-authoritative UI placeholders only; they must not be used for financial valuation, spendable balances, reconciliation, or transaction decisions.
- The source `firebase-blueprint.json` describes user wallet, transaction, audit, and sovereign data models, but the blueprint alone does not prove deployed Firestore security rules or actual records.

## Decision

No source code from these files should be imported into UNIFIED7 as-is. The most valuable reuse is the *requirement* for a provider-neutral AI adapter and a clearly typed yield lifecycle, implemented against UNIFIED7's existing authentication, secrets, audit, queue, and ledger boundaries.

## Safety boundary

No production files, live financial records, wallet keys, unrelated credentials, Firebase data, or Render settings were changed. No transaction was sent, and no external settlement or yield payment was verified.
