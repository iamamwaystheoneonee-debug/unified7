# UNIFIED7 Project Memory & Handoff

Last updated: 2026-11-28

This file is the durable project handoff. Update it when a meaningful decision, verified change, blocker, or handoff occurs. Do not treat an unverified claim as project state.

## Mission
UNIFIED7 is the user's principal-controlled unified finance and operations system, not merely a dashboard. AutoSort File Organizer is intended to become a connected application/module within the broader system, while keeping its data and permissions separate from financial records.

## Non-negotiable operating rules
- Inspect repository code and runtime evidence before changing anything.
- Preserve production ledger, wallet, asset, profile/KYC, audit, credential, and secret state.
- No destructive reset, database recreation, unapproved schema migration, key rotation, credential replacement, or production data mutation.
- Never expose secret values in UI, logs, reports, or this file.
- Do not claim a feature, worker, test, backup, merge, or deployment is complete unless verified.
- Clearly distinguish local application records, provider submission/acknowledgement, and independently confirmed external settlement.
- Prefer free/low-cost options; do not provision paid infrastructure without explicit approval.
- For parallel agent work, use isolated branches/worktrees, bounded tasks, no overlapping file ownership, and review before merge.
- Keep AutoSort's file metadata/content domain separate from the financial ledger. Do not assume the ZIP's internals until inspected.

## Repository baseline
- Repository: `whenwerisee-spec/unified7`
- Default branch: `main`
- Runtime architecture documented in `AGENTS.md`: React + Vite frontend; Express/TypeScript server.
- Follow `AGENTS.md` for cautious, minimal changes and verification expectations.
- Render service and persistent storage details must be rechecked against live configuration before relying on historical reports.

## AutoSort status — verified 2026-11-28
- The user states the AutoSort ZIP is already in this repository.
- A recursive Git tree scan of `main` returned 990 paths and no `.zip` files or paths named AutoSort/organizer. The only matching path was `scripts/UNLOCK_INSTRUCTIONS.md`.
- A branch named `feature/autosort-organizer-integration-review` exists, but its head resolves to the same commit as `main` (`0dc7a0d6737a78db896c176508512bd665440764`); its recursive tree also contains no ZIP or AutoSort source path.
- Therefore the archive has not yet been located in the inspected Git tree. It may be stored in a nested Git LFS object, release/attachment, another repository, or a differently named path; investigate those possibilities before asking the user to re-upload.
- Do not tell the user to re-upload until the repository search has been exhausted.

## AutoSort integration guardrails
1. Locate and inspect the actual source/archive and its license/build instructions.
2. Map its current storage, file operations, auth, permissions, and dependencies before designing migrations.
3. Define a separate organizer data boundary and ownership model; reuse existing safe auth/session services where appropriate.
4. Use durable job records, idempotency keys, leases/heartbeats, bounded retries, and a dead-letter state for background work.
5. Stage file ingestion and classification before moving/deleting anything. Destructive file operations require explicit user approval and reversible recovery.
6. Keep file bytes in an appropriate file/object store; store metadata/indexes in the database unless existing app architecture requires otherwise.
7. Back up and test additive schema changes in a non-production environment; document rollback before production rollout.
8. Verify lint, tests, security boundaries, persistence, restart recovery, and deployment health before claiming integration.

## Working handoff format
For each workstream, record:
- Status: not started / in progress / blocked / verified
- Owner/agent and branch
- Exact files/PRs/commit SHAs
- Changes made
- Commands/checks run and their actual results
- Risks and unresolved questions
- Next single action

## Truthfulness rule
This document is a handoff aid, not proof that code is deployed or that external financial events occurred. Revalidate mutable state (branches, PRs, CI, Render, database, provider status) before acting.
