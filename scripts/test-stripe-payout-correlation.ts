import assert from 'node:assert/strict';
import { matchesStripePayoutCorrelation } from '../src/lib/stripe-payout-correlation.js';

assert.equal(matchesStripePayoutCorrelation('{"payoutId":"po_legacy"}', 'po_legacy'), true);
assert.equal(matchesStripePayoutCorrelation({
  settlement: { stripePayoutId: 'po_settlement' }
}, 'po_settlement'), true);
assert.equal(matchesStripePayoutCorrelation(JSON.stringify({
  settlement: { stripePayoutId: 'po_settlement' }
}), 'po_other'), false);
assert.equal(matchesStripePayoutCorrelation('not-json', 'po_legacy'), false);
assert.equal(matchesStripePayoutCorrelation({ payoutId: 'po_legacy' }, ''), false);

console.log('Stripe payout correlation matches provider IDs in existing and settlement details.');
