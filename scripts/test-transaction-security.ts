import fs from 'fs';
import path from 'path';
import os from 'os';
import { spawn } from 'child_process';
import net from 'net';
import crypto from 'crypto';
import { EncryptedStorage } from '../src/lib/encrypted-db.js';

const repoRoot = process.cwd();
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
  const testRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'unified7-transaction-security-'));
  const dbPath = path.join(testRoot, 'database.json');
  const verificationPath = path.join(testRoot, 'email_verifications.json');
  const testEncryptionKey = 'abcdefghijklmnopqrstuvwxyzABCDEF';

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
        SOVEREIGN_DB_FILE_PATH: dbPath,
        SOVEREIGN_EMAIL_VERIFICATIONS_FILE: verificationPath,
        JWT_SECRET: '12345678901234567890123456789012',
        SOVEREIGN_ENCRYPTION_KEY: testEncryptionKey,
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

    const unauthStatus = await fetch(`${base}/api/transactions/status`);
    assert(unauthStatus.status === 401, `Expected unauthenticated transaction status 401, got ${unauthStatus.status}`);

    const unauthTrack = await fetch(`${base}/api/transactions/track`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'SEND', assetSymbol: 'USD', amount: 1 })
    });
    assert(unauthTrack.status === 401, `Expected unauthenticated transaction tracking 401, got ${unauthTrack.status}`);

    const unauthSpeedUp = await fetch(`${base}/api/transactions/speed-up`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: 'another-users-transaction' })
    });
    assert(unauthSpeedUp.status === 401, `Expected unauthenticated transaction speed-up 401, got ${unauthSpeedUp.status}`);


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
      assert(Boolean(decrypted), 'Could not decrypt the isolated test ledger; refusing to use a fallback state.');
      dbData = JSON.parse(decrypted as string);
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

    const registerTrackedTransaction = async (sessionCookie: string, requestedStatus = 'completed') => {
      const response = await fetch(`${base}/api/transactions/track`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: sessionCookie },
        body: JSON.stringify({
          type: 'SEND',
          assetSymbol: 'USD',
          amount: 1,
          fiatAmount: 1,
          hash: `test-hash-${Date.now()}-${Math.random()}`,
          status: requestedStatus
        })
      });
      assert(response.status === 201, `Expected authenticated transaction tracking 201, got ${response.status}`);
      const payload = await response.json() as any;
      assert(payload.transaction?.status === 'pending', 'Client-supplied status must not mark a new tracking record completed or settled.');
      assert(payload.evidenceScope === 'LOCAL_LEDGER_ONLY', 'Tracking response must identify local-ledger-only evidence.');
      return payload.transaction;
    };

    const firstTracked = await registerTrackedTransaction(cookie);
    const firstStatusRes = await fetch(`${base}/api/transactions/status?id=${encodeURIComponent(firstTracked.id)}`, {
      headers: { cookie }
    });
    assert(firstStatusRes.status === 200, `Expected owner transaction status 200, got ${firstStatusRes.status}`);
    const firstStatus = await firstStatusRes.json() as any;
    assert(firstStatus.transactions.length === 1, 'An owner must be able to read their own transaction status.');
    assert(firstStatus.transactions[0].status === 'pending', 'Polling must preserve the stored pending status.');
    assert(firstStatus.transactions[0].confirmations === null, 'No network confirmations may be fabricated by the ledger-only status route.');
    assert(firstStatus.evidenceScope === 'LOCAL_LEDGER_ONLY', 'Status response must identify local-ledger-only evidence.');

    const speedUpRes = await fetch(`${base}/api/transactions/speed-up`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie },
      body: JSON.stringify({ id: firstTracked.id })
    });
    assert(speedUpRes.status === 501, `Expected unsupported provider speed-up to fail closed with 501, got ${speedUpRes.status}`);
    const afterSpeedUpRes = await fetch(`${base}/api/transactions/status?id=${encodeURIComponent(firstTracked.id)}`, {
      headers: { cookie }
    });
    const afterSpeedUp = await afterSpeedUpRes.json() as any;
    assert(afterSpeedUp.transactions[0]?.status === 'pending', 'A speed-up request must not mutate ledger settlement status.');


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

    const secondEmail = `tx-second-${Date.now()}@test.local`;
    const secondPassword = 'TxSecurityPass2026Y';
    const secondRegister = await fetch(`${base}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: secondEmail, password: secondPassword, firstName: 'Second', lastName: 'Tester', citizenship: 'CA' })
    });
    assert(secondRegister.status === 201, `Expected second register 201, got ${secondRegister.status}`);

    let latestDb: any = {};
    try {
      latestDb = JSON.parse(fs.readFileSync(dbPath, 'utf-8'));
    } catch {
      const decrypted = EncryptedStorage.readEncryptedFile(dbPath, testEncryptionKey);
      assert(Boolean(decrypted), 'Could not decrypt the isolated test ledger for second user setup.');
      latestDb = JSON.parse(decrypted as string);
    }
    const secondUser = (latestDb.users || []).find((u: any) => u.email === secondEmail);
    assert(Boolean(secondUser), 'Expected second registered user in isolated database.');

    const latestVerifications = JSON.parse(fs.readFileSync(verificationPath, 'utf-8')) as any;
    const secondNow = new Date().toISOString();
    latestVerifications[secondEmail] = {
      userId: secondUser.id,
      email: secondEmail,
      tokenHash: 'transaction-security-second-verify',
      createdAt: secondNow,
      expiresAt: Date.now() + 86400000,
      verifiedAt: secondNow
    };
    fs.writeFileSync(verificationPath, JSON.stringify(latestVerifications, null, 2), 'utf-8');

    const secondLogin = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: secondEmail, password: secondPassword })
    });
    assert(secondLogin.status === 200, `Expected second login 200, got ${secondLogin.status}`);
    const secondCookie = parseCookie(secondLogin.headers.get('set-cookie'));
    assert(Boolean(secondCookie), 'Expected second user session cookie.');

    const secondTracked = await registerTrackedTransaction(secondCookie, 'settled');
    const firstCannotReadSecondById = await fetch(`${base}/api/transactions/status?id=${encodeURIComponent(secondTracked.id)}`, {
      headers: { cookie }
    });
    assert(firstCannotReadSecondById.status === 200, 'Cross-user transaction lookup should return an empty owner-scoped result.');
    const firstCannotReadSecondBody = await firstCannotReadSecondById.json() as any;
    assert(firstCannotReadSecondBody.transactions.length === 0, 'One user must not read another user transaction by id.');

    const firstCannotReadSecondByHash = await fetch(`${base}/api/transactions/status?hash=${encodeURIComponent(secondTracked.hash)}`, {
      headers: { cookie }
    });
    const firstCannotReadSecondHashBody = await firstCannotReadSecondByHash.json() as any;
    assert(firstCannotReadSecondHashBody.transactions.length === 0, 'One user must not read another user transaction by hash.');

    const firstList = await fetch(`${base}/api/transactions/status`, { headers: { cookie } });
    const firstListBody = await firstList.json() as any;
    assert(!firstListBody.transactions.some((item: any) => item.id === secondTracked.id), 'Unfiltered status must remain user-scoped.');

    const secondCanReadOwn = await fetch(`${base}/api/transactions/status?id=${encodeURIComponent(secondTracked.id)}`, {
      headers: { cookie: secondCookie }
    });
    const secondCanReadOwnBody = await secondCanReadOwn.json() as any;
    assert(secondCanReadOwnBody.transactions.length === 1, 'The second user must be able to read their own transaction.');

    const firstCannotSpeedUpSecond = await fetch(`${base}/api/transactions/speed-up`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie },
      body: JSON.stringify({ id: secondTracked.id })
    });
    assert(firstCannotSpeedUpSecond.status === 404, 'A user must not act on another user transaction.');

    const unknownTransferRes = await fetch(`${base}/api/exchanges/etransfer/get/non-existent-transfer-id`, {
      headers: { cookie }
    });
    assert(unknownTransferRes.status === 404, `Expected unknown e-transfer lookup 404, got ${unknownTransferRes.status}`);

    const serverSource = fs.readFileSync(path.join(repoRoot, 'server.ts'), 'utf-8');
    const statusRouteStart = serverSource.indexOf("app.get('/api/transactions/status'");
    const trackRouteStart = serverSource.indexOf("app.post('/api/transactions/track'");
    const speedRouteStart = serverSource.indexOf("app.post('/api/transactions/speed-up'");
    const spendabilityRouteStart = serverSource.indexOf("app.get('/api/transactions/spendability'");
    assert(statusRouteStart >= 0 && trackRouteStart > statusRouteStart && speedRouteStart > trackRouteStart && spendabilityRouteStart > speedRouteStart,
      'Expected transaction status, track, speed-up and spendability route boundaries.');
    const statusRouteSource = serverSource.slice(statusRouteStart, trackRouteStart);
    const trackRouteSource = serverSource.slice(trackRouteStart, speedRouteStart);
    const speedRouteSource = serverSource.slice(speedRouteStart, spendabilityRouteStart);
    assert.match(statusRouteSource, /requireAuth/, 'Transaction status must require an authenticated session.');
    assert.doesNotMatch(statusRouteSource, /UPDATE transactions SET status/, 'Status polling must never mutate financial records.');
    assert.doesNotMatch(statusRouteSource, /mempoolConnected:\s*true|networkHeight:\s*\d/, 'Ledger status must not fabricate network health or block height.');
    assert.match(trackRouteSource, /requireAuth/, 'Transaction tracking must require an authenticated session.');
    assert.doesNotMatch(trackRouteSource, /usr-default/, 'Anonymous tracking must never create a default-owner record.');
    assert.match(speedRouteSource, /requireAuth/, 'Transaction speed-up must require an authenticated session.');
    assert.doesNotMatch(speedRouteSource, /UPDATE transactions SET status/, 'Unsupported speed-up must not mark a transaction completed.');



    console.log('Transaction security integration tests passed.');
  } finally {
    if (serverProc && serverProc.exitCode === null && serverProc.signalCode === null) {
      const exited = new Promise<void>((resolve) => serverProc!.once('exit', () => resolve()));
      serverProc.kill();
      await exited;
    }
    fs.rmSync(testRoot, { recursive: true, force: true });
  }
}

main().then(() => {
  process.exit(0);
}).catch((err) => {
  console.error(err);
  process.exit(1);
});
