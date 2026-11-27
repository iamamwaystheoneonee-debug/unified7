# UNIFIED AI Integration Hub

Private, isolated MCP gateway for separately authorized GitHub, Render and Google Drive accounts.

## Status
Initial secure gateway scaffold. The first release provides encrypted account-token storage, independent account records/disconnection, audit events, authenticated MCP over Streamable HTTP, and read-only provider tools. OAuth authorization flows, granular scopes, provider write tools and automated deployment workflows are staged for subsequent implementation; do not treat them as complete.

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
- `HUB_DATABASE_PATH`: optional; defaults to `/var/data/unified-hub.sqlite`

Never commit credentials. Do not reuse UNIFIED7 wallet, ledger, JWT, or encryption secrets.

## Account management
Use an authenticated POST to `/admin/accounts` with provider, label, externalAccountId, token, and scopes. Tokens are encrypted at rest using AES-256-GCM. The response never returns the token. GET `/admin/accounts` lists metadata only. DELETE `/admin/accounts/:id` disconnects that one account and clears its encrypted credential.

## MCP
Connect to `https://YOUR-SERVICE.onrender.com/mcp` using Streamable HTTP and the gateway bearer token. Current tools are read-only provider discovery plus account listing/disconnection. Provider account selection is explicit on every provider tool.

## Security boundaries
- No provider account is implicitly authorized by another.
- No environment-variable values are returned by diagnostics.
- No deployment, environment mutation, repository write, or Drive write tools are exposed in this initial release.
- Admin and MCP endpoints require bearer authentication.
- All account credentials are encrypted at rest; only metadata is returned from account listing.
