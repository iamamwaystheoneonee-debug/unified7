# First-time setup checklist

The service can be deployed without secrets, but it deliberately refuses account linking until all durable-storage and credential checks pass.

## 1. Provision a durable PostgreSQL database
1. Connect the Supabase integration in ChatGPT, or create a Supabase project directly at https://supabase.com/dashboard.
2. Create a dedicated project/database for this integration hub. Do not reuse the UNIFIED7 financial application's database.
3. In Supabase, open **Project Settings → Database → Connection string** and copy a TLS-enabled PostgreSQL URI.
4. Keep the database password private. Do not paste it into this chat or commit it to Git.

Supabase Free can pause after a period of inactivity and does not include automatic database backups. The repository includes an eight-hour keepalive workflow that starts after the feature branch is merged; it does not provide a production SLA. Export or back up the database separately.

## 2. Add Render environment variables
Open the [integration hub Render service](https://dashboard.render.com/web/srv-dc4s31sipgvc738p40ig) → **Environment** and add these values:

| Key | Value |
|---|---|
| `DATABASE_URL` | Supabase TLS-enabled PostgreSQL connection URI |
| `HUB_ADMIN_TOKEN` | A new random secret, at least 32 random bytes |
| `HUB_ENCRYPTION_KEY` | A separate 32-byte random key, exactly 64 hexadecimal characters |
| `HUB_PUBLIC_URL` | `https://unified-ai-integration-hub.onrender.com` |

Generate two different secrets locally; for example:
```sh
openssl rand -hex 32
openssl rand -hex 32
```
Use one output as `HUB_ADMIN_TOKEN` and the other as `HUB_ENCRYPTION_KEY`. Never reuse UNIFIED7 signing keys, wallet keys, JWT secrets, or ledger encryption keys. Do not send these values in chat.

Save the variables. Render will redeploy. On startup the service creates the PostgreSQL tables automatically.

## 3. Verify readiness
Open:
- `https://unified-ai-integration-hub.onrender.com/healthz`

Proceed only when all of these are true:
- `credentialsConfigured: true`
- `durableStorage: true`
- `databaseReady: true`
- `accountConnectionsReady: true`

If any is false, do not connect provider accounts. Check the Render deploy logs and PostgreSQL connection URI.

## 4. Connect provider accounts
Open `https://unified-ai-integration-hub.onrender.com/admin`, enter the Render `HUB_ADMIN_TOKEN`, and connect each provider account separately. Use provider-issued tokens with the minimum permissions needed. The owner console checks provider token access and (for GitHub/Google) account identity, encrypts the token, and never saves it in browser storage. Important: the optional scope labels are informational only and are not independently verified. Use provider-specific least privilege: GitHub fine-grained PAT with Metadata: read-only limited to the repositories needed; Render scoped API key restricted to the Services read permission and without environment-variable or secret-file read access; Google Drive with `drive.metadata.readonly` plus `openid`, `email`, and `profile` for identity. Render supports per-workspace scoped keys and resource-level permissions; avoid classic keys and broad presets that expose secrets. The hub's implemented provider operations are read-only, but scope labels entered in the console remain informational and are not independently verified.

## 5. Connect ChatGPT
Use the MCP server URL:
`https://unified-ai-integration-hub.onrender.com/mcp`

The server publishes OAuth discovery metadata, uses authorization code + PKCE, and grants the `mcp:read` scope by default. Complete the owner-consent page in the browser and select only the provider accounts this ChatGPT connection may access. The server stores grants per OAuth client and checks the client/account pair for every provider tool call. Accounts connected later are not automatically granted; the owner must reconnect/re-consent and select them. Verify the connector lists only its approved accounts and cannot access an unselected account by substituting another account ID.

Account disconnect remains in the owner console. Repository writes, deployments, environment changes, and Drive writes are intentionally not exposed.
