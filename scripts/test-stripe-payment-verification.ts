import assert from 'node:assert/strict';
import fs from 'node:fs';
import { verifyStripePaymentIntent, verifyStripeCheckoutSession, hasVerifiedExternalSettlement } from '../src/lib/stripe-payment-verification.js';

const expectedUserId = 'user-owner-1';

assert.equal(verifyStripePaymentIntent({
  id: 'pi_processing',
  status: 'processing',
  amount_received: 10000,
  currency: 'usd',
  metadata: { userId: expectedUserId, amountUsd: '100' }
}, expectedUserId).ok, false);

assert.equal(verifyStripePaymentIntent({
  id: 'pi_wrong_owner',
  status: 'succeeded',
  amount_received: 10000,
  currency: 'usd',
  metadata: { userId: 'someone-else', amountUsd: '100' }
}, expectedUserId).ok, false);

assert.equal(verifyStripePaymentIntent({
  id: 'pi_no_amount',
  status: 'succeeded',
  amount_received: 10000,
  currency: 'usd',
  metadata: { userId: expectedUserId }
}, expectedUserId).ok, false);

assert.equal(verifyStripePaymentIntent({
  id: 'pi_wrong_amount',
  status: 'succeeded',
  amount_received: 10000,
  currency: 'usd',
  metadata: { userId: expectedUserId, amountUsd: '500' }
}, expectedUserId).ok, false);

const verifiedIntent = verifyStripePaymentIntent({
  id: 'pi_verified',
  status: 'succeeded',
  amount_received: 10000,
  currency: 'usd',
  metadata: { userId: expectedUserId, amountUsd: '100' }
}, expectedUserId);
assert.equal(verifiedIntent.ok, true);
assert.equal(verifiedIntent.amountUsd, 100);

const unboundIntent = verifyStripePaymentIntent({
  id: 'pi_unbound',
  status: 'succeeded',
  amount_received: 10000,
  currency: 'usd',
  metadata: { userId: expectedUserId, amountUsd: '100' }
}, '');
assert.equal(unboundIntent.ok, false, 'A PaymentIntent without an independently bound expected user must not be credited.');

assert.equal(verifyStripeCheckoutSession({
  id: 'cs_unpaid',
  payment_status: 'unpaid',
  amount_total: 10000,
  currency: 'usd',
  metadata: { userId: expectedUserId, amountUsd: '100' }
}, expectedUserId).ok, false);

assert.equal(verifyStripeCheckoutSession({
  id: 'cs_wrong_owner',
  payment_status: 'paid',
  amount_total: 10000,
  currency: 'usd',
  metadata: { userId: 'other-user', amountUsd: '100' }
}, expectedUserId).ok, false);

const verifiedSession = verifyStripeCheckoutSession({
  id: 'cs_verified',
  payment_status: 'paid',
  amount_total: 10000,
  currency: 'usd',
  metadata: { userId: expectedUserId, amountUsd: '100' }
}, expectedUserId);
assert.equal(verifiedSession.ok, true);
assert.equal(verifiedSession.amountUsd, 100);

const today = new Date().toISOString().slice(0, 10);
const validCadMetadata = { userId: expectedUserId, amountUsd: '100', amountCad: '136.50', fxRate: '1.365', fxRateSource: 'frankfurter.app', fxRateDate: today };
assert.equal(verifyStripePaymentIntent({
  id: 'pi_cad_valid', status: 'succeeded', amount_received: 13650, currency: 'cad', metadata: validCadMetadata
}, expectedUserId).ok, true);
assert.equal(verifyStripePaymentIntent({
  id: 'pi_cad_forged_fx', status: 'succeeded', amount_received: 13650, currency: 'cad',
  metadata: { ...validCadMetadata, amountUsd: '200' }
}, expectedUserId).ok, false);
assert.equal(verifyStripePaymentIntent({
  id: 'pi_cad_stale_fx', status: 'succeeded', amount_received: 13650, currency: 'cad',
  metadata: { ...validCadMetadata, fxRateDate: '2020-01-01' }
}, expectedUserId).ok, false);

const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
assert.equal(verifyStripePaymentIntent({
  id: 'pi_cad_future_fx', status: 'succeeded', amount_received: 13650, currency: 'cad',
  metadata: { ...validCadMetadata, fxRateDate: tomorrow }
}, expectedUserId).ok, false);

const unboundWebhookSession = verifyStripeCheckoutSession({
  id: 'cs_webhook_unbound',
  payment_status: 'paid',
  amount_total: 10000,
  currency: 'usd',
  metadata: { userId: expectedUserId, amountUsd: '100' }
}, '');
assert.equal(unboundWebhookSession.ok, false, 'A paid session without an independently bound expected user must not be credited.');



const serverSource = fs.readFileSync('server.ts', 'utf8');
const cashTransferSource = fs.readFileSync('src/components/CashTransferModal.tsx', 'utf8');
const settlementDialogSource = fs.readFileSync('src/components/SettlementConfirmationDialog.tsx', 'utf8');
const paymentElementSource = fs.readFileSync('src/components/StripePaymentElementModal.tsx', 'utf8');

assert.equal(serverSource.includes("paymentIntentJson.status !== 'succeeded' && paymentIntentJson.status !== 'processing'"), false);
assert.equal(serverSource.includes("Math.max(1, (paymentIntentJson.amount || 100) / 100)"), false);
assert.equal(cashTransferSource.includes('amountUsd || 100'), false);
assert.equal(cashTransferSource.includes('110.12'), false);
assert.equal(cashTransferSource.includes('36.71'), false);
assert.equal(cashTransferSource.includes('bank-stripe-ca'), false);
assert.equal(paymentElementSource.includes('Card deposits unavailable'), true);
assert.equal(paymentElementSource.includes('No PaymentIntent was created'), true);
assert.equal(settlementDialogSource.includes('100% Backed'), false);
assert.equal(settlementDialogSource.includes('VERIFIED LIQUIDITY'), false);
assert.equal(settlementDialogSource.includes('READY_FOR_DISPATCH'), false);

assert.equal(serverSource.includes('STRIPE_DEPOSITS_DISABLED_PENDING_SETTLEMENT_LIFECYCLE'), true);
assert.equal(serverSource.includes('STRIPE_SETTLEMENT_DISABLED'), true);
console.log('PASS: Stripe CAD FX metadata is validated and money movement remains disabled until the settlement lifecycle is complete.');

assert.equal(hasVerifiedExternalSettlement({ status: 'PENDING_EXTERNAL_SETTLEMENT', amountUsd: 25 }), false);
assert.equal(hasVerifiedExternalSettlement({ status: 'SETTLED', amountUsd: 25, externalConfirmationId: 'bank-confirm-1' }), false);
assert.equal(hasVerifiedExternalSettlement({ status: 'SETTLED', amountUsd: 25, externalSettlementVerified: true }), false);
assert.equal(hasVerifiedExternalSettlement({
  status: 'SETTLED',
  amountUsd: 25,
  externalSettlementVerified: true,
  externalConfirmationId: 'bank-confirm-1'
}), true);

