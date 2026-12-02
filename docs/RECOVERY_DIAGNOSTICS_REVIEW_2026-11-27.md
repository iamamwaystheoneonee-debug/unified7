# Recovery and Diagnostics Review — 2026-11-27

## Findings

### Ledger backup helper from paydirect/unified2
Path: `scripts/backup-ledger.ts`

This script is not suitable to run against production as-is:
- It copies the selected ledger file into a local `backups/` directory; no off-site or durable storage destination is configured.
- It labels the backup "secure encrypted" without checking that the source is encrypted or verifying the backup contents.
- The retention loop deletes every non-directory file in the backup directory older than 30 days, not just files matching its own backup naming convention.
- It uses synchronous copy/rename and does not perform a restore test, checksum, fsync, or backup manifest.
- Its default source selection is JSON-based and does not automatically target UNIFIED7's production SQLite ledger at `/data/ledger.sqlite`.

**Decision:** do not run or port this script as a production backup. UNIFIED7 must retain its existing ledger-specific backup path and add only proven gaps: encrypted backup artifact, checksum/manifest, isolated restore verification, retention scoped to managed artifacts, and a separately configured durable destination. Any restore must be a dry-run/read-only validation first and never overwrite the live ledger automatically.

### Wise diagnostics
Path: `scripts/wise-live-readiness-diagnostics.ts`

The script loads `config/.env.credentials` with `override: true`, then calls Wise endpoints. It does not set a request timeout in the shown fetch helper and retains raw response text in its result object.

**Decision:** avoid porting this credential-file override behavior. Diagnostics should use the central secrets provider, explicit read-only endpoints, abort timeouts, redact response data, and never print raw tokens or full provider payloads.

### Kiln bridge check
Path: `scripts/bridge-check.ts`

The bridge check signs a test payload and can print the signature with `--verbose`; it defaults to shim mode and modifies the process environment when `--mode` is passed.

**Decision:** keep test-only signing diagnostics separate from production health checks. Health checks should report bridge mode, key identifier and readiness—not private material, signatures, or reusable payloads. No production signing or fund movement should occur during health checks.

### Yield routing test coverage
The unified2 repo has `server/yield-routing.test.ts` covering:
- No configured source means no source invented.
- Explicit JSON source parsing.
- Destination address format validation.
- Invalid ownership signature rejection.
- Unconfigured Marshall address/balance/private-key snapshot returns empty/unconfigured state.

The canonical UNIFIED7 tree already contains this test file and these assertions. It is not missing functionality and should not be duplicated.

## Overall conclusion

No direct recovery or diagnostics script from these repos should be imported. Their conceptual checks are useful, but UNIFIED7 should keep its own persistent ledger architecture and harden backup verification, restore isolation, retention scoping, secrets loading, timeouts, and redacted health reporting only where existing tests demonstrate a gap.

This was a read-only code review. No backup, restore, provider request, signature, production config, or ledger operation was executed.
