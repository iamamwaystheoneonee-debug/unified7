# UNIFIED7 — Sovereign Wealth & Unified Finance Hub

UNIFIED7 is an actively developed financial operations platform. This repository contains the application, backend services, integrations, and operational tooling.

> **Operational truth:** a feature shown in the interface is not proof that its provider is connected, a worker is running, or a transaction has settled. See the [engineering and autonomous operations rules](ops/agents/ENGINEERING-AND-AUTONOMOUS-OPERATIONS-RULES.md) and [project status](ops/agents/PROJECT-CONTINUITY.md) before making operational decisions.

## Run locally

**Prerequisites:** Node.js 22 or later and npm.

1. Clone the repository and enter the project directory.
2. Install dependencies:
   ```bash
   npm install
   ```
3. Configure only the environment variables required by the feature you are testing. Use the repository's example/configuration documentation as a reference. Keep real credentials in an untracked local environment file or approved secret manager; never commit secrets, private keys, seed phrases, production database files, or personal financial data.
4. Start the development server:
   ```bash
   npm run dev
   ```

## Verify before changing or releasing

Run the checks relevant to your change:

```bash
npm test
npm run lint
npm run build
```

For the production environment contract:

```bash
npm run verify:prod-env
```

A command is considered passed only when it actually completes successfully. Record failures and skipped checks; do not bypass required checks to obtain a green status.

## Build and run the production application locally

```bash
npm run build
npm start
```

The start command expects the production build to exist. Configure required runtime environment variables through your local environment or approved secret manager before starting.

## Deploy to Render

The production service and its environment are managed in the Render dashboard. Before any release:

1. Confirm the target service, deployment branch, build command, start command, environment, and persistent disk/mount against the live Render configuration. Do not assume repository examples are the live configuration.
2. Inspect the exact pull request and diff. Required CI checks must have executed and passed, and required independent reviews must be complete.
3. Merge only through the approved pull request after all release gates pass.
4. Deploy the intended commit to the intended service. Do not treat a push or merge as proof of deployment.
5. Verify the deployment result, deployed commit SHA, startup logs, health endpoint, critical read-only paths, persistent storage, and worker heartbeats as applicable.
6. Record the deployment ID, verification evidence, and any remaining risks in the project status/continuity record.

**Never reset or recreate production databases, overwrite ledger or wallet data, rotate/replace credentials, or move funds as part of routine deployment.** Stop and escalate if the release could alter existing financial, identity, wallet, or encrypted state.

## Project operating rules and status

- [Engineering and Autonomous Operations Rules](ops/agents/ENGINEERING-AND-AUTONOMOUS-OPERATIONS-RULES.md)
- [Project Continuity Record](ops/agents/PROJECT-CONTINUITY.md)
- [GitHub pull requests](https://github.com/whenwerisee-spec/unified7/pulls)
- [Render dashboard](https://dashboard.render.com/)

## Important

This README is the repository's front-page run/release guide, not a claim that every integration or autonomous worker is operational. Check current code, CI, PR, and live service evidence before relying on any capability.
