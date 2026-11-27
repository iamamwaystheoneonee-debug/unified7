# Render build and startup chain review — 2026-11-27

## Observed build chain

The current Render Blueprint invokes `./render-build.sh`, then starts with `npm start`.

The build script:
1. enables `errexit`;
2. sets `npm_config_build_from_source=true`;
3. runs `npm install`;
4. runs `npm run build`.

The package manifest also defines `postinstall: npm run build`. Therefore a successful `npm install` invokes the production build through the lifecycle hook, and the shell script then invokes `npm run build` again explicitly.

The package `start` script runs `node start.cjs`. That wrapper checks both `dist/server.cjs` and `dist/index.html`; if either is absent, it runs `npm run build` synchronously at runtime before loading the server.

## Findings

- A normal Render build can compile the application twice: once from the `postinstall` lifecycle and once from the explicit command in `render-build.sh`.
- If either expected artifact is missing at startup, the service attempts a third build inside the startup process. This can increase startup latency and makes it harder to distinguish a missing build artifact from a server boot failure.
- The build script forces native dependency compilation from source. The package manifest declares `sqlite3` and `sql.js`; `server.ts` attempts to load the native `sqlite3` module and uses a fail-closed adapter if unavailable. The exact native build failure mode cannot be determined from source alone.
- The package manifest does not declare a Node `engines` range in the inspected file. The Render Blueprint sets Node 22, but dependency/toolchain compatibility still needs a clean build log.
- These are verified build-chain characteristics, not proof that they caused the current startup failure.

## Safe correction proposal

For a controlled non-production branch/build:
1. Choose one build owner: either keep the postinstall build and remove the duplicate explicit build, or remove the postinstall hook and retain one explicit Render build command. Prefer explicit deploy build ownership to avoid hidden lifecycle side effects.
2. Make startup fail fast with a clear missing-artifact error rather than silently running a full build inside the production start process.
3. Keep Node 22 pinned consistently and inspect native `sqlite3` install logs from the actual failed deploy.
4. Run one clean build in CI/non-production and verify both `dist/server.cjs` and `dist/index.html` before deployment.
5. Do not run destructive cleanup against persistent paths. The existing build script removes only repository-local `yarn.lock` and `.bundle`, but any future cleanup must remain confined to generated build artifacts.

## Verification status

- Render build script, package lifecycle scripts, start wrapper: statically inspected.
- Native module installation logs: unavailable/not inspected.
- Actual failed Render deploy/startup logs: not supplied in this review.
- Build, tests, deploy: not run.
- Production data and configuration: unchanged.
