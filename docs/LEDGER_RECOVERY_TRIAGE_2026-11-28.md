# UNIFIED7 ledger recovery triage — 2026-11-28

## Purpose and safety boundary

This record captures the current recovery evidence and a read-only backup inventory helper. It does not authorize a restore, database-path change, schema migration, key rotation, production restart, or financial operation.

Preserve every original backup and ledger file. Work only from copies. Never seed a replacement user, wallet, address, bank account, balance, or transaction to make production appear populated.

## Evidence observed

- Render startup logs at 2026-11-28 19:16:35 UTC reported the runtime ledger path as `/opt/render/project/src/src/db/database.json`, `storageMode: non_mount_path`, `dataMountPresent: false`, file size 124 bytes, and counts of 0 users, 0 wallets, and 0 transactions.
- The same startup reported that no owner identity was configured and explicitly said no user, wallet, bank account, balance, or address was seeded.
- The asset-sync worker subsequently had no authenticated owner to scan. Do not weaken owner scoping or invent an owner mapping to bypass this.
- The repository's tracked `src/db/database.json.recovered` is empty. The tracked `data_ledger.json` contains an empty entries array. Neither is a recovery source.
- The tracked `sovereigns_interbank_vault.db` is a 20,480-byte SQLite-format file added in the 2026-10-11 repository commit. A read-only byte/schema-string inspection found only `node_bindings` and `settled_clearinghouse` tables, no users/wallets/transactions tables, and a clearinghouse sample row containing a fallback-auth marker. It is therefore not accepted as the authoritative principal ledger or as a restore source. Its full SQLite integrity has not been checked.
- The tracked `src/db/database.json` is not available as a repository file. A production runtime path is not proof that its contents are version-controlled.
- `scripts/create-unified-master-backup.ts` writes its output under local `backups/unified_master`; its implementation does not upload the archive off-instance.
- The current `main` version of `scripts/backup-ledger.ts` prunes backup files older than 30 days. Do not run `npm run ledger:backup` during recovery triage; the script may delete historical backups.
- PR #38 (`feature/durable-ledger-storage-bridge-2026-11-25`) is an open draft and is not merged. Its proposed backup utility is non-pruning, but it is not the active `main` implementation. Its PostgreSQL adapter is a migration foundation, not a production restore target.
- The legacy `scripts/decrypt_backups.cjs` contains embedded key material and prints decrypted entry details. Do not run it against originals or in a shared/logged environment. Any legacy decryption investigation must be separately reviewed and performed only on a protected copy.

## Read-only inventory command

The helper added with this change inventories files under a directory, computes SHA-256 hashes, and checks sidecar manifests when available. It does not decrypt, parse ledger payloads, restore, delete, or modify files.

1. Make a byte-for-byte copy of the suspected master archive and any backup folder onto a protected workstation or isolated recovery volume.
2. Do not unpack over an existing folder and do not point the tool at the live production ledger path.
3. Run:

   ```sh
   npm run ledger:backup:audit -- --root "/path/to/copied/backup-folder"
   ```

4. Preserve the JSON report and the original files. A manifest status of `MATCHED` means only that the file's bytes match the sidecar's declared hash and size. It does not prove the backup is decryptable, complete, authoritative, or restorable.
5. If the candidate is a single archive file, place a copy in a dedicated directory and inventory that directory. Do not extract it until the archive hash and provenance have been recorded.

## Recovery acceptance gates

A candidate backup is not approved for restore until all of these are satisfied:

1. Provenance: identify where it came from, who/what created it, and its creation time.
2. Integrity: independently compute SHA-256 and compare with a trusted manifest or original source record.
3. Compatibility: identify the exact encryption envelope/version and verify decryption with the already-preserved production key in a protected, offline environment. Never print or transmit the key or plaintext ledger.
4. Completeness: validate expected users, wallets, transactions, bank accounts, audit records, and ledger invariants using metadata/counts only in the report.
5. Isolated restore: restore a copy into a separate, disposable test location; never overwrite production. Confirm that it loads and passes integrity checks.
6. Reconciliation: compare the isolated restore with any other authoritative records and record differences without auto-repairing them.
7. Cutover: requires a separate reviewed plan, persistent storage design, rollback copy, and explicit operator approval.

## Current disposition

- Production ledger: untouched.
- Backup files: untouched.
- Restore: not attempted.
- Database migration/cutover: not attempted.
- Credentials and encryption keys: not read, printed, rotated, or replaced.
- Money movement, wallet signing, and provider actions: not attempted.

The immediate missing input is the actual bytes of the authoritative off-instance master archive or a verified backup copy. The older audit's mention of a workstation master-backup folder is a lead, not proof that the archive is currently available or valid.
