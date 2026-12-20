// Exercise the real installer in an isolated directory. The fake Docker CLI never touches volumes.
import { execFile } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import assert from 'node:assert/strict';

test('installer preserves secrets and honors the Compose port override', { skip: process.platform === 'win32' }, async t => {
  const dir = mkdtempSync(path.join(tmpdir(), 'u7-installer-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const manager = path.join(dir, 'manage.mjs');
  const config = path.join(dir, '.portable.env');
  copyFileSync(new URL('./manage.mjs', import.meta.url), manager);
  writeFileSync(path.join(dir, 'docker'), `#!/bin/sh
if [ "$1" = volume ] && [ "$2" = ls ] && [ "$ORPHAN" = yes ]; then echo existing; fi
exit 0
`, { mode: 0o700 });
  const http = createServer((req, res) => {
    res.writeHead(req.url === '/api/health' ? 200 : 404, { 'content-type': 'application/json' });
    res.end(JSON.stringify({status: 'ok'}));
  });
  await new Promise((resolve, reject) => http.once('error', reject).listen(0, '127.0.0.1', resolve));
  t.after(() => http.close());
  const env = { PATH: dir, PORTABLE_ADMIN_EMAIL: 'test@example.invalid', PORTABLE_PORT: String(http.address().port) };
  const run = override => promisify(execFile)(process.execPath, [manager, 'install'], {
    cwd: dir, env: { ...env, ...override }, timeout: 15000,
  });
  await assert.rejects(run({ ORPHAN: 'yes' }), /existing portable PostgreSQL volume/);
  assert.throws(() => statSync(config), {code: 'ENOENT'});
  await run();
  assert.equal(statSync(config).mode & 0o777, 0o600);
  const original = readFileSync(config, 'utf8') + 'PORTABLE_PORT=1\n';
  writeFileSync(config, original);
  await run();
  await assert.rejects(run({ PORTABLE_PORT: '65536' }), /valid TCP port/);
  assert.ok(readFileSync(config, 'utf8') === original, 'installer modified an existing configuration');
  writeFileSync(config, 'PORTABLE_PORT=1234\n');
  await assert.rejects(run(), /will not replace existing secrets/);
  assert.equal(readFileSync(config, 'utf8'), 'PORTABLE_PORT=1234\n');
});
