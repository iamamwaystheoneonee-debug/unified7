# Additional P0 Findings — 2026-11-24

Scope: read-only source inspection of `hardening/p0-settlement-auth-2026-11-24`. This note records further blockers found after the main integrity audit. No production data, secrets, keys, balances, or transactions were accessed or changed. These are source-level findings, not proof of runtime exploitation.

## P0 — Deterministic self-generated production secrets remain enabled

### `server.ts` — `requireStrongSecret()` / `initializeRuntimeSecrets()`

The startup path generates a replacement secret when a configured secret is absent or weak:

- It uses a hardcoded `SOVEREIGN_DEV_SECRET_SEED` fallback.
- It deterministically derives a secret from the requested name, working directory, seed, and port.
- It assigns the generated value to `process.env` and continues startup.
- Production validation logs a standby warning but does not itself terminate startup.

This is not a safe production secret source. A deterministic fallback is not equivalent to a provider-managed secret and can cause key continuity failures across deployments/configurations. It must not silently replace an existing database encryption or session-signing key.

**Required remediation:** remove self-generated fallback behavior from production startup. Require pre-provisioned secrets from the approved existing secret source; fail closed for affected capabilities when absent. Before any migration, identify the exact current key source and verify that the existing encrypted data is decryptable and backed up. Never rotate, regenerate, print, or commit existing key material as part of this fix.

## P0 — Legacy ledger encryption path can silently downgrade to plaintext

### `server.ts` — `encryptLedgerData()` / `encryptLedgerDataWithKey()`

The legacy ledger encryption helpers:

- Return raw JSON when the key is missing/short.
- Use AES-256-CBC without an authentication tag.
- Catch encryption failures and return plaintext JSON.

This creates a plaintext-downgrade path and does not provide authenticated encryption.

**Required remediation:** inventory every caller and every data file using this legacy format. Keep all existing files untouched during remediation. Implement a separately tested, authenticated-encryption reader/writer with explicit format/version identification and a verified backup/restore plan. Do not rewrite or rotate existing files/keys until decryptability and recovery are proven.

## P0 — Legacy ledger decryption can turn failures into empty ledgers

### `server.ts` — `decryptLedgerData()` / `tryReadLedgerFromDisk()` / `migrateOrResetLedgerFile()`

The legacy decryptor tries hardcoded candidate keys after configured keys, then attempts raw JSON parsing. On failure it returns an empty `{ entries: [] }` object. The migration helper's `migrate` path then writes the resulting ledger back to disk. Its error branch also writes a clean empty ledger after a failed read, with a warning that the file was reset.

Consequently, a wrong/missing key or corrupt/unrecognized encrypted file can be interpreted as an empty ledger and subsequently overwrite the original financial history. The helper also creates a backup best-effort; backup failure does not stop the rewrite.

**Required remediation:**
1. Make decryption failure a hard error; never convert it to an empty ledger.
2. Remove hardcoded candidate keys from the production decryption path.
3. Make migration read-only until decryption, schema validation, and a verified backup all succeed.
4. Require an explicit, separately authorized recovery operation before any reset; normal startup and migration must never reset.
5. Verify all callers/routes of `migrateOrResetLedgerFile()` and disable any destructive path until independently reviewed.
6. Add regression tests using isolated temporary files for wrong key, corrupt ciphertext, failed backup, and interrupted migration. Assert byte-for-byte preservation of the original file in every failure case.

## P1 — Provider health labels are not authenticated health checks

### `server.ts` — `checkProviderHealth()`

For some integrations, the current implementation marks a provider healthy when an API key or account SID merely exists in the environment. This proves configuration presence, not successful authentication or provider availability. A provider health indicator must perform a documented non-mutating authenticated request and report its timestamp, environment, provider request ID, and sanitized error. Configuration, authentication, capability, and readiness must remain separate states.

## Acceptance gates

- [ ] Production secret bootstrap cannot generate deterministic fallback secrets.
- [ ] Existing key sources and recovery path are documented without exposing key values.
- [ ] Legacy ledger read failures cannot become empty ledgers.
- [ ] Legacy ledger migration cannot overwrite the source after failed decryption or failed backup.
- [ ] Plaintext downgrade paths are removed or explicitly isolated to a documented offline migration utility.
- [ ] All callers of the migration/reset helper are inventoried and destructive routes disabled pending review.
- [ ] Provider health is based on authenticated non-mutating provider requests, not environment-variable presence.
- [ ] Regression tests run only against isolated temporary files/databases.
- [ ] No production file, credential, account, balance, or transaction was modified during remediation.

## Operational constraint

Do not deploy this remediation by resetting data, replacing encryption keys, regenerating secrets, or rewriting legacy ledger files. Preserve the original files and key material until a verified recovery plan is proven. Do not claim a passing build, CI run, production deployment, provider connection, or external financial confirmation unless independently observed.
