import assert from 'node:assert/strict';
import { PostgresLedgerStore } from '../src/db/postgres-ledger-store.js';

const store = new PostgresLedgerStore<{ accounts: Array<{ id: string; balance: number }> }>({
  databaseUrl: 'postgres://test:test@127.0.0.1:1/unified7_test',
  encryptionKey: 'test-only-key-material-with-more-than-32-characters'
});

const encrypt = Reflect.get(store, 'encrypt') as (value: { accounts: Array<{ id: string; balance: number }> }) => { envelope: string; sha256: string };
const decrypt = Reflect.get(store, 'decrypt') as (envelope: string, hash: string) => { accounts: Array<{ id: string; balance: number }> };

try {
  const source = { accounts: [{ id: 'acct-test', balance: 123.45 }] };
  const encrypted = encrypt.call(store, source);
  assert.deepEqual(decrypt.call(store, encrypted.envelope, encrypted.sha256), source);
  console.log('[LEDGER CRYPTO TEST] AES-256-GCM round-trip: PASS');

  const envelope = JSON.parse(encrypted.envelope) as { ciphertext: string };
  const ciphertext = Buffer.from(envelope.ciphertext, 'base64');
  ciphertext[0] ^= 1;
  envelope.ciphertext = ciphertext.toString('base64');
  assert.throws(
    () => decrypt.call(store, JSON.stringify(envelope), encrypted.sha256),
    /authenticate|Unsupported state|bad decrypt/i
  );
  console.log('[LEDGER CRYPTO TEST] Ciphertext tamper rejection: PASS');

  assert.throws(
    () => decrypt.call(store, encrypted.envelope, 'not-a-sha256'),
    /integrity hash format/i
  );
  console.log('[LEDGER CRYPTO TEST] Invalid digest format rejection: PASS');

  assert.throws(
    () => decrypt.call(store, encrypted.envelope, '0'.repeat(64)),
    /integrity hash mismatch/i
  );
  console.log('[LEDGER CRYPTO TEST] Digest mismatch rejection: PASS');
} finally {
  await store.close();
}
