# UNIFIED7 Hosting Account Inventory (2026-11-28)

This inventory is based on a live read-only Render workspace inspection and repository file inspection. It is a snapshot, not a health certification.

## Render workspace services
| Service | Branch | Runtime | Plan | Suspension state | URL |
|---|---|---|---|---|---|
| unified7 | main | Node | Free | Not suspended | https://unified7-wszf.onrender.com |
| unified-ai-integration-hub | feature/unified-ai-integration-hub | Docker | Free | Not suspended | https://unified-ai-integration-hub.onrender.com |
| UNIFIED6 PR #1 | hardening/evidence-based-hardware-and-secrets-ui | Node | Free | Not suspended | https://unified6-pr-1.onrender.com |
| UNIFIED6 | main | Node | Free | Not suspended | https://unified6-10v1.onrender.com |

## UNIFIED7 service configuration observed
- Service ID: srv-dandh86gekts738k9tpg
- Region: Oregon
- Auto deploy: enabled, commit trigger
- Current branch: main
- Render service settings report build command `bun install` and start command `bun run start`.
- Repository `render.yaml` instead declares `./render-build.sh` and `npm start`, and contains repeated disk declarations. This is configuration drift. Do not sync or change deployment configuration until the current service and ledger disk settings are reconciled and owner-approved.
- The live service is marked not suspended, but this is not proof of application health, data durability, or successful latest deployment.

## Database resources
- Render Postgres inventory returned: no instances found.
- The project ledger currently uses the JSON-backed `src/db/ledger.ts` implementation. The owner-controlled PostgreSQL schema in `ops/database/postgres-schema.sql` is design-only.
- No DB creation, migration, disk change, or data modification was performed.

## Safety actions
- No secrets or credential values are reproduced here.
- Do not create a paid resource or make service configuration changes without explicit owner approval.
- Preserve the current ledger and wallet state; investigate configuration drift in a separate review before modifying deployment.

## Current cross-service reconciliation — 2026-12-26

Live Render MCP workspace inventory is the operational source for resource identity. The earlier table above is historical.

| Existing service | Resource ID | Source | Latest deploy state (observed) | Coordination role |
|---|---|---|---|---|
| unified7 | srv-dandh86gekts738k9tpg | unified7 main, Docker | update_failed, dep-dcnt6mu8bjmc738gkbn0 | Canonical app and ledger startup |
| unified-ai-integration-hub | srv-dc4s31sipgvc738p40ig | unified7 feature/unified-ai-integration-hub, Docker | live, dep-dcg4hhs0916s739ntbhg | Separate authorized integrations gateway |
| UNIFIED6 | srv-daakaq1srm7s73f6oamg | whenwerisee-spec/UNIFIED6 main, Node | build_failed, dep-dand8n3m8hqs73auhkeg | Legacy reference; preserve |
| UNIFIED6 PR #1 | srv-dc29r695efls73dumfn0 | whenwerisee-spec/UNIFIED6 hardening/evidence-based-hardware-and-secrets-ui, Node | build_failed, dep-dc4qbci9lscs73em9980 | Legacy preview; preserve |

Workspace: tea-daak1pss728c738k7vag. Project "My project" contains the unified7 and both UNIFIED6 services in environment evm-daakaq6k1f9s73ao9tr0. The hub is in the same workspace but its live service metadata does not report a project environment. It is deployed at commit aba5576f7f16f216c01c8df996397499c36fbae7; do not assume it follows main. Unified7 auto-deploys after checks; the hub and legacy services auto-deploy on their configured branch commits.

### Existing integration contract

The integration hub exposes /healthz and its OAuth-protected /mcp endpoint. Both Avery worker modes and the keepalive reuse the existing shared readiness observation. HTTP 200 or a live deployment alone is not account readiness: require credentialsConfigured, durableStorage, databaseReady and accountConnectionsReady all true. Direct environment-key inventory showed HUB_PUBLIC_URL on the hub; DATABASE_URL, HUB_ADMIN_TOKEN and HUB_ENCRYPTION_KEY were not listed directly. Linked group values are not exposed by this tool, so their absence is not established. Current hub readiness and actual account links remain unverified; do not reconnect, reset, copy wallet credentials or widen OAuth grants based on deployment status.

The current repository render.yaml still describes a different Node service name, legacy service ID and disk settings. Do not apply that blueprint against the existing Docker service or create duplicative services. The canonical app has the PostgreSQL schema but the restored ledger singleton remains missing. Keep the hub's token storage and auth isolated from financial ledger data; coordinate through authorized interfaces, not shared signing keys or a shared credential store. No service, env group, credential, database or deployment was changed in this inventory update.

## All-service Render reconciliation — 2026-12-26

See [hosting account inventory](../hosting/ACCOUNT_INVENTORY.md#current-cross-service-reconciliation--2026-12-26) for the existing four service identities, deployment states, project membership, branch mapping and role boundaries. Treat these as one coordinated release record; don't create duplicate services or collapse the hub's credentials and financial ledger. The shared infrastructure/keepalive readiness check now verifies the actual hub account-connection flags rather than root HTTP success. The live hub deployment is not proof of linked accounts. The main service still fails POSTGRES_LEDGER_RESTORE_REQUIRED; keep the existing restoration gate and manually reviewed release sequencing. Current service targets and linked environment group values are not fully verified.

## Native database connectivity repaired — 2026-12-26 15:05 UTC

Direct device inspection confirmed the existing Termux DATABASE_URL targeted the same Neon production endpoint and database neondb, but used the pooled hostname. Neon endpoint metadata showed the read-write compute active with pooler disabled. An isolated read-only test changing only the hostname to the direct endpoint returned SELECT 1 = 1, current database = neondb, ledger rows = 0. The native ignored .env was then corrected atomically with a mode-0600 local backup in a private directory; credentials, TLS mode, database, backend selection and running server were preserved. Post-change psql read succeeded again; local healthz returned HTTP 200, HEAD bd2dcf75 and 32 working-tree changes were unchanged; git diff --check passed. No production data was modified.

Fetched current main d62e8eb5 and account-preflight branch 41b43ee3 without touching the native worktree. Native committed history diverges 14 local / 28 upstream commits; merge preview submitted, pending. Preserve all uncommitted work rather than reset or force pull.

Remaining actual gate: the reachable production database still has zero ledger rows. Native existing-account email/ID and admin email are not configured in .env; do not infer them or assume the candidate is complete. Use independently verified account binding and archive provenance before restoring. The production service already connects via explicit libpq, so this local transport correction alone does not resolve Render startup.
