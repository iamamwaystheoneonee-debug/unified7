# UNIFIED7 portable platform

This branch prepares a self-hosted application and a separately gated Google Cloud deployment. Local validation uses an isolated development database and synthetic records. It does not read or migrate the live Render ledger, configure live provider credentials, or create cloud resources.

## 1. Requirements

- Node.js 22 and npm
- Docker Engine or Docker Desktop with Docker Compose v2
- Linux shell or Windows PowerShell
- For Google Cloud: Terraform 1.6+, authenticated Google ADC, an immutable image digest, Secret Manager secret IDs, and explicit cost approval

## 2. Install an isolated local environment

Run from the repository root. Node.js 22+, Docker, Docker Compose v2, and a running Docker engine are checked automatically before installation:

| Platform | Command |
| --- | --- |
| Linux | `./ops/portable/manage.sh install` |
| Windows | `./ops/portable/manage.ps1 install` |

The installer creates `ops/portable/.portable.env` with generated database, ledger, session, and Ed25519 trust-signing secrets plus the owner email. It does not print secret values. On Unix it restricts the file to the current user; on Windows it removes inherited ACL entries and grants access to the current user, SYSTEM, and local Administrators. Keep the file out of source control and preserve it for recovery. Existing configuration is validated and retained; if it is incomplete, installation stops rather than replacing secrets. Installation builds the app image, starts PostgreSQL, applies the idempotent Trust Mesh schema, starts the app and backup worker, then checks `/api/health`.

For development only, initialize an empty ledger in this isolated database:

| Platform | Command |
| --- | --- |
| Linux | `./ops/portable/manage.sh init-synthetic` |
| Windows | `./ops/portable/manage.ps1 init-synthetic` |

Then run `up`. This starts one application writer and one isolated backup worker; application schedulers stay disabled to prevent duplicate or money-moving jobs. The application listens on localhost by default. The synthetic initializer creates empty collections only; do not use it against a production database.

On an existing Compose deployment, use `update` to rebuild and restart the application. `up` starts/reconciles existing services without rebuilding. `repair` rebuilds the app from the local source and reconciles services without pulling a new base image. These commands preserve the named database volume and do not run destructive database operations. All three wait for PostgreSQL, apply the Trust Mesh schema in a single transaction before starting the app and backup worker, and check `/api/health`.

## 3. Back up and restore

Management commands:

- `backup FILE.json` creates an encrypted archive exclusively (it will not overwrite an existing file).
- `verify FILE.json` checks the SHA-256 checksum, decrypts the data, validates the expected ledger collections, and reports record counts.
- `restore FILE.json` inserts into an empty database and refuses to overwrite an existing ledger.

The archive contains encrypted ledger ciphertext and its checksum. Keep the original encryption key in the existing secure configuration; the archive cannot be decrypted without the matching key. Copy a verified encrypted archive to an independently managed off-host destination. The included backup worker writes periodic local archives and prunes them after 28 days, but no off-host destination is configured by default.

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

Run `npm run portable:test-installer` for static checks of the supported installer actions, secret-preservation rules, health check, and non-destructive Compose operations. Also run `node --check ops/portable/manage.mjs`. A live install requires Node 22+, Docker Compose v2, a running Docker engine, and a supported host; those services are not available in every development environment. This repository does not claim a clean-device install validation or signed installer artifact.

## 8. Integrations and production gates

### UNIFIED7 Connect trust receipts

`/.well-known/u7-connect.json` advertises the read-only Connect API and its JWKS. An owner creates an app key after MFA, selects an exact HTTPS audience origin, and grants only `profile:read`, `wallets:read`, and `transactions:read`. The app calls `POST /api/v1/trust/receipt` with that bearer key to receive an Ed25519-signed JWT valid for five minutes. The receiving app verifies the signature from the JWKS and must match its own origin to `aud`. Revoking or expiring the underlying key prevents further receipts. The receipt asserts that UNIFIED7 issued that scoped grant; it is not an independent accreditation of the receiving site and cannot approve financial transactions.

Hosted deployments must store `U7_TRUST_SIGNING_PRIVATE_KEY_BASE64` in Secret Manager and inject it only into the application service. Keep the public JWKS available. The current implementation publishes one signing key; rotate only after planning for JWKS cache refresh and expiry of receipts signed by the previous key.

The Coinbase connector uses a separate `COINBASE_READONLY_API_KEY_ID` and `COINBASE_READONLY_API_SECRET_RAW` stored in the application secret manager. It checks Coinbase's `key_permissions` endpoint and refuses to connect unless the provider reports `can_view=true`, `can_trade=false`, and `can_transfer=false`; it then reads account balances without persisting them. Do not use the existing general Coinbase trading key for this connector.

Financial providers, card issuance, Google Pay tokenization, and blockchain transactions need provider-backed credentials, account authorization, and verified settlement or on-chain evidence. A UI status or local ledger value is not proof of a provider balance or completed transaction. This branch does not issue cards, charge payment methods, mint tokens, transfer assets, or submit live blockchain transactions.

The repository has an Aave V3 read-only account adapter, not a write adapter, and no first-party Solidity/Vyper contract source or contract deployment configuration. This packaging work does not create an asset contract or establish an issuer relationship.

Production ledger migration, live provider qualification, an off-host backup destination, security review, load testing, Terraform validation, deployment, and cutover remain separate gates. The existing production instance and PR #207 remain untouched.
