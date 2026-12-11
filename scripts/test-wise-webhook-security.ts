import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { verifyWiseProductionWebhook, verifyWiseWebhookSignature } from '../src/lib/wise-live-integration';

const rawBody = Buffer.from('{"event_type":"balances#credit","event_id":"test-event"}');
const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
const validRsaSignature = crypto.sign('RSA-SHA256', rawBody, privateKey).toString('base64');

assert.equal(await verifyWiseProductionWebhook(rawBody, '', publicKeyPem), false);
assert.equal(await verifyWiseProductionWebhook(rawBody, validRsaSignature, publicKeyPem), true);
assert.equal(await verifyWiseProductionWebhook(rawBody, 'invalid-signature', publicKeyPem), false);
assert.equal(await verifyWiseProductionWebhook(rawBody, 'nonempty-signature', 'invalid-public-key'), false);
assert.equal(verifyWiseWebhookSignature(rawBody, ''), false);
assert.equal(verifyWiseWebhookSignature(rawBody, 'unverified-signature'), false);

const testSecret = 'wise-webhook-test-secret';
const validHmacSignature = crypto.createHmac('sha256', testSecret).update(rawBody).digest('hex');
assert.equal(verifyWiseWebhookSignature(rawBody, validHmacSignature, testSecret), true);
assert.equal(verifyWiseWebhookSignature(rawBody, 'invalid-signature', testSecret), false);

console.log('PASS: Wise webhook verification rejects missing, invalid, and verifier-error signatures.');
