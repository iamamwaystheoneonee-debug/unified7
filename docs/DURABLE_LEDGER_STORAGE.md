# UNIFIED7 durable ledger storage bridge

## Purpose

The current ledger implementation is synchronous JSON-file storage. On an ephemeral Render filesystem, that file is not durable across service replacement/restarts. This bridge adds an encrypted PostgreSQL snapshot adapter with optimistic revision checks. It is a foundation for a controlled migration, not a claim that production has already switched databases.

## Safety invariants

- Do not overwrite or delete the existing JSON ledger during preparation.
- Do not seed balances, addresses, users, bank accounts, KYC state, or transaction history.
- Do not rotate or replace the existing encryption key as part of this work.
- Do not import until the legacy file is backed up, decrypts with the currently configured key, parses, and passes the existing ledger integrity checks.
- The adapter requires an explicitly configured DATABASE_URL and existing encryption key. It has no default key.
- Writes use compare-and-swap revisions; stale writers fail closed instead of silently overwriting a newer snapshot.
- Every snapshot is AES-256-GCM encrypted and SHA-256 checked after decryption.
- This adapter does not move money, sign transactions, or call external financial providers.

## Environment

Configure DATABASE_URL through Render's secret/environment interface, not source control. Keep SOVEREIGN_DB_ENCRYPTION_KEY (or the already-used SOVEREIGN_ENCRYPTION_KEY) in the existing Secrets Manager. Preserve the exact existing key until all legacy data has been backed up and decryption has been verified. Never paste secrets into chat or commit them.

## Migration sequence (operator-controlled)

1. Create a separate PostgreSQL instance; do not modify the live service's database path yet.
2. Take an encrypted, off-instance backup of the existing ledger and record file size, SHA-256, row counts, and integrity report.
3. Verify the backup can be decrypted using the existing configured key. Do not log or display its contents.
4. Apply `migrations/20261125_001_unified7_ledger_snapshots.sql`.
5. Run a read-only PostgreSQL health check and confirm the snapshot table is empty.
6. Import exactly one validated snapshot at expected revision 0. Compare the stored/decrypted SHA-256 and entity counts against the backup.
7. Test load, revision conflict, write/read round-trip, and restart persistence using a non-production namespace and synthetic test data.
8. Only after review and an explicit production cutover approval, wire the ledger repository to this adapter. Keep the old JSON file untouched and read-only through the rollback window.
9. Verify production reads/writes and audit logs before considering the migration complete.

## Current limitations

The existing ledger API is synchronous and many callers depend on that behavior. This adapter is asynchronous and is intentionally not silently substituted into the live ledger. A follow-up refactor must convert ledger access paths to async (or introduce a carefully designed repository boundary), then update every caller and test before production cutover. The current code does not yet dual-write or auto-import data.

## Operational checks

- Confirm database backups/PITR and access controls in the database provider.
- Restrict the database role to the required schema/table operations.
- Require TLS for connections.
- Monitor connection failures, snapshot revision conflicts, integrity failures, and backup age.
- Do not store private keys, seed phrases, or raw provider credentials in ledger snapshots.
