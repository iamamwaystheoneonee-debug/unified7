import fs from 'fs';
import os from 'os';
import path from 'path';
import { EncryptedStorage } from '../src/lib/encrypted-db.js';

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}

async function main() {
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'unified7-ledger-transaction-'));
  const databasePath = path.join(workspace, 'database.json');
  const encryptionKey = 'isolated-test-ledger-encryption-key-2026';

  process.env.NODE_ENV = 'test';
  process.env.SOVEREIGN_DB_FILE_PATH = databasePath;
  process.env.SOVEREIGN_DB_ENCRYPTION_KEY = encryptionKey;
  delete process.env.SOVEREIGN_ENCRYPTION_KEY;
  delete process.env.BOOTSTRAP_ADMIN_EMAIL;
  delete process.env.BOOTSTRAP_ADMIN_PASSWORD;
  delete process.env.BOOTSTRAP_ADMIN_TOTP_SECRET;

  try {
    const { db } = await import('../src/db/ledger.js');

    db.execute(
      'INSERT INTO wallets (id, user_id, asset_symbol, balance, public_address_ethereum, public_address_bitcoin, identityLocked, productionMode, blockchainLinked, lockedToEmail) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      ['wallet-test-usd', 'user-test', 'USD', 100, '', '', true, 'live', false, 'test@example.invalid']
    );

    db.beginTransaction();
    db.execute('UPDATE wallets SET balance = ? WHERE user_id = ? AND asset_symbol = ?', [25, 'user-test', 'USD']);
    db.rollback();

    let wallets = db.execute('SELECT * FROM wallets WHERE user_id = ? AND asset_symbol = ?', ['user-test', 'USD']) as any[];
    assert(Number(wallets[0]?.balance) === 100, 'Rollback must discard uncommitted changes.');

    db.beginTransaction();
    db.execute('UPDATE wallets SET balance = ? WHERE user_id = ? AND asset_symbol = ?', [75, 'user-test', 'USD']);
    db.commit();

    wallets = db.execute('SELECT * FROM wallets WHERE user_id = ? AND asset_symbol = ?', ['user-test', 'USD']) as any[];
    assert(Number(wallets[0]?.balance) === 75, 'Commit must apply the transaction snapshot to live state.');

    const decrypted = EncryptedStorage.readEncryptedFile(databasePath, encryptionKey);
    assert(Boolean(decrypted), 'Committed ledger file must remain decryptable with the configured test key.');
    const persisted = JSON.parse(String(decrypted));
    assert(Number(persisted.wallets?.[0]?.balance) === 75, 'Committed balance must be persisted to disk.');

    console.log('Ledger transaction semantics passed: rollback, commit, and encrypted persistence.');
  } finally {
    fs.rmSync(workspace, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
