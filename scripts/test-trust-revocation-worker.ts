import assert from 'node:assert/strict';
import { deliverTrustRevocations, type TrustRevocationStore } from '../src/lib/trust-revocation-worker';
import type { TrustProviderAdapter } from '../src/lib/trust-provider';

const rows = [
  { id: 1, grantId: 'grant-a', provider: 'provider-a', providerConnectionId: 'connection-a', attempt: 1 },
  { id: 2, grantId: 'grant-b', provider: 'provider-b', providerConnectionId: 'connection-b', attempt: 1 },
  { id: 3, grantId: 'grant-c', provider: 'provider-c', providerConnectionId: 'connection-c', attempt: 2 },
];
const completions: Array<{ id: number; delivered: boolean }> = [];
const store: TrustRevocationStore = {
  claim: (worker, limit) => {
    assert.equal(worker, 'test-worker');
    assert.equal(limit, 10);
    return rows;
  },
  complete: (delivery, worker, delivered) => {
    assert.equal(worker, 'test-worker');
    completions.push({ id: delivery.id, delivered });
    return true;
  },
};
const revoked: string[] = [];
const adapterA = {
  id: 'provider-a', status: async () => 'LIVE_VERIFIED', capabilities: async () => ['withdraw'],
  execute: async () => { throw new Error('unused'); }, verifySettlement: async () => false,
  revoke: async (connectionId: string) => { revoked.push(connectionId); },
} as unknown as TrustProviderAdapter;
const adapterC = {
  ...adapterA,
  id: 'provider-c',
  revoke: async () => { throw new Error('provider timeout'); },
} as TrustProviderAdapter;

const result = await deliverTrustRevocations({
  worker: 'test-worker', adapters: new Map([[adapterA.id, adapterA], [adapterC.id, adapterC]]), store,
});
assert.deepEqual(revoked, ['connection-a']);
assert.deepEqual(result, { claimed: 3, delivered: 1, retry: 2 });
assert.deepEqual(completions, [
  { id: 1, delivered: true }, { id: 2, delivered: false }, { id: 3, delivered: false },
]);
console.log('Trust revocation worker tests passed.');
