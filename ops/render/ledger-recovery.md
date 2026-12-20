# Recover the existing unified7 Docker service

Keep writers stopped. Preserve original media, locks, vaults and signer configuration. Never commit evidence, keys or decrypted data. Work on private copies with umask 077.

Run in both Termux and Ubuntu, including mounted historical backup locations. Review permission failures and inspect archives in isolation.

```sh
find "$HOME" /home /root /data /storage /sdcard/ /mnt /opt /srv /var/backups -type f \( -iname '*database*.json*' -o -iname '*ledger*' -o -iname '*.sqlite*' -o -iname '*.db*' -o -iname '*.bak*' -o -iname '*.enc' -o -iname '*.tar*' -o -iname '*.zip' -o -ipath '*/backups/*' -o -ipath '*/vault/*' \) -print
```

Use the original encryption environment from the secure store on an isolated host. Obtain a trusted SHA-256 from independent backup evidence. Run from the repository with dependencies installed.

```sh
./node_modules/.bin/tsx scripts/check-recovery.ts "$candidate" "$trusted_sha256"
```

For December ciphertext, run the following with the target's original key independently of staging. Use an approved source digest from reconciliation and a separately recorded ciphertext digest. Keep both private.

```sh
./node_modules/.bin/tsx scripts/check-recovery.ts "$candidate" "$cipher_sha256" --december-2026 "$approved_source_sha256"
```

Stop on failure. Legacy plaintext and other database formats need separate review. Reconcile counts, balances, last settled transactions, audit history, credential continuity and signer public identities against independent production evidence. Reject stale or divergent copies. A passing structural check alone cannot establish completeness.

## Existing Render service settings

Apply to srv-dandh86gekts738k9tpg only. The root Blueprint names a different service. Preserve all other settings and secrets.

- Docker, one instance, auto-deploy off, paid instance supporting a persistent disk
- Recover any existing disk first. Mount at /data and verify the actual mount using /proc/self/mountinfo before staging.
- Set only SOVEREIGN_DB_FILE_PATH to /data/database.json for the relational file backend.
- SOVEREIGN_LEDGER_PATH belongs to the separate entries store. Never alias the relational file or its links. Preserve any existing entries file separately and reconcile its history before enabling writes. Do not reset it or substitute a relational backup.
- Set health check to /api/healthz

With the application offline, securely transfer encrypted bytes to a private staging file on the disk. Verify against the independent digest again. Preserve existing files and stop on any destination conflict. Set application ownership and mode 0600, sync and publish with a same-filesystem hard link without overwrite. Sync the directory. Preserve any original bootstrap lock. Keep the independent backup offline.

Verify the mounted file digest before starting. Check deploy logs, HTTP 200 and expected health response, reconcile records again and repeat after restart before enabling writes. On mismatch stop service and preserve disk evidence for investigation. Never bootstrap or reset keys.

## December restoration gates for the existing service

### Read-only source discovery before staging

Use the standalone Python 3 scanner on explicitly selected private device backup folders or files. It recognizes likely ledger JSON names, candidate encrypted envelopes, legacy `ledger_db_backup_*.bin[.tmp]` files, and matching TAR/ZIP backups; it does not extract archive members, decrypt ciphertext, start services, use a key, sign, or write financial data. It skips symlinks/build trees and limits file, archive and scan sizes. It emits local source paths, classifications, aggregate counts and fixed reason codes only. Keep the output private. An empty or incomplete scan is not evidence that no backup exists; pass an exact file path for nonstandard filenames. It is a triage aid, not a substitute for the independent approval, reconciliation, encrypted verification and readback below.

```bash
python3 scripts/inspect-recovery-sources.py "$HOME/.unified7" "$HOME/unified7-owner-integration" /sdcard/Download
python3 scripts/inspect-recovery-sources.py "$HOME/unified7/backups" "$HOME/unified7-recovery-source"
python3 scripts/test-inspect-recovery-sources.py
```

- `DECEMBER_SHAPE_COMPLETE_UNVERIFIED`: candidate shape matches the documented December profile and the scanner's identity-field/linkage checks. It does not prove identity, signer control, MFA acceptance, integrity against a trusted external digest or settlement.
- `DECEMBER_INVENTORY_INCOMPLETE`: preserve inventory, but do not stage or restore it until missing fields can be recovered from the authoritative original source.
- `ENVELOPE_CHECKSUM_MATCH_UNVERIFIED` / `OPAQUE_CIPHERTEXT_UNVERIFIED`: encrypted candidate lead only; requires independently trusted digest and authenticated original-key decryption using the existing tools.
- `TEMPORARY_SOURCE_LEAD`: legacy atomic-write temp file; may be incomplete or never promoted. The inner classification is reported for investigation only; do not use the temporary file as an authoritative restore source.
- Nonmatching profiles, unreadable paths, scan limits and malformed archives remain unresolved. Never combine credentials or financial records from unrelated copies to make a scanner check pass. This scanner always reports `restoreAuthorized: false`.


