// Disabled legacy operator script: this code path did not establish actual on-chain settlement.
// Original source retained in Git at 53444935b72e1eb00945e904beb20e7a1a5deb91:scripts/broadcast-approved-live-transaction.ts.
// Last historical source change: c510e240ca574d5b9d20fe0e65ac828c69db3818.
// Do not restore, re-run, or treat historical logs from this script as proof of payment.
// Existing ledger and audit records are preserved for separately authorized reconciliation.
throw new Error("Historical broadcast script disabled: no independently verified signed transaction and mined receipt. Use the existing authenticated transaction flow; no funds moved and no ledger record was written.");
