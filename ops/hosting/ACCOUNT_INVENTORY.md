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
