import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

const dockerfile = readFileSync(new URL('../Dockerfile', import.meta.url), 'utf8');
const line = dockerfile.split(/\r?\n/).find(value => value.startsWith('CMD ['));
assert.ok(line, 'Missing Docker startup command');
const [shell, option, command] = JSON.parse(line.slice(4));
assert.deepEqual([shell, option], ['sh', '-c']);

const render = 'srv-dandh86gekts738k9tpg';
const cases = [
  ['default public service stays Studio', { RENDER_SERVICE_ID: render }, 'avery/server.cjs'],
  ['explicit recovery wins over finance', { RENDER_SERVICE_ID: render, UNIFIED7_PUBLIC_RECOVERY: 'true', UNIFIED7_RUNTIME: 'finance' }, 'runtime/recovery.cjs'],
  ['finance without explicit recovery release rejects', { RENDER_SERVICE_ID: render, UNIFIED7_RUNTIME: 'finance', PAYOUT_QUEUE_WORKER_ENABLED: 'false' }, null],
  ['finance without disabled automatic payout queue rejects', { RENDER_SERVICE_ID: render, UNIFIED7_RUNTIME: 'finance', UNIFIED7_PUBLIC_RECOVERY: 'false' }, null],
  ['finance with enabled automatic payout queue rejects', { RENDER_SERVICE_ID: render, UNIFIED7_RUNTIME: 'finance', UNIFIED7_PUBLIC_RECOVERY: 'false', PAYOUT_QUEUE_WORKER_ENABLED: 'true' }, null],
  ['explicit finance candidate selects the server only with required flags', { RENDER_SERVICE_ID: render, UNIFIED7_RUNTIME: 'finance', UNIFIED7_PUBLIC_RECOVERY: 'false', PAYOUT_QUEUE_WORKER_ENABLED: 'false' }, 'runtime/server.cjs'],
  ['other services retain existing recovery entrypoint selection', { RENDER_SERVICE_ID: 'fixture' }, 'runtime/recovery.cjs']
];

for (const [name, overrides, expected] of cases) {
  test(name, () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'unified7-runtime-test-'));
    try {
      // Intercept node: this is a routing-only test, never launches a financial
      // server, accesses credentials, attaches a database, or runs a worker.
      writeFileSync(path.join(dir, 'node'), '#!/bin/sh\nprintf "%s\\n" "$@"\n', { mode: 0o700 });
      const result = spawnSync(shell, [option, command], {
        env: { PATH: dir + ':/usr/bin:/bin', ...overrides },
        encoding: 'utf8', timeout: 5000
      });
      assert.ifError(result.error);
      if (expected === null) {
        assert.notEqual(result.status, 0);
        assert.equal(result.stdout.trim(), '', 'server must not be started');
        assert.match(result.stderr, /Finance activation requires/);
      } else {
        assert.equal(result.status, 0, result.stderr);
        assert.equal(result.stdout.trim(), expected);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
}
