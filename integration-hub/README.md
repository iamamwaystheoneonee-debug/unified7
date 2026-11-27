# UNIFIED AI Integration Hub

Private, isolated MCP gateway for separately authorized GitHub, Render and Google Drive accounts.

## Current implementation status
The deployed scaffold provides authenticated Streamable HTTP MCP, provider-specific read-only tools, explicit account selection, encrypted token storage, per-account disconnection, audit events, provider-token verification, and a health endpoint. Provider OAuth authorization flows, ChatGPT OAuth client onboarding, automated tests, and production-grade persistent storage provisioning remain incomplete. Do not connect accounts until the health endpoint reports `accountConnectionsReady: true`.

## Deploy on Render
Create a Docker web service from this repository using:
- Dockerfile path: `integration-hub/Dockerfile`
- Docker context: `integration-hub`
- Branch: `feature/unified-ai-integration-hub` (after review/merge, use main)
- Health check path: `/healthz`
- Persistent disk mount: `/var/data` (required for SQLite account registry/audit persistence)

Required environment variables:
- `HUB_ADMIN_TOKEN`: high-entropy bearer secret for administrative account management and MCP authentication
- `HUB_ENCRYPTION_KEY`: 32 random bytes encoded as 64 hexadecimal characters
- `HUB_DATABASE_PATH`: set to `/var/data/unified-hub.sqlite` when a persistent disk is mounted

Never commit credentials. Do not reuse UNIFIED7 wallet, ledger, JWT, or encryption secrets. The current Render Free service has no persistent disk attached and uses `/tmp`; account creation is intentionally blocked in this state because data would be lost on restart/redeploy.

## Account management
Authenticated POST `/admin/accounts` accepts provider, label, externalAccountId, token, and scopes. The service validates GitHub and Google identity, and verifies Render API token access before storing the credential. Tokens are encrypted at rest using AES-256-GCM. The response never returns the token. GET `/admin/accounts` lists metadata only. DELETE `/admin/accounts/:id` disconnects that one account and clears its encrypted credential.

## MCP
Endpoint: `https://YOUR-SERVICE.onrender.com/mcp`. Current tools:
- `hub_list_accounts`
- `hub_disconnect_account`
- `github_list_repositories`
- `render_list_services`
- `google_drive_search`

Every provider tool requires an explicit account ID. No deployment, environment mutation, repository write, or Drive write tools are exposed.

## Security boundaries
- No provider account is implicitly authorized by another.
- No environment-variable values are returned by diagnostics.
- Admin and MCP endpoints require bearer authentication.
- Account creation fails closed until encryption and durable storage are configured.
- This service is isolated from the UNIFIED7 financial app's ledger, wallets, secrets, and runtime.
