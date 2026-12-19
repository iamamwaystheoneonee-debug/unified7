import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { EncryptedStorage } from '../src/lib/encrypted-db.js';
import { classifyPostgresFailure, postgresConnectionEnvironment, postgresPsqlEnvironment } from '../src/db/postgres-ledger.js';

const repoRoot = process.cwd();
const encryptionKey = 'unified7-ledger-encryption-regression-key-2026';
const originalEnv = {
  NODE_ENV: process.env.NODE_ENV,
  SOVEREIGN_LEDGER_BACKEND: process.env.SOVEREIGN_LEDGER_BACKEND,
  SOVEREIGN_DB_FILE_PATH: process.env.SOVEREIGN_DB_FILE_PATH,
  SOVEREIGN_DB_ENCRYPTION_KEY: process.env.SOVEREIGN_DB_ENCRYPTION_KEY,
  SOVEREIGN_ENCRYPTION_KEY: process.env.SOVEREIGN_ENCRYPTION_KEY,
  BOOTSTRAP_ADMIN_EMAIL: process.env.BOOTSTRAP_ADMIN_EMAIL,
  BOOTSTRAP_ADMIN_PASSWORD: process.env.BOOTSTRAP_ADMIN_PASSWORD,
  BOOTSTRAP_ADMIN_TOTP_SECRET: process.env.BOOTSTRAP_ADMIN_TOTP_SECRET,
  OWNER_EMAIL: process.env.OWNER_EMAIL,
  OWNER_OPEN_ID: process.env.OWNER_OPEN_ID,
  DISABLE_DEFAULT_OWNER_BOOTSTRAP: process.env.DISABLE_DEFAULT_OWNER_BOOTSTRAP
};

function testPostgresConnectionEnvironmentParsesProductionUris(): void {
  const env = postgresConnectionEnvironment(
    'postgresql://ledger-user:p%40ss%3Aword@neon.example.invalid:5444/neondb?sslmode=require&channel_binding=require&application_name=unified7&connect_timeout=8',
    {}
  );
  assert.equal(env.PGHOST, 'neon.example.invalid');
  assert.equal(env.PGPORT, '5444');
  assert.equal(env.PGDATABASE, 'neondb');
  assert.equal(env.PGUSER, 'ledger-user');
  assert.equal(env.PGPASSWORD, 'p@ss:word');
  assert.equal(env.PGSSLMODE, 'require');
  assert.equal(env.PGCHANNELBINDING, 'require');
  assert.equal(env.PGAPPNAME, 'unified7');
  assert.equal(env.PGCONNECT_TIMEOUT, '8');
  assert.notEqual(env.PGDATABASE, 'postgresql://ledger-user:p%40ss%3Aword@neon.example.invalid:5444/neondb?sslmode=require&channel_binding=require&application_name=unified7&connect_timeout=8');
  const encodedDatabase = postgresConnectionEnvironment('postgresql://ledger-user:pw@neon.example.invalid/neo%6Edb', {});
  assert.equal(encodedDatabase.PGDATABASE, 'neondb');
  const queryDatabase = postgresConnectionEnvironment('postgresql://u@neon.example.invalid/path?dbname=ledger%252Farchive&password=query+password', {});
  assert.equal(queryDatabase.PGDATABASE, 'ledger%2Farchive', 'query parameters are percent-decoded exactly once');
  assert.equal(queryDatabase.PGPASSWORD, 'query+password', 'a literal plus in an RFC 3986 query value remains a plus');
  const defaults = postgresConnectionEnvironment('postgresql://u:p@neon.example.invalid/db', {});
  assert.equal(Object.hasOwn(defaults, 'PGSSLMODE'), false, 'absent URI options do not become the string "undefined"');
}

