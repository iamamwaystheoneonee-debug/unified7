# Production continuity reconciliation — 2026-12-26

Status: BLOCKED, not restored. Read-only database inspection found seven application tables and zero ledger rows in the default database; the second database has no application tables. Render build succeeds but exact ledger read fails with POSTGRES_LEDGER_RESTORE_REQUIRED. Both DATABASE_URL and explicit libpq variables are present; their values have not been compared. Do not publish credentials.

## Consolidation decision (proposed)
Use the existing database with the application schema as the candidate canonical production target, subject to verifying endpoint, original encryption compatibility and owner continuity. Retain the other database unchanged. Align runtime and startup verifier connection selection; do not rotate keys or bootstrap a replacement account.

## Release gates
- [ ] Preserve native working tree and inspect outstanding changes before merging.
- [ ] Recover original encrypted ledger and validate provenance, integrity, account and wallet binding, transaction/audit completeness; do not treat incomplete historical archives as complete.
- [ ] Compare sanitized Render connection targets and local configuration; no secrets in logs or Git.
- [ ] Use existing restore tooling after backup and validation; verify exact singleton read and decryption using existing key.
- [ ] Deploy and verify health, authenticated readiness, existing signer access, persistent PIN enrollment/unlock and asset reconciliation. No claims of spendability without evidence.

Remote device inspection timed out; no production mutation has been performed. Reuse existing recovery tooling and evidence rather than rebuilding.
