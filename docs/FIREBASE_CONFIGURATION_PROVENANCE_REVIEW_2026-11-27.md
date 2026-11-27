# Firebase configuration and diagnostics comparison — 2026-11-27

## Scope

Compared `sovereigns/src/lib/firebase.ts` with UNIFIED7 `src/lib/firebase.ts`, and inspected the source `firebase.json`. Static source review only; no Firebase project was accessed, no credentials were used, and no data was read or changed.

## Confirmed differences

UNIFIED7 has several safety/operability improvements over the source copy:
- Firestore logging is set to silent to avoid background channel noise when the database is unprovisioned.
- App Check initialization and its warnings are emitted only in development.
- Firestore error details are logged only in development, rather than unconditionally logging user ID, email, verification state, and operation path in production.
- It exposes an `isFirestoreAvailable` indicator based on explicit database configuration / enablement.

The source `sovereigns` Firebase module unconditionally logs Firestore error details, including authenticated user identifiers and email metadata. It also hard-codes a fallback Firestore database identifier in the source module. The source `firebase.json` lists both the default database and a named database. This is deployment-specific project configuration, not portable application logic.

## Decision

**Do not import the source Firebase module or Firebase configuration into UNIFIED7.** Keep UNIFIED7's quieter, development-gated diagnostics and its existing project configuration. Do not merge Firebase applet config files or database IDs across repositories: they can bind the app to a different Firebase project/database and risk cross-environment data confusion.

## Follow-up checks

- Verify the deployed Firebase project/database through the deployment's configured public project metadata and authorized Firebase console context before changing any setting.
- Confirm Firestore security rules and App Check enforcement separately; client initialization alone does not prove server-side access control.
- Keep user identifiers, email addresses, tokens, and provider responses out of production logs.
- Treat the source repo's Firebase project identifiers as source-environment metadata, not as evidence of the user's canonical UNIFIED7 data store.

## Verification status

- Static source comparison: completed.
- Firebase console / rules / live data verification: not performed.
- Build, tests, deployment: not run.
- Production Firebase configuration and data: unchanged.