function testPostgresPsqlEnvironmentMatchesProductionPath(): void {
  const url = 'postgresql://ledger-user:p%40ss%3Aword@neon.example.invalid:5444/neondb?sslmode=require&channel_binding=require&application_name=unified7&connect_timeout=8';
  const env = postgresPsqlEnvironment(url, {
    DATABASE_URL: url,
    PGDATABASE: 'partial-database-override',
    PGHOST: 'partial-host-override',
    PGUSER: 'partial-user-override'
  });
  assert.equal(env.PGHOST, 'neon.example.invalid');
  assert.equal(env.PGPORT, '5444');
  assert.equal(env.PGDATABASE, 'neondb');
  assert.equal(env.PGUSER, 'ledger-user');
  assert.equal(env.PGPASSWORD, 'p@ss:word');
  assert.equal(env.PGSSLMODE, 'require');
  assert.equal(env.PGCHANNELBINDING, 'require');
  assert.equal(env.PGCONNECT_TIMEOUT, '8');
  assert.equal(env.DATABASE_URL, undefined, 'psql receives parsed components, never the URI in PGDATABASE or its environment');
  assert.notEqual(env.PGDATABASE, url);

  const ipv6 = postgresConnectionEnvironment('postgresql://user:pw@[2001:db8::1]:5432/db?sslmode=verify-full', {});
  assert.equal(ipv6.PGHOST, '2001:db8::1');
  assert.equal(ipv6.PGSSLMODE, 'verify-full');
}

function testCompleteExplicitLibpqBindingsOverrideStaleDatabaseUrl(): void {
  const staleUrl = 'postgresql://stale-user:stale-password@stale-host.invalid:5432/stale-db?sslmode=require';
  const env = postgresPsqlEnvironment(staleUrl, {
    DATABASE_URL: staleUrl,
    PGHOST: 'verified-host.neon.tech',
    PGPORT: '5432',
    PGDATABASE: 'verified_db',
    PGUSER: 'verified_role',
    PGPASSWORD: 'verified-password',
    PGSSLMODE: 'verify-full',
    PGSSLROOTCERT: '/etc/ssl/certs/ca-certificates.crt',
    PGCHANNELBINDING: 'require'
  });
  assert.equal(env.PGHOST, 'verified-host.neon.tech');
  assert.equal(env.PGPORT, '5432');
  assert.equal(env.PGDATABASE, 'verified_db');
  assert.equal(env.PGUSER, 'verified_role');
  assert.equal(env.PGPASSWORD, 'verified-password');
  assert.equal(env.PGSSLMODE, 'verify-full');
  assert.equal(env.PGSSLROOTCERT, '/etc/ssl/certs/ca-certificates.crt');
  assert.equal(env.PGCHANNELBINDING, 'require');
  assert.equal(env.DATABASE_URL, undefined);
}

function testPostgresFailureClassificationIsSanitized(): void {
  const cases = [
    ['ENOENT', '', 'POSTGRES_LEDGER_CLIENT_UNAVAILABLE'],
    ['ENOTFOUND', '', 'POSTGRES_LEDGER_DNS_FAILED'],
    [undefined, 'could not translate host name "neon.example.invalid"', 'POSTGRES_LEDGER_DNS_FAILED'],
    [undefined, 'password authentication failed for user "private-user"', 'POSTGRES_LEDGER_AUTH_FAILED'],
    [undefined, 'connection refused at private-host:5432', 'POSTGRES_LEDGER_CONNECTIVITY_FAILED'],
    [undefined, 'relation "unified7_ledger" does not exist', 'POSTGRES_LEDGER_SCHEMA_INCOMPATIBLE'],
    [undefined, 'ERROR:  3D000: database "private-db" does not exist', 'POSTGRES_LEDGER_DATABASE_UNAVAILABLE'],
    [undefined, 'ERROR:  55P03: lock not available for private relation', 'POSTGRES_LEDGER_SQLSTATE_55P03'],
    [undefined, 'unrecognized failure containing a private URL', 'POSTGRES_LEDGER_QUERY_FAILED']
  ] as const;
  assert.equal(classifyPostgresFailure(undefined, 'private connection details withheld', 2), 'POSTGRES_LEDGER_CONNECTIVITY_FAILED');
  assert.equal(classifyPostgresFailure(undefined, 'private client details withheld', 1), 'POSTGRES_LEDGER_PSQL_CLIENT_FAILED');
  assert.equal(classifyPostgresFailure(undefined, 'private SQL details withheld', 3), 'POSTGRES_LEDGER_SQL_EXECUTION_FAILED');
  assert.equal(classifyPostgresFailure(undefined, 'password authentication failed for user "private-user"', 2), 'POSTGRES_LEDGER_AUTH_FAILED');
  assert.equal(classifyPostgresFailure(undefined, 'psql: error: SSL error: certificate verify failed for private-host', 2), 'POSTGRES_LEDGER_TLS_FAILED');
  assert.equal(classifyPostgresFailure(undefined, 'invalid URI query parameter in private connection string', 2), 'POSTGRES_LEDGER_CONNECTION_CONFIG_INVALID');
  assert.equal(classifyPostgresFailure(undefined, 'FATAL: role "private-role" does not exist', 2), 'POSTGRES_LEDGER_ROLE_UNKNOWN');
  assert.equal(classifyPostgresFailure(undefined, 'FATAL: database "private-db" does not exist', 2), 'POSTGRES_LEDGER_DATABASE_UNAVAILABLE');
  for (const [code, stderr, expected] of cases) {
    const actual = classifyPostgresFailure(code, stderr);
    assert.equal(actual, expected);
    assert.match(actual, /^POSTGRES_LEDGER_[A-Z0-9_]+$/);
    assert.doesNotMatch(actual, /private|example|user|password|host/i);
  }
}

