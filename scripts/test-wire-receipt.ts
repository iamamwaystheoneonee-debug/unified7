import assert from 'node:assert/strict';
import { generateWireTransferReceiptPdf } from '../src/lib/wire-receipt-generator.js';
import { generateMonthlyBankStatementPdf } from '../src/lib/monthly-statement-generator.js';

assert.throws(() => generateWireTransferReceiptPdf({
  txId: 'fixture-transaction',
  clearingReference: 'fixture-reference',
  amountCad: 1,
  amountUsd: 1,
  exchangeRate: 1,
  timestamp: new Date(0).toISOString(),
  accountHolder: 'Fixture Owner',
  recipientEmail: 'fixture@example.invalid',
}), /WIRE_RECEIPT_EXTERNAL_EVIDENCE_REQUIRED/);
assert.throws(() => generateMonthlyBankStatementPdf({
  accountHolder: 'Fixture Owner', email: 'fixture@example.invalid', accountNumber: 'fixture-account',
  transitNumber: '00000', institutionNumber: '000', periodStart: '2026-01-01', periodEnd: '2026-01-31',
  openingBalanceCad: 0, totalDepositsCad: 0, totalWithdrawalsCad: 0, closingBalanceCad: 0, transactions: [],
}), /BANK_STATEMENT_PROVIDER_NOT_CONNECTED/);

console.log('PASS: wire receipts and bank statements fail closed without authenticated provider records.');
