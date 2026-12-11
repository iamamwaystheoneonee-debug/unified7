import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import net from 'net';
import crypto from 'crypto';
import { runInNewContext } from 'node:vm';
import { EncryptedStorage } from '../src/lib/encrypted-db.js';
import { checkAllNonStripeGateways } from '../server/non-stripe-gateways-health.js';

const repoRoot = process.cwd();
const dbPath = path.join(repoRoot, 'src', 'db', 'database.json');
const verificationPath = path.join(repoRoot, 'src', 'db', 'email_verifications.json');
const nodeExecPath = process.execPath;
const tsxCliPath = path.join(repoRoot, 'node_modules', 'tsx', 'dist', 'cli.mjs');
const testEncryptionKey = 'abcdefghijklmnopqrstuvwxyzABCDEF';

function assert(condition: boolean, message: string) {
  if (!condition) throw new Error(message);
}

async function getAvailablePort(): Promise<number> {
  return await new Promise<number>((resolve, reject) => {
    const server = net.createServer();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      server.close(() => resolve(port));
    });
  });
}

function readFileIfExists(filePath: string): string | null {
  return fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf-8') : null;
}

function writeFileOrDelete(filePath: string, content: string | null) {
  if (content === null) {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    return;
  }
  fs.writeFileSync(filePath, content, 'utf-8');
}

function parseCookie(setCookieHeader: string | null): string {
  if (!setCookieHeader) return '';
  return setCookieHeader.split(';')[0] || '';
}

async function waitForServerReady(proc: ReturnType<typeof spawn>): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    let settled = false;
    const startupLogs: string[] = [];
    const timeout = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error(`Timed out waiting for server startup. Logs:\n${startupLogs.join('')}`));
    }, 45000);

    const handleData = (chunk: any) => {
      const text = String(chunk || '');
      startupLogs.push(text);
      if (text.includes('Server running on port')) {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        resolve();
      }
    };

    proc.stdout.on('data', handleData);
    proc.stderr.on('data', handleData);

    proc.on('exit', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      reject(new Error(`Server exited before ready (code=${code ?? 'unknown'}). Logs:\n${startupLogs.join('')}`));
    });
  });
}

async function verifyCircleSandboxConfiguration() {
  const originalApiKey = process.env.CIRCLE_PRODUCTION_API_KEY;
  const originalWalletId = process.env.CIRCLE_PRODUCTION_WALLET_ID;

  try {
    for (const [key, expectedStatus] of [
      [undefined, 'unconfigured'],
      ['   ', 'unconfigured'],
      [' synthetic-fixture ', 'configured'],
    ] as const) {
      if (key === undefined || key.trim().length === 0) {
        delete process.env.CIRCLE_PRODUCTION_API_KEY;
        delete process.env.CIRCLE_PRODUCTION_WALLET_ID;
      } else {
        process.env.CIRCLE_PRODUCTION_API_KEY = key;
        process.env.CIRCLE_PRODUCTION_WALLET_ID = 'synthetic-wallet';
      }

      const gateways = await checkAllNonStripeGateways();
      const circle = gateways.find(gateway => gateway.gateway === 'circle');
      assert(circle?.status === expectedStatus, 'Unexpected Circle sandbox configuration status');
      assert(circle?.endpoint === 'https://api.circle.com/v1/w3s', 'Expected the production Circle wallet endpoint');
    }
  } finally {
    if (originalApiKey === undefined) delete process.env.CIRCLE_PRODUCTION_API_KEY;
    else process.env.CIRCLE_PRODUCTION_API_KEY = originalApiKey;
    if (originalWalletId === undefined) delete process.env.CIRCLE_PRODUCTION_WALLET_ID;
    else process.env.CIRCLE_PRODUCTION_WALLET_ID = originalWalletId;
  }

  console.log('Circle sandbox configuration checks passed.');
}

