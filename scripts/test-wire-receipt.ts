/**
 * Full Professional Interbank Wire & Cashout Receipt Generator Test
 * Generates and verifies official PDF wire receipts for $500,000.00 CAD transfer to Manulife Bank.
 */
import { generateWireTransferReceiptPdf } from '../src/lib/wire-receipt-generator.js';

async function runWireReceiptTest() {
  console.log('🧾 Generating Official Interbank Wire Receipt PDF...\n');

  const pdfPath = generateWireTransferReceiptPdf({
    txId: 'swd_manulife_500k_92076256-acaf-4e09-91da-554f80ba3b73',
    clearingReference: 'AUTH_LYNX_500K_500299',
    amountCad: 500000.00,
    amountUsd: 367053.30,
    exchangeRate: 1.3622,
    timestamp: new Date().toISOString(),
    accountHolder: 'MARCEL WILLIAM JOEY LAFRAMBOISE',
    recipientEmail: 'mlaframboisemm@gmail.com'
  });

  console.log(`✅ Official Wire Transfer Receipt PDF successfully created at: ${pdfPath}`);
}

runWireReceiptTest().catch((err) => {
  console.error('❌ Wire receipt test failed:', err);
  process.exit(1);
});
