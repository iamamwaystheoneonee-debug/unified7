import assert from 'node:assert/strict';
import { readStripePayoutReceipt } from '../src/lib/stripe-payout-client.js';

await assert.rejects(
  readStripePayoutReceipt(Response.json({
    error: 'LIVE_EXECUTION_RECONCILIATION_REQUIRED',
    transactionExecuted: false
  }, { status: 503 })),
  /blocked until verified bank settlement/
);

await assert.rejects(
  readStripePayoutReceipt(Response.json({ success: true }, { status: 200 })),
  /did not contain a verified provider receipt/
);

const receipt = await readStripePayoutReceipt(Response.json({
  payoutId: 'po_verified_123',
  amountUsd: 12.5,
  amountCad: 17,
  bankName: 'Example Bank',
  accountMask: '***1234',
  beneficiary: 'Verified Beneficiary',
  clearingMethod: 'Verified adapter',
  auditHash: '0x' + 'ab'.repeat(32),
  timestamp: '2026-12-10T00:00:00.000Z',
  status: 'PROCESSING'
}, { status: 200 }));
assert.equal(receipt.payoutId, 'po_verified_123');
assert.equal(receipt.status, 'PROCESSING');
assert.equal(receipt.auditHash, '0x' + 'ab'.repeat(32));

console.log('Stripe payout client rejects blocked and unverified payout responses.');
