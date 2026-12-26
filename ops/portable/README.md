# UNIFIED7 portable platform

This branch prepares a self-hosted application and a separately gated Google Cloud deployment. Local validation uses an isolated development database and synthetic records. It does not read or migrate the live Render ledger, configure live provider credentials, or create cloud resources.

## 1. Requirements

- Node.js 22 and npm
- Docker Engine or Docker Desktop with Docker Compose v2
- Linux shell or Windows PowerShell
- For Google Cloud: Terraform 1.6+, authenticated Google ADC, an immutable image digest, Secret Manager secret IDs, and explicit cost approval

## 2. Install an isolated local environment

Run from the repository root (the npm commands work from Windows, macOS, and Linux):

```sh
npm run portable:install
```

The equivalent direct launchers are `./ops/portable/manage.sh install` on Linux/macOS and `.\ops\portable\manage.ps1 install` in Windows PowerShell.

The installer checks Node.js 22+, Docker Compose v2, and a running Docker engine before deployment. It creates `ops/portable/.portable.env` with generated database, ledger, session, and Ed25519 trust-signing secrets plus the owner email; secret values are not printed. Keep that file out of source control and preserve it for recovery. Existing configuration is validated and retained; if it is incomplete, installation stops rather than replacing secrets. If the configuration is missing but the managed PostgreSQL volume already exists, installation also stops so it cannot generate replacement keys for an existing encrypted ledger. On Unix the configuration is restricted to the current user; on Windows it is restricted to the current user, SYSTEM, and local Administrators.

Installation builds the app image, starts PostgreSQL, applies the idempotent Trust Mesh schema in a single transaction, starts the app and backup worker, then checks `/api/health` until PostgreSQL-backed readiness succeeds or a timeout is reached. It does not insert sample balances or connect to production.

The installer does not overwrite an existing `.portable.env` or Docker database volume. Keep using the same portable directory and its existing encryption/session keys when reopening an installation. For an existing encrypted ledger archive, verify it first, ensure `PORTABLE_LEDGER_KEY` in `.portable.env` matches the archive's original encryption key, and restore it into the empty local database before starting the application:

Place the archive in `ops/portable/archives`; these commands take its filename, not a path.

```sh
npm run portable -- verify ARCHIVE.json
npm run portable -- restore ARCHIVE.json
npm run portable:up
```

Restore refuses to overwrite an existing ledger. Do not initialize a synthetic ledger on a database intended for real data.

For a brand-new development database only, initialize an explicitly synthetic empty ledger, then start the application:

```sh
npm run portable:init-synthetic
npm run portable:up
```

The synthetic initializer creates empty collections only; it does not create sample balances or transactions. It is explicitly gated and refuses to replace an existing ledger. `portable:up` starts one application writer and one isolated backup worker; application schedulers stay disabled to prevent duplicate or money-moving jobs. The application listens on localhost by default.

On an existing Compose deployment, use `npm run portable:update` to rebuild and restart the application, including pulling updated base images. Use `npm run portable:repair` to rebuild from local source without pulling base images. `up` reconciles existing services without rebuilding. These operations preserve the named database volume and do not run destructive database operations. All three wait for PostgreSQL, apply the Trust Mesh schema in a single transaction before starting the app and backup worker, and verify `/api/health`.

## 3. Back up and restore

Management commands:

- `backup FILE.json` creates an encrypted archive exclusively (it will not overwrite an existing file).
- `verify FILE.json` checks the SHA-256 checksum, decrypts the data, validates the expected ledger collections, and reports record counts.
- `restore FILE.json` inserts into an empty database and refuses to overwrite an existing ledger.

The archive contains encrypted ledger ciphertext and its checksum. Keep the original encryption key in the existing secure configuration; the archive cannot be decrypted without the matching key. Copy a verified encrypted archive to an independently managed off-host destination. The included backup worker writes periodic local archives and prunes them after 28 days, but no off-host destination is configured by default.

### Guarded existing-account production recovery

The runtime-only CLI also provides an operator audit and import path. Use the existing authenticated direct PostgreSQL configuration and original encryption key, with the same existing-account email/ID and finance safety flags that Render uses. Keep the original archive and the approval file outside Git and public storage. Do not use an inventory or an automatically-generated approval as proof of completeness.

The operator must independently reconcile the entire source, record counts and expected account with the original records, then approve an exact destination. The private approval file has format `unified7-approved-recovery-v1`, `originalSourceReconciled: true`, the approved ciphertext `sha256`, `counts` (all five existing ledger collections), and `target` (explicit direct `host`, `port` as string, `database`, `role`). It contains no credentials. The remote connection must use `sslmode=verify-full`; pooled endpoints and alternate libpq targets are rejected. Automatic payout remains disabled. Existing key/account values are not replaced.

From a reviewed checkout, bundle the CLI with `node_modules/.bin/esbuild ops/portable/ledger-tool.ts --bundle --platform=node --format=cjs --outfile=dist/ledger-tool.cjs`. In the Render Docker image it is located only at `/app/runtime/ledger-tool.cjs`, not in web assets. With the existing environment loaded securely and private archive and approval paths supplied, run:

```sh
node dist/ledger-tool.cjs plan-account-restore /private/original.archive.json /private/approved.json
node dist/ledger-tool.cjs restore-account /private/original.archive.json /private/approved.json
```

