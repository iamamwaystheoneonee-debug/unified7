import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

async function main() {
  const testRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'unified7-ledger-tx-'));
  const databasePath = path.join(testRoot, 'ledger.enc');
  const encryptionKey = 'test-only-ledger-key-do-not-use-in-production';

  process.env.NODE_ENV = 'test';
  process.env.SOVEREIGN_DB_FILE_PATH = databasePath;
  process.env.SOVEREIGN_DB_ENCRYPTION_KEY = encryptionKey;

  try {
    const [{ db }, { EncryptedStorage }] = await Promise.all([
      import('../src/db/ledger.js'),
      import('../src/lib/encrypted-db.js')
    ]);

    const insertUser = (id: string, email: string) => db.execute(
      'INSERT INTO users (id, name, email, passwordHash, salt, twoFactorSecret, twoFactorEnabled, kycLevel, citizenship) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [id, id, email, 'hash', 'salt', '', false, 1, 'CA']
    );

    db.beginTransaction();
    insertUser('committed-user', 'committed@example.test');
    db.commit();

    assert.equal(
      db.getState().users.some((user: any) => user.id === 'committed-user'),
      true,
      'commit must promote staged writes into in-memory ledger state'
    );

    const persistedAfterCommit = JSON.parse(
      EncryptedStorage.readEncryptedFile(databasePath, encryptionKey) || '{}'
    );
    assert.equal(
      persistedAfterCommit.users.some((user: any) => user.id === 'committed-user'),
      true,
      'commit must persist staged writes to the encrypted ledger file'
    );

    db.beginTransaction();
    insertUser('rolled-back-user', 'rolled-back@example.test');
    db.rollback();

    assert.equal(
      db.getState().users.some((user: any) => user.id === 'rolled-back-user'),
      false,
      'rollback must discard staged writes'
    );

    const persistedAfterRollback = JSON.parse(
      EncryptedStorage.readEncryptedFile(databasePath, encryptionKey) || '{}'
    );
    assert.equal(
      persistedAfterRollback.users.some((user: any) => user.id === 'rolled-back-user'),
      false,
      'rollback must not persist staged writes'
    );

    console.log('Ledger transaction atomicity tests passed.');
  } finally {
    fs.rmSync(testRoot, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
