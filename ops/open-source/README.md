# UNIFIED7 open-source foundations

This folder stages optional, self-hosted components alongside the existing UNIFIED7 application. It does **not** replace the current ledger, authentication, secrets vault, Render service, or production database.

## Selected first foundation: Activepieces Community Edition

- Upstream: https://github.com/activepieces/activepieces
- License: MIT for the core; enterprise directories/features are separately commercially licensed. Review the exact upstream files and release before adopting optional enterprise code.
- Role: visual automation and integration workflows; it is not the UNIFIED7 financial ledger or a replacement for the existing app API.
- Upstream self-host requirements: Docker Compose v2; 2 vCPU and 4 GB RAM minimum. A larger host is preferable for workers and other services.
- Compose is pinned to the upstream image tags observed in the upstream compose file at selection time: Activepieces 0.94.0, pgvector 0.8.0-pg14, Redis 7.0.7. Recheck release/security advisories before production rollout.
- The app UI is bound to 127.0.0.1 only. Do not expose it to the LAN or public internet until authentication, TLS, VPN/reverse proxy and firewall rules are reviewed.
- Data uses named Docker volumes. Back up PostgreSQL and the generated .env (especially the encryption key) separately. Losing the encryption key can make stored connections unreadable.

## Install on the chosen host

1. Install Docker Engine/Desktop with Docker Compose v2 and OpenSSL.
2. From the repository root run: `bash ops/open-source/install-activepieces.sh`
3. Verify: `docker compose -f ops/open-source/activepieces.compose.yml --env-file .env ps`
4. Verify the health endpoint locally: `curl -fsS http://127.0.0.1:8080/api/v1/health`
5. Open `http://127.0.0.1:8080` on the host.

The installer refuses to overwrite an existing .env. It does not touch the UNIFIED7 ledger or production configuration. The first run downloads container images; this repository change alone does not install or start anything.

## Other candidates assessed (not installed)

| Project | Potential role | Adoption decision |
|---|---|---|
| Temporal | Durable workflows, retries and long-running jobs | Candidate for later; heavier operational footprint. Do not run beside Activepieces until we define which system owns each job. |
| LiteLLM | Self-hosted gateway to multiple model providers | Candidate; requires provider access/credentials and does not provide free model inference by itself. Keep model keys in a secret store. |
| Keycloak | Identity federation / SSO | Candidate only after mapping existing UNIFIED7 auth; do not replace current auth or migrate users in this phase. |
| OpenBao | Secrets management | Candidate after vault compatibility and recovery design; never import/rotate existing production secrets as an experiment. |

| Mailcow | Full self-hosted email/groupware | Candidate only after domain, static public IP, reverse DNS, MX/SPF/DKIM/DMARC and firewall are confirmed; needs at least 6 GiB RAM + swap and 20 GiB disk before mail data. GPL-3.0. |
| Matrix Synapse / Element | Private messaging, federation and voice/video ecosystem | Candidate for internal communications; Synapse is AGPL-3.0 and has a multi-service deployment footprint. Review federation and moderation exposure before enabling. |
| NetBird | Self-hosted WireGuard-based private network control plane | Candidate for secure remote access; community self-hosting is available, but verify exact edition feature boundaries. |
| MikoPBX / Asterisk | PBX, extensions, voicemail and carrier/SIP trunk bridge | Candidate only if we need SIP/PSTN calling; Asterisk is GPLv2 and any public telephone-number connectivity depends on a carrier/SIP provider contract. |

## Integration contract

All components must be connected through explicit UNIFIED7 adapters:
- least-privilege service identity and scoped credentials;
- health/readiness checks and version pinning;
- audit records for calls and workflow outcomes;
- idempotency keys and bounded retries for financial events;
- no direct write access to the authoritative ledger;
- human approval for merge, deployment, credential changes, signing, transfers or money movement.

## Before calling this production-ready

- review upstream release notes, SBOM, security advisories and complete licence text;
- run the stack on the actual host and capture health output;
- verify restart and restore from backups;
- set up private VPN access, TLS and firewall policy;
- implement a narrow UNIFIED7 adapter and contract tests;
- test with synthetic data only, then obtain explicit approval before any production connection.

## Official references

- Activepieces self-host guide: https://www.activepieces.com/docs/install/options/docker-compose
- Activepieces licence: https://www.activepieces.com/docs/about/license
- Temporal self-host guide: https://docs.temporal.io/self-hosted-guide
- LiteLLM gateway docs: https://docs.litellm.ai/docs/
- Keycloak project/licence: https://github.com/keycloak/keycloak
- OpenBao project: https://github.com/openbao/openbao
