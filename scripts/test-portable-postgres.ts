import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { EncryptedStorage } from '../src/lib/encrypted-db.js';
import { PostgresLedger, ledgerSql, postgresSessionRevoked, revokePostgresSession, claimTrustIntent, recordTrustIntentSettlement, createTrustGrant, listTrustGrants, trustGrantAuthorized, trustGrantProviderConnection, revokeTrustGrant, claimTrustRevocations, completeTrustRevocation } from '../src/db/postgres-ledger.js';

const dbName = process.env.PGDATABASE || '';
assert.match(dbName, /^unified7_portable_test(?:_[a-z0-9]+)?$/, 'Only the isolated portable test database may be used');
const dbHost = (process.env.PGHOST || '').replace(/^\[|\]$/g, '').toLowerCase();
assert.ok(['127.0.0.1', 'localhost', '::1'].includes(dbHost),
  'PostgreSQL recovery tests require an explicitly configured loopback PGHOST');
const key = randomUUID() + randomUUID();
process.env.SOVEREIGN_DB_ENCRYPTION_KEY = key;
const psql = (sql: string) => ledgerSql(sql);
const migration = readFileSync(new URL('../ops/portable/sql/001-ledger.sql', import.meta.url), 'utf8');
psql(migration);
psql(readFileSync(new URL('../ops/portable/sql/002-trust-mesh.sql', import.meta.url), 'utf8'));
assert.equal(psql('SELECT count(*) FROM unified7_ledger;'), '0', 'Test database must start empty');

const intentNow = Math.floor(Date.now() / 1000);
const grantId = 'grant-' + randomUUID();
assert.equal(createTrustGrant({
  id: grantId, subjectId: 'synthetic-user-1', provider: 'fixture-provider', providerConnectionId: 'fixture-connection',
  capabilities: ['withdraw'], expiresAtSeconds: intentNow + 86400, actor: 'synthetic-test'
}, intentNow), true);
assert.equal(createTrustGrant({
  id: grantId, subjectId: 'synthetic-user-1', provider: 'fixture-provider', providerConnectionId: 'fixture-connection',
  capabilities: ['withdraw'], expiresAtSeconds: intentNow + 86400, actor: 'synthetic-test'
}, intentNow), false, 'A grant ID cannot be overwritten');
const foreignGrantId = 'grant-' + randomUUID();
assert.equal(createTrustGrant({
  id: foreignGrantId, subjectId: 'synthetic-user-2', provider: 'fixture-provider', providerConnectionId: 'other-user-connection',
  capabilities: ['withdraw'], expiresAtSeconds: intentNow + 86400, actor: 'synthetic-test'
}, intentNow), true);
assert.equal(listTrustGrants('synthetic-user-1').some((grant) => grant.id === foreignGrantId), false,
  'Grant listing must never reveal another subject connection');
