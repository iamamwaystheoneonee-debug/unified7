# Google Pay Review Addendum — Existing-Wallet Balance Mutation — 2026-11-27

Follow-up inspection of the full `POST /api/sovereign/googlepay/process` handler clarifies one point in the primary review:

The code calculates `newBal`, but the branch for an existing USD wallet is empty:
```ts
if (usdWallets.length > 0) {
} else if (isDeposit) {
  db.execute('INSERT INTO wallets ...', [..., newBal, ...]);
}
```

Therefore, for an existing USD wallet, this handler does not persist the calculated `newBal` into that wallet row. If no USD wallet exists, it inserts one only for a deposit. It still inserts a transaction marked `completed`, calls `recordLedgerEntry` with status `executed`, and returns `success: true` without requiring a confirmed external payment intent.

This means the route has two distinct correctness failures that must be tested and addressed:
- **False completion/evidence:** success and completed transaction records can be emitted without verified processor confirmation.
- **Wallet balance inconsistency:** the existing USD wallet row is not updated by the visible branch, even though the response reports a calculated new balance.

The primary review's phrase "updates ledger state" refers to the transaction/ledger-entry records, not a confirmed update to an existing wallet balance. Treat the returned `newLedgerBalance` as an unpersisted calculation in this path, not as proof of the stored balance.

No live call or data mutation was performed.
