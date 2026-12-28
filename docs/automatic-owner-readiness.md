# Automatic owner readiness reconciliation

The existing authenticated owner-sync scheduler refreshes every five minutes, on reconnect, and on configuration or connection changes. This change extends its existing connection response, without starting another worker or fetching new credentials.

- Account and MFA: the current session is checked by the existing API; the configured principal binding is evaluated separately.
- Credentials: count presence of already loaded operational settings from the existing catalog and fixed existing provider references, after MFA and exact owner binding. No names, values or previews are returned by this new projection. Group counts cover core/database, Coinbase, Kraken, Circle production, Wise/Stripe, banking, blockchain, infrastructure, AI/identity and communications, including fresh existing cache metadata. Alternative credential names count as separate references, not requirements. Wallet/hardware signer, bootstrap and developer-only credentials are not read. A credential that was not loaded may still exist in its original provider, so counts are not a credential discovery or authorization proof; the existing Secrets view remains available for its authorized metadata inspection.
- Addresses: the existing registered-wallet and public-watch separation remains unchanged. Local encrypted vault discovery and explicit existing-vault unlock are still performed on the original browser.
- Provider balances: the existing unified inventory performs authorized live provider reads using its existing scoped adapters. An unavailable provider is not replaced with ledger data.
- Signing and spendability: credentials, balances, historical proof and owner-account binding do not authorize an operation. Preserve the actual matched signer, chain, balance, fee, explicit intent and provider-specific execution/receipt controls.
- No credentials are moved or created, no wallet is generated or imported, and no transfers are signed or broadcast by this refresh.

Focused test: `node --test src/lib/owner-readiness.test.mjs`. Existing authenticated API and full CI tests remain required before release.