function ledgerState(details: string) {
  return {
    users: [{ id: 'test-user', email: 'ledger-test@example.invalid' }],
    wallets: [],
    transactions: [{
      id: 'test-transaction',
      userId: 'test-user',
      type: 'RECEIVE',
      assetSymbol: 'USD',
      amount: 1,
      fiatAmount: 1,
      timestamp: 1,
      details,
      hash: 'test-hash',
      status: 'completed',
      ledgerDebit: '',
      ledgerCredit: ''
    }],
    auditLogs: [],
    yieldDestinations: [],
    integrationApiKeys: []
  };
}

function configureWorkspace(directory: string, key?: string): string {
  process.chdir(directory);
  process.env.NODE_ENV = 'production';
  process.env.DISABLE_DEFAULT_OWNER_BOOTSTRAP = 'true';
  delete process.env.SOVEREIGN_LEDGER_BACKEND;
  delete process.env.SOVEREIGN_DB_FILE_PATH;
  delete process.env.SOVEREIGN_DB_ENCRYPTION_KEY;
  if (key) process.env.SOVEREIGN_ENCRYPTION_KEY = key;
  else delete process.env.SOVEREIGN_ENCRYPTION_KEY;
  for (const name of [
    'BOOTSTRAP_ADMIN_EMAIL',
    'BOOTSTRAP_ADMIN_PASSWORD',
    'BOOTSTRAP_ADMIN_TOTP_SECRET',
    'OWNER_EMAIL',
    'OWNER_OPEN_ID'
  ]) {
    delete process.env[name];
  }
  const directoryPath = join(directory, 'src', 'db');
  mkdirSync(directoryPath, { recursive: true });
  return join(directoryPath, 'database.json');
}

async function importLedger(tag: string) {
  const ledgerUrl = pathToFileURL(resolve(repoRoot, 'src', 'db', 'ledger.ts')).href;
  return import(`${ledgerUrl}?${tag}-${Date.now()}-${Math.random()}`);
}

async function withWorkspace(run: (ledgerPath: string) => Promise<void>): Promise<void> {
  const previousDirectory = process.cwd();
  const directory = mkdtempSync(join(tmpdir(), 'unified7-ledger-encryption-'));
  try {
    const ledgerPath = configureWorkspace(directory);
    await run(ledgerPath);
  } finally {
    process.chdir(previousDirectory);
    rmSync(directory, { recursive: true, force: true });
  }
}

async function testMissingKeyFailsClosed(): Promise<void> {
  await withWorkspace(async ledgerPath => {
    EncryptedStorage.writeEncryptedFile(ledgerPath, JSON.stringify(ledgerState('protected')), encryptionKey);
    const original = readFileSync(ledgerPath);
    await assert.rejects(importLedger('missing-key'), /LEDGER_ENCRYPTION_KEY_REQUIRED/);
    assert.ok(readFileSync(ledgerPath).equals(original), 'Missing-key recovery must leave the ledger bytes unchanged.');
  });
}

