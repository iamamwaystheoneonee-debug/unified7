const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { buildServer } = require('./build-server.cjs');

test('server build emits exactly the expected CJS artifact and sourcemap', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'u7-server-build-'));
  try {
    fs.writeFileSync(path.join(root, 'server.ts'),
      "import { label } from './label.ts'; export const value: string = label;");
    fs.writeFileSync(path.join(root, 'label.ts'), "export const label: string = 'ready';");
    await buildServer(root);
    const output = path.join(root, 'dist', 'server.cjs');
    assert.ok(fs.statSync(output).size > 0);
    assert.ok(fs.statSync(output + '.map').size > 0);
    assert.equal(require(output).value, 'ready');
    assert.deepEqual(fs.readdirSync(path.dirname(output)).sort(), ['server.cjs', 'server.cjs.map']);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('invalid server source is rejected, not reported as a successful bundle', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'u7-server-build-invalid-'));
  try {
    fs.writeFileSync(path.join(root, 'server.ts'), 'const = invalid syntax;');
    await assert.rejects(buildServer(root));
    assert.equal(fs.existsSync(path.join(root, 'dist', 'server.cjs')), false);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('bundler entry point succeeds with one server file and returns failure for invalid source', () => {
  // Keep the temporary app nested under this package so its helper resolves
  // the exact installed esbuild dependency on every supported platform.
  const root = fs.mkdtempSync(path.join(__dirname, '.server-build-test-'));
  try {
    const ops = path.join(root, 'ops');
    fs.mkdirSync(ops);
    const helper = path.join(ops, 'build-server.cjs');
    fs.copyFileSync(path.join(__dirname, 'build-server.cjs'), helper);
    fs.writeFileSync(path.join(root, 'server.ts'), 'export const value = 42;');
    const invoke = () => spawnSync(process.execPath, [helper], { cwd: os.tmpdir(), encoding: 'utf8', timeout: 10000 });
    const success = invoke();
    assert.ifError(success.error);
    assert.equal(success.status, 0, success.stderr);
    assert.equal(require(path.join(root, 'dist', 'server.cjs')).value, 42);
    fs.rmSync(path.join(root, 'dist'), { recursive: true, force: true });
    fs.writeFileSync(path.join(root, 'server.ts'), 'const = invalid;');
    const failure = invoke();
    assert.ifError(failure.error);
    assert.notEqual(failure.status, 0);
    assert.equal(fs.existsSync(path.join(root, 'dist', 'server.cjs')), false);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
