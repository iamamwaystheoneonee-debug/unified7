# UNIFIED7 owner-controlled runner

This is the free, local validation path for UNIFIED7 when hosted CI runners are unavailable.

## Requirements

- Node.js 22 (match the production build runtime)
- npm
- A local checkout of this repository

## Run

From the repository root:

```bash
npm run runner:local
```

The default `validate` task runs, in order:

1. `npm ci`
2. `npm run lint`
3. `npm test`
4. `npm run build`

For a quick typecheck/build pass after dependencies are installed:

```bash
npm run runner:local -- quick
```

To skip dependency installation during a full validation:

```bash
npm run runner:local -- validate --skip-install
```

## Safety and reporting

- This runner uses a fixed command allowlist. It does not accept arbitrary shell commands.
- Child commands receive a minimal OS environment rather than the caller's full environment, reducing accidental exposure of exported API keys and production credentials to npm lifecycle scripts.
- It does not start the production server, call payment providers, sign or broadcast transactions, access wallet keys, or write to the financial ledger.
- It does not deploy or merge code.
- It writes a mode-restricted JSON report to `.unified7-runner/last-run.json`; that local report directory should remain untracked.
- A non-zero command exit stops the run and makes the overall result fail.
- Keep credentials out of command-line arguments and logs.

## Important distinction

This is an owner-controlled local validation runner, not a persistent autonomous worker fleet and not a registered GitHub Actions self-hosted runner. It gives maintainers a real execution path on a machine they control. A future coordinator/worker service must add authenticated task leases, durable storage, heartbeats, and explicit task handlers before it can be described as an always-on worker system.
