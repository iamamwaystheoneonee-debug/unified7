# Sovereigns CDP Wallet and Firebase Review — 2026-11-27

## Scope and evidence

Reviewed the `mlaframboisemm-dotcom/sovereigns` main-branch files:
- `src/components/CdpWalletAccess.tsx`
- `src/lib/cdpWallet.ts`
- `src/lib/cdpWallet.test.ts`
- `src/lib/firebase.ts`
- `firebase.json`
- `firebase-applet-config.json`
- `package.json`

Compared with UNIFIED7 main:
- `src/lib/firebase.ts`
- `firebase-applet-config.json`
- `src/lib/coinbase-service.ts`
- `scripts/test-coinbase-service.ts`

This is a source review only. No credentials were copied, no live wallet session was opened, and no build/test/deployment was run.

## Finding 1 — Coinbase CDP embedded-wallet login is a distinct capability, not an asset-indexing engine

Sovereigns adds a React CDP sign-in surface using `@coinbase/cdp-react` and `@coinbase/cdp-hooks`. It enumerates authenticated EVM and smart-account addresses plus Solana account addresses from the CDP session. Its balance helper reads only Base native ETH via one public RPC endpoint.

The small test suite covers address shortening and wei formatting, but does not exercise the CDP session lifecycle, account ownership binding, Solana balances, token discovery, chain coverage, RPC failover, request timeout, or cancellation.

**Disposition: conditional candidate, not a drop-in replacement.** The CDP identity/session integration may be useful as an optional wallet-connection adapter if the owner explicitly wants that provider. It must not replace UNIFIED7's existing wallet/address registry or scanner. A CDP session's addresses must be bound to the authenticated principal and tagged with provenance; discovery must never silently merge them into another user's wallet set.

Before any integration:
1. Verify the current CDP SDK and provider configuration against official supported versions.
2. Add request timeout/abort, address validation, rate-limit handling, and bounded retries to the Base RPC helper.
3. Replace single-chain native-balance-only display with the existing UNIFIED7 asset discovery pipeline, not a parallel portfolio ledger.
4. Add explicit opt-in, session lifecycle tests, owner-isolation tests, and logout cleanup.
5. Keep signing and transaction submission out of scope until a separately reviewed authorization and confirmation flow exists.

## Finding 2 — CDP dependency set is not present in the canonical feature baseline reviewed

The Sovereigns package declares `@coinbase/cdp-core`, `@coinbase/cdp-hooks`, and `@coinbase/cdp-react`. UNIFIED7 already has a separate Coinbase API service with credential parsing, JWT generation, and cryptographic tests. These are different Coinbase products and must not be conflated: CDP embedded-wallet authentication is not Coinbase Advanced Trade API authentication.

**Disposition: do not add dependencies or import the component just to make the existing Coinbase integration appear connected.** First determine whether the user's actual wallet is a CDP embedded wallet and whether the provider session is available in the target production app.

## Finding 3 — Firebase configurations identify different Firebase projects

The Sovereigns Firebase configuration points to project `device-streaming-eabf28a9` and explicitly selects database `ai-studio-31c6162a-cb5f-42da-870c-f6051482e980`. UNIFIED7's checked-in Firebase configuration points to project `gen-lang-client-0097371955` and does not declare that database ID. UNIFIED7's Firebase wrapper already has a guarded availability flag and does not assume the Sovereigns database exists.

**Disposition: do not copy the Sovereigns Firebase config, app credentials, or database ID into UNIFIED7.** A cross-project migration or shared backend would require explicit project ownership, IAM/service-account configuration, Firestore rules review, data-model mapping, and a tested export/import plan. No Firebase data should be copied or merged by this source-code review.

## Finding 4 — Firebase error diagnostics can include identity metadata

Both reviewed Firebase wrappers construct diagnostic error objects containing the current user's UID, email, verification state, and anonymous status. UNIFIED7 only emits the detailed console diagnostic in development, which is safer than the Sovereigns behavior observed in its source. The thrown JSON error still carries the metadata.

**Recommended hardening:** make user identity metadata opt-in and development-only, redact email/UID in routine logs, and throw a stable sanitized error code to callers. Do not log full auth context in production telemetry.

## Integration decision

| Candidate | Decision | Reason |
|---|---|---|
| CDP session address enumeration | Optional future adapter | Distinct capability; requires explicit provider opt-in and principal binding |
| Base ETH balance helper | Do not port | Single-chain, no timeout/failover; existing UNIFIED7 scanner is the correct portfolio source |
| CDP React UI | Do not port as-is | Adds provider-specific sign-in and dependencies without proven production need |
| Sovereigns Firebase project config | Reject direct copy | Different Firebase project/database; would risk cross-project data confusion |
| Firebase diagnostic pattern | Reuse only as a hardening target | Reduce identity data in logs/errors |

## Safety boundary

No wallet, key, secret, ledger, Firebase database, KYC/profile state, or Render configuration was modified. This document does not assert that CDP is connected to UNIFIED7 or that any external wallet balance was verified.
