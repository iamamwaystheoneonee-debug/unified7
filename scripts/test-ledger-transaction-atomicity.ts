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
    db.execute(
      'INSERT INTO wallets (id, user_id, asset_symbol, balance, public_address_ethereum, public_address_bitcoin) VALUES (?, ?, ?, ?, ?, ?)',
      ['committed-eth-wallet', 'committed-user', 'ETH', 2.5, '0x0000000000000000000000000000000000000001', '']
    );
    db.execute(
      'INSERT INTO transactions (id, user_id, type, asset_symbol, amount, fiat_amount, timestamp, details, hash, status, ledger_debit, ledger_credit) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      ['committed-trade', 'committed-user', 'BUY', 'ETH', 1, 2000, Date.now(), JSON.stringify({ provider: 'coinbase' }), 'idempotency-test-key', 'pending', 'USD', 'ETH']
    );
    db.commit();

    const ownerEthWallets = db.execute('SELECT * FROM wallets WHERE asset_symbol = ?', ['ETH']) as any[];
    assert.equal(ownerEthWallets.length, 1, 'Asset-scoped wallet reads must return the wallet owner record');
    assert.equal(ownerEthWallets[0].publicAddressEthereum, '0x0000000000000000000000000000000000000001');

    const userEthWallets = db.execute(
      'SELECT * FROM wallets WHERE user_id = ? AND asset_symbol = ?',
      ['committed-user', 'ETH']
    ) as any[];
    assert.equal(userEthWallets.length, 1, 'User and asset scoped wallet reads must return exactly the matching wallet');

    db.beginTransaction();
    db.execute('UPDATE wallets SET balance = ? WHERE id = ?', [1.5, 'committed-eth-wallet']);
    db.execute(
      'UPDATE transactions SET status = ?, details = ? WHERE id = ? AND user_id = ?',
      ['completed', JSON.stringify({ provider: 'coinbase', lifecycle: 'FULL_FILL_VERIFIED' }), 'committed-trade', 'committed-user']
    );
    db.commit();

    const updatedWallet = db.execute(
      'SELECT * FROM wallets WHERE user_id = ? AND asset_symbol = ?',
      ['committed-user', 'ETH']
    ) as any[];
    assert.equal(updatedWallet[0].balance, 1.5, 'Wallet reservation and settlement updates must persist by wallet ID');
    const updatedTransaction = db.execute(
      'SELECT * FROM transactions WHERE id = ? OR hash = ?',
      ['committed-trade', 'idempotency-test-key']
    ) as any[];
    assert.equal(updatedTransaction[0].status, 'completed', 'Transaction state update must persist through the supported adapter SQL');

    // Simulate another process writing the encrypted ledger. A subsequent
    // read must decrypt and reload it rather than JSON.parse ciphertext.
    const externallyUpdatedState = JSON.parse(
      EncryptedStorage.readEncryptedFile(databasePath, encryptionKey) || '{}'
    );
    externallyUpdatedState.users.push({
      ...externallyUpdatedState.users[0],
      id: 'external-process-user',
      email: 'external-process@example.test',
      lockedToEmail: 'external-process@example.test'
    });
    EncryptedStorage.writeEncryptedFile(databasePath, JSON.stringify(externallyUpdatedState), encryptionKey);
    const futureMtime = new Date(Date.now() + 2000);
    fs.utimesSync(databasePath, futureMtime, futureMtime);
    const reloadedState = db.getState();
    assert.equal(
      reloadedState.users.some((user: any) => user.id === 'external-process-user'),
      true,
      'reload must decrypt externally updated encrypted ledger files'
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

    // An invalid external ciphertext must fail closed without replacing the
    // last known-good in-memory ledger state.
    const knownGoodUserIds = db.getState().users.map((user: any) => user.id).sort();
    fs.writeFileSync(databasePath, 'tampered-encrypted-ledger-payload', 'utf8');
    const tamperedMtime = new Date(Date.now() + 4000);
    fs.utimesSync(databasePath, tamperedMtime, tamperedMtime);
    assert.throws(
      () => db.getTransaction('trigger-tampered-reload'),
      /LEDGER_DECRYPTION_FAILED/
    );
    assert.deepEqual(
      db.getState().users.map((user: any) => user.id).sort(),
      knownGoodUserIds,
      'failed encrypted reload must preserve the last known-good in-memory state'
    );

    console.log('Ledger transaction atomicity and encrypted reload tests passed.');
  } finally {
    fs.rmSync(testRoot, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
