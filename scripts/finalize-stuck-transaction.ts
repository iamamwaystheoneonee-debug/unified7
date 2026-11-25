/**
 * Read-only stuck-transaction inspector.
 *
 * No payment, ledger status change, key trial, decryption fallback, or PDF
 * settlement receipt is performed by this script.
 */
import { db } from '../src/db/ledger.js';

const txId = String(process.argv[2] || '').trim();
if (!txId) {
  console.error('Usage: tsx scripts/finalize-stuck-transaction.ts <existing-transaction-id>');
  process.exitCode = 2;
} else {
  try {
    const rows = (db.execute('SELECT * FROM transactions WHERE id = ?', [txId]) as any[]) || [];
    if (rows.length !== 1) {
      console.log(JSON.stringify({ found: false, txId, finalized: false, ledgerMutated: false }, null, 2));
    } else {
      const transaction = rows[0];
      console.log(JSON.stringify({
        found: true,
        source: 'LOCAL_LEDGER_RECORD',
        finalized: false,
        externalSettlementVerified: false,
        ledgerMutated: false,
        transaction
      }, null, 2));
      console.log('No finalization was attempted. Use a signed provider webhook or verified blockchain receipt to update lifecycle state.');
    }
  } catch (error: any) {
    console.error('[READ_ONLY_STUCK_TRANSACTION_LOOKUP_FAILED]', error?.message || error);
    process.exitCode = 1;
  }
}