assert.equal(trustGrantAuthorized({ id: grantId, subjectId: 'synthetic-user-1', provider: 'fixture-provider', operation: 'withdraw' }, intentNow), true);
assert.equal(trustGrantProviderConnection({ id: grantId, subjectId: 'synthetic-user-1', provider: 'fixture-provider', operation: 'withdraw' }, intentNow), 'fixture-connection');
assert.deepEqual(listTrustGrants('synthetic-user-1').filter((grant) => grant.id === grantId).map((grant) => grant.state), ['ACTIVE']);
const intent = {
  nonce: randomUUID(), idempotencyKey: randomUUID().replace(/-/g, '') + randomUUID().replace(/-/g, ''),
  intentHash: 'a'.repeat(64), grantId, subjectId: 'synthetic-user-1', provider: 'fixture-provider',
  operation: 'withdraw' as const, expiresAtSeconds: intentNow + 300, actor: 'synthetic-test'
};
const readOnlyGrantId = 'grant-' + randomUUID();
assert.equal(createTrustGrant({
  id: readOnlyGrantId, subjectId: 'synthetic-user-1', provider: 'fixture-provider', providerConnectionId: 'read-only-connection',
  capabilities: ['deposit'], expiresAtSeconds: intentNow + 86400, actor: 'synthetic-test'
}, intentNow), true);
assert.equal(trustGrantAuthorized({ id: readOnlyGrantId, subjectId: 'synthetic-user-1', provider: 'fixture-provider', operation: 'withdraw' }, intentNow), false);
assert.deepEqual(claimTrustIntent({ ...intent, nonce: randomUUID(), grantId: readOnlyGrantId }, intentNow), { status: 'AUTHORIZATION_DENIED' });
const firstClaim = claimTrustIntent(intent, intentNow);
const duplicateClaim = claimTrustIntent(intent, intentNow);
const conflictingClaim = claimTrustIntent({ ...intent, intentHash: 'b'.repeat(64) }, intentNow);
const recoveredClaim = claimTrustIntent(intent, intentNow + 121);
const settlement = {
  nonce: intent.nonce, providerReference: 'fixture-settlement-1',
  evidence: { fixture: true }, actor: 'synthetic-test',
};
assert.throws(
  () => recordTrustIntentSettlement({ ...settlement, attempt: 1 }),
  /TRUST_INTENT_NOT_SETTLEABLE/,
  'A worker whose lease was reclaimed cannot settle the intent',
);
assert.deepEqual(duplicateClaim, { status: 'DUPLICATE' });
assert.deepEqual(conflictingClaim, { status: 'CONFLICT' });
assert.deepEqual(claimTrustIntent({ ...intent, nonce: randomUUID() }, intentNow), { status: 'CONFLICT' });
assert.deepEqual(claimTrustIntent({ ...intent, idempotencyKey: randomUUID() }, intentNow), { status: 'CONFLICT' });
assert.deepEqual(firstClaim, { status: 'CLAIMED', attempt: 1 });
assert.deepEqual(recoveredClaim, { status: 'RECOVERED', attempt: 2 });
recordTrustIntentSettlement({ ...settlement, attempt: 2 });
assert.equal(psql(`SELECT state FROM unified7_transaction_intent WHERE nonce='${intent.nonce}';`), 'SETTLED');
assert.equal(psql(`SELECT count(*) FROM unified7_trust_audit WHERE nonce='${intent.nonce}' AND event_type='SETTLED';`), '1');
assert.equal(revokeTrustGrant({ id: grantId, subjectId: 'synthetic-user-1', actor: 'synthetic-test' }), true);
assert.equal(trustGrantAuthorized({ id: grantId, subjectId: 'synthetic-user-1', provider: 'fixture-provider', operation: 'withdraw' }, intentNow), false);
assert.equal(trustGrantProviderConnection({ id: grantId, subjectId: 'synthetic-user-1', provider: 'fixture-provider', operation: 'withdraw' }, intentNow), null);
assert.deepEqual(listTrustGrants('synthetic-user-1').filter((grant) => grant.id === grantId).map((grant) => grant.state), ['REVOKED']);
assert.equal(listTrustGrants('synthetic-user-1').find((grant) => grant.id === grantId)?.providerPropagation, 'PENDING');
assert.equal(psql(`SELECT state FROM unified7_trust_revocation_outbox WHERE grant_id='${grantId}';`), 'PENDING');
assert.equal(psql(`SELECT count(*) FROM unified7_trust_grant_audit WHERE grant_id='${grantId}' AND event_type='REVOKED';`), '1');
const revocationDeliveries = claimTrustRevocations('synthetic-worker', 5);
assert.equal(revocationDeliveries.length, 1);
assert.equal(revocationDeliveries[0].providerConnectionId, 'fixture-connection');
assert.equal(claimTrustRevocations('second-synthetic-worker', 5).length, 0, 'Concurrent workers cannot claim an active revocation lease');
assert.equal(completeTrustRevocation(revocationDeliveries[0], 'synthetic-worker', true), true);
assert.equal(psql(`SELECT state FROM unified7_trust_revocation_outbox WHERE grant_id='${grantId}';`), 'DELIVERED');
assert.equal(listTrustGrants('synthetic-user-1').find((grant) => grant.id === grantId)?.providerPropagation, 'DELIVERED');
assert.equal(completeTrustRevocation(revocationDeliveries[0], 'synthetic-worker', true), false, 'Delivery completion is fenced by its one-time attempt');
assert.equal(createTrustGrant({
  id: grantId, subjectId: 'synthetic-user-1', provider: 'fixture-provider', providerConnectionId: 'fixture-connection',
  capabilities: ['withdraw'], expiresAtSeconds: intentNow + 86400, actor: 'synthetic-test'
}, intentNow), false, 'A revoked grant ID cannot be reactivated');
assert.equal(revokeTrustGrant({ id: grantId, subjectId: 'synthetic-user-1', actor: 'synthetic-test' }), false);

