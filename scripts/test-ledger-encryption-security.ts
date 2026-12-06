import fs from 'fs';
import os from 'os';
import path from 'path';
import { pathToFileURL } from 'url';
import { EncryptedStorage } from '../src/lib/encrypted-db.js';

const repoRoot = process.cwd();
const originalEnv = {
  NODE_ENV: process.env.NODE_ENV,
  SOVEREIGN_DB_FILE_PATH: process.env.SOVEREIGN_DB_FILE_PATH,
  SOVEREIGN_ENCRYPTION_KEY: process.env.SOVEREIGN_ENCRYPTION_KEY,
  SOVEREIGN_DB_ENCRYPTION_KEY: process.env.SOVEREIGN_DB_ENCRYPTION_KEY,
  BOOTSTRAP_ADMIN_EMAIL: process.env.BOOTSTRAP_ADMIN_EMAIL,
  BOOTSTRAP_ADMIN_PASSWORD: process.env.BOOTSTRAP_ADMIN_PASSWORD,
  BOOTSTRAP_ADMIN_TOTP_SECRET: process.env.BOOTSTRAP_ADMIN_TOTP_SECRET
};

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}

function restoreEnv(): void {
  for (const [key, value] of Object.entries(originalEnv)) {
    if (typeof value === 'string') process.env[key] = value;
    else delete process.env[key];
  }
}

function workspace(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'unified7-ledger-encryption-'));
}

function configure(temp: string, key?: string): string {
  process.env.NODE_ENV = 'production';
  process.env.SOVEREIGN_DB_FILE_PATH = path.join('src', 'db', 'database.json');
  if (key) process.env.SOVEREIGN_ENCRYPTION_KEY = key;
  else delete process.env.SOVEREIGN_ENCRYPTION_KEY;
  delete process.env.SOVEREIGN_DB_ENCRYPTION_KEY;
  for (const name of ['BOOTSTRAP_ADMIN_EMAIL', 'BOOTSTRAP_ADMIN_PASSWORD', 'BOOTSTRAP_ADMIN_TOTP_SECRET']) {
    delete process.env[name];
  }
  process.chdir(temp);
  fs.mkdirSync(path.join(temp, 'src', 'db'), { recursive: true });
  return path.join(temp, 'src', 'db', 'database.json');
}

async function importLedger(tag: string): Promise<any> {
  const moduleUrl = `${pathToFileURL(path.join(repoRoot, 'src', 'db', 'ledger.ts')).href}?${tag}-${Date.now()}-${Math.random()}`;
  return import(moduleUrl);
}

