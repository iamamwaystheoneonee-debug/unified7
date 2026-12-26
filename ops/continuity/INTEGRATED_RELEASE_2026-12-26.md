# Integrated release candidate — 2026-12-26

This is a draft integration checkpoint, not production deployment approval. It brings together the already-existing code paths and independently passing branch checks without replacing the existing user wallet, records, PIN, vault, keys, database or signer. Exact parent heads:

- PR #266: `ada6c693caeb2651bdb1f8a65619b5a6f9499a80`
- PR #267: `e2dd1f8d1230db732eee47dc85490c009d0c73e2`
- PR #268: `c52a601fc02281549f41c2a1fa50d180359e9863`
- PR #269: `3250342f11abf12fde0d470e641a5999c31163cf`
- PR #264 PIN enrollment is an ancestor of #266. It does not implement native PIN-only unlock.

## Release verification

1. Run lint, full npm test, production build, Docker and CircleCI on this exact candidate. Keep the original independent test coverage. The local PIN service must remain loopback-only; the original Keystore integration, owner session and signer authorization are separate gates.
2. On the original native Termux device, reconcile existing local code before applying any updates. Never overwrite its stores or create replacement keys. Test temporary PIN only against an isolated fixture, not an existing owner binding. Verify user-authorized actual PIN enrollment/unlock, restart, existing wallet route and asset view without transfers.
3. Apply `ops/render/ledger-recovery.md`. The 2026-12-26 Render finance startup passed connectivity, TLS, authentication and schema checks but failed because `unified7_ledger` contained zero rows. Neon has no recovery snapshot or alternate branch. Preserve the original encrypted source and independently reconcile before restore. Auto-deploy is currently on and must be paused before mainline merge/cutover. The existing Studio release stays live; no production startup guard is removed.
4. Deploy a tested immutable revision only after recovery and production readiness gates pass. Verify both health endpoints, actual authenticated owner inventory, and provider-specific capabilities without money movement; keep automatic payouts disabled pending separate authorization.

- Combined review follow-up: the actual AuthScreen previously called raw fetch for PIN enrollment, bypassing the integrated API client's redirect and retry restrictions. It now invokes the tested local-only helper, with fixed status/challenge/enroll endpoints and method validation. The same-origin bearer/session and test-only PIN body stay local; no redirects or automatic retries. Two focused helper regressions and existing route/API tests (10/10), isolated PIN/EIP-191 suites, and AuthScreen/API TypeScript syntax transform passed on Node 24.24.0. Native hardware, full candidate CI and production restoration remain unverified.
