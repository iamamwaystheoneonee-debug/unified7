import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { createTransactionIntent } from '../src/lib/transaction-intent.js';
import { createTrustedIntentExecutor, type TrustedExecutionStore } from '../src/lib/trusted-intent-executor.js';
import type { TrustProviderAdapter } from '../src/lib/trust-provider.js';

const pair = generateKeyPairSync('ed25519');
const privateKeyPem = pair.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
const now = Date.now();
const signedIntent = createTransactionIntent({
  issuer: 'https://sovereigns.ca', audience: 'https://provider.example', privateKeyPem,
  subject: 'user-1', grantId: 'grant-1', provider: 'provider-1', operation: 'withdraw',
  asset: 'CAD', amount: '12.00', network: 'INTERAC', destination: 'acct-1',
});
let authorized = true;
let claims = 0;
let settlements = 0;
let reviews = 0;
const store: TrustedExecutionStore = {
  isAuthorized: () => authorized,
  providerConnection: () => 'provider-connection-1',
  claim: () => { claims++; return { status: 'CLAIMED', attempt: 1 }; },
  settle: () => { settlements++; },
  review: () => { reviews++; },
};
const evidence = { provider: 'provider-1', reference: 'ref-1', status: 'settled' as const, settledAt: new Date(now).toISOString(), evidence: { receipt: 'provider-signed' } };
let executes = 0;
const adapter: TrustProviderAdapter = {
  id: 'provider-1',
  status: async () => 'LIVE_VERIFIED',
  capabilities: async () => ['withdraw'],
  execute: async (_intent, idempotencyKey, providerConnectionId?: string) => {
    assert.equal(idempotencyKey, signedIntent.intent.idempotencyKey);
    assert.equal(providerConnectionId, 'provider-connection-1', 'Provider execution must use the exact connection authorized by the claimed grant');
    executes++;
    return evidence;
  },
  verifySettlement: async () => true,
};
const registeredAdapters = new Map([[adapter.id, adapter]]);
const executeTrustedIntent = createTrustedIntentExecutor({
  adapters: registeredAdapters,
  issuer: 'https://sovereigns.ca', audience: 'https://provider.example',
  signingPrivateKeyPem: privateKeyPem, store,
});
registeredAdapters.clear(); // Runtime registry changes after boot cannot replace execution adapters.

const result = await executeTrustedIntent({ signedIntent, actor: 'test' });
assert.deepEqual(result, { status: 'SETTLED', providerReference: 'ref-1', attempt: 1 });
assert.equal(claims, 1);
assert.equal(executes, 1);
assert.equal(settlements, 1);

let unboundAdapterCalls = 0;
const unboundExecutor = createTrustedIntentExecutor({
  adapters: new Map([[adapter.id, { ...adapter, execute: async () => { unboundAdapterCalls++; return evidence; } }]]),
  issuer: 'https://sovereigns.ca', audience: 'https://provider.example', signingPrivateKeyPem: privateKeyPem,
  store: { ...store, providerConnection: () => null },
});
await assert.rejects(unboundExecutor({ signedIntent, actor: 'test' }), /TRUST_GRANT_CONNECTION_UNAVAILABLE/);
assert.equal(unboundAdapterCalls, 0, 'An unbound grant must not reach its provider adapter');
assert.equal(claims, 2, 'Connection binding is resolved only after durable intent claim');

const simulatedExecutor = createTrustedIntentExecutor({
  adapters: new Map([[adapter.id, { ...adapter, status: async () => 'SIMULATED' }]]),
  issuer: 'https://sovereigns.ca', audience: 'https://provider.example', signingPrivateKeyPem: privateKeyPem, store,
});
await assert.rejects(simulatedExecutor({ signedIntent, actor: 'test' }), /NOT_LIVE_VERIFIED/);
assert.equal(claims, 2);

authorized = false;
await assert.rejects(executeTrustedIntent({ signedIntent, actor: 'test' }), /GRANT_REVOKED_OR_EXPIRED/);
assert.equal(claims, 2);

authorized = true;
const badSettlementExecutor = createTrustedIntentExecutor({
  adapters: new Map([[adapter.id, { ...adapter, verifySettlement: async () => false }]]),
  issuer: 'https://sovereigns.ca', audience: 'https://provider.example', signingPrivateKeyPem: privateKeyPem, store,
});
await assert.rejects(badSettlementExecutor({ signedIntent, actor: 'test' }), /EVIDENCE_UNVERIFIED/);
assert.equal(reviews, 2);
assert.equal(settlements, 1);

const unregisteredExecutor = createTrustedIntentExecutor({
  adapters: new Map(), issuer: 'https://sovereigns.ca', audience: 'https://provider.example',
  signingPrivateKeyPem: privateKeyPem, store,
});
await assert.rejects(unregisteredExecutor({ signedIntent, actor: 'test' }), /PROVIDER_NOT_REGISTERED/);
assert.throws(() => createTrustedIntentExecutor({
  adapters: new Map([['spoofed', adapter]]), issuer: 'https://sovereigns.ca', audience: 'https://provider.example',
  signingPrivateKeyPem: privateKeyPem, store,
}), /REGISTRY_INVALID/);
console.log('Trusted transaction execution boundary tests passed.');
