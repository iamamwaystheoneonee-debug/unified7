import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { nativePaths, health, portBusy, existingStartup, haveArtifacts, serverEnvironment, runCycle } from './local-supervisor.mjs';

const home = '/data/data/com.termux/files/home';
const prefix = '/data/data/com.termux/files/usr';
test('native Termux only; original checkout and private home', () => {
  assert.equal(nativePaths({ PREFIX: prefix, HOME: home }, prefix + '/bin/node', 'android').repo, home + '/unified7');
  assert.throws(() => nativePaths({ PREFIX: prefix, HOME: home }, prefix + '/bin/node', 'linux'));
  assert.throws(() => nativePaths({ PREFIX: prefix, HOME: '/root' }, prefix + '/bin/node', 'android'));
});
test('supervised starts are loopback-only and automatic payouts disabled', () => {
  const original = { PAYOUT_QUEUE_WORKER_ENABLED: 'true', PORT: '9999' };
  const env = serverEnvironment(original, home);
  assert.deepEqual([env.HOME, env.SOVEREIGN_BIND_HOST, env.PORT, env.PAYOUT_QUEUE_WORKER_ENABLED], [home, '127.0.0.1', '3000', 'false']);
  assert.equal(original.PAYOUT_QUEUE_WORKER_ENABLED, 'true');
});
test('healthy server is never restarted', async () => {
  const fail = () => assert.fail('unexpected probe or start');
  assert.equal(await runCycle({ probe: () => true, busy: fail, existing: fail, artifacts: fail, start: fail }), 'healthy');
});
test('occupied port or existing startup is never replaced', async () => {
  const fail = () => assert.fail('unexpected start');
  assert.equal(await runCycle({ probe: () => false, busy: () => true, existing: fail, artifacts: fail, start: fail }), 'existing');
  assert.equal(await runCycle({ probe: () => false, busy: () => false, existing: () => true, artifacts: fail, start: fail }), 'existing');
});
test('missing build is not replaced or automatically built', async () => {
  assert.equal(await runCycle({ probe: () => false, busy: () => false, existing: () => false, artifacts: () => false, start: () => assert.fail() }), 'missing-build');
});
test('startup appearing during final recheck prevents double startup', async () => {
  let n = 0;
  assert.equal(await runCycle({ probe: () => false, busy: () => false, existing: () => ++n === 2,
    artifacts: () => true, start: () => assert.fail() }), 'existing');
});
test('dead, unoccupied server starts existing artifact exactly once', async () => {
  let starts = 0;
  assert.equal(await runCycle({ probe: () => false, busy: () => false, existing: () => false,
    artifacts: () => true, start: () => ++starts }), 'started');
  assert.equal(starts, 1);
});
test('health requires real UNIFIED7 liveness and rejects unrelated HTTP responses', async () => {
  const response = body => async () => ({ ok: true, json: async () => body });
  assert.equal(await health(response({ service: 'unified7', status: 'alive' })), true);
  assert.equal(await health(response({ service: 'other', status: 'alive' })), false);
  assert.equal(await health(async () => { throw Error('offline'); }), false);
});
test('real local fixture port is busy while listening and free after close', async () => {
  const server = http.createServer((req, res) => { res.end('fixture'); });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  assert.equal(await portBusy(port), true);
  await new Promise(resolve => server.close(resolve));
  assert.equal(await portBusy(port), false);
});
test('build and exact process identity are checked without reading secrets', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'u7-supervisor-fixture-'));
  try {
    const repo = path.join(root, 'unified7');
    const proc = path.join(root, 'proc');
    fs.mkdirSync(path.join(repo, 'dist'), { recursive: true });
    fs.mkdirSync(path.join(proc, '99999'), { recursive: true });
    assert.equal(haveArtifacts(repo), false);
    for (const file of ['start.cjs', 'dist/server.cjs', 'dist/index.html']) fs.writeFileSync(path.join(repo, file), 'fixture');
    assert.equal(haveArtifacts(repo), true);
    fs.symlinkSync(repo, path.join(proc, '99999', 'cwd'));
    fs.writeFileSync(path.join(proc, '99999', 'cmdline'), 'node\0other.cjs\0');
    assert.equal(existingStartup(repo, proc), false);
    fs.writeFileSync(path.join(proc, '99999', 'cmdline'), 'node\0' + path.join(repo, 'start.cjs') + '\0');
    assert.equal(existingStartup(repo, proc), true);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
