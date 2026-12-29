# PIN enrollment and backend connection handoff

This is a source-only candidate from GitHub main, not a copy of the current device checkout. Reconcile existing local changes and overlapping PRs before applying or merging. Do not overwrite keys, the wallet, ledger, or native Keystore.

- Local enrollment is allowed only with the current authenticated MFA owner session, the existing identity-locked registered wallet, a fresh single-use signature, a loopback-bound server, and durable encrypted PIN storage configured by the existing server encryption key and ledger path (or explicit U7_PIN_STORE_DIR). Remote or unconfigured enrollment remains disabled. PIN-only unlock is not added; native device unlock needs the existing verified Keystore path.
- The browser wallet uses the configured API rail for public watch registration on explicit connect, silent restoration, and account changes. A watch address is not proof of ownership. Authenticated asset inventory logs record actual returned counts and provider status, not private wallet material, PINs, tokens, or asset values.
- Verify with npm run test:pin-enrollment, lint, and the full existing test and build commands; then verify the live local session and PIN status from the device with its existing wallet. Never paste a PIN, private key or session token into issue logs.
- No live deployment, real wallet sign, balance assertion, financial transaction, or device-server connection was performed in the cloud workspace. The existing phone-local server must receive and reconcile the changes before live verification.
