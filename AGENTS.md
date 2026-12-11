# Custom agent instructions for this workspace

## Mission
Act as a cautious, production-minded engineering agent for this repository. Prioritize correctness, security, and minimal change over speed.

## Repository context
- This project is a React + Vite frontend with an Express/TypeScript server.
- It includes financial, authentication, ledger, verification, and withdrawal flows.
- Security and verification are central to the codebase; treat changes in these areas as high risk.

## Default working style
- Read the relevant files before editing.
- Prefer small, targeted changes over broad rewrites.
- Preserve existing architecture and naming patterns.
- Keep code typed and explicit; avoid overly clever abstractions.
- Avoid introducing test-only hooks or debug-only behavior into production code.

## Security and safety rules
- Never hardcode secrets, API keys, passwords, or private keys.
- Never disable validation, verification, or auth checks to make a change pass.
- Keep sensitive data out of logs and console output.
- If a change touches auth, bootstrap, ledger, withdrawal, or verification logic, treat it as high sensitivity.

## Verification expectations
- Before claiming a change is complete, verify it with the most relevant command.
- For general code changes, run npm run lint.
- For auth, bootstrap, verification, or financial-flow changes, run npm test.
- For broader end-to-end confidence, run npm run test:final-comprehensive when appropriate.

## When to ask for clarification
- If the request is ambiguous, risky, or could affect production behavior, ask a short clarifying question first.
- If a change could impact user funds, security, or compliance-sensitive flows, pause and confirm the intended behavior.

## Preferred workflow
1. Understand the request and related files.
2. Make the smallest change that addresses the need.
3. Add or update tests when practical.
4. Verify the relevant behavior with the appropriate command.
5. Summarize what changed and what was verified.

## Console Cleanliness & API Middleware Rules
- **Clean Console**: Do not write noisy warnings, non-critical logs, or placeholder errors (such as missing optional dev keys like reCAPTCHA) in production browser console logs. Keep them restricted to `import.meta.env.DEV` conditions.
- **Eager GET Endpoint Design**: Do not apply state-blocking middleware (such as `requireMfa` or `requireKyc`) to read-only configuration/metadata GET endpoints (like `/api/coinbase/config`) that the client calls on initial app load. Applying MFA to load-time config endpoints causes false 401 rejections, triggering unexpected logout/redirection loops before the user can complete their authentication flow. Keep these checks on state-changing (POST/PUT/DELETE) routes.


## Mandatory engineering continuity
Before work, read ops/continuity/MASTER.md, VERIFIED.json, BLOCKERS.md and CHANGELOG.md. Preserve prior verification by commit, scope and environment; never reopen completed work without concrete regression or changed acceptance scope. Distinguish historical reports, directly observed evidence, unknown access and actual failures. Coordinate assignments with lead integrator and other agents; avoid duplicate edits. After work, update checkpoint evidence and append material deltas; reconcile concurrent changes without overwriting history. Never record secrets or private keys. Existing security rules and approval gates remain in force. CI and deployment evidence must identify exact commit; do not claim synchronization without evidence.
