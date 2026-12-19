# Restoration acceptance criteria

Derived from the December 3 system audit, December 14 master blueprint and December 19 production continuity documentation.

- Restore original financial navigation and controls; keep Avery optional and isolated.
- Preserve existing encrypted vault and signer credentials; enforce signer/address binding. Public observations do not establish ownership or spendability.
- Preserve asset registry, network and contract metadata, authenticated provider balances and stale/unknown indicators. Reconcile historical 3,389 records rather than seed balances.
- Preserve Circle read-only and settlement routes, provider authorization, receipts and reconciliation; distinguish test evidence from live settlement.
- Preserve ledger migrations, double-entry invariants, reservations, idempotency, audit, authenticated recovery and durable storage.
- Preserve authentication, MFA, session revocation, owner binding and cross-device continuity.
- Review later fixes from PRs 244 and 248–252 for startup guards, SQLSTATE diagnostics, preflight, exit classification, URI parsing and environment precedence.
- Require production image build and isolated startup/restart tests, authenticated ledger readiness and rollback plan before release.
- Never expose secrets, replace keys, fabricate balances or execute live transfers as CI tests.

Documentation is historical evidence and requirements, not proof of present production authorization. The December 3 audit flags an exchange-labeled asserted authority; require authenticated custody evidence before attributing public balances or enabling execution.
