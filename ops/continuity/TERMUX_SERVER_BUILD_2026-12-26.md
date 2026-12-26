# Termux server build compatibility — 2026-12-26

Base: 6b4a8bbb3a2f5d953b1940a14567e8d7750cddef.

The Android Node 24 build log reports Vite success followed by esbuild CLI "Must use outdir when there are multiple input files", despite an intended single server entry. Main still used that CLI form. Replace it with the esbuild JS API, passing exactly one entry point and the same bundle, Node, CJS, packages-external, sourcemap and output settings. The helper lives in `ops/`, which the current Docker build includes; `scripts/` is excluded by .dockerignore. No Docker startup, ledger, account, credentials, server routes, or runtime mode changes.

Verification: Node v24.24.0, esbuild 0.25.12 (the exact root lockfile version), isolated Linux fixture, `node --check ops/build-server.cjs`, `node --test ops/build-server.test.cjs`: 3/3 passed. The emitted CJS artifact and sourcemap were verified, a valid CLI build executed, and invalid source exited nonzero. The tests are added to the root npm test command. Full repository build, Docker build, CI status and native Android execution remain unverified until the corresponding runner/device executes this exact commit. No production deployment.
