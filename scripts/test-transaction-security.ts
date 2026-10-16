import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import net from 'net';
import crypto from 'crypto';
import { EncryptedStorage } from '../src/lib/encrypted-db.js';

const repoRoot = process.cwd();
// Every run gets isolated temporary state. Never overwrite the developer's or production-like database.
const testRunId = crypto.randomUUID();
const dbPath = path.join(repoRoot, 'src', 'db', `.security-test-database-${testRunId}.json`);
const verificationPath = path.join(repoRoot, 'src', 'db', `.security-test-verifications-${testRunId}.json`);
const bootstrapLockPath = path.join(repoRoot, 'src', 'db', `.security-test-bootstrap-${testRunId}.lock`);
const nodeExecPath = process.execPath;
const tsxCliPath = path.join(repoRoot, 'node_modules', 'tsx', 'dist', 'cli.mjs');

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

async function main() {
  console.log('Running transaction security integration tests...');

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
        SOVEREIGN_ENCRYPTION_KEY: 'abcdefghijklmnopqrstuvwxyzABCDEF',
        SOVEREIGN_ADMIN_EMAILS: 'tx@test.local',
        SOVEREIGN_DB_FILE_PATH: path.relative(repoRoot, dbPath),
        SOVEREIGN_EMAIL_VERIFICATIONS_FILE_PATH: path.relative(repoRoot, verificationPath),
        SOVEREIGN_BOOTSTRAP_LOCK_FILE_PATH: path.relative(repoRoot, bootstrapLockPath)
      }
    });

    await waitForServerReady(serverProc);

    const base = `http://localhost:${port}`;

    const autoLogin = await fetch(`${base}/api/auth/auto-login`, { method: 'POST' });
    assert(autoLogin.status === 404, `Expected dev auto-login disabled by default, got ${autoLogin.status}`);

    const unauthReset = await fetch(`${base}/api/reset`, { method: 'POST' });
    assert(unauthReset.status === 401, `Expected reset endpoint to require auth, got ${unauthReset.status}`);

    const unauthPlaidExchange = await fetch(`${base}/api/plaid/exchange-public-token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ public_token: 'public-test-token' })
    });
    assert(unauthPlaidExchange.status === 401, `Expected Plaid token exchange to require auth, got ${unauthPlaidExchange.status}`);

    const unauthCoinbaseSummary = await fetch(`${base}/api/coinbase55/summary`);
    assert(unauthCoinbaseSummary.status === 401, `Expected Coinbase summary to require auth, got ${unauthCoinbaseSummary.status}`);

    const unauthCredentialRead = await fetch(`${base}/api/integrations/credentials`);
    assert(unauthCredentialRead.status === 401, `Expected integration credentials to require auth, got ${unauthCredentialRead.status}`);

    const unauthCredentialWrite = await fetch(`${base}/api/integrations/credentials`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ wiseProfileId: 'security-test-profile' })
    });
    assert(unauthCredentialWrite.status === 401, `Expected credential updates to require auth, got ${unauthCredentialWrite.status}`);

    const unauthWiseTest = await fetch(`${base}/api/integrations/test-wise`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    });
    assert(unauthWiseTest.status === 401, `Expected provider diagnostics to require auth, got ${unauthWiseTest.status}`);

    const legacyExchange = await fetch(`${base}/api/auth/exchange-code`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'arbitrary-code' })
    });
    assert(legacyExchange.status === 503, `Expected unverified session exchange to fail closed, got ${legacyExchange.status}`);
    assert(!legacyExchange.headers.get('set-cookie'), 'Legacy exchange-code route must not issue a session cookie.');

    const ownerLogin = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'mlaframboisemm@gmail.com', password: 'must-not-become-the-password' })
    });
    assert(ownerLogin.status === 401, `Expected missing owner account login to be rejected, got ${ownerLogin.status}`);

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

    const unauthWiseBalances = await fetch(`${base}/api/wise/balances`);
    assert(
      unauthWiseBalances.status === 401 || unauthWiseBalances.status === 403,
      `Expected unauthenticated Wise balance lookup to be denied, got ${unauthWiseBalances.status}`
    );

    const unauthCoinbaseBalances = await fetch(`${base}/api/coinbase/balances`);
    assert(
      unauthCoinbaseBalances.status === 401 || unauthCoinbaseBalances.status === 403,
      `Expected unauthenticated Coinbase balance lookup to be denied, got ${unauthCoinbaseBalances.status}`
    );

    const unauthNfcPayment = await fetch(`${base}/api/sovereign/wallet-pass/scan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount: 1, currency: 'USD', merchantName: 'Security test' })
    });
    assert(
      unauthNfcPayment.status === 401 || unauthNfcPayment.status === 403,
      `Expected unauthenticated NFC payment to be denied, got ${unauthNfcPayment.status}`
    );

    const unauthGooglePay = await fetch(`${base}/api/sovereign/googlepay/process`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        paymentToken: 'synthetic-test-token',
        amount: 1,
        currency: 'CAD',
        label: 'security test top-up',
        isTopUp: true,
        idempotencyKey: 'unauth-test-key-0001'
      })
    });
    assert(
      unauthGooglePay.status === 401 || unauthGooglePay.status === 403,
      `Expected unauthenticated Google Pay top-up to be denied, got ${unauthGooglePay.status}`
    );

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
      // This child server uses the explicit test-only key set in its spawn env.
      // Read the isolated test ledger with that same key; never fall back to a
      // production default or an undefined in-process database reference.
      const decrypted = EncryptedStorage.readEncryptedFile(
        dbPath,
        'abcdefghijklmnopqrstuvwxyzABCDEF'
      );
      if (!decrypted) {
        throw new Error('Could not decrypt the isolated test ledger with its configured test key.');
      }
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
    assert(spendabilityRes.status === 200, `Expected spendability endpoint 200, got ${spendabilityRes.status}`);

    const spendabilityBody = await spendabilityRes.json() as any;
    assert(typeof spendabilityBody.assetsSafe === 'boolean', 'Expected assetsSafe boolean in spendability payload.');
    assert(typeof spendabilityBody.allRailsSpendable === 'boolean', 'Expected allRailsSpendable boolean in spendability payload.');
    assert(spendabilityBody.rails?.walletSend, 'Expected rails.walletSend in spendability payload.');

    const unknownTransferRes = await fetch(`${base}/api/exchanges/etransfer/get/non-existent-transfer-id`, {
      headers: { cookie }
    });
    assert(unknownTransferRes.status === 404, `Expected unknown e-transfer lookup 404, got ${unknownTransferRes.status}`);

    console.log('Transaction security integration tests passed.');
  } finally {
    if (serverProc && !serverProc.killed) {
      serverProc.kill();
    }

    writeFileOrDelete(dbPath, null);
    writeFileOrDelete(verificationPath, null);
    writeFileOrDelete(bootstrapLockPath, null);
  }
}

main().then(() => {
  process.exit(0);
}).catch((err) => {
  console.error(err);
  process.exit(1);
});
