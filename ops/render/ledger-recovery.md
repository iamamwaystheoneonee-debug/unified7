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