async function verifyCircleSandboxStartup() {
  const launcher = fs.readFileSync(path.join(repoRoot, 'start.cjs'), 'utf8');
  const invocation = /\bvoid verifyCircleSandboxKey\(\);\s*$/;
  assert(invocation.test(launcher), 'Expected the Circle probe to run at startup');
  const awaitableLauncher = launcher.replace(invocation, 'verifyCircleSandboxKey();');

  for (const [key, status, expectedMessage] of [
    [undefined, 200, 'Authentication check skipped'],
    [' synthetic-fixture ', 200, 'Authentication verified'],
    ['synthetic-fixture', 401, 'returned HTTP 401'],
  ] as const) {
    let calls = 0;
    let request: { url: string; options: RequestInit } | undefined;
    const messages: string[] = [];
    await runInNewContext(awaitableLauncher, {
      __dirname: repoRoot,
      require: (id: string) => {
        if (id === 'fs') return { existsSync: () => true };
        if (id === 'path') return path;
        if (id === 'child_process') return {};
        if (id === path.join(repoRoot, 'dist', 'server.cjs')) return {};
        throw new Error('Unexpected startup dependency in the test');
      },
      process: { env: { Circle_sandbox_key: key } },
      console: {
        log: () => {},
        info: (message: string) => messages.push(message),
        warn: (message: string) => messages.push(message),
      },
      AbortSignal,
      fetch: async (url: string, options: RequestInit) => {
        calls++;
        request = { url, options };
        return new Response(null, { status });
      },
    });

    assert(messages.some(message => message.includes(expectedMessage)), 'Unexpected Circle startup probe result');
    assert(calls === (key ? 1 : 0), 'Unexpected number of sandbox requests');
    if (key) {
      assert(request?.url === 'https://api-sandbox.circle.com/v1/configuration', 'Expected the sandbox configuration endpoint');
      assert(request?.options.redirect === 'error', 'Expected Circle redirects to be rejected');
      assert(new Headers(request?.options.headers).get('authorization') === 'Bearer synthetic-fixture', 'Expected synthetic sandbox authorization');
    }
  }

  console.log('Circle sandbox startup probe checks passed.');
}

