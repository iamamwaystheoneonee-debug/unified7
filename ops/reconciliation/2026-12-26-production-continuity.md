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

## Authoritative continuity evidence
Maintain this record as the cross-workstream release checkpoint; link existing evidence instead of repeating completed recovery work. Distinguish historical tests, local verification and live production readback.

| Evidence | State |
| --- | --- |
| December 2 recovery archive | Historical inventory: 1 user, 1 wallet, 3 accounts, 3389 assets; zero transactions and audit logs. Not established as a complete production ledger. |
| December 17 recovery tooling | Existing encryption and restore validation; reuse the portable ledger tool. |
| December 26 newer encrypted candidate | Native portable ledger verify succeeded; checksum b3a9249c9d5dbe7150d6ed29811128e91351dc963deebfba14b28ad12b1d97bc; 1 user, 2 wallets, 0 transactions, 26 audit logs, 0 yield destinations. Account binding and completeness still require verification. |
| Production database | Last verified: default database has schema but zero ledger rows; second database has no application tables. Historical restoration tests do not prove current production installation. |
| Asset startup and frontend synchronization | PRs 273 and 274 merged; live authenticated end-to-end validation pending. |
| Operations control and diagnostics | PR 271 merged; PR 275 cloud audit and compatible repair preview in progress. |
| Native PIN and signer | Existing implementation and historical tests; durable enrollment and original signer availability must be verified on the active runtime. |

Operational rule: preserve original keys, wallets and ledger; never bootstrap replacements or bypass security gates. Before repeating a task, consult this checkpoint and existing agent evidence. Record each new result with environment, timestamp, commit or run identifier, and remaining blocker. Do not publish secrets or private recovery payloads.

## Persistence checkpoint — December 26
Repeat live SQL read returned zero ledger rows in neondb. Historical recovery must be retained and reused; production installation is not verified. Desktop Commander health/status command timed out. Require post-restore singleton revision and decryption readback, restart persistence, and backup verification before marking production restored. On subsequent deployments verify the same durable database target; do not initialize a replacement ledger on missing state.

## On-demand reconciliation — 2026-12-26 14:42 UTC
GitHub checkpoint commit 040ffbf318c8da7ce76d70575860e5464c0dd462: 9/9 push workflows successful; PR 285 ten-lane validation previously passed. Neon live count remains zero. Render log read confirms startup ledger restore gate at 13:58 UTC; no newer matching log in queried interval. Native Termux HEAD/dirty count/health diagnostic submitted, pending device response; do not duplicate. No production mutation or deployment. Next action: retrieve native diagnostic result and verify recovery provenance before restore.

## All-service Render reconciliation — 2026-12-26

See [hosting account inventory](../hosting/ACCOUNT_INVENTORY.md#current-cross-service-reconciliation--2026-12-26) for the existing four service identities, deployment states, project membership, branch mapping and role boundaries. Treat these as one coordinated release record; don't create duplicate services or collapse the hub's credentials and financial ledger. The shared infrastructure/keepalive readiness check now verifies the actual hub account-connection flags rather than root HTTP success. The live hub deployment is not proof of linked accounts. The main service still fails POSTGRES_LEDGER_RESTORE_REQUIRED; keep the existing restoration gate and manually reviewed release sequencing. Current service targets and linked environment group values are not fully verified.

## Native database connectivity repaired — 2026-12-26 15:05 UTC

Direct device inspection confirmed the existing Termux DATABASE_URL targeted the same Neon production endpoint and database neondb, but used the pooled hostname. Neon endpoint metadata showed the read-write compute active with pooler disabled. An isolated read-only test changing only the hostname to the direct endpoint returned SELECT 1 = 1, current database = neondb, ledger rows = 0. The native ignored .env was then corrected atomically with a mode-0600 local backup in a private directory; credentials, TLS mode, database, backend selection and running server were preserved. Post-change psql read succeeded again; local healthz returned HTTP 200, HEAD bd2dcf75 and 32 working-tree changes were unchanged; git diff --check passed. No production data was modified.

Fetched current main d62e8eb5 and account-preflight branch 41b43ee3 without touching the native worktree. Native committed history diverges 14 local / 28 upstream commits; merge preview submitted, pending. Preserve all uncommitted work rather than reset or force pull.

Remaining actual gate: the reachable production database still has zero ledger rows. Native existing-account email/ID and admin email are not configured in .env; do not infer them or assume the candidate is complete. Use independently verified account binding and archive provenance before restoring. The production service already connects via explicit libpq, so this local transport correction alone does not resolve Render startup.
