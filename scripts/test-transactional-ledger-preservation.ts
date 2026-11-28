import assert from 'node:assert/strict';
import initSqlJs from 'sql.js';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { TransactionalLedgerEngine } from '../src/lib/transactional-ledger.js';

const originalNodeEnv = process.env.NODE_ENV;
const originalLedgerPath = process.env.LEDGER_DB_PATH;
const root = mkdtempSync(join(tmpdir(), 'unified7-ledger-preservation-'));

try {
  process.env.NODE_ENV = 'test';

  const corruptPath = join(root, 'corrupt.sqlite');
  const corruptBytes = Buffer.from('not-a-sqlite-database; preserve this file');
  writeFileSync(corruptPath, corruptBytes);
  process.env.LEDGER_DB_PATH = corruptPath;
  await assert.rejects(
    () => TransactionalLedgerEngine.init(),
    /TRANSACTIONAL_LEDGER_INVALID_FILE_PRESERVED/
  );
  assert.deepEqual(readFileSync(corruptPath), corruptBytes,
    'Invalid existing ledger bytes must remain byte-for-byte unchanged.');
  assert.equal(readdirSync(root).some((name) => name.startsWith('corrupt.sqlite.corrupt.')), false,
    'The engine must not rename or quarantine the original ledger automatically.');

  const emptyPath = join(root, 'empty.sqlite');
  writeFileSync(emptyPath, Buffer.alloc(0));
  process.env.LEDGER_DB_PATH = emptyPath;
  await assert.rejects(
    () => TransactionalLedgerEngine.init(),
    /TRANSACTIONAL_LEDGER_EMPTY_FILE_PRESERVED/
  );
  assert.equal(readFileSync(emptyPath).length, 0,
    'An existing empty ledger file must not be replaced with a new database.');

  const engineSource = readFileSync(new URL('../src/lib/transactional-ledger.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(engineSource, /ALLOW_EMPTY_LEDGER_BOOTSTRAP/,
    'Production must never expose an environment override that recreates a missing authoritative ledger.');

  const SQL = await initSqlJs();
  const incompletePath = join(root, 'schema-incomplete.sqlite');
  const incompleteDb = new SQL.Database();
  incompleteDb.run('CREATE TABLE unrelated_records (id TEXT PRIMARY KEY, payload TEXT);');
  const incompleteBytes = Buffer.from(incompleteDb.export());
  incompleteDb.close();
  writeFileSync(incompletePath, incompleteBytes);
  process.env.LEDGER_DB_PATH = incompletePath;
  await assert.rejects(
    () => TransactionalLedgerEngine.init(),
    /TRANSACTIONAL_LEDGER_SCHEMA_INCOMPLETE_FILE_PRESERVED/
  );
  assert.deepEqual(readFileSync(incompletePath), incompleteBytes,
    'A valid SQLite file with an incomplete ledger schema must remain byte-for-byte unchanged.');

  const completePath = join(root, 'schema-complete.sqlite');
  const completeDb = new SQL.Database();
  completeDb.run(`
    CREATE TABLE ledger_entries (
      id TEXT PRIMARY KEY,
      tx_id TEXT UNIQUE,
      reference_id TEXT UNIQUE,
      idempotency_key TEXT UNIQUE,
      account_id TEXT NOT NULL DEFAULT 'primary_usd',
      type TEXT NOT NULL,
      amount REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'USD',
      status TEXT NOT NULL DEFAULT 'SETTLED',
      entry_hash TEXT UNIQUE,
      payload TEXT,
      created_at TEXT NOT NULL
    );
    CREATE TABLE accounts (
      account_id TEXT PRIMARY KEY,
      balance REAL NOT NULL DEFAULT 0.0,
      currency TEXT NOT NULL DEFAULT 'USD',
      updated_at TEXT NOT NULL
    );
    CREATE INDEX idx_entries_account ON ledger_entries(account_id);
    CREATE INDEX idx_entries_tx_id ON ledger_entries(tx_id);
    CREATE INDEX idx_entries_idempotency ON ledger_entries(idempotency_key);
    INSERT INTO accounts (account_id, balance, currency, updated_at)
      VALUES ('primary_usd', 42.5, 'USD', '2026-11-28T00:00:00.000Z');
  `);
  const completeBytes = Buffer.from(completeDb.export());
  completeDb.close();
  writeFileSync(completePath, completeBytes);
  process.env.LEDGER_DB_PATH = completePath;
  await TransactionalLedgerEngine.init();
  assert.equal(await TransactionalLedgerEngine.getAccountBalance('primary_usd'), 42.5,
    'A schema-valid existing ledger must remain readable.');
  assert.deepEqual(readFileSync(completePath), completeBytes,
    'Startup must not rewrite a schema-valid existing ledger file.');

  console.log('PASS: transactional ledger fails closed and preserves malformed/empty existing files.');
} finally {
  if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
  else process.env.NODE_ENV = originalNodeEnv;
  if (originalLedgerPath === undefined) delete process.env.LEDGER_DB_PATH;
  else process.env.LEDGER_DB_PATH = originalLedgerPath;
  rmSync(root, { recursive: true, force: true });
}
