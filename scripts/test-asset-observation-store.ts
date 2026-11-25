import assert from 'node:assert/strict';
import { createAssetObservationStore, type ObservationDbClient, type ObservationDbPool } from '../src/lib/asset-observation-store';
import type { EvmChainScanResult } from '../src/lib/multi-chain-watch-sync';

const observation = {
  chainId: 10 as const, chainName: 'Optimism', addressId: 'wallet-1',
  address: '0x1111111111111111111111111111111111111111',
  asset: 'ETH', contractAddress: null, decimals: 18, rawAmount: '1000000000000000000',
  formattedAmount: '1', blockNumber: 123, blockHash: '0x' + 'a'.repeat(64),
  blockTimestamp: 1700000000, providerObservedAt: '2026-11-25T08:00:00.000Z',
  evidence: 'RPC_READ_AT_BLOCK' as const, addressEvidence: 'AUTHENTICATED_USER_WALLET_RECORD' as const
};
const results: EvmChainScanResult[] = [{
  chainId: 10, chainName: 'Optimism', status: 'SUCCESS', observations: [observation], errors: []
}];

async function main() {
  const statements: string[] = [];
  const tenantContexts: string[] = [];
  let releaseCount = 0;
  let insertedRows = 0;
  const client: ObservationDbClient = {
    async query(sql: string, values?: unknown[]) {
      statements.push(sql.trim().split(/\s+/).slice(0, 3).join(' '));
      if (sql.includes('set_config')) tenantContexts.push(String(values?.[0] || ''));
      if (sql.includes('INSERT INTO asset_balance_observations')) {
        insertedRows++;
        return { rowCount: 1 };
      }
      return { rowCount: null };
    },
    release() { releaseCount++; }
  };
  const pool: ObservationDbPool = { async connect() { return client; } };
  const store = createAssetObservationStore(pool);

  await assert.rejects(() => store.persist('', results), /AUTHENTICATED_USER_ID_REQUIRED/);
  assert.equal(statements.length, 0, 'invalid identity must not reach database');
  const saved = await store.persist('session-user-123', results);
  assert.deepEqual(saved, { inserted: 1, duplicates: 0, attempted: 1 });
  assert.equal(insertedRows, 1);
  assert.deepEqual(statements.map(s => s.split(' ')[0]), ['BEGIN', 'SELECT', 'INSERT', 'COMMIT']);
  assert.deepEqual(tenantContexts, ['session-user-123'], 'tenant context must be transaction-local and session-derived');
  assert.equal(releaseCount, 1);

  // Fractional token balances must pass canonical decimal validation.
  const fractional = await store.persist('session-user-123', [{
    ...results[0], observations: [{
      ...observation, asset: 'USDC', contractAddress: '0x2222222222222222222222222222222222222222',
      decimals: 6, rawAmount: '1234500', formattedAmount: '1.2345'
    }]
  }]);
  assert.deepEqual(fractional, { inserted: 1, duplicates: 0, attempted: 1 });

  const empty = await store.persist('session-user-123', [{
    chainId: 10, chainName: 'Optimism', status: 'NOT_CONFIGURED', observations: [], errors: []
  }]);
  assert.deepEqual(empty, { inserted: 0, duplicates: 0, attempted: 0 });

  const bad = { ...observation, rawAmount: '-1' };
  await assert.rejects(() => store.persist('session-user-123', [{
    ...results[0], observations: [bad]
  }]), /OBSERVATION_PAYLOAD_INVALID/);

  let rolledBack = false;
  const failingPool: ObservationDbPool = {
    async connect() {
      return {
        async query(sql: string) {
          if (sql.includes('INSERT INTO')) throw new Error('write failed');
          if (sql.trim() === 'ROLLBACK') rolledBack = true;
          return { rowCount: null };
        },
        release() {}
      };
    }
  };
  await assert.rejects(() => createAssetObservationStore(failingPool).persist('user-1', results), /write failed/);
  assert.equal(rolledBack, true, 'partial batch must roll back atomically');

  await assert.rejects(() => store.persist('session-user-123', [{
    ...results[0], observations: [{ ...observation, formattedAmount: '9' }]
  }]), /OBSERVATION_PAYLOAD_INVALID/);
  await assert.rejects(() => store.persist('session-user-123', [{
    ...results[0], observations: [{ ...observation, addressEvidence: 'USER_ASSERTED' as any }]
  }]), /OBSERVATION_PAYLOAD_INVALID/);
  await assert.rejects(() => store.persist('session-user-123', [{
    ...results[0], observations: [{ ...observation, addressEvidence: 'IMPORTED_REGISTRY_UNVERIFIED' }]
  }]), /OBSERVATION_PAYLOAD_INVALID/);
  console.log('PASS: append-only observation store enforces authenticated identity, validation, and atomic idempotent writes.');
}
void main();
