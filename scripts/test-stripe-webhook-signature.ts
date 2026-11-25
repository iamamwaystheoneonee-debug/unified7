import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { verifyStripeWebhookSignature } from '../src/lib/stripe-webhook-signature.js';

const secret = 'whsec_test_only_do_not_use_in_production';
const body = Buffer.from('{"id":"evt_test_123","type":"account.updated"}', 'utf8');
const nowMs = 1_800_000_000_000;
const timestamp = Math.floor(nowMs / 1000);
const signature = crypto.createHmac('sha256', secret)
  .update(String(timestamp)).update('.').update(body).digest('hex');
const header = `t=${timestamp},v1=${signature}`;

const valid = verifyStripeWebhookSignature({ secret, rawBody: body, signatureHeader: header, nowMs });
assert.equal(valid.valid, true, 'valid timestamped raw-body signature should pass');
assert.equal(valid.timestamp, timestamp);

const wrongBody = verifyStripeWebhookSignature({
  secret, rawBody: Buffer.from('{"id":"evt_other"}'), signatureHeader: header, nowMs
});
assert.equal(wrongBody.valid, false);
assert.equal(wrongBody.reason, 'STRIPE_SIGNATURE_MISMATCH');

const stale = verifyStripeWebhookSignature({
  secret, rawBody: body, signatureHeader: `t=${timestamp - 301},v1=${signature}`, nowMs
});
assert.equal(stale.valid, false);
assert.equal(stale.reason, 'STRIPE_SIGNATURE_TIMESTAMP_OUT_OF_TOLERANCE');

const noSecret = verifyStripeWebhookSignature({ secret: '', rawBody: body, signatureHeader: header, nowMs });
assert.equal(noSecret.reason, 'WEBHOOK_SECRET_NOT_CONFIGURED');

const noRawBody = verifyStripeWebhookSignature({ secret, rawBody: undefined, signatureHeader: header, nowMs });
assert.equal(noRawBody.reason, 'RAW_REQUEST_BODY_UNAVAILABLE');

const malformed = verifyStripeWebhookSignature({ secret, rawBody: body, signatureHeader: 't=abc,v1=bad', nowMs });
assert.equal(malformed.reason, 'STRIPE_SIGNATURE_HEADER_MALFORMED');

console.log('Stripe webhook signature tests passed (6 cases).');
