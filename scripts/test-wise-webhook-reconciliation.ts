import assert from 'node:assert/strict';
import {
  calculateWiseWalletBalance,
  canProcessWiseFinancialWebhook,
  createWiseWebhookEventMarkerId,
  getWiseWebhookEventId,
  isWiseWebhookEventProcessed,
  resolveWiseWebhookOwner
} from '../src/lib/wise-webhook-reconciliation.js';

const event = {
  event_type: 'balances#credit',
  data: { profile_id: 'profile-2', amount: { value: 5, currency: 'USD' } }
};
assert.equal(getWiseWebhookEventId({ id: 'event-1', ...event }), 'event-1');
assert.equal(
  getWiseWebhookEventId(event),
  getWiseWebhookEventId({
    data: { amount: { currency: 'USD', value: 5 }, profile_id: 'profile-2' },
    event_type: 'balances#credit'
  })
);

const markerId = createWiseWebhookEventMarkerId('balances#credit', 'event-1');
assert.equal(isWiseWebhookEventProcessed([{ id: markerId }], markerId), true);
assert.equal(isWiseWebhookEventProcessed([], markerId), false);
assert.notEqual(markerId, createWiseWebhookEventMarkerId('balances#debit', 'event-1'));

const users = [
  { id: 'user-1', wiseProfileId: 'profile-1' },
  { id: 'user-2', wiseProfileId: 2 }
];
assert.equal(resolveWiseWebhookOwner(users, 'profile-1'), 'user-1');
assert.equal(resolveWiseWebhookOwner(users, 'unknown-profile'), undefined);
assert.equal(resolveWiseWebhookOwner(users, ''), undefined);
assert.equal(resolveWiseWebhookOwner([
  ...users,
  { id: 'user-3', wiseProfileId: 'profile-1' }
], 'profile-1'), undefined);

assert.equal(canProcessWiseFinancialWebhook('balances#credit', false), false);
assert.equal(canProcessWiseFinancialWebhook('transfers#state-change', false), false);
assert.equal(canProcessWiseFinancialWebhook('cards#tokenization-challenge', false), true);
assert.equal(calculateWiseWalletBalance(10, 2, undefined, 'credit'), 12);
assert.equal(calculateWiseWalletBalance(10, 2, undefined, 'debit'), 8);
assert.equal(calculateWiseWalletBalance(10, 2, 0, 'credit'), 0);
assert.throws(
  () => calculateWiseWalletBalance(1, 2, undefined, 'debit'),
  /INSUFFICIENT_LOCAL_BALANCE/
);
assert.throws(
  () => calculateWiseWalletBalance(1, 0, undefined, 'credit'),
  /AMOUNT_INVALID/
);

console.log('Wise webhook identity, owner binding, durable deduplication, and balance checks passed.');
