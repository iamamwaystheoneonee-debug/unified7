import assert from 'node:assert/strict';
import {
  createWiseSendAnywhereIdempotencyKey,
  hashWiseSendAnywhereRequest,
  isWiseCustomerTransactionId,
  isWisePayoutOwnedBy
} from '../src/lib/wise-payout-idempotency.js';

assert.equal(isWisePayoutOwnedBy(42, '42'), true);
assert.equal(isWisePayoutOwnedBy(' owner-1 ', 'owner-1'), true);
assert.equal(isWisePayoutOwnedBy('owner-1', 'owner-2'), false);
assert.equal(isWisePayoutOwnedBy('', ''), false);

const providerId = createWiseSendAnywhereIdempotencyKey('owner-1', 'tx-1');
assert.equal(isWiseCustomerTransactionId(providerId), true);
assert.equal(createWiseSendAnywhereIdempotencyKey('owner-1', 'tx-1'), providerId);
assert.notEqual(createWiseSendAnywhereIdempotencyKey('owner-2', 'tx-1'), providerId);
assert.notEqual(createWiseSendAnywhereIdempotencyKey('owner-1', 'tx-2'), providerId);
assert.throws(() => createWiseSendAnywhereIdempotencyKey('', 'tx-1'), /IDENTITY_REQUIRED/);

const payoutRequest = {
  amount: 25,
  sourceCurrency: 'USD',
  bankDetails: { accountNumber: 'sensitive-test-value', routingNumber: 'routing-test-value' }
};
assert.equal(
  hashWiseSendAnywhereRequest(payoutRequest),
  hashWiseSendAnywhereRequest({
    bankDetails: { routingNumber: 'routing-test-value', accountNumber: 'sensitive-test-value' },
    sourceCurrency: 'USD',
    amount: 25
  })
);
assert.notEqual(
  hashWiseSendAnywhereRequest(payoutRequest),
  hashWiseSendAnywhereRequest({ ...payoutRequest, amount: 26 })
);

console.log('Wise send-anywhere owner binding and durable idempotency checks passed.');