The plan is read-only; it requires archive checksum, decryption, exact existing-account binding and approved counts/target. Restore inserts only into an empty singleton, refuses a conflicting existing record, and validates the exact encrypted readback and account binding afterward. Re-running with the identical archive returns `ALREADY_MATCHED` without modifying it. A failed/ambiguous command requires read-only reconciliation before any retry. Do not claim production restored or enable finance until the existing runtime account check passes with the Render environment and restart persistence has been verified. Never put real archives, approvals, credentials or encryption keys into CI.

### Recovery rehearsal

Before relying on a backup, rehearse recovery with a disposable local PostgreSQL database and synthetic records. The test only accepts a `unified7_portable_test` database name and an explicitly configured loopback `PGHOST` (`localhost`, `127.0.0.1`, or `::1`); do not point it at a shared or production service. Start with that test database empty:

```sh
npm run portable:test-postgres
```

The test verifies encrypted archive checksums and keys, rejects tampering, restores to a separate disposable database, and confirms that attempted restores cannot replace existing encrypted records. It drops the separate restore database afterward, but leaves the primary test database populated; recreate that disposable database before rerunning. For an operator recovery, first verify the archive and confirm the configured ledger key is the original key, then restore only into an empty, isolated PostgreSQL target before starting the application. Do not initialize a synthetic ledger on that target.

## 4. PostgreSQL persistence

The compatibility adapter stores the existing serialized ledger snapshot encrypted in PostgreSQL and uses a compare-and-swap revision. A conflicting writer or lost acknowledgement fences the process until restart. Use one application writer until concurrency behavior is redesigned and validated. Accordingly, the portable deployment runs one app instance and one backup process; it does not start a 100-process pool. The repository’s 100-builder proposal defines roles, not runnable agents. A separate agent runtime needs a durable job queue, isolated workspaces, model and GitHub credentials, monitoring, security review, and approved compute budget.

This is a persistence bridge for the existing synchronous ledger API, not a normalized relational migration. Before production use, validate transaction semantics, workload and performance, recovery, and consistency with every subsystem that reads or writes ledger state. The local SQL schema initializes an empty database; production data must be restored and validated separately in isolation before enabling the runtime.

## 5. Prepare Google Cloud

Terraform under `terraform/` defines Cloud SQL PostgreSQL 16 with point-in-time recovery, Secret Manager access, a least-privilege runtime service account, and an optional Cloud Run service. Cloud Run is disabled by default with `runtime_enabled = false`.

The untracked `portable.tfvars` must specify the project, region, owner email, immutable image digest, and names of existing session and encryption secrets. Configure encrypted remote Terraform state before shared or production use.

1. Run `gcp-plan` and review the complete plan and estimated costs.
2. Obtain approval for the project, costs, image, security review, database initialization, and recovery plan.
3. Only then may an operator set `PORTABLE_ALLOW_CLOUD_APPLY=yes` and run `gcp-apply`. The script also requires typing the exact configured project ID.

The installer and CI do not provision cloud resources. No cloud apply has been performed by this branch.

## 6. Build a portable ZIP

After changes are reviewed and committed, run `npm run portable:package`. The packager rejects a dirty worktree and creates `dist/unified7-portable.zip` from the committed Git tree. It omits Git metadata, local environment files, credentials, archives, and production records.

## 7. Installer validation

Run `npm run portable:test-installer` for focused static checks of preflight requirements, secret preservation, repair/update actions, health verification, and non-destructive Compose operations. Also run `node --check ops/portable/manage.mjs` and `npm run lint` when dependencies are available. Live installation still requires Docker Engine and Compose v2; this repository does not claim clean-machine install validation or a signed installer artifact.

## 8. Integrations and production gates

### UNIFIED7 Connect trust receipts

`/.well-known/u7-connect.json` advertises the read-only Connect API and its JWKS. An owner creates an app key after MFA, selects an exact HTTPS audience origin, and grants only `profile:read`, `wallets:read`, and `transactions:read`. The app calls `POST /api/v1/trust/receipt` with that bearer key to receive an Ed25519-signed JWT valid for five minutes. The receiving app verifies the signature from the JWKS and must match its own origin to `aud`. Revoking or expiring the underlying key prevents further receipts. The receipt asserts that UNIFIED7 issued that scoped grant; it is not an independent accreditation of the receiving site and cannot approve financial transactions.

Hosted deployments must store `U7_TRUST_SIGNING_PRIVATE_KEY_BASE64` in Secret Manager and inject it only into the application service. Keep the public JWKS available. The current implementation publishes one signing key; rotate only after planning for JWKS cache refresh and expiry of receipts signed by the previous key.

The Coinbase connector uses a separate `COINBASE_READONLY_API_KEY_ID` and `COINBASE_READONLY_API_SECRET_RAW` stored in the application secret manager. It checks Coinbase's `key_permissions` endpoint and refuses to connect unless the provider reports `can_view=true`, `can_trade=false`, and `can_transfer=false`; it then reads account balances without persisting them. Do not use the existing general Coinbase trading key for this connector.

Financial providers, card issuance, Google Pay tokenization, and blockchain transactions need provider-backed credentials, account authorization, and verified settlement or on-chain evidence. A UI status or local ledger value is not proof of a provider balance or completed transaction. This branch does not issue cards, charge payment methods, mint tokens, transfer assets, or submit live blockchain transactions.

The repository has an Aave V3 read-only account adapter, not a write adapter, and no first-party Solidity/Vyper contract source or contract deployment configuration. This packaging work does not create an asset contract or establish an issuer relationship.

Production ledger migration, live provider qualification, an off-host backup destination, security review, load testing, Terraform validation, deployment, and cutover remain separate gates. The existing production instance and PR #207 remain untouched.
