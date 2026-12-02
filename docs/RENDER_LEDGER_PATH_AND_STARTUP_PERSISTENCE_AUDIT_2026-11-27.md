# Render ledger path and startup persistence audit — 2026-11-27

## Scope

Static inspection of `render.yaml`, `server.ts`, `start.cjs`, `src/db/ledger.ts`, and `src/lib/transactional-ledger.ts`. No production runtime, mounted disk, environment values, or financial data were accessed.

## Finding 1 — Render's declared ledger path is not the primary relational ledger path

The Render Blueprint declares `LEDGER_DB_PATH=/data/ledger.sqlite`. The server imports `db` from `src/db/ledger.ts` as its primary relational database. That module selects its file using `SOVEREIGN_DB_FILE_PATH`, otherwise defaults to `<process.cwd()>/src/db/database.json`. It does not read `LEDGER_DB_PATH`.

The same `LEDGER_DB_PATH` is read by `src/lib/transactional-ledger.ts`, a separate sql.js-backed ledger engine. Repository search found only limited explicit use of `TransactionalLedgerEngine.init()` / `recordTransaction()`, not evidence that this engine replaces the primary `db` used by the server.

**Implication:** the Render disk variable does not, by itself, prove that the server's primary relational wallet/transaction store is persisted on `/data`. Runtime configuration must explicitly bind the primary database path to the persistent mount, but must not be changed until the actual mounted data file and backup are verified. Do not point a running service at a new empty path.

## Finding 2 — primary ledger has a hard-coded decryption fallback and plaintext fallback

In `src/db/ledger.ts`, load selects `SOVEREIGN_DB_ENCRYPTION_KEY`, then `SOVEREIGN_ENCRYPTION_KEY`, then a hard-coded fallback string. If decryption returns null, it attempts to parse the same file as plaintext JSON. In `save()`, encryption is used only when an environment key exists; otherwise it writes plaintext JSON.

This creates ambiguous format/key handling. A wrong key, damaged ciphertext, or unexpected file format should not be treated as a reason to silently try plaintext. A missing encryption key must not result in plaintext writes for a production financial store.

**No key changes or decryption attempts were made.** Existing encryption keys and stored data must be preserved. Remediation requires an explicit, backed-up, format-aware migration plan and tests against copies only.

## Finding 3 — the secondary SQL.js ledger can replace a corrupt/unreadable active file with a new empty database

In `src/lib/transactional-ledger.ts`:
- If reading the configured file throws, the code logs a warning and continues with no loaded file buffer.
- If the SQLite image fails to open or is judged malformed, it renames the active file to a timestamped `.corrupt.*` name and initializes a new empty database.
- It then calls `persistToDisk()`, which writes the newly initialized database to the configured active path.

The rename preserves a file copy in the same directory, but the live configured path is replaced by a new database. This is not a safe recovery policy for financial state. It can turn a recoverable read/format problem into apparent empty-ledger startup. It also does not establish an independently verified backup or restore.

**Do not invoke this initialization against production data as a diagnostic.** A safe repair should fail closed on corrupt/unreadable existing state, preserve the original file in place, require explicit recovery authorization, and verify a restored copy before switching paths.

## Finding 4 — startup wrapper may trigger a build at runtime

`start.cjs` checks for `dist/server.cjs` and `dist/index.html`; if either is absent, it synchronously invokes `npm run build` before requiring the server bundle. The wrapper itself exits if that build fails. This creates a second build path during startup in addition to the configured Render build command. It may lengthen cold starts or obscure whether the deploy artifact was complete. It is a candidate for the startup-failure investigation, but cannot be declared the cause without the actual Render deploy/startup logs.

## Finding 5 — duplicate disk keys in the Blueprint

The inspected `render.yaml` repeats the same `disk:` mapping three times with the same disk name, mount path, and size. YAML mappings should not repeat the same key. Parser behavior may vary; this should be normalized to one disk declaration after validating the Render Blueprint schema. No Blueprint validation or deployment was run.

## Safe next steps

1. Obtain the actual Render startup/deploy failure logs and the service's current environment-variable *names and non-secret values*; do not expose secret values.
2. Read-only inspect which primary relational file currently contains the live data and verify its size, format, modification time, and backup/restore path. Never infer that `/data/ledger.sqlite` is the primary database merely because the Blueprint declares it.
3. Trace all production consumers of the primary `db` and the secondary `TransactionalLedgerEngine`; determine whether they are separate ledgers and how reconciliation is performed.
4. Correct the configured path only after proving the intended existing file is present on the persistent mount and a verified restorable backup exists.
5. Change corruption handling to fail closed rather than replace active state. Test recovery behavior only against disposable copies.
6. Validate the Blueprint and startup artifact in a non-production branch/build environment; do not run production database initialization as a test.

## Verification status

- Static source and Blueprint inspection: completed.
- Actual Render environment/runtime file path: not verified.
- Existing mounted files, file format, backup/restore: not accessed.
- Render logs, Blueprint validation, build, tests, deployment: not run.
- Production ledger, wallet, secrets and credentials: unchanged.
