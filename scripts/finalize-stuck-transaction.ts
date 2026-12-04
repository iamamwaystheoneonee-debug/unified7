/**
 * Legacy one-off finalizer disabled for safety.
 *
 * The previous implementation could issue a Stripe payout and then mutate the
 * local wallet/ledger even when the external payout failed or remained pending.
 * It also embedded transaction, owner, and candidate encryption-key material.
 *
 * Do not re-enable this script as a shortcut. Implement an authenticated,
 * idempotent provider workflow that requires confirmed external settlement,
 * verified ownership, and a reconciled immutable ledger entry.
 */
console.error(
  'LEGACY_FINALIZER_DISABLED: no payout was attempted and no wallet, ledger, or SQLite records were changed. ' +
  'Use the authenticated withdrawal workflow with external settlement proof.'
);
process.exitCode = 1;
