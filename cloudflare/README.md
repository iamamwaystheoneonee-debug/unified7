# UNIFIED7 Cloudflare edge deployment

This Worker is a reversible edge proxy, not a replacement for the existing Node.js application.

## Why this architecture

UNIFIED7 currently runs an Express/Node backend with native SQLite, persistent disk-backed ledger state, and long-running background workers. Those components remain on the existing host. The Worker forwards requests to that origin and does not read or write the ledger itself.

The Worker preserves request paths, query strings, methods, bodies, cookies, and authorization headers. Responses are streamed from the existing origin. Caching is disabled to avoid caching authenticated or financial responses.

## Required setup

1. In Cloudflare, create an API token with permission to deploy Workers for the intended account.
2. In GitHub repository Settings → Secrets and variables → Actions, add:
   - `CLOUDFLARE_API_TOKEN` (secret)
   - `CLOUDFLARE_ACCOUNT_ID` (secret)
   - `UNIFIED7_ORIGIN_URL` (secret; exact active HTTPS URL from the current Render/Railway service dashboard)
3. Deploy the Worker from Actions → Deploy Cloudflare Edge → Run workflow. The workflow stores `UNIFIED7_ORIGIN_URL` as the Worker secret `ORIGIN_URL`, then deploys.
4. Use the generated `workers.dev` URL to test `/_cloudflare/edge-health`, then test login, read-only API health, static assets, authenticated requests, and WebSocket behavior.
5. Only after those tests pass should a Cloudflare DNS/Worker route be considered. Keep the current production DNS and host unchanged until the owner explicitly approves cutover.

Do not guess between historical Render URLs or a Railway URL. The workflow validates that the configured origin is HTTPS but cannot determine which provider URL is currently authoritative.

## Safety boundaries

- No database migration, database copy, ledger reset, key rotation, credential replacement, or background-worker relocation.
- No automatic production DNS route is configured by this change.
- The existing backend remains authoritative.
- The edge health endpoint proves only that the Worker is responding; it does not prove that the origin or financial integrations are healthy.
- Do not expose the Worker to users until `ORIGIN_URL` is configured and the origin is verified.