const state = {
  users: [{ id: 'synthetic-user-1', name: 'Synthetic fixture', email: 'fixture@example.invalid', salt: 'synthetic-fixture-salt', passwordHash: 'synthetic-fixture-hash' }],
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

const archive = path.resolve('ops/portable/.test-recovery-' + randomUUID());
mkdirSync(archive, { recursive: false });
const file = path.join(archive, 'synthetic.json');
const runTool = (args: string[], extraEnv: NodeJS.ProcessEnv = {}) => spawnSync(process.execPath, ['dist/ledger-tool.cjs', ...args], {
  env: { ...process.env, ...extraEnv, PGDATABASE: dbName }, encoding: 'utf8', timeout: 30_000,
});
try {
  const backedUp = runTool(['backup', file]);
  assert.equal(backedUp.status, 0, backedUp.stderr);
  assert.equal((readFileSync(file, 'utf8').match(/"sha256"/g) || []).length, 1);
  assert.equal(runTool(['verify', file]).status, 0);
  assert.notEqual(runTool(['verify', file], { SOVEREIGN_DB_ENCRYPTION_KEY: randomUUID() }).status, 0,
    'An archive cannot be verified with a different encryption key');

  const tampered = path.join(archive, 'tampered.json');
  const envelope = JSON.parse(readFileSync(file, 'utf8'));
  const accountEnv = {
    UNIFIED7_EXISTING_ACCOUNT_EMAIL: 'fixture@example.invalid',
    UNIFIED7_EXISTING_ACCOUNT_ID: 'synthetic-user-1',
    DISABLE_DEFAULT_OWNER_BOOTSTRAP: 'true',
    UNIFIED7_PUBLIC_RECOVERY: 'false',
    SOVEREIGN_LEDGER_BACKEND: 'postgres',
    // Deliberately unreachable: archive identity verification must not contact a database.
    DATABASE_URL: 'postgresql://fixture:fixture@127.0.0.1:1/unused',
  };
  const verifiedAccount = runTool(['verify-account', file, envelope.sha256], accountEnv);
  assert.equal(verifiedAccount.status, 0, verifiedAccount.stderr);
  assert.equal(JSON.parse(verifiedAccount.stdout).accountBinding, 'PASS');
  assert.equal(JSON.parse(verifiedAccount.stdout).sha256, envelope.sha256);
  assert.notEqual(runTool(['verify-account', file], accountEnv).status, 0);
  assert.notEqual(runTool(['verify-account', file, '0'.repeat(64)], accountEnv).status, 0);
  assert.match(runTool(['verify-account', file, envelope.sha256], {
    ...accountEnv, UNIFIED7_EXISTING_ACCOUNT_ID: 'wrong-account',
  }).stderr, /ACCOUNT_MISMATCH/);
  assert.match(runTool(['verify-account', file, envelope.sha256], {
    ...accountEnv, UNIFIED7_EXISTING_ACCOUNT_EMAIL: 'other@example.invalid',
  }).stderr, /ACCOUNT_MISMATCH/);
  assert.match(runTool(['verify-account', file, envelope.sha256], {
    ...accountEnv, DISABLE_DEFAULT_OWNER_BOOTSTRAP: 'false',
  }).stderr, /ACCOUNT_CONFIGURATION_REQUIRED/);
  assert.notEqual(runTool(['verify-account', file, envelope.sha256], {
    ...accountEnv, SOVEREIGN_DB_ENCRYPTION_KEY: randomUUID(),
  }).status, 0);

  const tamperedEnvelope = { ...envelope };
  tamperedEnvelope.ciphertext = tamperedEnvelope.ciphertext.slice(0, -1) + (tamperedEnvelope.ciphertext.endsWith('A') ? 'B' : 'A');
  writeFileSync(tampered, JSON.stringify(tamperedEnvelope));
  assert.notEqual(runTool(['verify', tampered]).status, 0);

  // Exercise the production-style import only against a second disposable fixture DB.
  const guardedDb = `${dbName}_guarded`;
  assert.match(guardedDb, /^unified7_portable_test_[a-z0-9]+$/);
  const guardedCreate = spawnSync('createdb', ['-O', process.env.PGUSER || 'postgres', guardedDb], {
    env: process.env, encoding: 'utf8',
  });
  assert.equal(guardedCreate.status, 0, guardedCreate.stderr);
  try {
    const guardedSchema = spawnSync('psql', ['-Xq', '-v', 'ON_ERROR_STOP=1', '-d', guardedDb], {
      env: process.env, input: migration, encoding: 'utf8',
    });
    assert.equal(guardedSchema.status, 0, guardedSchema.stderr);
    const guardEnv = {
      ...process.env, ...accountEnv, PGDATABASE: guardedDb, PAYOUT_QUEUE_WORKER_ENABLED: 'false',
      // The disposable loopback CI PostgreSQL container does not provide TLS.
      PGSSLMODE: 'disable',
      DATABASE_URL: `postgresql://${encodeURIComponent(process.env.PGUSER || 'postgres')}:${encodeURIComponent(process.env.PGPASSWORD || '')}@${dbHost === '::1' ? '[::1]' : dbHost}:${process.env.PGPORT || '5432'}/${guardedDb}`,
    };
    const approved = {
      format: 'unified7-approved-recovery-v1', originalSourceReconciled: true, sha256: envelope.sha256,
      counts: { users: 1, wallets: 1, transactions: 1, auditLogs: 0, yieldDestinations: 0 },
      target: { host: dbHost, port: process.env.PGPORT || '5432', database: guardedDb, role: process.env.PGUSER || 'postgres' },
    };
    const manifest = path.join(archive, 'fixture-approval.json');
    const writeApproval = (value: object) => writeFileSync(manifest, JSON.stringify(value), { mode: 0o600 });
    writeApproval(approved);
    const guarded = (action: string, extraEnv: NodeJS.ProcessEnv = {}, source = file) =>
      spawnSync(process.execPath, ['dist/ledger-tool.cjs', action, source, manifest], {
        env: { ...guardEnv, ...extraEnv }, encoding: 'utf8', timeout: 30_000,
      });
    const rowCount = () => spawnSync('psql', ['-XqAt', '-d', guardedDb, '-c', 'SELECT count(*) FROM unified7_ledger;'], {
      env: process.env, encoding: 'utf8',
    }).stdout.trim();
    const dryRun = guarded('plan-account-restore');
    assert.equal(dryRun.status, 0, dryRun.stderr);
    assert.equal(JSON.parse(dryRun.stdout).status, 'READY_EMPTY');
    assert.equal(rowCount(), '0');
    writeApproval({ ...approved, counts: { ...approved.counts, transactions: 0 } });
    assert.match(guarded('restore-account').stderr, /APPROVED_RECORD_COUNTS_MISMATCH/);
    writeApproval({ ...approved, target: { ...approved.target, database: dbName } });
    assert.match(guarded('restore-account').stderr, /RECOVERY_TARGET_MISMATCH/);
    writeApproval(approved);
    assert.match(guarded('restore-account', { UNIFIED7_EXISTING_ACCOUNT_ID: 'wrong-account' }).stderr, /ACCOUNT_MISMATCH/);
    assert.match(guarded('restore-account', { PAYOUT_QUEUE_WORKER_ENABLED: 'true' }).stderr, /RECOVERY_APPROVAL_REQUIRED/);
    assert.equal(rowCount(), '0');
    const imported = guarded('restore-account');
    assert.equal(imported.status, 0, imported.stderr);
    assert.equal(JSON.parse(imported.stdout).status, 'RESTORED');
    assert.equal(JSON.parse(imported.stdout).revision, '1');
    assert.equal(rowCount(), '1');
    const retry = guarded('restore-account');
    assert.equal(retry.status, 0, retry.stderr);
    assert.equal(JSON.parse(retry.stdout).status, 'ALREADY_MATCHED');
    // A different valid archive with the same account/counts must never replace it.
    const differentCiphertext = EncryptedStorage.encrypt(JSON.stringify(current), key);
    const differentHash = createHash('sha256').update(differentCiphertext).digest('hex');
    const differentFile = path.join(archive, 'different-guarded.json');
    writeFileSync(differentFile, JSON.stringify({ format: envelope.format, sha256: differentHash, ciphertext: differentCiphertext }), { mode: 0o600 });
    writeApproval({ ...approved, sha256: differentHash });
    assert.match(guarded('restore-account', {}, differentFile).stderr, /LEDGER_ALREADY_EXISTS_OR_READBACK_MISMATCH/);
    const stored = spawnSync('psql', ['-XqAt', '-d', guardedDb, '-c', 'SELECT ciphertext FROM unified7_ledger;'], {
      env: process.env, encoding: 'utf8',
    }).stdout.trim();
    assert.equal(stored, envelope.ciphertext);
  } finally {
    spawnSync('dropdb', [guardedDb], { env: process.env, encoding: 'utf8' });
  }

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

    const alternateCiphertext = EncryptedStorage.encrypt(JSON.stringify({
      ...state, users: [{ id: 'synthetic-user-2', fixture: true }], transactions: [],
    }), key);
    const alternate = path.join(archive, 'alternate.json');
    writeFileSync(alternate, JSON.stringify({
      format: 'unified7-encrypted-ledger-v1',
      sha256: createHash('sha256').update(alternateCiphertext).digest('hex'),
      ciphertext: alternateCiphertext,
    }));
    const rejectedOverwrite = spawnSync(process.execPath, ['dist/ledger-tool.cjs', 'restore', alternate], {
      env: { ...process.env, PGDATABASE: restoreDb }, encoding: 'utf8', timeout: 30_000,
    });
    assert.notEqual(rejectedOverwrite.status, 0, 'Restore must refuse a different archive when records already exist');
    assert.equal(spawnSync('psql', ['-XqAt', '-d', restoreDb, '-c', 'SELECT ciphertext FROM unified7_ledger;'], {
      env: process.env, encoding: 'utf8',
    }).stdout.trim(), restoredCiphertext, 'A refused restore must preserve the existing encrypted records byte-for-byte');

    const secondRestore = spawnSync(process.execPath, ['dist/ledger-tool.cjs', 'restore', file], {
      env: { ...process.env, PGDATABASE: restoreDb }, encoding: 'utf8', timeout: 30_000,
    });
    assert.notEqual(secondRestore.status, 0, 'Restore must refuse to overwrite an existing ledger');
    assert.equal(spawnSync('psql', ['-XqAt', '-d', restoreDb, '-c', 'SELECT ciphertext FROM unified7_ledger;'], {
      env: process.env, encoding: 'utf8',
    }).stdout.trim(), restoredCiphertext, 'Repeated restore attempts must not mutate the restored ledger');
  } finally {
    spawnSync('dropdb', [restoreDb], { env: process.env, encoding: 'utf8' });
  }
} finally {
  rmSync(archive, { recursive: true, force: true });
}
console.log('Portable PostgreSQL checks passed using isolated synthetic records.');
