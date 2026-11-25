/**
 * Read-only Manulife cashout reference inspector.
 *
 * This script previously debited a hardcoded USD wallet, generated a fake
 * Lynx authorization code, inserted a completed withdrawal, and emailed a
 * receipt without a bank request. It is now read-only and will only inspect
 * an existing transaction by ID.
 */
import { db } from '../src/db/ledger.js';

const txId = String(process.argv[2] || '').trim();
if (!txId) {
  console.error('Usage: tsx scripts/execute-manulife-cashout.ts <existing-transaction-id>');
  process.exitCode = 2;
} else {
  try {
    const rows = (db.execute('SELECT id, type, amount, fiat_amount, asset_symbol, status, timestamp, details, hash FROM transactions WHERE id = ?', [txId]) as any[]) || [];
    if (rows.length !== 1) {
      console.log(JSON.stringify({ found: false, txId, bankConfirmationVerified: false, ledgerMutated: false }, null, 2));
    } else {
      console.log(JSON.stringify({
        found: true,
        source: 'LOCAL_LEDGER_RECORD',
        bankConfirmationVerified: false,
        ledgerMutated: false,
        transaction: rows[0]
      }, null, 2));
    }
  } catch (error: any) {
    console.error('[READ_ONLY_MANULIFE_REFERENCE_LOOKUP_FAILED]', error?.message || error);
    process.exitCode = 1;
  }
}
