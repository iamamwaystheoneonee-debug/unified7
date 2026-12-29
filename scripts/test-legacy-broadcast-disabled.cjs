const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync, mkdtempSync, readdirSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { spawnSync } = require('node:child_process');

const disabled = [
  "broadcast-approved-live-transaction.ts",
  "execute-approved-live-broadcast.ts",
  "execute-live-enclave-broadcast.ts",
  "execute-real-etherscan-broadcast.ts",
  "verify-live-broadcast-end-to-end.ts"
];
const safeMessage = "Historical broadcast script disabled: no independently verified signed transaction and mined receipt. Use the existing authenticated transaction flow; no funds moved and no ledger record was written.";
const expected = `throw new Error(${JSON.stringify(safeMessage)});`;

for (const filename of disabled) {
  test(`${filename}: no import, signing, network or ledger work can run`, () => {
    const file = join(__dirname, filename);
    const source = readFileSync(file, 'utf8');
    // Do NOT execute the historical implementation even on a test runner.
    // Only this exact standalone throw statement, with optional // comments,
    // is permitted to run. This rejects imports, dynamic imports, calls, and
    // any other executable code before spawning a child.
    const statements = source.split(/[\r\n\u2028\u2029]/u)
      .map(line => line.trim())
      .filter(line => line && !line.startsWith('//'));
    assert.deepEqual(statements, [expected], 'historical side-effecting code must remain disabled');

    const isolated = mkdtempSync(join(tmpdir(), 'unified7-disabled-broadcast-'));
    try {
      const result = spawnSync(process.execPath, ['--experimental-strip-types', file], {
        cwd: isolated,
        env: { HOME: isolated, TMPDIR: isolated },
        encoding: 'utf8',
        timeout: 5000,
      });
      assert.equal(result.error, undefined);
      assert.equal(result.signal, null);
      assert.equal(result.status, 1);
      assert.equal(result.stdout, '');
      assert.ok(result.stderr.includes(safeMessage), 'must report disabled status');
      assert.doesNotMatch(result.stderr, /APPROVED LIVE ON-CHAIN BROADCAST TEST COMPLETED SUCCESSFULLY|LIVE_ONCHAIN_BROADCAST_COMPLETED|12\/12 Finalized Confirmations/u);
      assert.deepEqual(readdirSync(isolated), [], 'must not write any ledger, audit, or other file');
    } finally {
      rmSync(isolated, { recursive: true, force: true });
    }
  });
}
