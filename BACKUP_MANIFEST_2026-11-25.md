# UNIFIED7 Backup Manifest — 2026-11-25

This manifest records immutable Git commit snapshots created as backup branches. It does not claim a backup of live databases, provider accounts, Render environment variables, secrets, wallet keys, or customer financial records.

| Snapshot | Branch | Commit SHA |
|---|---|---|
| Main production source baseline | `backup/snapshot-2026-11-25-main` | `11db09b1a6280cba2bec869413f187021693550d` |
| Universal network asset registry | `backup/snapshot-2026-11-25-universal-registry` | `86f369f35936ea32162810cfb0adc3abcc655539` |
| Asset synchronization worker | `backup/snapshot-2026-11-25-asset-sync-worker` | `9c755a4b4945411b94e127d89db36c57e76e1f39` |
| Durable asset observation store | `backup/snapshot-2026-11-25-durable-observations` | `3fff7b6fd32caee2232722dd6c328a799cf343d6` |

## Recovery notes

- These branches preserve the exact Git commit trees listed above.
- They do not alter `main`, open pull requests, production data, credentials, wallet state, or Render configuration.
- The application database and financial records require a separate, verified, encrypted backup procedure with restore testing.
- Secrets and private keys must remain in their existing secret-management systems; they must not be copied into Git.
- Before production deployment, run CI, type-checking, tests, migration checks, and a restore rehearsal against an isolated environment.
