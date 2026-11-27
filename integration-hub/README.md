# UNIFIED AI Integration Hub

Private, isolated MCP gateway for separately authorized GitHub, Render and Google Drive accounts.

## Current implementation status
The deployed scaffold provides authenticated Streamable HTTP MCP, provider-specific read-only API operations, explicit account selection, encrypted token storage, per-account disconnection, audit events, provider identity/token-access checks, and a health endpoint. MCP OAuth 2.1 authorization-code flow with PKCE, dynamic client registration, owner consent, short-lived bearer tokens, rotating refresh tokens, token-family revocation, and automated security tests are now implemented. Provider OAuth authorization flows (GitHub/Google), and production-grade persistent storage provisioning remain incomplete. Do not connect accounts until the health endpoint reports `accountConnectionsReady: true`.

## Deploy on Render
See [SETUP.md](./SETUP.md) for the secure first-time PostgreSQL, secrets, account-linking, and ChatGPT connector checklist.

Create a Docker web service from this repository using:
- Dockerfile path: `integration-hub/Dockerfile`
- Docker context: `integration-hub`
- Branch: `feature/unified-ai-integration-hub` (after review/merge, use main)
- Health check path: `/healthz`
- PostgreSQL connection: set `DATABASE_URL` to a durable managed Postgres connection string (Supabase Postgres is supported)

Required environment variables:
- `HUB_ADMIN_TOKEN`: high-entropy bearer secret for administrative account management and MCP authentication
- `HUB_ENCRYPTION_KEY`: 32 random bytes encoded as 64 hexadecimal characters
- `DATABASE_URL`: TLS-enabled PostgreSQL connection string from the database provider
- `DATABASE_SSL`: optional; set to `disable` only for a trusted private network (default verifies TLS certificates)
- `HUB_PUBLIC_URL`: public HTTPS service origin used as the OAuth issuer (defaults to the current Render service URL)

Never commit credentials. Do not reuse UNIFIED7 wallet, ledger, JWT, or encryption secrets. The current Render Free service has no database configured. Account creation and OAuth client registration remain blocked until `DATABASE_URL` is set and the database schema initializes. A low-frequency GitHub Actions keepalive workflow pings `/healthz` every eight hours after this branch is merged; it wakes the free web service periodically and issues a lightweight database readiness query, but does not make Render Free always-on. The PostgreSQL database holds account records, encrypted provider tokens, OAuth clients/tokens, and audit events. Do not use Render local filesystem storage for this data. Supabase Free projects can pause after seven days of low activity and do not include automatic database backups; the keepalive reduces inactivity risk but is not a substitute for backups or a production SLA.

## Account management
Owner console: `/admin`. The owner enters the Render admin credential in the browser; it is held in page memory only and sent in an Authorization header. The console lists accounts, verifies and connects provider tokens, and disconnects one selected account. Provider tokens are not saved in browser storage.

Authenticated POST `/admin/accounts` accepts provider, label, externalAccountId, token, and scopes. The service validates GitHub and Google identity, and verifies Render API token access before storing the credential. It does not independently attest the provider token's full permission set. The submitted `scopes` values are informational metadata only and must not be treated as verified authorization. Provider calls implemented by this service use read-only HTTP operations; use provider-issued read-only credentials wherever supported. Render API credentials may be broader than read-only, so protect them accordingly. Tokens are encrypted at rest using AES-256-GCM. The response never returns the token. GET `/admin/accounts` lists metadata only. DELETE `/admin/accounts/:id` disconnects that one account and clears its encrypted credential.

## MCP
Endpoint: `https://YOUR-SERVICE.onrender.com/mcp`. OAuth discovery and dynamic client registration are served from the service root. The owner must complete the consent screen with the hub admin credential. Access tokens expire after one hour; rotating refresh tokens expire after 30 days. Both are stored hashed and linked by a token-family identifier, so revoking either token revokes the whole family. Current tools:
- `hub_list_accounts`
- `github_list_repositories`
- `render_list_services`
- `google_drive_search`

Every provider tool requires an explicit account ID, and the server checks that the authenticated OAuth client has an owner-approved grant for that exact account. The OAuth consent screen requires the owner to select the accounts this client may see; unselected accounts and accounts connected later are denied by default. Re-consenting replaces that client's account allowlist. Account disconnection remains an owner-authenticated admin action and is not exposed as a general MCP tool. No deployment, environment mutation, repository write, or Drive write tools are exposed.

## Security boundaries
- Provider account grants are bound to the OAuth client ID; every tool lookup enforces the client/account pair server-side.
- New accounts are denied to existing OAuth clients until explicitly granted by the owner.
- No environment-variable values are returned by diagnostics.
- Admin and MCP endpoints require bearer authentication.
- Per-IP request throttles protect account-management, OAuth, and MCP routes. They are process-local and are not a substitute for distributed edge rate limiting on a multi-instance deployment.
- Account creation fails closed until encryption and durable storage are configured.
- Scope labels supplied during account linking are informational only; they are not treated as provider-verified permissions.
- The implemented provider operations are read-only requests, but that does not prove a stored credential itself is read-only or incapable of writes elsewhere.
- This service is isolated from the UNIFIED7 financial app's ledger, wallets, secrets, and runtime.
