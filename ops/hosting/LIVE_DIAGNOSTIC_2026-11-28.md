# UNIFIED7 live diagnostic snapshot — 2026-11-28

Read-only inspection of Render service `srv-dandh86gekts738k9tpg`.

## Deploy
- Latest deployment: `dep-dc52m53bc2fs73afm540`
- Commit: `0dc7a0d6737a78db896c176508512bd665440764` — “Register connected wallets for unified asset sync”
- Build status: succeeded
- Deploy status: live/succeeded
- Started: 2026-11-28 01:15 UTC
- Finished: 2026-11-28 01:17 UTC

## Startup observations
Logs show server on port 10000, production mode; Interac gateway initialized; unauthenticated Wise balance socket disabled; asset sync worker scheduled at 15-minute interval; snapshot path logged as `/data/unified7-asset-snapshots.enc`; SQLite vault schema initialization succeeded.

## Asset-sync limitation observed
A worker cycle reported `UNIFIED_ASSET_SYNC_NO_AUTHENTICATED_USERS` and retained the previous snapshot. This is a truthful fail-safe (it did not overwrite the prior snapshot with an empty result), but it means this log does **not** prove a successful owner-authenticated live wallet scan. The next diagnostic should identify whether owner session/address registrations are available to the worker, without exposing private keys or secrets.

## Process event
A log later reports a start script received SIGTERM (“Polite quit request”). Treat this as a termination/restart signal, not evidence by itself of a crash. Correlate with Render events and deploy history.

## Confirmed boundaries
- This is evidence of a successful deployment and startup, not a full application health or external financial settlement check.
- No wallet transaction was signed/broadcast.
- No ledger migration, database creation, service configuration change, or restart was performed by this diagnostic.
- Postgres inventory is empty; relational Postgres target remains design-only.
