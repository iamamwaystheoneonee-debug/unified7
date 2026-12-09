import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { EncryptedStorage } from '../src/lib/encrypted-db.js';
import { PostgresLedger, ledgerSql, postgresSessionRevoked, revokePostgresSession } from '../src/db/postgres-ledger.js';

const dbName = process.env.PGDATABASE || '';
assert.match(dbName, /^unified7_portable_test(?:_[a-z0-9]+)?$/, 'Only the isolated portable test database may be used');
const key = randomUUID() + randomUUID();
process.env.SOVEREIGN_DB_ENCRYPTION_KEY = key;
const psql = (sql: string) => ledgerSql(sql);
const migration = readFileSync(new URL('../ops/portable/sql/001-ledger.sql', import.meta.url), 'utf8');
psql(migration);
assert.equal(psql('SELECT count(*) FROM unified7_ledger;'), '0', 'Test database must start empty');

const state = {
  users: [{ id: 'synthetic-user-1', name: 'Synthetic fixture', email: 'fixture@example.invalid' }],
  wallets: [{ id: 'synthetic-wallet-1', userId: 'synthetic-user-1', balance: 12.34, fixture: true }],
  transactions: [], auditLogs: [], yieldDestinations: [],
};
const ciphertext = EncryptedStorage.encrypt(JSON.stringify(state), key);
psql(`INSERT INTO unified7_ledger(revision,ciphertext) VALUES(1,'${ciphertext}');`);

const writerA = new PostgresLedger();
const writerB = new PostgresLedger();
assert.equal(JSON.parse(writerA.read()).wallets[0].fixture, true);
writerB.read();
writerA.write(JSON.stringify({ ...state, transactions: [{ id: 'synthetic-tx-1', fixture: true }] }));
assert.throws(() => writerB.write(JSON.stringify(state)), /POSTGRES_LEDGER_CONCURRENT_WRITER/);
assert.throws(() => writerB.write(JSON.stringify(state)), /POSTGRES_LEDGER_RESTART_REQUIRED/);
const current = JSON.parse(new PostgresLedger().read());
assert.equal(current.transactions[0].id, 'synthetic-tx-1');

const sid = `sess_${randomUUID()}`;
assert.equal(revokePostgresSession(sid, Math.floor(Date.now() / 1000) + 3600), true);
assert.equal(postgresSessionRevoked(sid), true);
assert.equal(revokePostgresSession(sid, Math.floor(Date.now() / 1000) + 3600), false);

const archive = mkdtempSync(path.join(tmpdir(), 'u7-portable-test-'));
const file = path.join(archive, 'synthetic.json');
const runTool = (...args: string[]) => spawnSync(process.execPath, ['dist/ledger-tool.cjs', ...args], {
  env: { ...process.env, PGDATABASE: dbName }, encoding: 'utf8', timeout: 30_000,
});
try {
  const backedUp = runTool('backup', file);
  assert.equal(backedUp.status, 0, backedUp.stderr);
  assert.equal((readFileSync(file, 'utf8').match(/"sha256"/g) || []).length, 1);
  assert.equal(runTool('verify', file).status, 0);

  const tampered = path.join(archive, 'tampered.json');
  const envelope = JSON.parse(readFileSync(file, 'utf8'));
  const tamperedEnvelope = { ...envelope };
  tamperedEnvelope.ciphertext = tamperedEnvelope.ciphertext.slice(0, -1) + (tamperedEnvelope.ciphertext.endsWith('A') ? 'B' : 'A');
  writeFileSync(tampered, JSON.stringify(tamperedEnvelope));
  assert.notEqual(runTool('verify', tampered).status, 0);

  const restoreDb = `${dbName}_restore`;
  assert.match(restoreDb, /^unified7_portable_test_[a-z0-9]+$/);
  const createDb = spawnSync('createdb', ['-O', process.env.PGUSER || 'postgres', restoreDb], { env: process.env, encoding: 'utf8' });
  assert.equal(createDb.status, 0, createDb.stderr);
  try {
    const schema = spawnSync('psql', ['-Xq', '-v', 'ON_ERROR_STOP=1', '-d', restoreDb], {
      env: process.env, input: migration, encoding: 'utf8',
    });
    assert.equal(schema.status, 0, schema.stderr);
    const restored = spawnSync(process.execPath, ['dist/ledger-tool.cjs', 'restore', file], {
      env: { ...process.env, PGDATABASE: restoreDb }, encoding: 'utf8', timeout: 30_000,
    });
    assert.equal(restored.status, 0, restored.stderr);
    assert.equal(spawnSync('psql', ['-XqAt', '-d', restoreDb, '-c', 'SELECT revision FROM unified7_ledger;'], {
      env: process.env, encoding: 'utf8',
    }).stdout.trim(), '1', 'A restored snapshot starts at its initial revision.');
    const restoredCiphertext = spawnSync('psql', ['-XqAt', '-d', restoreDb, '-c', 'SELECT ciphertext FROM unified7_ledger;'], {
      env: process.env, encoding: 'utf8',
    }).stdout.trim();
    assert.equal(restoredCiphertext, envelope.ciphertext, 'Restore must preserve the verified encrypted snapshot.');
    const restoredState = JSON.parse(EncryptedStorage.decrypt(restoredCiphertext, key) || 'null');
    assert.equal(restoredState.transactions[0].id, 'synthetic-tx-1');
    const secondRestore = spawnSync(process.execPath, ['dist/ledger-tool.cjs', 'restore', file], {
      env: { ...process.env, PGDATABASE: restoreDb }, encoding: 'utf8', timeout: 30_000,
    });
    assert.notEqual(secondRestore.status, 0, 'Restore must refuse to overwrite an existing ledger');
  } finally {
    spawnSync('dropdb', [restoreDb], { env: process.env, encoding: 'utf8' });
  }
} finally {
  rmSync(archive, { recursive: true, force: true });
}
console.log('Portable PostgreSQL checks passed using isolated synthetic records.');