Keep production writers and scheduled jobs stopped. Run scripts from a reviewed, pinned recovery checkout with Node 22 and installed locked dependencies. Use private paths outside the checkout. Never enable synthetic initialization. No service purchase or deployment is authorized by this document.

1. Run `python3 scripts/account2-evidence.py "$RECOVERY" "$REPO"` with the original full-history clone. Optional private JSON exports go under `$RECOVERY/provider-receipts/`. Account index 2 is zero-based. Inspect the returned commits locally. Identify provider, currency and account independently. Reconcile the opening balance, all posted credits/debits, reversals, fees, holds and releases through the cutover. Require provider-confirmed references and timestamps, including evidence covering the period after December 7. Never infer a settlement from a generated receipt, matching delta or empty transaction list.
2. Compare signer public identities, owner, registered addresses, MFA and credential lineage against the trusted configuration and original independent records. Do not export live keys. Require a reconciled source digest. The locally generated checksum manifest alone does not establish authority.
3. Use the existing protected environment. The application trims SOVEREIGN_DB_ENCRYPTION_KEY with fallback to SOVEREIGN_ENCRYPTION_KEY. Stop if provisioning differs from the original or contains unintended surrounding whitespace. Never print either value. Use a fresh, nonexistent private staging directory.

```bash
set -euo pipefail
umask 077
: "${source:?}" "${approved_source_sha256:?}" "${stage:?}"
node --import tsx scripts/stage-december-ledger.ts "$source" "$approved_source_sha256" "$stage"
```

Record the candidate ciphertext digest privately before secure transfer. At the target use the independently provisioned original key and compare against that digest and approved plaintext digest. Run both checks before promotion.

```bash
node --import tsx scripts/check-recovery.ts "$stage/candidate.enc" "$cipher_sha256" --december-2026 "$approved_source_sha256"
node --import tsx scripts/check-recovery-roundtrip.ts "$stage/candidate.enc" "$approved_source_sha256"
```

Any changed source field blocks promotion. Independently review fields added by normalization and confirm identity and signer continuity. The round-trip checks use a disposable encrypted copy. They do not authenticate a real login.

### PostgreSQL option instead of a disk for the relational ledger

Use a dedicated, approved durable database with backups, a tested restore and a verified TLS endpoint. Use PGHOST, PGPORT, PGDATABASE, PGUSER, PGPASSWORD from the secret manager and PGSSLMODE=verify-full with the provider CA via PGSSLROOTCERT. The adapter uses psql. A URL alone is insufficient. Verify database identity before applying any schema. Inspect existing schema and rows first. Stop on existing data, conflicts or missing permissions. Preserve separate entries, session and trust records independently. A relational restore does not recover them.

On a confirmed new dedicated destination, use the reviewed migrations with the provisioning role. Never run on an existing populated database. Run with shell tracing disabled. Keep tool output in private storage.

```bash
psql -X -w -v ON_ERROR_STOP=1 --single-transaction -f ops/portable/sql/001-ledger.sql -f ops/portable/sql/002-trust-mesh.sql
node --import tsx ops/portable/ledger-tool.ts verify "$stage/candidate.archive.json"
node --input-type=module -e 'import fs from "node:fs"; const [a,b]=process.argv.slice(1); if (JSON.parse(fs.readFileSync(a,"utf8")).ciphertext!==fs.readFileSync(b,"utf8")) process.exit(1)' "$stage/candidate.archive.json" "$stage/candidate.enc"
node --import tsx ops/portable/ledger-tool.ts restore "$stage/candidate.archive.json"
node --import tsx ops/portable/ledger-tool.ts backup "$stage/readback.archive.json"
node --input-type=module -e 'import fs from "node:fs"; const [a,b]=process.argv.slice(1); if (JSON.parse(fs.readFileSync(a,"utf8")).ciphertext!==fs.readFileSync(b,"utf8")) process.exit(1)' "$stage/readback.archive.json" "$stage/candidate.enc"
```

Set SOVEREIGN_LEDGER_BACKEND=postgres only after readback. Use a least-privilege runtime role. Do not use the file backup command for PostgreSQL. Confirm separate entries-file durability before enabling any dependent operations.

### Cutover and rollback

Keep auto-deploy disabled. Deploy only the tested commit to the existing service. Preserve Docker settings and existing secrets. Disable default owner bootstrap with DISABLE_DEFAULT_OWNER_BOOTSTRAP=true and ensure no BOOTSTRAP_ADMIN_* provisioning variables are active. Confirm the service and sovereigns.ca route to the intended release. Keep financial writes disabled externally while checking both endpoints.

```bash
for origin in https://unified7-wszf.onrender.com https://sovereigns.ca; do
  test "$(curl -sS --max-time 90 -o /dev/null -w '%{http_code}' "$origin/api/healthz")" = 200
done
```

Check health body and storage diagnostics privately. Validate owner-directed login and MFA, registered wallet ownership, signer public identities and authorization denials without transfers. Compare all approved records, then restart and repeat. Account for expected authentication audit entries and MFA counters. On mismatch freeze writes, preserve evidence and quarantine the destination. Roll back only to a compatible release and a reconciled recovery point. Never overwrite newer financial activity.