async function main() {
  await verifyCircleSandboxStartup();
  await verifyCircleSandboxConfiguration();
  console.log('Running transaction security integration tests...');

  const originalDb = readFileIfExists(dbPath);
  const originalVerification = readFileIfExists(verificationPath);

  let serverProc: ReturnType<typeof spawn> | null = null;

  try {
    const port = await getAvailablePort();

    fs.writeFileSync(
      dbPath,
      JSON.stringify({ users: [], wallets: [], transactions: [], auditLogs: [] }, null, 2),
      'utf-8'
    );
    fs.writeFileSync(verificationPath, JSON.stringify({}, null, 2), 'utf-8');

    serverProc = spawn(nodeExecPath, [tsxCliPath, 'server.ts'], {
      cwd: repoRoot,
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...process.env,
        NODE_ENV: 'test',
        PORT: String(port),
        JWT_SECRET: '12345678901234567890123456789012',
        SOVEREIGN_ENCRYPTION_KEY: testEncryptionKey,
        SOVEREIGN_DB_ENCRYPTION_KEY: testEncryptionKey,
        SOVEREIGN_ADMIN_EMAILS: 'tx@test.local'
      }
    });

    await waitForServerReady(serverProc);

    const base = `http://localhost:${port}`;

    const unauthTrade = await fetch(`${base}/api/exchanges/trade`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'buy', symbol: 'ETH', amount: '0.01', exchange: 'coinbase' })
    });
    assert(unauthTrade.status === 401, `Expected unauthenticated trade 401, got ${unauthTrade.status}`);

    const unauthWithdraw = await fetch(`${base}/api/withdrawal/disburse`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount: 100, email: 'dest@example.com', securityQuestion: 'q', securityAnswer: 'a' })
    });
    assert(unauthWithdraw.status === 401, `Expected unauthenticated withdrawal disburse 401, got ${unauthWithdraw.status}`);

    const unauthAudit = await fetch(`${base}/api/trade/audit-risk`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fromAsset: 'ETH', toAsset: 'BTC', amount: '1' })
    });
    assert(unauthAudit.status === 401, `Expected unauthenticated trade audit 401, got ${unauthAudit.status}`);

    const email = `tx-test-${Date.now()}@test.local`;
    const password = 'TxSecurityPass2026X';

    const registerRes = await fetch(`${base}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, firstName: 'Tx', lastName: 'Tester', citizenship: 'US' })
    });
    assert(registerRes.status === 201, `Expected register 201, got ${registerRes.status}`);

    let dbData: any = {};
    try {
      const rawFile = fs.readFileSync(dbPath, 'utf-8');
      dbData = JSON.parse(rawFile);
    } catch {
      const decrypted = EncryptedStorage.readEncryptedFile(dbPath, testEncryptionKey);
      if (!decrypted) throw new Error('Could not read the transaction test ledger.');
      dbData = JSON.parse(decrypted);
    }
    const user = (dbData.users || []).find((u: any) => u.email === email);
    assert(Boolean(user), 'Expected registered user in database.json');

    const verData = JSON.parse(fs.readFileSync(verificationPath, 'utf-8')) as any;
    const now = new Date().toISOString();
    verData[email] = {
      userId: user.id,
      email,
      tokenHash: 'transaction-security-local-verify',
      createdAt: now,
      expiresAt: Date.now() + 86400000,
      verifiedAt: now
    };
    fs.writeFileSync(verificationPath, JSON.stringify(verData, null, 2), 'utf-8');

    const loginRes = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });
    assert(loginRes.status === 200, `Expected login 200, got ${loginRes.status}`);

    const loginBody = await loginRes.json() as any;
    assert(Boolean(loginBody?.token), 'Expected login token');

    const cookie = parseCookie(loginRes.headers.get('set-cookie'));
    assert(Boolean(cookie), 'Expected cb_session cookie');

    const publicLedgerBalance = await fetch(`${base}/api/withdrawal/ledger/balance`);
    assert(publicLedgerBalance.status === 401, `Expected unauthenticated ledger balance 401, got ${publicLedgerBalance.status}`);

    const unaffordableWithdrawal = await fetch(`${base}/api/transactions/track`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie },
      body: JSON.stringify({ type: 'WITHDRAW', assetSymbol: 'USD', amount: 1 })
    });
    assert(unaffordableWithdrawal.status === 409, `Expected unfunded withdrawal registration 409, got ${unaffordableWithdrawal.status}`);

    const trackedTransactionResponse = await fetch(`${base}/api/transactions/track`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie },
      body: JSON.stringify({ type: 'RECEIVE', assetSymbol: 'USD', amount: 1 })
    });
    assert(trackedTransactionResponse.status === 200, `Expected authenticated transaction tracking 200, got ${trackedTransactionResponse.status}`);
    const trackedTransactionBody = await trackedTransactionResponse.json() as any;
    const trackedTransactionId = String(trackedTransactionBody?.transaction?.id || '');
    assert(Boolean(trackedTransactionId), 'Expected tracked transaction id');

    const otherEmail = `tx-other-${Date.now()}@test.local`;
    const otherRegisterRes = await fetch(`${base}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: otherEmail, password, firstName: 'Other', lastName: 'Tester', citizenship: 'US' })
    });
    assert(otherRegisterRes.status === 201, `Expected second register 201, got ${otherRegisterRes.status}`);
    let latestLedger: any;
    try {
      latestLedger = JSON.parse(fs.readFileSync(dbPath, 'utf-8'));
    } catch {
      const decrypted = EncryptedStorage.readEncryptedFile(dbPath, testEncryptionKey);
      if (!decrypted) throw new Error('Could not read the transaction test ledger after second registration.');
      latestLedger = JSON.parse(decrypted);
    }
    const otherUser = (latestLedger.users || []).find((entry: any) => entry.email === otherEmail);
    assert(Boolean(otherUser), 'Expected second registered user in ledger');
    const latestVerifications = JSON.parse(fs.readFileSync(verificationPath, 'utf-8')) as any;
    const otherNow = new Date().toISOString();
    latestVerifications[otherEmail] = {
      userId: otherUser.id,
      email: otherEmail,
      tokenHash: 'transaction-security-local-verify',
      createdAt: otherNow,
      expiresAt: Date.now() + 86400000,
      verifiedAt: otherNow
    };
    fs.writeFileSync(verificationPath, JSON.stringify(latestVerifications, null, 2), 'utf-8');

    const otherLoginRes = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: otherEmail, password })
    });
    assert(otherLoginRes.status === 200, `Expected second login 200, got ${otherLoginRes.status}`);
    const otherCookie = parseCookie(otherLoginRes.headers.get('set-cookie'));
    assert(Boolean(otherCookie), 'Expected second cb_session cookie');

    const crossTenantTransaction = await fetch(`${base}/api/withdrawal/ledger/transaction/${encodeURIComponent(trackedTransactionId)}`, {
      headers: { cookie: otherCookie }
    });
    const crossTenantBody = await crossTenantTransaction.text();
    assert(crossTenantTransaction.status === 403, `Expected cross-tenant transaction read 403, got ${crossTenantTransaction.status}: ${crossTenantBody}`);

    const logoutRes = await fetch(`${base}/api/auth/logout`, {
      method: 'POST',
      headers: { cookie: otherCookie }
    });
    assert(logoutRes.status === 200, `Expected logout 200, got ${logoutRes.status}`);
    const revokedSessionBalance = await fetch(`${base}/api/withdrawal/ledger/balance`, {
      headers: { cookie: otherCookie }
    });
    assert(revokedSessionBalance.status === 401, `Expected revoked session balance request 401, got ${revokedSessionBalance.status}`);

    // Route Contract Test: Verify MFA middleware chain blocks withdrawal disbursement
    const downgradeTokenMfa = (token: string, secret: string): string => {
      const [headerPart, payloadPart] = token.split('.');
      const base64UrlDecode = (input: string): Buffer => {
        let normalized = input.replace(/-/g, '+').replace(/_/g, '/');
        while (normalized.length % 4) normalized += '=';
        return Buffer.from(normalized, 'base64');
      };
      const base64UrlEncode = (input: string | Buffer): string => {
        const buffer = Buffer.isBuffer(input) ? input : Buffer.from(input, 'utf8');
        return buffer.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
      };
      const payload = JSON.parse(base64UrlDecode(payloadPart!).toString('utf8'));
      payload.mfa = false;
      
      const encodedHeader = headerPart!;
      const encodedPayload = base64UrlEncode(JSON.stringify(payload));
      const signature = crypto
        .createHmac('sha256', secret)
        .update(`${encodedHeader}.${encodedPayload}`)
        .digest();
      return `${encodedHeader}.${encodedPayload}.${base64UrlEncode(signature)}`;
    };

    const jwtSecret = '12345678901234567890123456789012';
    const downgradedToken = downgradeTokenMfa(loginBody.token, jwtSecret);
    const mfaPendingCookie = `cb_session=${encodeURIComponent(downgradedToken)}`;

    const mfaPendingDisburse = await fetch(`${base}/api/withdrawal/disburse`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: mfaPendingCookie },
      body: JSON.stringify({ amount: 50 })
    });
    assert(
      mfaPendingDisburse.status === 401 || mfaPendingDisburse.status === 403,
      `Expected withdrawal disbursement to be blocked by auth/mfa middleware with 401/403, got ${mfaPendingDisburse.status}`
    );

    const spendabilityRes = await fetch(`${base}/api/transactions/spendability`, {
      headers: { cookie }
    });
    assert(spendabilityRes.status === 403, `Expected password-only spendability endpoint to require MFA with 403, got ${spendabilityRes.status}`);

    const unknownTransferRes = await fetch(`${base}/api/exchanges/etransfer/get/non-existent-transfer-id`, {
      headers: { cookie }
    });
    assert(unknownTransferRes.status === 403, `Expected password-only e-transfer lookup to require MFA with 403, got ${unknownTransferRes.status}`);

    console.log('Transaction security integration tests passed.');
  } finally {
    if (serverProc && !serverProc.killed) {
      serverProc.kill();
    }

    writeFileOrDelete(dbPath, originalDb);
    writeFileOrDelete(verificationPath, originalVerification);
  }
}

main().then(() => {
  process.exit(0);
}).catch((err) => {
  console.error(err);
  process.exit(1);
});
