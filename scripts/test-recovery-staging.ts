// Run with ./node_modules/.bin/tsx scripts/test-recovery-staging.ts
// Only temporary synthetic files and ephemeral test keys are used.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const temp = mkdtempSync(join(tmpdir(), 'unified7-staging-test-'));
const key = randomBytes(32).toString('hex');
const wrongKey = randomBytes(32).toString('hex');
const digest = (input: Buffer) => createHash('sha256').update(input).digest('hex');
const wrongDigest = '0'.repeat(64);

function run(script: string, args: string[], secret: string, failure?: string) {
  const result = spawnSync(process.execPath, ['--import', 'tsx', 'scripts/' + script + '.ts', ...args], {
    cwd: root,
    env: {
      PATH: process.env.PATH,
      HOME: temp,
      TMPDIR: temp,
      NODE_ENV: 'test',
      SOVEREIGN_DB_ENCRYPTION_KEY: secret
    },
    encoding: 'utf8',
    timeout: 30000
  });
  if (result.error) throw result.error;
  assert.equal(result.status, failure ? 1 : 0, script + ' unexpected exit status');
  if (failure) assert.ok(result.stderr.includes(failure), script + ' expected ' + failure);
  assert.ok(!(result.stdout + result.stderr).includes(secret), 'secret in output');
}

try {
  const source = join(temp, 'source.json');
  const out = join(temp, 'stage');
  const file = join(out, 'candidate.enc');
  const original = Buffer.from(JSON.stringify({
    owner: { id: 'fixture-user' },
    users: [{ id: 'fixture-user', passwordHash: 'fixture-hash', salt: 'fixture-salt', twoFactorEnabled: false }],
    wallets: [{ id: 'fixture-wallet', userId: 'fixture-user', balance: 0 }],
    accounts: Array.from({ length: 3 }, (_, i) => ({ id: 'account-' + i, available_minor: '0', reserved_minor: '0', settled_minor: '0' })),
    assets: Array.from({ length: 3389 }, (_, i) => ({ id: 'asset-' + i })),
    auditLogs: [], transactions: [], bankAccounts: [], yieldDestinations: []
  }, null, 2) + '\n');
  writeFileSync(source, original, { flag: 'wx', mode: 0o600 });
  const approved = digest(original);
  const stage = 'stage-december-ledger';
  const check = 'check-recovery';
  const stopped = 'STOP: staging failed';
  run(stage, [source, wrongDigest, out], key, stopped);
  assert.equal(existsSync(out), false);
  run(stage, [source, approved, out], key);
  const encrypted = readFileSync(file);
  assert.ok(encrypted.length > 0 && !encrypted.equals(original));
  const sha = digest(encrypted);
  const archive = readFileSync(join(out, 'candidate.archive.json'), 'utf8');
  assert.deepEqual(JSON.parse(archive), {
    format: 'unified7-encrypted-ledger-v1', sha256: sha, ciphertext: encrypted.toString('utf8')
  });
  const args = [file, sha, '--december-2026', approved];
  run(check, args, key);
  run(check, args, wrongKey, 'AUTHENTICATED_DECRYPTION_FAILED');
  run(check, [file, wrongDigest, '--december-2026', approved], key, 'DIGEST_MISMATCH');
  run(check, [file, sha, '--december-2026', wrongDigest], key, 'DECRYPTED_SOURCE_MISMATCH');
  run(stage, [source, approved, out], key, stopped);
  assert.ok(readFileSync(file).equals(encrypted), 'existing ciphertext changed');
  assert.ok(readFileSync(join(out, 'candidate.archive.json'), 'utf8') === archive, 'existing archive changed');
  assert.ok(readFileSync(source).equals(original), 'original source changed');
  console.log('Synthetic staging, authenticated validation, digest rejection and no-overwrite tests passed.');
} finally {
  rmSync(temp, { recursive: true, force: true });
}
