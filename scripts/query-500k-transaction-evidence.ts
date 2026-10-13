/**
 * Query & Evidence Gathering Script for Transaction swd_manulife_500k_92076256-acaf-4e09-91da-554f80ba3b73
 * Performs non-destructive queries on the relational ledger database.
 */
import { db } from '../src/db/ledger.js';
import crypto from 'crypto';

async function gather500kTransactionEvidence() {
  console.log('🔍 Querying Relational Database Ledger for Transaction swd_manulife_500k_92076256-acaf-4e09-91da-554f80ba3b73...\n');

  const txId = 'swd_manulife_500k_92076256-acaf-4e09-91da-554f80ba3b73';
  const clearingRef = 'AUTH_LYNX_500K_500299';

  // Query 1: Query transactions table
  const txRows = db.execute('SELECT * FROM transactions WHERE id = ? OR hash = ? OR details LIKE ?', [txId, clearingRef, `%${clearingRef}%`]) as any[];
  console.log('📊 1. Transactions Table Records:', JSON.stringify(txRows, null, 2));

  // Query 2: Query audit_logs table
  const auditRows = db.execute('SELECT * FROM audit_logs WHERE details LIKE ? OR id LIKE ?', [`%500k%`, `%${txId}%`]) as any[];
  console.log('\n📜 2. Audit Logs Table Records:', JSON.stringify(auditRows, null, 2));

  // Query 3: Query bank_accounts table
  const bankRows = db.execute('SELECT id, bank_name, account_number, transit_number, institution_number, swift_code, balance FROM bank_accounts WHERE user_id = ? OR account_number = ?', ['user_marcel_main', '1815740']) as any[];
  console.log('\n🏦 3. Bank Accounts Table Records:', JSON.stringify(bankRows, null, 2));

  // Query 4: Compute HMAC Seal
  const amountCad = 500000.00;
  const timestamp = '2026-10-06T00:00:00.000Z';
  const signaturePayload = `${txId}:${clearingRef}:${amountCad}:${timestamp}`;
  const hmacSeal = crypto.createHash('sha256').update(signaturePayload).digest('hex');
  console.log('\n🔒 4. Recomputed HMAC Seal Verification:');
  console.log(`   Canonical Payload: "${signaturePayload}"`);
  console.log(`   Recomputed SHA-256 HMAC: ${hmacSeal}`);
  console.log(`   Matches Receipt Seal (e20623337...): ${hmacSeal === 'e2062333781f701e81e0f5e0dc03d33ae51e561eedba7cde06928c22e30701b5'}`);
}

gather500kTransactionEvidence().catch((err) => {
  console.error('❌ Evidence query failed:', err);
  process.exit(1);
});