async function testMissingKeyFailsClosed(): Promise<void> {
  const temp = workspace();
  const previous = process.cwd();
  try {
    const dbPath = configure(temp);
    let error = '';
    try {
      await importLedger('missing-key');
    } catch (err: any) {
      error = String(err?.message || err);
    }
    assert(error.includes('LEDGER_ENCRYPTION_KEY_REQUIRED'), 'Expected new ledger initialization to fail without an encryption key.');
    assert(!fs.existsSync(dbPath), 'A missing-key startup must not create a plaintext ledger file.');
  } finally {
    process.chdir(previous);
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

async function testEncryptedReloadUsesAuthenticatedDecrypt(): Promise<void> {
  const temp = workspace();
  const previous = process.cwd();
  const key = 'ledger-encryption-test-key-2026-strong';
  try {
    const dbPath = configure(temp, key);
    const module = await importLedger('encrypted-reload');
    const raw = fs.readFileSync(dbPath, 'utf8');
    assert(!raw.trimStart().startsWith('{'), 'Production ledger file must not be stored as plaintext JSON.');
    const initial = EncryptedStorage.readEncryptedFile(dbPath, key);
    assert(initial !== null, 'New encrypted ledger should decrypt with its configured key.');

    const state = {
      users: [], wallets: [],
      transactions: [{
        id: 'reload-test', userId: 'user-test', type: 'RECEIVE', assetSymbol: 'USD',
        amount: 1, fiatAmount: 1, timestamp: Date.now(), details: 'authenticated reload',
        hash: 'hash-test', status: 'completed', ledgerDebit: '', ledgerCredit: ''
      }],
      auditLogs: [], bankAccounts: [], yieldDestinations: []
    };
    EncryptedStorage.writeEncryptedFile(dbPath, JSON.stringify(state), key);
    const future = new Date(Date.now() + 3000);
    fs.utimesSync(dbPath, future, future);
    const tx = module.db.getTransaction('reload-test');
    assert(tx?.details === 'authenticated reload', 'Disk reload should decrypt and read the updated encrypted ledger.');
  } finally {
    process.chdir(previous);
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

async function testLegacyPlaintextIsNotRewritten(): Promise<void> {
  const temp = workspace();
  const previous = process.cwd();
  const key = 'ledger-encryption-test-key-2026-strong';
  try {
    const dbPath = configure(temp, key);
    const legacyState = {
      users: [], wallets: [],
      transactions: [{
        id: 'legacy-test', userId: 'user-test', type: 'RECEIVE', assetSymbol: 'USD',
        amount: 1, fiatAmount: 1, timestamp: Date.now(), details: 'legacy data',
        hash: 'legacy-hash', status: 'completed', ledgerDebit: '', ledgerCredit: ''
      }],
      auditLogs: [], bankAccounts: [], yieldDestinations: []
    };
    const originalBytes = JSON.stringify(legacyState, null, 2);
    fs.writeFileSync(dbPath, originalBytes, 'utf8');
    const module = await importLedger('legacy-readonly');
    assert(module.db.getTransaction('legacy-test')?.details === 'legacy data', 'Legacy plaintext should remain readable for controlled migration.');
    let error = '';
    try {
      module.db.updateTransaction('legacy-test', { details: 'must-not-write' });
    } catch (err: any) {
      error = String(err?.message || err);
    }
    assert(error.includes('LEDGER_LEGACY_PLAINTEXT_REQUIRES_EXPLICIT_MIGRATION'), 'Legacy plaintext writes must require an explicit migration.');
    assert(fs.readFileSync(dbPath, 'utf8') === originalBytes, 'Legacy ledger bytes must remain unchanged after rejected write.');
  } finally {
    process.chdir(previous);
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

async function testWrongKeyDoesNotFallBackToPlaintext(): Promise<void> {
  const temp = workspace();
  const previous = process.cwd();
  const correctKey = 'ledger-encryption-test-key-2026-strong';
  try {
    const dbPath = configure(temp, correctKey);
    EncryptedStorage.writeEncryptedFile(dbPath, JSON.stringify({
      users: [], wallets: [], transactions: [], auditLogs: [], bankAccounts: [], yieldDestinations: []
    }), correctKey);
    const originalBytes = fs.readFileSync(dbPath);
    process.env.SOVEREIGN_ENCRYPTION_KEY = 'different-wrong-key-2026-strong-value';
    let error = '';
    try {
      await importLedger('wrong-key');
    } catch (err: any) {
      error = String(err?.message || err);
    }
    assert(error.includes('LEDGER_DECRYPTION_FAILED'), 'Wrong key must fail authentication rather than fall back.');
    assert(fs.readFileSync(dbPath).equals(originalBytes), 'Failed decryption must not modify the encrypted ledger.');
  } finally {
    process.chdir(previous);
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

async function main(): Promise<void> {
  console.log('Running ledger encryption security tests...');
  try {
    await testMissingKeyFailsClosed();
    await testEncryptedReloadUsesAuthenticatedDecrypt();
    await testLegacyPlaintextIsNotRewritten();
    await testWrongKeyDoesNotFallBackToPlaintext();
    console.log('Ledger encryption security tests passed.');
  } finally {
    process.chdir(repoRoot);
    restoreEnv();
  }
}

main().catch((error) => {
  process.chdir(repoRoot);
  restoreEnv();
  console.error(error);
  process.exitCode = 1;
});
