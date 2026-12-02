# AutoSort Source Assessment

**Date:** 2026-11-28  
**Source:** Library upload `autosort-file-organizer.zip`  
**SHA-256:** `8c47f3d23c384a03d960bb55089dc64c96a44cebdea4d605e52e01312bb15cc4`  
**Archive size:** 1,127,482 bytes  
**Archive entries:** 69 (including directory entries); 1,119,248 uncompressed bytes  
**Duplicate:** `autosort-file-organizer(1).zip` has the same byte size and SHA-256.

## What the archive actually contains

This is a complete standalone UNIFIED7 app snapshot, not a narrowly scoped AutoSort library. It includes:
- React/Vite frontend and Express backend;
- SQLite schema, principal/auth/session, ledger, wallet, banking, trading, secrets, plugins, worker and backup services;
- a dedicated Folder & Info Ingestion Vault UI in `src/components/FolderVaultPage.tsx`;
- metadata categorization and ingestion service in `server/services/vault.ts`;
- vault routes in `server/routes.ts`;
- local Google Drive read-only OAuth and ingestion client in `src/lib/googleDrive.ts`.

Archive metadata describes the product as a multi-currency, ledger/banking/trading application with an automated metadata folder vault. The feature is a good source reference for the AutoSort capability, but the full app must not be overlaid on the live UNIFIED7 repository.

## Existing destination overlap

The inspected destination `main` already contains:
- `src/components/GoogleDriveFolderHub.tsx`;
- `src/components/VaultSecurityPanel.tsx`;
- `src/lib/vault-storage.ts`;
- `src/lib/sync-to-storage.ts`;
- `src/lib/blockchain-vault-worker.ts`;
- `api/blockchainVaultApi.ts`;
- `sovereigns_interbank_vault.db` and existing SQLite/vault diagnostic scripts.

The archive's FolderVaultPage and Google Drive flow are therefore integration references, not a missing application to replace the existing one with. Reconcile UI and data contracts before choosing which implementation to reuse.

## Important compatibility and safety findings

1. **Independent database:** archive `server/db.ts` uses `data/unified7.db`, opens SQLite, creates directories at startup, calls `initSchema` and seeds a standalone principal/account foundation. Do not run this server against the production workspace or transplant this DB/schema into the live ledger.
2. **Different backend architecture:** archive uses Express routes/services and Node's `node:sqlite`; destination has a different server/API and existing ledger/vault modules. Integrate feature-level contracts only.
3. **Storage assumptions:** archive stores file bytes under `data/vault`. This requires verified durable storage and quota policy in the destination. Do not assume a persistent Render mount.
4. **Upload bounds:** frontend skips individual files above 15 MiB and limits selections, while Express accepts 50 MiB JSON. The ingestion service does not visibly enforce equivalent server-side per-file/aggregate limits or strict base64 validation. Add server-side limits, content validation, quota enforcement and streaming/multipart handling before production use.
5. **Metadata privacy:** ingestion extracts text previews, wallet addresses, currencies, and metadata into SQLite. Treat previews and extracted fields as sensitive; enforce owner scoping and metadata-only admin views.
6. **Wallet import:** an explicit route registers detected addresses as watch-only wallets. Require provenance, owner confirmation and deduplication; never infer ownership or import secrets/private keys from file content.
7. **Destructive operations:** archive includes a vault file delete route that removes both the stored blob and its database row. Destination implementation must use soft-delete/versioned retention or explicit approval and preserve audit evidence.
8. **Google Drive:** archive requests read-only Drive scope and holds the OAuth token in memory; selected files are copied into the server vault. Verify destination OAuth/session model and user/tenant binding before reuse.
9. **PDF/text extraction:** current metadata detector reads a raw initial byte slice as UTF-8 for PDFs rather than performing robust PDF text extraction. Do not represent it as full document understanding.
10. **No production verification:** archive inspection does not establish a successful build, authenticated Drive session, durable storage, or live production operation.

## Recommended integration sequence

- Extract only the folder-vault feature contract and UI concepts; do not copy the archive's standalone `server.ts`, database bootstrap, principal seeding, ledger, account, wallet signing, or payment code.
- Map archive fields to the destination's existing vault/storage and authenticated API models.
- Design an additive organizer metadata namespace isolated from the financial ledger.
- Add server-side validation, size/quota limits, malware/quarantine hooks, file hashing, provenance, owner-scoped access, audit/version history and durable queue semantics.
- Use a staging area and explicit approval for moves, wallet imports, overwrites or deletes.
- Add tests with synthetic fixtures only; verify backup/restore and persistence in a non-production environment.
- Submit an isolated feature PR for review. No production merge/deploy until explicit approval.

## Current status

- Source recovered and SHA-256 verified: **YES**.
- Archive statically inspected: **YES**.
- Existing destination overlap identified: **YES**.
- Safe feature-level integration designed: **IN PROGRESS**.
- Code copied or merged: **NO**.
- Production data or configuration changed: **NO**.
