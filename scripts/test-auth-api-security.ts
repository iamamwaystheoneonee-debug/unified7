import fs from 'fs';
import crypto from 'crypto';
import path from 'path';
import os from 'os';
import { spawn } from 'child_process';
import net from 'net';
import { generateTotpCode } from '../src/lib/auth-security.ts';

const repoRoot = process.cwd();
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

function assert(condition: boolean, message: string) {
  if (!condition) throw new Error(message);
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
    }, 60000);

    const handleData = (chunk: any) => {
      const text = String(chunk || '');
      startupLogs.push(text);
      if (text.includes('Server running on port')) {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        setTimeout(resolve, 500);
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
  console.log('Running auth API security integration tests...');
  const testRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'unified7-auth-api-security-'));
  const dbPath = path.join(testRoot, 'database.json');
  const lockPath = path.join(testRoot, 'bootstrap.lock');

  let serverProc: ReturnType<typeof spawn> | null = null;

  try {
    const testPort = await getAvailablePort();

    const otherPassword = 'OtherUserPass!2026';
    const otherSalt = 'isolated-other-user-salt';
    const otherPasswordHash = crypto.pbkdf2Sync(otherPassword, otherSalt, 100000, 64, 'sha512').toString('hex');
    const lockTimestamp = '2026-01-01T00:00:00.000Z';
    const initialState = {
      users: [
        {
          id: 'admin-fixture', name: 'Secure Admin', email: 'admin@secure.local',
          passwordHash: 'bootstrap-replaced', salt: 'bootstrap-replaced',
          twoFactorSecret: '', twoFactorEnabled: false, kycLevel: 2, citizenship: 'US',
          identityLocked: true, productionMode: 'live', blockchainLinked: false,
          lockedToEmail: 'admin@secure.local', lockedAt: lockTimestamp
        },
        {
          id: 'other-user', name: 'Other User', email: 'other@secure.local',
          passwordHash: otherPasswordHash, salt: otherSalt,
          twoFactorSecret: '', twoFactorEnabled: false, kycLevel: 1, citizenship: 'CA',
          identityLocked: true, productionMode: 'live', blockchainLinked: false,
          lockedToEmail: 'other@secure.local', lockedAt: lockTimestamp
        }
      ],
      wallets: [
        {
          id: 'admin-wallet-cad', userId: 'admin-fixture', assetSymbol: 'CAD', balance: 100,
          publicAddressEthereum: '', publicAddressBitcoin: '', identityLocked: true,
          productionMode: 'live', blockchainLinked: false, lockedToEmail: 'admin@secure.local', lockedAt: lockTimestamp
        },
        {
          id: 'other-wallet-usd', userId: 'other-user', assetSymbol: 'USD', balance: 900,
          publicAddressEthereum: '', publicAddressBitcoin: '', identityLocked: true,
          productionMode: 'live', blockchainLinked: false, lockedToEmail: 'other@secure.local', lockedAt: lockTimestamp
        }
      ],
      transactions: [
        {
          id: 'admin-tx', userId: 'admin-fixture', type: 'SEND', assetSymbol: 'CAD',
          amount: 10, fiatAmount: 10, timestamp: 1767225600000, details: 'admin fixture transaction',
          hash: 'admin-hash', status: 'pending', ledgerDebit: 'admin-cash', ledgerCredit: 'admin-transfer'
        },
        {
          id: 'other-tx', userId: 'other-user', type: 'SEND', assetSymbol: 'USD',
          amount: 20, fiatAmount: 20, timestamp: 1767225601000, details: 'other fixture transaction',
          hash: 'other-hash', status: 'pending', ledgerDebit: 'other-cash', ledgerCredit: 'other-transfer'
        }
      ],
      auditLogs: [],
      bankAccounts: [],
      yieldDestinations: []
    };
    fs.writeFileSync(dbPath, JSON.stringify(initialState, null, 2), 'utf-8');
    if (fs.existsSync(lockPath)) {
      fs.unlinkSync(lockPath);
    }

    serverProc = spawn('node', ['dist/server.cjs'], {
      cwd: repoRoot,
      shell: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...process.env,
        NODE_ENV: 'test',
        PORT: String(testPort),
        SOVEREIGN_DB_FILE_PATH: dbPath,
        JWT_SECRET: '12345678901234567890123456789012',
        SOVEREIGN_ENCRYPTION_KEY: 'abcdefghijklmnopqrstuvwxyzABCDEF',
        SOVEREIGN_OWNER_USER_ID: 'admin-fixture',
        BOOTSTRAP_ADMIN_EMAIL: 'admin@secure.local',
        BOOTSTRAP_ADMIN_PASSWORD: 'CorrectHorseBatteryStaple!42',
        BOOTSTRAP_ADMIN_TOTP_SECRET: 'JBSWY3DPEHPK3PXP',
        BOOTSTRAP_ADMIN_NAME: 'Secure Admin',
        BOOTSTRAP_ADMIN_CITIZENSHIP: 'US',
        BOOTSTRAP_ADMIN_KYC_LEVEL: '2',
        COINBASE_API_KEY_ID: 'unit-test-key',
        COINBASE_API_SECRET_RAW: 'not-a-valid-pem'
      }
    });

    await waitForServerReady(serverProc);

    const base = `http://localhost:${testPort}`;
    const mfa = generateTotpCode('JBSWY3DPEHPK3PXP');

    const loginRes = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@secure.local', password: 'CorrectHorseBatteryStaple!42', mfaCode: mfa })
    });
    const loginBody = await loginRes.json();
    const cookie = parseCookie(loginRes.headers.get('set-cookie'));

    if (loginRes.status !== 200) {
      console.log('Login failed body:', loginBody);
    }
    assert(loginRes.status === 200, `Expected login 200, got ${loginRes.status}`);
    assert(loginBody?.success === true, 'Expected login success body.');
    assert(Boolean(cookie), 'Expected cb_session cookie on login.');

    const logoutRes = await fetch(`${base}/api/auth/logout`, {
      method: 'POST',
      headers: { cookie }
    });
    const logoutBody = await logoutRes.json();
    assert(logoutRes.status === 200 && logoutBody?.success === true, 'Expected successful logout.');

    const protectedAfterLogoutRes = await fetch(`${base}/api/messaging/emails`, {
      headers: { cookie }
    });
    const protectedAfterLogoutBody = await protectedAfterLogoutRes.json();
    assert(protectedAfterLogoutRes.status === 401, `Expected 401 after logout, got ${protectedAfterLogoutRes.status}`);
    assert(
      ['SESSION_EXPIRED', 'INVALID_TOKEN', 'UNAUTHORIZED_ACCESS'].includes(String(protectedAfterLogoutBody?.error || '')),
      'Expected session invalidation error after logout.'
    );

    const loginAgainRes = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@secure.local', password: 'CorrectHorseBatteryStaple!42', mfaCode: generateTotpCode('JBSWY3DPEHPK3PXP') })
    });
    const cookie2 = parseCookie(loginAgainRes.headers.get('set-cookie'));
    assert(loginAgainRes.status === 200 && Boolean(cookie2), 'Expected second login success with cookie.');

    const otherLoginRes = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'other@secure.local', password: otherPassword })
    });
    const otherLoginBody = await otherLoginRes.json();
    const otherCookie = parseCookie(otherLoginRes.headers.get('set-cookie'));
    assert(otherLoginRes.status === 200 && Boolean(otherCookie), `Expected second user login success, got ${otherLoginRes.status}: ${JSON.stringify(otherLoginBody)}`);

    const adminBalanceRes = await fetch(`${base}/api/withdrawal/ledger/balance`, { headers: { cookie: cookie2 } });
    const adminBalance = await adminBalanceRes.json();
    assert(adminBalanceRes.status === 200, `Expected admin ledger balance 200, got ${adminBalanceRes.status}`);
    assert(adminBalance.balances?.CAD === 100 && adminBalance.balances?.USD === undefined,
      'The first user's wallet balance must exclude the second user's USD wallet.');

    const otherBalanceRes = await fetch(`${base}/api/withdrawal/ledger/balance`, { headers: { cookie: otherCookie } });
    const otherBalance = await otherBalanceRes.json();
    assert(otherBalanceRes.status === 200, `Expected second user's ledger balance 200, got ${otherBalanceRes.status}`);
    assert(otherBalance.balances?.USD === 900 && otherBalance.balances?.CAD === undefined,
      'The second user's wallet balance must exclude the first user's CAD wallet.');

    const adminIntegrityRes = await fetch(`${base}/api/withdrawal/ledger/integrity`, { headers: { cookie: cookie2 } });
    assert(adminIntegrityRes.status === 200, `Configured sovereign owner should read integrity report, got ${adminIntegrityRes.status}`);
    const otherIntegrityRes = await fetch(`${base}/api/withdrawal/ledger/integrity`, { headers: { cookie: otherCookie } });
    assert(otherIntegrityRes.status === 403, `Non-owner must not read system-wide integrity details, got ${otherIntegrityRes.status}`);

    const adminIntegrityStatusRes = await fetch(`${base}/api/withdrawal/ledger/integrity/status`, { headers: { cookie: cookie2 } });
    assert(adminIntegrityStatusRes.status === 200, `Configured sovereign owner should read integrity monitor status, got ${adminIntegrityStatusRes.status}`);
    const otherIntegrityStatusRes = await fetch(`${base}/api/withdrawal/ledger/integrity/status`, { headers: { cookie: otherCookie } });
    assert(otherIntegrityStatusRes.status === 403, `Non-owner must not read integrity monitor details, got ${otherIntegrityStatusRes.status}`);

    const crossUserStatusRes = await fetch(`${base}/api/transactions/status?id=other-tx`, { headers: { cookie: cookie2 } });
    const crossUserStatus = await crossUserStatusRes.json();
    assert(crossUserStatusRes.status === 200 && Array.isArray(crossUserStatus.transactions), 'Expected owner-scoped transaction status response.');
    assert(crossUserStatus.transactions.length === 0, 'A caller-supplied transaction ID must not reveal another user's ledger record.');

    const ownStatusRes = await fetch(`${base}/api/transactions/status?id=admin-tx`, { headers: { cookie: cookie2 } });
    const ownStatus = await ownStatusRes.json();
    assert(ownStatusRes.status === 200 && ownStatus.transactions?.length === 1 && ownStatus.transactions[0].id === 'admin-tx',
      'The authenticated user should be able to read their own transaction status.');

    const crossUserTransactionRes = await fetch(`${base}/api/withdrawal/ledger/transaction/other-tx`, { headers: { cookie: cookie2 } });
    assert(crossUserTransactionRes.status === 404, `Expected cross-user transaction lookup 404, got ${crossUserTransactionRes.status}`);

    const ownTransactionRes = await fetch(`${base}/api/withdrawal/ledger/transaction/admin-tx`, { headers: { cookie: cookie2 } });
    const ownTransaction = await ownTransactionRes.json();
    assert(ownTransactionRes.status === 200 && ownTransaction.transaction?.id === 'admin-tx',
      'The authenticated user should be able to read their own transaction details.');

    const adminSettlementsRes = await fetch(`${base}/api/withdrawal/settlements/poll`, { headers: { cookie: cookie2 } });
    const adminSettlements = await adminSettlementsRes.json();
    assert(adminSettlementsRes.status === 200 && adminSettlements.settlements?.length === 1,
      'Settlement polling must return only the authenticated user’s ledger rows.');
    assert(adminSettlements.settlements[0].id === 'admin-tx',
      'Settlement polling must not expose another user’s transaction.');

    const malformedCookieRes = await fetch(`${base}/api/transactions/status`, {
      headers: { cookie: 'cb_session=%E0%A4%A' }
    });
    assert(malformedCookieRes.status === 401,
      `Malformed session cookies must fail closed with 401, got ${malformedCookieRes.status}`);

    const idempotencyKey = `idem-${Date.now()}-security-test`;
    const tradePayload = {
      side: 'BUY',
      symbol: 'BTC',
      amount: 0.001,
      fiatAmount: 100
    };

    const tradeAttempt1 = await fetch(`${base}/api/coinbase/trade`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        cookie: cookie2,
        'x-idempotency-key': idempotencyKey
      },
      body: JSON.stringify(tradePayload)
    });
    const tradeBody1 = await tradeAttempt1.json();

    const tradeAttempt2 = await fetch(`${base}/api/coinbase/trade`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        cookie: cookie2,
        'x-idempotency-key': idempotencyKey
      },
      body: JSON.stringify(tradePayload)
    });
    const tradeBody2 = await tradeAttempt2.json();

    assert(tradeAttempt1.status === 400, `Expected first trade attempt 400, got ${tradeAttempt1.status}`);
    assert(tradeAttempt2.status === 400, `Expected idempotent replay 400, got ${tradeAttempt2.status}`);
    assert(JSON.stringify(tradeBody1) === JSON.stringify(tradeBody2), 'Expected replayed idempotency response body to match original cached response.');

    console.log('Auth API security integration tests passed.');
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
