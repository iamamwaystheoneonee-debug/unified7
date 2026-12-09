import assert from 'node:assert/strict';
import { generateKeyPairSync, verify } from 'node:crypto';
import { createIntegrationTrustReceipt, getIntegrationTrustJwks } from '../src/lib/integration-trust.js';

const pair = generateKeyPairSync('ed25519');
const privateKeyPem = pair.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
const publicKey = pair.publicKey;
const now = 1_800_000_000_000;
const grant = {
  id: 'grant-1', userId: 'owner-1', name: 'My approved site', tokenHash: 'a'.repeat(64),
  scopes: ['wallets:read', 'profile:read'], audienceOrigin: 'https://partner.example',
  createdAt: new Date(now).toISOString(), expiresAt: new Date(now + 60_000).toISOString(), revokedAt: null
};

const receipt = createIntegrationTrustReceipt({ privateKeyPem, issuer: 'https://sovereigns.ca', grant, now });
const [encodedHeader, encodedPayload, encodedSignature] = receipt.token.split('.');
const header = JSON.parse(Buffer.from(encodedHeader, 'base64url').toString());
const claims = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString());
assert.equal(header.alg, 'EdDSA');
assert.equal(header.kid, receipt.keyId);
assert.equal(claims.iss, 'https://sovereigns.ca');
assert.equal(claims.aud, 'https://partner.example');
assert.deepEqual(claims.scope, ['profile:read', 'wallets:read']);
assert.equal(typeof claims.sub, 'string');
assert.notEqual(claims.sub, 'owner-1');
assert.equal(claims.exp - claims.iat, 300);
assert.equal(verify(null, Buffer.from(`${encodedHeader}.${encodedPayload}`), publicKey, Buffer.from(encodedSignature, 'base64url')), true);
assert.equal(getIntegrationTrustJwks(privateKeyPem).keys[0].kid, receipt.keyId);

assert.throws(() => createIntegrationTrustReceipt({ privateKeyPem, issuer: 'http://sovereigns.ca', grant, now }), /TRUST_ISSUER_MUST_USE_HTTPS/);
assert.throws(() => createIntegrationTrustReceipt({ privateKeyPem, issuer: 'https://sovereigns.ca', grant: { ...grant, audienceOrigin: undefined }, now }), /TRUST_AUDIENCE_NOT_APPROVED/);
assert.throws(() => createIntegrationTrustReceipt({ privateKeyPem, issuer: 'https://sovereigns.ca', grant: { ...grant, revokedAt: new Date(now).toISOString() }, now }), /TRUST_GRANT_INACTIVE/);
assert.throws(() => createIntegrationTrustReceipt({ privateKeyPem: 'invalid', issuer: 'https://sovereigns.ca', grant, now }), /TRUST_SIGNING_KEY_INVALID/);
assert.throws(() => createIntegrationTrustReceipt({ privateKeyPem, issuer: 'https://sovereigns.ca', grant: { ...grant, scopes: ['transfers:write'] }, now }), /API_SCOPE_NOT_ALLOWED/);
console.log('Integration trust receipt tests passed.');