async function testWrongKeyFailsClosed(): Promise<void> {
  await withWorkspace(async ledgerPath => {
    EncryptedStorage.writeEncryptedFile(ledgerPath, JSON.stringify(ledgerState('protected')), encryptionKey);
    const original = readFileSync(ledgerPath);
    process.env.SOVEREIGN_ENCRYPTION_KEY = `${encryptionKey}-incorrect`;
    await assert.rejects(importLedger('wrong-key'), /LEDGER_DECRYPTION_FAILED/);
    assert.ok(readFileSync(ledgerPath).equals(original), 'Failed authentication must leave the ledger bytes unchanged.');
  });
}

async function testLegacyPlaintextIsReadOnlyInProduction(): Promise<void> {
  await withWorkspace(async ledgerPath => {
    process.env.SOVEREIGN_ENCRYPTION_KEY = encryptionKey;
    const original = JSON.stringify(ledgerState('legacy'));
    const { writeFileSync } = await import('node:fs');
    writeFileSync(ledgerPath, original, 'utf8');

    const { db } = await importLedger('legacy-read-only');
    assert.equal(db.getTransaction('test-transaction')?.details, 'legacy');
    assert.throws(
      () => db.updateTransaction('test-transaction', { details: 'must-not-write' }),
      /LEDGER_LEGACY_PLAINTEXT_REQUIRES_EXPLICIT_MIGRATION/
    );
    assert.equal(readFileSync(ledgerPath, 'utf8'), original, 'Legacy bytes must remain unchanged after a rejected write.');
  });
}

async function testEncryptedReloadUsesAuthenticatedRead(): Promise<void> {
  await withWorkspace(async ledgerPath => {
    process.env.SOVEREIGN_ENCRYPTION_KEY = encryptionKey;
    EncryptedStorage.writeEncryptedFile(ledgerPath, JSON.stringify(ledgerState('before reload')), encryptionKey);

    const { db } = await importLedger('encrypted-reload');
    EncryptedStorage.writeEncryptedFile(ledgerPath, JSON.stringify(ledgerState('after reload')), encryptionKey);
    const future = new Date(Date.now() + 3000);
    utimesSync(ledgerPath, future, future);

    assert.equal(db.getTransaction('test-transaction')?.details, 'after reload');
  });
}

async function main(): Promise<void> {
  console.log('Running ledger encryption security tests...');
  try {
    testPostgresConnectionEnvironmentParsesProductionUris();
    testPostgresPsqlEnvironmentMatchesProductionPath();
    testCompleteExplicitLibpqBindingsOverrideStaleDatabaseUrl();
    testPostgresFailureClassificationIsSanitized();
    await withWorkspace(async ledgerPath => {
      process.env.SOVEREIGN_ENCRYPTION_KEY = encryptionKey;
      const sections = { owner: { id: 'test-user' }, accounts: [{ available_minor: '123' }], assets: [{ symbol: 'USD' }] };
      const original = { ...ledgerState('before'), ...sections };
      EncryptedStorage.writeEncryptedFile(ledgerPath, JSON.stringify(original), encryptionKey);
      const { db } = await importLedger('historical-sections');
      for (const name of Object.keys(sections)) assert.equal(name in db.getState(), false);
      db.updateTransaction('test-transaction', { details: 'after' });
      const saved = JSON.parse(EncryptedStorage.decrypt(readFileSync(ledgerPath, 'utf8'), encryptionKey)!);
      for (const [name, value] of Object.entries(sections)) assert.deepEqual(saved[name], value);
      assert.equal(saved.transactions[0].details, 'after');
      const reopened = await importLedger('historical-reopened');
      assert.equal(reopened.db.getTransaction('test-transaction')?.details, 'after');
    });
    await testMissingKeyFailsClosed();
    await testWrongKeyFailsClosed();
    await testLegacyPlaintextIsReadOnlyInProduction();
    await testEncryptedReloadUsesAuthenticatedRead();
    console.log('Ledger encryption security tests passed.');
  } finally {
    for (const [name, value] of Object.entries(originalEnv)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    process.chdir(repoRoot);
  }
}

main().catch(error => {
  for (const [name, value] of Object.entries(originalEnv)) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  process.chdir(repoRoot);
  console.error(error);
  process.exitCode = 1;
});
