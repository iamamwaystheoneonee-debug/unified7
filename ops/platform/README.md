# UNIFIED7 local integration lab

## What it runs

- Activepieces Community Edition combined app/worker container for approved connectors and workflows.
- Dedicated PostgreSQL database for Activepieces only.
- Dedicated Redis queue.

This stack is isolated from UNIFIED7 production and does not mount the app's ledger, vault, wallet files or secrets. It is a development integration lab, not a production deployment.

## Requirements

- Linux host or Windows with WSL2; Docker Engine and Docker Compose v2.17 or newer (for health-gated `up --wait`); OpenSSL; `git` checkout of this repository.
- Activepieces documents a minimum of 2 vCPU and 4 GB RAM for self-hosting. More headroom is needed for concurrent flows. See https://www.activepieces.com/docs/install/options/docker-compose.
- Stable internet connection for third-party connectors and webhook callbacks.

## Install

From the repository root:

```sh
sh ops/platform/install.sh
```

The script checks Docker daemon access, creates a local `ops/platform/.env` with fresh secrets if it does not exist, validates the Compose configuration, pulls the configured images, starts the stack and waits up to four minutes for services with health checks to become healthy. Existing `.env` credentials are preserved. It never prints generated secret values. It does not configure a public webhook URL. The UI is bound to localhost at http://127.0.0.1:8080. The Compose stack runs Activepieces in combined APP+WORKER mode to avoid separate worker authentication/configuration.

The installer is safe to re-run: it preserves the existing `.env` and named volumes. It does not run `down -v`, reset databases or touch production data. Review the Compose file and image tags before running it.

After startup:

```sh
cd ops/platform
docker compose --env-file .env -f compose.yaml ps
curl --fail http://127.0.0.1:8080/api/v1/health
```

Create the first administrator account in the UI. Confirm the app health endpoint responds and run a harmless test flow.

## Security and recovery

- Never commit `.env`; it contains the database password, connection-encryption key and JWT secret.
- Back up `.env` and the PostgreSQL volume together. Without the encryption key, stored connector credentials cannot be decrypted.
- Restrict access to the host; do not expose port 8080 directly to the public internet.
- Webhooks need a properly configured public HTTPS URL and secure reverse proxy. Do not use an ad-hoc tunnel for production.
- This stack explicitly selects SANDBOX_PROCESS execution. Keep the lab isolated and only enable approved connectors. Do not let untrusted users create flows; validate the selected sandbox mode against the pinned image before relying on it.
- Do not connect production financial credentials or permit financial actions until a separate approval gateway, audit trail and scoped service identities are implemented.
- Do not mount the existing UNIFIED7 ledger or production secrets into this stack.

## Stop / inspect

```sh
cd ops/platform
docker compose --env-file .env -f compose.yaml logs --tail=200
docker compose --env-file .env -f compose.yaml down
```

Do not use `down -v`; that deletes the lab's database and queue volumes.

## Next integration milestones

1. Implement a UNIFIED7 adapter API with per-connector allowlists and scoped credentials.
2. Add owner approval for every action that can move money, sign transactions, change access or alter production.
3. Add a durable workflow engine only when concrete UNIFIED7 workflows require it; Temporal is a candidate, not yet installed.
4. Add backup automation and perform a restore test before relying on this lab.
5. Select email, private networking, monitoring and voice/video components after host, domain and connectivity requirements are verified.

## Status

Files and Compose configuration are committed. Containers have not been started or health-tested on the owner's hardware yet.