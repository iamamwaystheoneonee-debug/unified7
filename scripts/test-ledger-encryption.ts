import assert from 'node:assert/strict';
import { EncryptedStorage } from '../src/lib/encrypted-db.js';

const testKey = 'unified7-ledger-encryption-test-key-2026';
const original = JSON.stringify({
  users: [{ id: 'synthetic-user', email: 'ledger-test@example.invalid' }],
  wallets: [{ id: 'wallet-test', userId: 'synthetic-user', balance: 12.5 }]
});

const encrypted = EncryptedStorage.encrypt(original, testKey);
assert.notEqual(encrypted, original, 'encrypted payload must not equal plaintext');
assert.equal(
  EncryptedStorage.decrypt(encrypted, testKey),
  original,
  'the configured key must decrypt the original payload'
);

const originalConsoleError = console.error;
try {
  console.error = () => undefined;
  assert.equal(
    EncryptedStorage.decrypt(encrypted, testKey + '-wrong'),
    null,
    'an incorrect key must fail authentication'
  );
  assert.equal(
    EncryptedStorage.decrypt(encrypted.slice(0, 24), testKey),
    null,
    'a truncated encrypted payload must fail authentication'
  );
  assert.equal(
    EncryptedStorage.decrypt(original, testKey),
    null,
    'plaintext JSON must not be accepted as an encrypted payload'
  );
} finally {
  console.error = originalConsoleError;
}

console.log('Ledger encryption regression checks: PASS');
