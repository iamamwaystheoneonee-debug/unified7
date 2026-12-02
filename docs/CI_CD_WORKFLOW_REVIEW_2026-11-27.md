# CI/CD Workflow Review — 2026-11-27

## Canonical UNIFIED7 already contains these upstream workflows

The source repositories' Wise deep-check and withdrawal-redirect workflows are already present in UNIFIED7 (matching file blob hashes for the unified2 variants). No workflow duplication is needed.

## Findings to address

### 1. Wise diagnostic workflow artifact path is too broad / potentially sensitive
`.github/workflows/wise-production-deep-check.yml` uploads:
- `*.log`
- `wise-*.txt`
- `WISE_SESSION_FULL.txt`

The final filename suggests a full session dump, and uploading diagnostic outputs without a verified redaction guarantee is a risk. The source workflow also maps one token into several legacy variable names. This is not a confirmed leak, but the artifact path must be treated as potentially sensitive.

**Recommendation:** remove full-session artifact upload. Upload only an explicitly generated, sanitized summary (allowlisted fields: test name, status, duration, HTTP status class, redacted error code), and keep artifact retention short. Add a test to ensure no auth headers, token values, account identifiers, raw provider bodies, signatures, or session dumps are included.

### 2. Production deployment workflow runtime mismatch
`.github/workflows/deploy.yml` sets Node 20, while project Render deployment baseline is Node 22. CI should use the same Node major version as production, and deployment should only happen after required checks on the exact commit. Verify this mismatch before changing it.

### 3. Deploy workflow requires explicit failure handling and branch protection
The Render deploy-hook call uses curl. It now has `--fail`, `--show-error`, `--silent`, and `--max-time`, which is better than the older source. Still verify that branch protection / required checks are configured so this workflow cannot deploy unreviewed changes. No branch protection state was queried during this audit.

### 4. Existing coverage is already more complete than source
UNIFIED7 has additional workflow files beyond the three source repositories:
- automated validation
- production hardening validation
- runner CI
- deployment
- Wise deep check
- withdrawal redirect check

The source repositories are not a reason to replace or simplify the current pipeline.

## Decision
No workflow was copied. The highest-value potential improvement is sanitizing Wise diagnostic artifacts, and then aligning CI runtime to the actual production runtime after confirming Render's current setting. Do not modify deploy workflow until CI/branch-protection behavior and deploy-hook semantics are verified.
