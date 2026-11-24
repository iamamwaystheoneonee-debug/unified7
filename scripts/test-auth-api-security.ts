import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import net from 'net';
import os from 'os';
import { generateTotpCode, signSessionToken } from '../src/lib/auth-security.ts';
import { EncryptedStorage } from '../src/lib/encrypted-db.ts';

const repoRoot = process.cwd();
// Keep integration-test state isolated from developer and production database files.
const testDataRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'unified7-auth-api-security-'));
const dbPath = path.join(testDataRoot, 'database.json');
const lockPath = path.join(testDataRoot, 'bootstrap.lock');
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

function readTestLedgerState(): any {
  const encrypted = EncryptedStorage.readEncryptedFile(dbPath, 'abcdefghijklmnopqrstuvwxyzABCDEF');
  if (!encrypted) throw new Error('Unable to decrypt isolated auth integration-test ledger.');
  return JSON.parse(encrypted);
}

function assert(condition: boolean, message: string) {
  if (!condition) throw new Error(message);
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

  const originalDb = readFileIfExists(dbPath);
  const originalLock = readFileIfExists(lockPath);

  let serverProc: ReturnType<typeof spawn> | null = null;

  try {
    const testPort = await getAvailablePort();

    fs.writeFileSync(
      dbPath,
      JSON.stringify({ users: [], wallets: [], transactions: [], auditLogs: [] }, null, 2),
      'utf-8'
    );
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
        SOVEREIGN_DB_FILE_PATH: dbPath,
        PORT: String(testPort),
        JWT_SECRET: '12345678901234567890123456789012',
        SOVEREIGN_ENCRYPTION_KEY: 'abcdefghijklmnopqrstuvwxyzABCDEF',
        SOVEREIGN_DB_ENCRYPTION_KEY: 'abcdefghijklmnopqrstuvwxyzABCDEF',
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

    const unauthenticatedCredentialRead = await fetch(`${base}/api/integrations/credentials`);
    assert(unauthenticatedCredentialRead.status === 401, `Expected integration credential read to require authentication, got ${unauthenticatedCredentialRead.status}`);

    const unauthenticatedCredentialWrite = await fetch(`${base}/api/integrations/credentials`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ wiseApiToken: 'attacker-controlled-token' })
    });
    assert(unauthenticatedCredentialWrite.status === 401, `Expected integration credential write to require authentication, got ${unauthenticatedCredentialWrite.status}`);

    const unauthenticatedCoinbaseConfig = await fetch(`${base}/api/coinbase/config`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiKeyName: 'attacker-key', privateKey: 'attacker-private-key' })
    });
    assert(unauthenticatedCoinbaseConfig.status === 401, `Expected Coinbase credential mutation to require authentication, got ${unauthenticatedCoinbaseConfig.status}`);

    const unauthenticatedFakeGitPush = await fetch(`${base}/api/github/git-push`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ branch: 'main', commitMessage: 'test' })
    });
    assert(unauthenticatedFakeGitPush.status === 401, `Expected GitHub operations to require authentication, got ${unauthenticatedFakeGitPush.status}`);

    const unauthenticatedFakeIntegrationSync = await fetch(`${base}/api/integrations/sync-exchange-assets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ exchangeIds: ['coinbase'] })
    });
    assert(unauthenticatedFakeIntegrationSync.status === 401, `Expected exchange sync to require authentication, got ${unauthenticatedFakeIntegrationSync.status}`);

    const unverifiedExchangeCodeRes = await fetch(`${base}/api/auth/exchange-code`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: '123456', transfer_id: 'missing-transfer' })
    });
    assert(unverifiedExchangeCodeRes.status === 410, `Expected legacy code exchange to be disabled with 410, got ${unverifiedExchangeCodeRes.status}`);

    const legacyPrivilegedEmail = 'mlaframboisemm@gmail.com';
    const legacyAutoProvisionLoginRes = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: legacyPrivilegedEmail, password: 'AttackerChosenPassword!42' })
    });
    assert(legacyAutoProvisionLoginRes.status === 401, `Expected login not to auto-provision a privileged account, got ${legacyAutoProvisionLoginRes.status}`);

    const legacyAutoProvisionResendRes = await fetch(`${base}/api/auth/resend-verification`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: legacyPrivilegedEmail })
    });
    assert(legacyAutoProvisionResendRes.status === 404, `Expected resend-verification not to create an account, got ${legacyAutoProvisionResendRes.status}`);

    const usersAfterLegacyRecoveryAttempts = readTestLedgerState().users || [];
    assert(
      !usersAfterLegacyRecoveryAttempts.some((user: any) => String(user.email || '').toLowerCase() === legacyPrivilegedEmail),
      'Legacy login/recovery attempts must not create a privileged account.'
    );

    // A caller-supplied identity header must never authenticate a withdrawal request.
    const forgedIdentityRes = await fetch(`${base}/api/withdrawal/wise/hub`, {
      headers: { 'X-User-ID': 'user_mlaframboisemm' }
    });
    assert(forgedIdentityRes.status === 401, `Expected forged X-User-ID to be rejected with 401, got ${forgedIdentityRes.status}`);

    const unsignedWiseWebhookRes = await fetch(`${base}/api/withdrawal/wise/webhooks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event_type: 'transfers#state-change', sent_at: new Date().toISOString() })
    });
    assert(unsignedWiseWebhookRes.status === 401 || unsignedWiseWebhookRes.status === 503, `Expected unsigned Wise webhook to be rejected or adapter-unconfigured, got ${unsignedWiseWebhookRes.status}`);

    const unauthenticatedDisburseRes = await fetch(`${base}/api/withdrawal/disburse`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    });
    assert(unauthenticatedDisburseRes.status === 401, `Expected unauthenticated disbursement to be rejected with 401, got ${unauthenticatedDisburseRes.status}`);

    const unauthenticatedLedgerBalanceRes = await fetch(`${base}/api/withdrawal/ledger/balance`);
    assert(unauthenticatedLedgerBalanceRes.status === 401, `Expected unauthenticated withdrawal ledger balance to be rejected with 401, got ${unauthenticatedLedgerBalanceRes.status}`);

    const invalidBearerRes = await fetch(`${base}/api/withdrawal/wise/hub`, {
      headers: { authorization: 'Bearer definitely-not-a-valid-jwt' }
    });
    assert(invalidBearerRes.status === 401, `Expected invalid bearer token to be rejected with 401, got ${invalidBearerRes.status}`);

    // A valid signature must not resurrect a session absent from server-side session state.
    const orphanedSessionToken = signSessionToken({
      sub: 'user_not_in_active_session',
      email: 'admin@secure.local',
      sid: 'sess_orphaned_security_test',
      mfa: true
    }, '12345678901234567890123456789012', 3600);
    const orphanedSessionRes = await fetch(`${base}/api/messaging/emails`, {
      headers: { cookie: `cb_session=${orphanedSessionToken}` }
    });
    assert(orphanedSessionRes.status === 401, `Expected signed token without active server session to be rejected with 401, got ${orphanedSessionRes.status}`);
    const orphanedTransactionRes = await fetch(`${base}/api/wallet/send`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        cookie: `cb_session=${orphanedSessionToken}`
      },
      body: JSON.stringify({})
    });
    assert(orphanedTransactionRes.status === 401, `Expected signed token without active server session to be rejected on transaction route with 401, got ${orphanedTransactionRes.status}`);

    // The transaction middleware must reject unauthenticated calls before reaching handlers.
    const unauthenticatedSendRes = await fetch(`${base}/api/wallet/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    });
    assert(unauthenticatedSendRes.status === 401, `Expected unauthenticated wallet send to be rejected with 401, got ${unauthenticatedSendRes.status}`);

    const unauthenticatedWiseBalancesRes = await fetch(`${base}/api/wise/balances`);
    assert(unauthenticatedWiseBalancesRes.status === 401, `Expected Wise balances to require authentication, got ${unauthenticatedWiseBalancesRes.status}`);

    const unauthenticatedCoinbaseBalancesRes = await fetch(`${base}/api/coinbase/balances`);
    assert(unauthenticatedCoinbaseBalancesRes.status === 401, `Expected Coinbase balances to require authentication, got ${unauthenticatedCoinbaseBalancesRes.status}`);

    const missingWireRecordRes = await fetch(`${base}/verify-wire/no-such-local-reference`);
    assert(missingWireRecordRes.status === 404, `Expected unknown wire reference to return 404, got ${missingWireRecordRes.status}`);

    const unauthenticatedStripeDetailsRes = await fetch(`${base}/api/deposit/stripe-canada-details`);
    assert(unauthenticatedStripeDetailsRes.status === 401, `Expected Stripe wire instructions to require authentication, got ${unauthenticatedStripeDetailsRes.status}`);

    const unauthenticatedPlaidExchangeRes = await fetch(`${base}/api/plaid/exchange-public-token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ public_token: 'public-sandbox-test' })
    });
    assert(unauthenticatedPlaidExchangeRes.status === 401, `Expected Plaid token exchange to require authentication, got ${unauthenticatedPlaidExchangeRes.status}`);

    const unauthenticatedDriveFolderRes = await fetch(`${base}/api/drive/folder`);
    assert(unauthenticatedDriveFolderRes.status === 401, `Expected Google Drive folder lookup to require authentication, got ${unauthenticatedDriveFolderRes.status}`);

    const unauthenticatedGooglePayConfigRes = await fetch(`${base}/api/sovereign/googlepay/config`);
    assert(unauthenticatedGooglePayConfigRes.status === 401, `Expected Google Pay configuration to require authentication, got ${unauthenticatedGooglePayConfigRes.status}`);

    const unauthenticatedBankStatusRes = await fetch(`${base}/api/sovereign/manulife/account-status`);
    assert(unauthenticatedBankStatusRes.status === 401, `Expected unauthenticated bank account status to be rejected with 401, got ${unauthenticatedBankStatusRes.status}`);

    const unauthenticatedAnalyticsRes = await fetch(`${base}/api/sovereign/analytics/yield-projections`);
    assert(unauthenticatedAnalyticsRes.status === 401, `Expected treasury analytics to require authentication, got ${unauthenticatedAnalyticsRes.status}`);

    const unauthenticatedGatewayRes = await fetch(`${base}/api/sovereign/universal/gateway-status`);
    assert(unauthenticatedGatewayRes.status === 401, `Expected universal gateway telemetry to require authentication, got ${unauthenticatedGatewayRes.status}`);

    const unauthenticatedRebalancerRes = await fetch(`${base}/api/sovereign/rebalancer/status`);
    assert(unauthenticatedRebalancerRes.status === 401, `Expected rebalancer status to require authentication, got ${unauthenticatedRebalancerRes.status}`);

    const unauthenticatedWalletPassScanRes = await fetch(`${base}/api/sovereign/wallet-pass/scan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: 'another-user', amount: 1, currency: 'USD' })
    });
    assert(unauthenticatedWalletPassScanRes.status === 401, `Expected QR wallet-pass spending to require authentication, got ${unauthenticatedWalletPassScanRes.status}`);

    const unauthenticatedRebalanceExecuteRes = await fetch(`${base}/api/sovereign/rebalancer/execute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ strategy: 'test' })
    });
    assert(unauthenticatedRebalanceExecuteRes.status === 401, `Expected unauthenticated rebalancer execution to require authentication, got ${unauthenticatedRebalanceExecuteRes.status}`);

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

    const blockedCredentialWrite = await fetch(`${base}/api/integrations/credentials`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie },
      body: JSON.stringify({ wiseApiToken: 'test-only-token', wiseProfileId: 'test-profile' })
    });
    assert(blockedCredentialWrite.status === 503, `Expected credential write to require deployment secret manager, got ${blockedCredentialWrite.status}`);
    const blockedCredentialBody = await blockedCredentialWrite.json();
    assert(blockedCredentialBody.persisted === false, 'Blocked credential write must confirm it did not persist secrets.');

    const blockedCoinbaseConfig = await fetch(`${base}/api/coinbase/config`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie },
      body: JSON.stringify({ apiKeyName: 'test-only-key', privateKey: 'test-only-private-key' })
    });
    assert(blockedCoinbaseConfig.status === 503, `Expected Coinbase config mutation to require deployment secret manager, got ${blockedCoinbaseConfig.status}`);

    const blockedFakeGitPush = await fetch(`${base}/api/github/git-push`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie },
      body: JSON.stringify({ branch: 'main', commitMessage: 'fake-push-test' })
    });
    assert(blockedFakeGitPush.status === 503, `Expected fake GitHub push to fail closed with 503, got ${blockedFakeGitPush.status}`);
    const blockedFakeGitPushBody = await blockedFakeGitPush.json();
    assert(blockedFakeGitPushBody.pushed === false, 'Disabled GitHub push must not claim a push occurred.');

    const blockedFakeIntegrationSync = await fetch(`${base}/api/integrations/sync-exchange-assets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie },
      body: JSON.stringify({ exchangeIds: ['coinbase'] })
    });
    assert(blockedFakeIntegrationSync.status === 503, `Expected synthetic exchange sync to fail closed with 503, got ${blockedFakeIntegrationSync.status}`);
    const blockedFakeIntegrationSyncBody = await blockedFakeIntegrationSync.json();
    assert(blockedFakeIntegrationSyncBody.synced === false, 'Disabled exchange sync must not claim provider synchronization.');

    const blockedFakeProviderAuth = await fetch(`${base}/api/integrations/initiate-auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie },
      body: JSON.stringify({ appId: 'app-coinbase-exchange', credentials: {} })
    });
    assert(blockedFakeProviderAuth.status === 503, `Expected synthetic provider auth to fail closed with 503, got ${blockedFakeProviderAuth.status}`);
    const blockedFakeProviderAuthBody = await blockedFakeProviderAuth.json();
    assert(blockedFakeProviderAuthBody.connected === false, 'Disabled provider handshake must not claim an integration is connected.');

    const unconfiguredWiseOwnerHubRes = await fetch(`${base}/api/withdrawal/wise/hub`, { headers: { cookie } });
    assert(unconfiguredWiseOwnerHubRes.status === 503, `Expected account-wide Wise hub to fail closed without configured owner, got ${unconfiguredWiseOwnerHubRes.status}`);
    const unconfiguredWiseOwnerReconcileRes = await fetch(`${base}/api/withdrawal/wise/reconcile`, { headers: { cookie } });
    assert(unconfiguredWiseOwnerReconcileRes.status === 503, `Expected Wise reconciliation view to fail closed without configured owner, got ${unconfiguredWiseOwnerReconcileRes.status}`);


    const passwordStateBeforeAttack = readTestLedgerState();
    const protectedAdminBeforeAttack = (passwordStateBeforeAttack.users || []).find((user: any) => user.email === 'admin@secure.local');
    assert(Boolean(protectedAdminBeforeAttack?.passwordHash), 'Expected test admin password hash to exist before recovery attack tests.');

    const unverifiedPasswordResetRes = await fetch(`${base}/api/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@secure.local', password: 'AttackerChosenPassword!42' })
    });
    assert(unverifiedPasswordResetRes.status === 410, `Expected unverified password reset to be disabled with 410, got ${unverifiedPasswordResetRes.status}`);

    const wrongPasswordLoginRes = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@secure.local', password: 'WrongPassword!42' })
    });
    assert(wrongPasswordLoginRes.status === 401, `Expected wrong password to be rejected with 401, got ${wrongPasswordLoginRes.status}`);

    const passwordStateAfterAttack = readTestLedgerState();
    const protectedAdminAfterAttack = (passwordStateAfterAttack.users || []).find((user: any) => user.id === protectedAdminBeforeAttack.id);
    assert(
      protectedAdminAfterAttack?.passwordHash === protectedAdminBeforeAttack.passwordHash &&
      protectedAdminAfterAttack?.salt === protectedAdminBeforeAttack.salt,
      'Failed login and unverified reset attempts must not change the existing account password hash or salt.'
    );

    const enrollmentEmail = `mfa-enrollment-${Date.now()}@secure.local`;
    const enrollmentPassword = 'MfaEnrollmentPass!2026';
    const enrollmentRegisterRes = await fetch(`${base}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: enrollmentEmail, password: enrollmentPassword, firstName: 'MFA', lastName: 'Tester', citizenship: 'US' })
    });
    assert(enrollmentRegisterRes.status === 201, `Expected MFA enrollment test registration 201, got ${enrollmentRegisterRes.status}`);

    const enrollmentLoginRes = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: enrollmentEmail, password: enrollmentPassword })
    });
    assert(enrollmentLoginRes.status === 200, `Expected login without configured MFA to enter enrollment state, got ${enrollmentLoginRes.status}`);
    const enrollmentLoginBody = await enrollmentLoginRes.json() as any;
    assert(enrollmentLoginBody.mfaSetupRequired === true && enrollmentLoginBody.mfa === false, 'A user without enrolled MFA must receive a restricted, non-MFA session.');
    const enrollmentCookie = parseCookie(enrollmentLoginRes.headers.get('set-cookie'));
    assert(Boolean(enrollmentCookie), 'Expected restricted session cookie for MFA enrollment.');

    const enrollmentSetupRes = await fetch(`${base}/api/auth/mfa/setup`, { headers: { cookie: enrollmentCookie } });
    assert(enrollmentSetupRes.status === 200, `Expected authenticated MFA setup endpoint 200, got ${enrollmentSetupRes.status}`);
    const enrollmentSetupBody = await enrollmentSetupRes.json() as any;
    assert(Boolean(enrollmentSetupBody.secret && enrollmentSetupBody.otpauthUrl), 'Expected TOTP secret and otpauth URI for MFA enrollment.');

    const enrollmentCode = generateTotpCode(enrollmentSetupBody.secret);
    const enableMfaRes = await fetch(`${base}/api/auth/mfa/enable`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: enrollmentCookie },
      body: JSON.stringify({ code: enrollmentCode })
    });
    assert(enableMfaRes.status === 200, `Expected valid TOTP to enable MFA, got ${enableMfaRes.status}`);
    const enableMfaBody = await enableMfaRes.json() as any;
    assert(enableMfaBody.mfaEnabled === true && enableMfaBody.mfa === true, 'Expected MFA-enabled session after valid TOTP enrollment.');
    const enabledMfaCookie = parseCookie(enableMfaRes.headers.get('set-cookie'));
    assert(Boolean(enabledMfaCookie), 'Expected replacement session cookie with MFA verified.');

    const restrictedSessionMoneyMove = await fetch(`${base}/api/withdrawal/wise/deposit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: enrollmentCookie },
      body: JSON.stringify({ amount: 1 })
    });
    assert([401, 403].includes(restrictedSessionMoneyMove.status), `Expected pre-enrollment session to be blocked from money movement, got ${restrictedSessionMoneyMove.status}`);

    const enabledSessionMoneyMove = await fetch(`${base}/api/withdrawal/wise/deposit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: enabledMfaCookie },
      body: JSON.stringify({ amount: 1 })
    });
    assert(enabledSessionMoneyMove.status === 503, `Expected enrolled MFA session to reach the fail-closed Wise adapter boundary (503), got ${enabledSessionMoneyMove.status}`);

    const beforeDisabledMoneyOps = readTestLedgerState();

    const disabledYieldClaimRes = await fetch(`${base}/api/yield/claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie },
      body: JSON.stringify({ sourceId: 'test-source', asset: 'USDC', amount: 1, destinationAddress: '0x0000000000000000000000000000000000000001' })
    });
    assert(disabledYieldClaimRes.status === 503, `Expected synthetic yield claim route to fail closed with 503, got ${disabledYieldClaimRes.status}`);
    const disabledYieldClaimBody = await disabledYieldClaimRes.json();
    assert(disabledYieldClaimBody.ledgerChanged === false, 'Disabled yield claim must explicitly confirm no ledger mutation.');
    const afterDisabledYieldClaim = readTestLedgerState();
    assert(
      JSON.stringify(beforeDisabledMoneyOps.wallets) === JSON.stringify(afterDisabledYieldClaim.wallets) &&
      JSON.stringify(beforeDisabledMoneyOps.transactions) === JSON.stringify(afterDisabledYieldClaim.transactions) &&
      JSON.stringify(beforeDisabledMoneyOps.auditLogs) === JSON.stringify(afterDisabledYieldClaim.auditLogs),
      'Disabled yield claim must not change wallet, transaction, or audit ledger state.'
    );

    for (const [name, route, method] of [
      ['treasury analytics', '/api/sovereign/analytics/yield-projections', 'GET'],
      ['gateway status', '/api/sovereign/universal/gateway-status', 'GET'],
      ['gateway payout webhook', '/api/sovereign/universal/stripe-payout-webhook', 'POST'],
      ['gateway audit stream', '/api/sovereign/universal/audit-report-stream', 'GET'],
      ['Stripe webhook verification placeholder', '/api/sovereign/universal/stripe-webhook-verify', 'POST'],
      ['rebalancer status', '/api/sovereign/rebalancer/status', 'GET'],
      ['rebalancer execution', '/api/sovereign/rebalancer/execute', 'POST'],
      ['QR wallet-pass payment', '/api/sovereign/wallet-pass/scan', 'POST'],
      ['settlement acknowledgement', '/api/sovereign/confirmations/acknowledge', 'POST']
    ] as const) {
      const response = await fetch(`${base}${route}`, {
        method,
        headers: { 'Content-Type': 'application/json', cookie },
        ...(method === 'POST' ? { body: JSON.stringify({ strategy: 'test', payoutId: 'test-only' }) } : {})
      });
      assert(response.status === 503, `Expected ${name} to fail closed with 503, got ${response.status}`);
    }

    const afterDisabledSensitiveRoutes = readTestLedgerState();
    assert(
      JSON.stringify(beforeDisabledMoneyOps) === JSON.stringify(afterDisabledSensitiveRoutes),
      'Expected disabled gateway/rebalancer endpoints to leave encrypted ledger state unchanged.'
    );


    const coinbaseBalancesRes = await fetch(`${base}/api/coinbase/balances`, { headers: { cookie } });
    const coinbaseBalancesBody = await coinbaseBalancesRes.json();
    assert(coinbaseBalancesRes.status === 200, `Expected local-ledger-only Coinbase fallback with 200, got ${coinbaseBalancesRes.status}`);
    assert(coinbaseBalancesBody?.mode === 'local_ledger_only' && coinbaseBalancesBody?.externalVerification === false, 'Expected Coinbase fallback to be explicitly local-ledger-only.');

    const wiseDepositRes = await fetch(`${base}/api/withdrawal/wise/deposit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie },
      body: JSON.stringify({ amount: 100, currency: 'USD' })
    });
    assert(wiseDepositRes.status === 503, `Expected unconfigured Wise deposit to fail closed with 503, got ${wiseDepositRes.status}`);

    const wiseTransferRes = await fetch(`${base}/api/withdrawal/wise/transfer-from-sovereign-cash`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie },
      body: JSON.stringify({ amount: 100 })
    });
    assert(wiseTransferRes.status === 503, `Expected unconfigured Wise transfer to fail closed with 503, got ${wiseTransferRes.status}`);

    const wiseReconcileRes = await fetch(`${base}/api/withdrawal/wise/reconcile`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie },
      body: JSON.stringify({})
    });
    assert(wiseReconcileRes.status === 503, `Expected Wise reconcile to fail closed with 503, got ${wiseReconcileRes.status}`);

    const stripeWireRes = await fetch(`${base}/api/deposit/stripe-canada-wire`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie },
      body: JSON.stringify({ amountCad: 5000 })
    });
    assert(stripeWireRes.status === 503, `Expected unconfigured Stripe wire deposit to fail closed with 503, got ${stripeWireRes.status}`);

    const driveSyncRes = await fetch(`${base}/api/drive/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie },
      body: JSON.stringify({})
    });
    assert(driveSyncRes.status === 503, `Expected unconfigured Drive sync to fail closed with 503, got ${driveSyncRes.status}`);

    const autoSyncRes = await fetch(`${base}/api/ledger/auto-sync-all`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie },
      body: JSON.stringify({})
    });
    assert(autoSyncRes.status === 503, `Expected unconfigured ledger sync to fail closed with 503, got ${autoSyncRes.status}`);

    const resetRes = await fetch(`${base}/api/reset`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie },
      body: JSON.stringify({})
    });
    assert(resetRes.status === 410, `Expected destructive reset endpoint to remain disabled with 410, got ${resetRes.status}`);

    const pacs004ReturnRes = await fetch(`${base}/api/withdrawal/pacs004-payment-return`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie },
      body: JSON.stringify({ originalTxId: 'unknown-tx', returnAmountCad: 25 })
    });
    assert(pacs004ReturnRes.status === 503, `Expected caller-asserted pacs.004 return to fail closed with 503, got ${pacs004ReturnRes.status}`);

    const bankInitiateRes = await fetch(`${base}/api/withdrawal/initiate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie },
      body: JSON.stringify({ bankId: 'manulife', amountCad: 10 })
    });
    assert(bankInitiateRes.status === 503, `Expected bank authorization initiation to fail closed with 503, got ${bankInitiateRes.status}`);

    const wiseCardDetailsRes = await fetch(`${base}/api/withdrawal/wise/card/details`, { headers: { cookie } });
    assert(wiseCardDetailsRes.status === 503, `Expected unverified Wise card details to return 503, got ${wiseCardDetailsRes.status}`);

    const settlementPollRes = await fetch(`${base}/api/withdrawal/settlements/poll`, { headers: { cookie } });
    const settlementPollBody = await settlementPollRes.json();
    assert(settlementPollRes.status === 200, `Expected authenticated settlement poll 200, got ${settlementPollRes.status}`);
    assert(settlementPollBody?.source === 'LOCAL_LEDGER_ONLY' && settlementPollBody?.externalBankConfirmation === false, 'Expected settlement poll to identify local-only evidence.');

    const googlePayProcessRes = await fetch(`${base}/api/sovereign/googlepay/process`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie },
      body: JSON.stringify({ amount: 100, currency: 'CAD', isTopUp: true, paymentToken: 'test-token' })
    });
    assert(googlePayProcessRes.status === 503, `Expected unverified Google Pay processing to fail closed with 503, got ${googlePayProcessRes.status}`);

    const simulatedOtcTradeRes = await fetch(`${base}/api/sovereign/otc/trade`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie },
      body: JSON.stringify({ side: 'BUY', asset: 'BTC', amount: 0.001 })
    });
    assert(simulatedOtcTradeRes.status === 503, `Expected simulated OTC execution to fail closed with 503, got ${simulatedOtcTradeRes.status}`);

    const interacSendRes = await fetch(`${base}/api/sovereign/interac/atomic-send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie },
      body: JSON.stringify({ amountCad: 100, bankId: 'rbc' })
    });
    assert(interacSendRes.status === 503, `Expected unconfigured Interac outbound transfer to fail closed with 503, got ${interacSendRes.status}`);

    const inheritanceSetupRes = await fetch(`${base}/api/sovereign/security/inheritance-setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie },
      body: JSON.stringify({ inactivityPeriodDays: 30, backupVaultAddress: '0x0000000000000000000000000000000000000000' })
    });
    assert(inheritanceSetupRes.status === 503, `Expected unconfigured inheritance setup to fail closed with 503, got ${inheritanceSetupRes.status}`);

    const sovereignSendRes = await fetch(`${base}/api/sovereign/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie },
      body: JSON.stringify({ symbol: 'ETH', amount: 0.001, toAddress: '0x0000000000000000000000000000000000000000' })
    });
    assert(sovereignSendRes.status === 503, `Expected non-atomic sovereign send to fail closed with 503, got ${sovereignSendRes.status}`);

    const sovereignWithdrawRes = await fetch(`${base}/api/sovereign/withdraw`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie },
      body: JSON.stringify({ amount: 100, currency: 'CAD', bankKey: 'manulife' })
    });
    assert(sovereignWithdrawRes.status === 503, `Expected unconnected bank withdrawal to fail closed with 503, got ${sovereignWithdrawRes.status}`);

    const sovereignTradeRes = await fetch(`${base}/api/sovereign/trade`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie },
      body: JSON.stringify({ side: 'BUY', symbol: 'BTC', amount: 0.001, fiatAmount: 100 })
    });
    assert(sovereignTradeRes.status === 503, `Expected ledger-only trade to fail closed with 503, got ${sovereignTradeRes.status}`);

    const sovereignConvertRes = await fetch(`${base}/api/sovereign/convert`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie },
      body: JSON.stringify({ fromSymbol: 'ETH', toSymbol: 'USDC', fromAmount: 0.001 })
    });
    assert(sovereignConvertRes.status === 503, `Expected ledger-only conversion to fail closed with 503, got ${sovereignConvertRes.status}`);

    const manulifeInteracRes = await fetch(`${base}/api/sovereign/manulife/interac-atomic`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie },
      body: JSON.stringify({ amountCad: 1000 })
    });
    assert(manulifeInteracRes.status === 503, `Expected unconfigured Manulife Interac route to fail closed with 503, got ${manulifeInteracRes.status}`);

    const fakeTicketClearRes = await fetch(`${base}/api/sovereign/manulife/ticket-cleared`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie },
      body: JSON.stringify({ amountCad: 5500000 })
    });
    assert(fakeTicketClearRes.status === 503, `Expected unconfigured Manulife clearing callback to fail closed with 503, got ${fakeTicketClearRes.status}`);

    const directDepositRes = await fetch(`${base}/api/sovereign/banking/direct-deposit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie },
      body: JSON.stringify({ amountCad: 5, destinationBank: 'Test Bank' })
    });
    const directDepositBody = await directDepositRes.json();
    assert(directDepositRes.status === 503, `Expected direct deposit to fail closed with 503, got ${directDepositRes.status}`);
    assert(directDepositBody?.ledgerChanged === false, 'Expected disabled direct deposit to leave the ledger unchanged.');

    const afterDisabledMoneyOps = readTestLedgerState();
    assert(
      JSON.stringify(afterDisabledMoneyOps.wallets) === JSON.stringify(beforeDisabledMoneyOps.wallets),
      'Disabled financial routes must not change any wallet balance or wallet record.'
    );
    assert(
      JSON.stringify(afterDisabledMoneyOps.transactions) === JSON.stringify(beforeDisabledMoneyOps.transactions),
      'Disabled financial routes must not append or modify transactions.'
    );
    assert(
      JSON.stringify(afterDisabledMoneyOps.auditLogs) === JSON.stringify(beforeDisabledMoneyOps.auditLogs),
      'Disabled financial routes must not append false settlement or execution audit entries.'
    );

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

    const payoutIdempotencyKey = `withdrawal-idem-${Date.now()}-security-test`;
    const payoutUrl = `${base}/api/withdrawal/crypto-payout/nonexistent-security-test-transaction`;
    const payoutHeaders = {
      'Content-Type': 'application/json',
      cookie: cookie2,
      'x-idempotency-key': payoutIdempotencyKey
    };
    const payoutFirst = await fetch(payoutUrl, {
      method: 'POST',
      headers: payoutHeaders,
      body: JSON.stringify({ destinationAddress: '0x0000000000000000000000000000000000000001', network: 'polygon' })
    });
    assert(payoutFirst.status === 404, `Expected missing test transaction to return 404 after idempotency claim, got ${payoutFirst.status}`);
    const payoutReplay = await fetch(payoutUrl, {
      method: 'POST',
      headers: payoutHeaders,
      body: JSON.stringify({ destinationAddress: '0x0000000000000000000000000000000000000001', network: 'polygon' })
    });
    assert(payoutReplay.status === 404, `Expected identical withdrawal replay to return cached 404, got ${payoutReplay.status}`);
    const payoutReplayBody = await payoutReplay.json();
    assert(payoutReplayBody.idempotencyReplay === true, 'Expected withdrawal replay to be marked as an idempotent replay.');

    const payoutMismatch = await fetch(payoutUrl, {
      method: 'POST',
      headers: payoutHeaders,
      body: JSON.stringify({ destinationAddress: '0x0000000000000000000000000000000000000002', network: 'polygon' })
    });
    assert(payoutMismatch.status === 409, `Expected changed payout payload with reused key to return 409, got ${payoutMismatch.status}`);

    const invalidIdempotencyKey = await fetch(payoutUrl, {
      method: 'POST',
      headers: { ...payoutHeaders, 'x-idempotency-key': 'short' },
      body: JSON.stringify({})
    });
    assert(invalidIdempotencyKey.status === 400, `Expected short withdrawal idempotency key to be rejected, got ${invalidIdempotencyKey.status}`);

    const unverifiedInteracWebhook = await fetch(`${base}/api/v1/interac/webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        referenceNumber: 'UNVERIFIED-TEST-REFERENCE',
        recipientEmail: 'test@example.invalid',
        amountCad: 999999
      })
    });
    assert(unverifiedInteracWebhook.status === 503, `Expected unverified Interac webhook to fail closed with 503, got ${unverifiedInteracWebhook.status}`);
    const unverifiedInteracBody = await unverifiedInteracWebhook.json();
    assert(unverifiedInteracBody.ledgerChanged === false, 'Unverified Interac webhook must explicitly confirm no ledger mutation.');
    assert(unverifiedInteracBody.externalSettlementVerified === false, 'Unverified Interac webhook must not claim external settlement.');

    const fakeSettlementAck = await fetch(`${base}/api/sovereign/confirmations/acknowledge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        txId: 'unverified-settlement-test',
        receivingPartyName: 'Test Recipient',
        receivingPartyEmail: 'recipient@example.invalid',
        amount: 5000000,
        currency: 'CAD',
        channel: 'LYNX_RTGS'
      })
    });
    assert(fakeSettlementAck.status === 503, `Expected fabricated settlement acknowledgement to be disabled with 503, got ${fakeSettlementAck.status}`);
    const fakeSettlementAckBody = await fakeSettlementAck.json();
    assert(fakeSettlementAckBody.ledgerChanged === false, 'Unverified settlement acknowledgement must not mutate the ledger.');
    assert(fakeSettlementAckBody.externalSettlementVerified === false, 'Unverified settlement acknowledgement must not claim external bank proof.');

    const privateReceiptUnauthenticated = await fetch(`${base}/api/sovereign/confirmations/receipt/unverified-settlement-test`);
    assert(
      [401, 403].includes(privateReceiptUnauthenticated.status),
      `Expected private receipt endpoint to require authentication, got ${privateReceiptUnauthenticated.status}`
    );

    const unverifiedWiseWebhook = await fetch(`${base}/api/webhooks/wise`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event_type: 'balances#credit',
        data: { profile_id: 'attacker-controlled-profile', currency: 'USD', amount: { value: 999999, currency: 'USD' } }
      })
    });
    assert(unverifiedWiseWebhook.status === 503, `Expected unverified Wise webhook to fail closed with 503, got ${unverifiedWiseWebhook.status}`);
    const unverifiedWiseBody = await unverifiedWiseWebhook.json();
    assert(unverifiedWiseBody.balanceUpdated === false, 'Unverified Wise webhook must not change balances.');
    assert(unverifiedWiseBody.ledgerChanged === false, 'Unverified Wise webhook must not change the ledger.');

    const unverifiedTransakWebhook = await fetch(`${base}/api/webhooks/transak`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event: 'ORDER_COMPLETED', data: { amount: 999999, userId: 'attacker-controlled-user' } })
    });
    assert(unverifiedTransakWebhook.status === 503, `Expected unverified Transak webhook to fail closed with 503, got ${unverifiedTransakWebhook.status}`);
    const unverifiedTransakBody = await unverifiedTransakWebhook.json();
    assert(unverifiedTransakBody.ledgerChanged === false, 'Unverified Transak webhook must not change the ledger.');

    console.log('Auth API security integration tests passed.');
  } finally {
    if (serverProc && !serverProc.killed) {
      serverProc.kill();
    }

    writeFileOrDelete(dbPath, originalDb);
    writeFileOrDelete(lockPath, originalLock);
    fs.rmSync(testDataRoot, { recursive: true, force: true });
  }
}

main().then(() => {
  process.exit(0);
}).catch((err) => {
  console.error(err);
  process.exit(1);
});
