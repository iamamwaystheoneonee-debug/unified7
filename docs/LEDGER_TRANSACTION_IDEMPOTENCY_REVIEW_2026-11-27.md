# Ledger transaction and idempotency capability review — 2026-11-27

## Scope

Inspected `src/db/ledger.ts` transaction implementation and SQL-like emulation for wallets and transactions, alongside the Stripe deposit finalizers in `server.ts`. Static review only; no database or financial state was opened, changed, or tested.

## Confirmed implementation characteristics

### In-memory snapshot transaction model

The ledger wrapper implements `beginTransaction()` by deep-cloning the entire in-memory state into a single instance-level `transactionSnapshot`. Calls to `db.execute` then mutate that shared snapshot until `commit()` saves it or `rollback()` replaces the main state.

This provides a local snapshot/rollback mechanism for sequential code paths, but it is not equivalent to a database-native transaction with isolation and concurrency control. The single shared snapshot is not scoped to an async request or transaction owner. Concurrent request handlers could observe or mutate the same snapshot while another request believes it owns the transaction. The persistence save path and multi-process behavior also require separate verification.

### Transaction IDs are not enforced unique by the emulated insert

The `INSERT INTO transactions` handler appends a new transaction object to the in-memory transactions array. The inspected handler does not check for an existing ID or enforce a unique provider reference. The Stripe finalizers' SELECT-then-INSERT check is therefore not protected by an evident uniqueness constraint in this emulation.

### Wallet balance update is supported but omitted in Stripe finalizers

The ledger SQL emulator does implement `UPDATE wallets SET balance = ? WHERE user_id = ? AND asset_symbol = ?`. Both Stripe deposit finalizers calculate an existing wallet's next balance but do not invoke this supported update. The defect is in the finalizer call path, not a missing update capability in the ledger adapter.

### Existing payout code demonstrates a different transaction pattern

Other payout routes call `db.beginTransaction()`, update wallet/transaction state, then commit or roll back. This proves the transaction helper is used elsewhere; it does not prove it is safe under concurrent requests or that it can safely wrap asynchronous external provider calls.

## Safe engineering recommendation

Do not make a quick patch that simply adds `db.beginTransaction()` to Stripe finalization and assume the problem is solved. Before changing payment code:
1. Determine whether the deployed ledger implementation is this in-memory adapter or a different backend selected at runtime.
2. Establish whether the process is single-instance and whether more than one request can mutate the shared snapshot concurrently.
3. Add a transaction-scoped API or use a database with real transaction isolation and unique constraints for provider event/intent IDs.
4. Ensure the wallet update, transaction insert, and ledger event are atomic, and ensure duplicate webhook deliveries are harmless.
5. Add tests for concurrent duplicate delivery, rollback after each write stage, and unrelated requests arriving during an active transaction.
6. Preserve existing financial records; no migration or reset should be used to introduce these protections.

## Verification status

- Static ledger implementation inspection: completed.
- Runtime backend selection / deployed process topology: not verified.
- Database constraints and concurrent behavior: not tested.
- Build, test, deployment: not run.
- Financial state and production configuration: unchanged.
