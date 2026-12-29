import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync, spawn } from 'child_process';
import net from 'net';
import { generateTotpCode, signSessionToken } from '../src/lib/auth-security.ts';

const repoRoot = process.cwd();
const smtpMessages: string[] = [];

function createSmtpTestServer() {
  return net.createServer((socket) => {
    let buffer = '';
    let inData = false;
    let authStep = 0;
    socket.write('220 localhost ESMTP test server\r\n');
    socket.on('data', (chunk) => {
      buffer += String(chunk);
      while (true) {
        if (inData) {
          const end = buffer.indexOf('\r\n.\r\n');
          if (end < 0) return;
          smtpMessages.push(buffer.slice(0, end));
          buffer = buffer.slice(end + 5);
          inData = false;
          socket.write('250 2.0.0 queued\r\n');
          continue;
        }

        const lineEnd = buffer.indexOf('\r\n');
        if (lineEnd < 0) return;
        const line = buffer.slice(0, lineEnd);
        buffer = buffer.slice(lineEnd + 2);
        if (authStep === 1) {
          authStep = 2;
          socket.write('334 UGFzc3dvcmQ6\r\n');
          continue;
        }
        if (authStep === 2) {
          authStep = 0;
          socket.write('235 2.7.0 authenticated\r\n');
          continue;
        }
        const command = line.split(' ')[0]?.toUpperCase();
        if (command === 'EHLO' || command === 'HELO') {
          socket.write('250-localhost\r\n250-AUTH LOGIN\r\n250 SIZE 35882577\r\n');
        } else if (command === 'AUTH') {
          authStep = 1;
          socket.write('334 VXNlcm5hbWU6\r\n');
        } else if (command === 'MAIL' || command === 'RCPT') {
          socket.write('250 2.1.0 accepted\r\n');
        } else if (command === 'DATA') {
          inData = true;
          socket.write('354 End data with <CR><LF>.<CR><LF>\r\n');
        } else if (command === 'QUIT') {
          socket.write('221 2.0.0 closing connection\r\n');
          socket.end();
        } else {
          socket.write('235 2.7.0 authenticated\r\n');
        }
      }
    });
  });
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

async function checkPasswordRecovery(base: string, resetPath: string) {
  const email = 'admin@secure.local';
  const password = (await import('node:crypto')).randomBytes(32).toString('hex') + 'Aa!';
  const post = (route: string, body: object) => fetch(base + '/api/auth/' + route, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const request = await post('password-recovery/request', { email });
  assert(request.status === 200, 'Expected recovery request to succeed.');
  const token = smtpMessages.join('').replace(/=\r?\n/g, '').replace(/=3D/g, '=')
    .match(/passwordResetToken=([a-f0-9]{64})/)?.[1];
  assert(Boolean(token), 'Expected a reset link in the local mailbox.');
  const confirm = () => post('password-recovery/confirm', { token, password });
  const original = fs.readFileSync(resetPath, 'utf8');
  for (const field of ['userId', 'email']) {
    const records = JSON.parse(original);
    records[email][field] = 'unrelated@example.test';
    fs.writeFileSync(resetPath, JSON.stringify(records));
    assert((await confirm()).status === 400, 'Recovery must reject a mismatched ' + field);
  }
  fs.writeFileSync(resetPath, original);
  assert((await confirm()).status === 200, 'Expected the genuine reset link to succeed.');
  assert((await confirm()).status === 400, 'A reset link must be single-use.');
  const login = await post('login', { email, password });
  const body = await login.json();
  assert(login.status === 200 && body.emailMfaRequired === true && !body.token,
    'The new password must still require MFA.');
}

async function main(recoveryOnly = false) {
  smtpMessages.length = 0;
  const testDataDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'unified7-auth-api-security-'));
  const dbPath = path.join(testDataDirectory, 'database.json');
  const verificationPath = path.join(testDataDirectory, 'email-verifications.json');
  const passwordResetPath = path.join(testDataDirectory, 'password-resets.json');

  console.log('Running auth API security integration tests...');

  let serverProc: ReturnType<typeof spawn> | null = null;
  const smtpServer = createSmtpTestServer();

  try {
    const testPort = await getAvailablePort();
    const smtpPort = await new Promise<number>((resolve, reject) => {
      smtpServer.once('error', reject);
      smtpServer.listen(0, '127.0.0.1', () => {
        const address = smtpServer.address();
        if (!address || typeof address === 'string') return reject(new Error('SMTP test server did not bind.'));
        resolve(address.port);
      });
    });

    fs.writeFileSync(
      dbPath,
      JSON.stringify({ users: [], wallets: [], transactions: [], auditLogs: [] }, null, 2),
      'utf-8'
    );
    fs.writeFileSync(verificationPath, '{}', 'utf-8');
    fs.writeFileSync(passwordResetPath, '{}', 'utf-8');

    serverProc = spawn(process.execPath, [path.join(repoRoot, 'dist', 'server.cjs')], {
      cwd: testDataDirectory,
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        PATH: process.env.PATH || process.env.Path || '',
        SystemRoot: process.env.SystemRoot || '',
        WINDIR: process.env.WINDIR || '',
        TEMP: testDataDirectory,
        TMP: testDataDirectory,
        NODE_ENV: 'test',
        PORT: String(testPort),
        AVERY_TERMUX_STATE_DIR: path.join(testDataDirectory, 'avery-termux'),
        AVERY_TERMUX_ADMIN_TOKEN: 'synthetic-bridge-admin-token-fixture',
        SOVEREIGN_BIND_HOST: '127.0.0.1',
        SOVEREIGN_DB_FILE_PATH: dbPath,
        SOVEREIGN_EMAIL_VERIFICATIONS_FILE: verificationPath,
        SOVEREIGN_PASSWORD_RESETS_FILE: passwordResetPath,
        SOVEREIGN_LEDGER_PATH: path.join(testDataDirectory, 'ledger.json'),
        LEDGER_DB_PATH: path.join(testDataDirectory, 'ledger.sqlite'),
        JWT_SECRET: '12345678901234567890123456789012',
        SOVEREIGN_ENCRYPTION_KEY: 'abcdefghijklmnopqrstuvwxyzABCDEF',
        SOVEREIGN_DB_ENCRYPTION_KEY: 'abcdefghijklmnopqrstuvwxyzABCDEF',
        BOOTSTRAP_ADMIN_EMAIL: 'admin@secure.local',
        SOVEREIGN_OWNER_EMAIL: 'admin@secure.local',
        BOOTSTRAP_ADMIN_PASSWORD: 'CorrectHorseBatteryStaple!42',
        BOOTSTRAP_ADMIN_TOTP_SECRET: 'JBSWY3DPEHPK3PXP',
        BOOTSTRAP_ADMIN_NAME: 'Secure Admin',
        BOOTSTRAP_ADMIN_CITIZENSHIP: 'US',
        BOOTSTRAP_ADMIN_KYC_LEVEL: '2',
        SMTP_HOST: '127.0.0.1',
        SMTP_PORT: String(smtpPort),
        SMTP_USER: 'smtp-test-user',
        SMTP_PASS: 'smtp-test-password',
        SMTP_FROM: 'security@example.test',
        SMTP_FROM_NAME: 'UNIFIED7 Test',
        SMTP_REQUIRE_TLS: 'false'
      }
    });

    await waitForServerReady(serverProc);

    const base = `http://127.0.0.1:${testPort}`;
    if (recoveryOnly) {
      await checkPasswordRecovery(base, passwordResetPath);
      return;
    }
    assert((await fetch(`${base}/api/ops/readiness`)).status === 401, 'Operations readiness requires authentication.');
    const passwordOnlyEmail = `mfa-gate-${Date.now()}@test.local`;
    const passwordOnlyPassword = 'MfaGateSecurityPass2026!';
    const registerResponse = await fetch(`${base}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: passwordOnlyEmail,
        password: passwordOnlyPassword,
        firstName: 'MFA',
        lastName: 'Gate',
        citizenship: 'US'
      })
    });
    assert(registerResponse.status === 201, `Expected password-only test account registration 201, got ${registerResponse.status}.`);

    const deprecatedReset = await fetch(`${base}/api/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: passwordOnlyEmail, password: 'UnsafeDirectReset!42' })
    });
    assert(deprecatedReset.status === 410, `Expected direct password reset to be disabled with 410, got ${deprecatedReset.status}.`);

    const recoveryRequest = await fetch(`${base}/api/auth/password-recovery/request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: passwordOnlyEmail })
    });
    assert(recoveryRequest.status === 200, `Expected password recovery request 200, got ${recoveryRequest.status}.`);

    const invalidRecoveryConfirm = await fetch(`${base}/api/auth/password-recovery/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: '0'.repeat(64), password: 'VerifiedRecoveryPass2026!' })
    });
    assert(invalidRecoveryConfirm.status === 400, `Expected invalid recovery token 400, got ${invalidRecoveryConfirm.status}.`);

    const passwordOnlyLogin = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: passwordOnlyEmail, password: passwordOnlyPassword })
    });
    const passwordOnlyLoginBody = await passwordOnlyLogin.json() as any;
    const passwordOnlyCookie = parseCookie(passwordOnlyLogin.headers.get('set-cookie'));
    assert(passwordOnlyLogin.status === 200, `Expected password-only sign-in 200, got ${passwordOnlyLogin.status}.`);
    assert(passwordOnlyLoginBody?.user?.mfa === false, 'Password-only sign-in must not create an MFA-verified session.');
    assert(Boolean(passwordOnlyCookie), 'Expected a session cookie for password-only sign-in.');

    assert((await fetch(`${base}/api/ops/readiness`, { headers: { cookie: passwordOnlyCookie, authorization: `Bearer ${passwordOnlyLoginBody.token}` } })).status === 403, 'Operations readiness requires MFA.');
    const restricted = await fetch(`${base}/api/assets/connections?owner=admin`, {
      headers: { cookie: passwordOnlyCookie, authorization: `Bearer ${passwordOnlyLoginBody.token}` }
    });
    assert(restricted.ok && restricted.headers.get('cache-control')?.includes('no-store'),
      'Connection metadata must remain available and uncached before MFA.');
    const restrictedPage = await restricted.json();
    for (const id of ['encryptedMemory', 'ledgerHistory', 'trustMesh', 'providerReferences', 'ownerBinding', 'credentialConfiguration', 'credentialCoverage', 'credentialCustody', 'executionReadiness']) {
      assert(restrictedPage.rows.some((r:any) => r.id === id && r.status === 'MFA required'),
        'Password-only sessions must not read restricted metadata.');
    }
    assert(!restrictedPage.rows.some((r:any) => r.id === 'githubMainCommit' || r.id === 'renderLiveCommit'),
      'Password-only sessions must not read owner infrastructure.');

    const blockedDisbursement = await fetch(`${base}/api/wallet/send`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        cookie: passwordOnlyCookie,
        authorization: `Bearer ${passwordOnlyLoginBody.token}`
      },
      body: JSON.stringify({})
    });
    const blockedTransferBody = await blockedDisbursement.json();
    assert(blockedDisbursement.status === 403, `Expected password-only wallet send to be blocked with 403, got ${blockedDisbursement.status}.`);
    assert(blockedTransferBody?.error === 'MFA_REQUIRED', 'Expected the wallet send block to require MFA.');

    const emailChallengeResponse = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@secure.local', password: 'CorrectHorseBatteryStaple!42' })
    });
    const emailChallengeBody = await emailChallengeResponse.json() as any;
    assert(emailChallengeResponse.status === 200, `Expected email MFA challenge 200, got ${emailChallengeResponse.status}.`);
    assert(emailChallengeBody?.emailMfaRequired === true, 'Expected sign-in to require email MFA for the two-factor account.');
    assert(typeof emailChallengeBody?.challengeId === 'string', 'Expected an opaque email MFA challenge identifier.');
    const sentEmail = smtpMessages.slice().reverse().find(message => message.includes('Your UNIFIED7 sign-in code is'));
    const emailCode = sentEmail?.match(/Your UNIFIED7 sign-in code is (\d{6})\./)?.[1];
    assert(Boolean(emailCode), 'Expected the local SMTP provider to accept an email containing a sign-in code.');

    const emailMfaLogin = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'admin@secure.local',
        password: 'CorrectHorseBatteryStaple!42',
        emailMfaChallengeId: emailChallengeBody.challengeId,
        emailMfaCode: emailCode
      })
    });
    const emailMfaLoginBody = await emailMfaLogin.json() as any;
    const emailMfaCookie = parseCookie(emailMfaLogin.headers.get('set-cookie'));
    assert(emailMfaLogin.status === 200, `Expected email MFA sign-in 200, got ${emailMfaLogin.status}.`);
    assert(emailMfaLoginBody?.user?.mfa === true, 'Expected email MFA to issue an MFA-verified session.');
    assert(Boolean(emailMfaCookie), 'Expected a session cookie after email MFA sign-in.');

    const replayedEmailMfa = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'admin@secure.local',
        password: 'CorrectHorseBatteryStaple!42',
        emailMfaChallengeId: emailChallengeBody.challengeId,
        emailMfaCode: emailCode
      })
    });
    assert(replayedEmailMfa.status === 401, `Expected consumed email MFA challenge replay to fail with 401, got ${replayedEmailMfa.status}.`);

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
    assert(loginBody?.user?.mfa === true, 'Expected valid TOTP sign-in to create an MFA-verified session.');
    assert(Boolean(cookie), 'Expected cb_session cookie on login.');

    const browserHeaders = { cookie, authorization: `Bearer ${loginBody.token}` };
    const bridgeStatusUrl = `${base}/api/avery/termux/status?sessionId=auth-security-fixture`;
    const bridgeOwnerHeaders = [
      { cookie },
      { authorization: `Bearer ${loginBody.token}` }
    ];
    const bridgeAdminHeaders = { authorization: 'Bearer synthetic-bridge-admin-token-fixture' };
    assert((await fetch(bridgeStatusUrl)).status === 401, 'Bridge status requires owner or device credentials.');
    for (const headers of bridgeOwnerHeaders) {
      const response = await fetch(bridgeStatusUrl, { headers });
      assert(response.status === 200, `Bridge must accept valid MFA owner cookie or bearer, got ${response.status}.`);
    }
    assert((await fetch(bridgeStatusUrl, { headers: bridgeAdminHeaders })).status === 200,
      'Bridge must retain its independent admin credential.');
    // Pair an entirely synthetic device inside this isolated test server only.
    const bridgePairing = await fetch(`${base}/api/avery/termux/pair`, {
      method: 'POST', headers: { cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: 'auth-security-fixture' })
    });
    assert(bridgePairing.status === 200, 'Fixture owner can pair a synthetic device.');
    const { pairingCode } = await bridgePairing.json();
    const bridgeRegistration = await fetch(`${base}/api/avery/termux/register`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: 'auth-security-fixture', pairingCode, deviceId: 'fixture-device' })
    });
    assert(bridgeRegistration.status === 200, 'Synthetic device pairing succeeds.');
    const { deviceToken } = await bridgeRegistration.json();
    const bridgeDeviceHeaders = { authorization: `Bearer ${deviceToken}` };
    assert((await fetch(bridgeStatusUrl, { headers: bridgeDeviceHeaders })).status === 200,
      'Bridge accepts its existing scoped device token.');
    // The main app and the provider/secret routers must recognize the same
    // browser login session. External credentials are intentionally absent.
    const ownerReadRoutes = [
      '/api/secrets/inventory', '/api/coinbase/balances', '/api/kraken/balances', '/api/circle/balances',
      '/api/integrations/wise/balances', '/api/integrations/coinbase/accounts', '/api/integrations/stripe/balance'
    ];
    const integrationRegistry = '/api/integrations/registry';
    const orphanToken = signSessionToken({
      sub: 'missing-fixture-user', email: 'admin@secure.local', sid: 'missing-fixture-session', mfa: false
    }, '12345678901234567890123456789012');
    for (const endpoint of [...ownerReadRoutes, integrationRegistry, '/api/assets/registered-wallets', '/api/assets/contract-preview/targets', '/api/assets/historical-verification']) {
      const anonymous = await fetch(base + endpoint);
      assert(anonymous.status === 401, `${endpoint} must reject anonymous requests.`);
      const invalid = await fetch(base + endpoint, { headers: { cookie: 'cb_session=invalid-fixture-token' } });
      assert(invalid.status === 401, `${endpoint} must reject invalid cookies.`);
      const missingAccount = await fetch(base + endpoint, { headers: { cookie: 'cb_session=' + orphanToken } });
      assert(missingAccount.status === 401, `${endpoint} must reject a signed token for a missing account.`);
    }

    const secretsInventory = await fetch(base + ownerReadRoutes[0], { headers: { cookie } });
    const coinbaseBalances = await fetch(base + ownerReadRoutes[1], { headers: browserHeaders });
    assert(secretsInventory.status === 200 && coinbaseBalances.status === 503,
      `Expected canonical owner login: secrets 200 (got ${secretsInventory.status}), Coinbase 503 (got ${coinbaseBalances.status}).`);
    const secretsPayload = await secretsInventory.json();
    assert(secretsPayload.scope === 'SERVER_SIDE_SECRET_METADATA_ONLY' && Array.isArray(secretsPayload.secrets),
      'Read-only secrets inventory must keep its original metadata-only scope.');
    assert(secretsPayload.secrets.every((row: any) =>
      Object.keys(row).every(key => ['name', 'source', 'configured'].includes(key))),
      'Secrets inventory must not return values or previews.');
    const staleBearer = await fetch(base + ownerReadRoutes[0], { headers: { cookie, authorization: 'Bearer invalid-stale-header' } });
    assert(staleBearer.status === 200, 'The canonical valid session cookie must not be displaced by a stale bearer header.');

    const coinbasePayload = await coinbaseBalances.json();
    assert(coinbasePayload.status === 'NOT_CONFIGURED' && coinbasePayload.success === false &&
      Array.isArray(coinbasePayload.balances) && coinbasePayload.balances.length === 0,
      'Missing provider configuration must not produce balances or bypass provider authorization.');

    const otherProviderGates = [
      ['NOT_CONFIGURED', ownerReadRoutes[2]], ['PRODUCTION_WALLET_NOT_CONFIGURED', ownerReadRoutes[3]],
      ['WISE_CREDENTIALS_NOT_CONFIGURED', ownerReadRoutes[4]],
      ['COINBASE_CDP_ES256_CREDENTIALS_REQUIRED', ownerReadRoutes[5]],
      ['STRIPE_LIVE_SECRET_NOT_CONFIGURED', ownerReadRoutes[6]]
    ];
    for (const [expected, endpoint] of otherProviderGates) {
      const unavailable = await fetch(base + endpoint, { headers: browserHeaders });
      const data = await unavailable.json();
      assert(unavailable.status === 503 && (data.status === expected || data.error === expected),
        `${endpoint} must reach its real provider configuration gate after login.`);
    }
    const registeredEndpoint = '/api/assets/registered-wallets';
    const registered = await fetch(base + registeredEndpoint, { headers: { cookie } });
    const registeredBody = await registered.json();
    assert(registered.status === 200 && registered.headers.get('cache-control')?.includes('no-store') === true,
      'Registered address read requires a current canonical session and no-store cache.');
    assert(registeredBody.scopeEmail === 'admin@secure.local' && registeredBody.source === 'AUTHENTICATED_USER_WALLET_RECORDS' &&
      Array.isArray(registeredBody.addresses) && registeredBody.addresses.every((a: unknown) => typeof a === 'string' && /^0x[0-9a-f]{40}$/.test(a)),
      'Registered address read must project only current-account public address references.');
    assert(Object.keys(registeredBody).every(key => ['success', 'source', 'scopeEmail', 'addresses'].includes(key)),
      'Registered address read must not return ledger rows, balances, wallet IDs or credentials.');
    const submitted = '0xcccccccccccccccccccccccccccccccccccccccc';
    const postWatch = await fetch(base + '/api/assets/wallet-addresses', { method: 'POST', headers: { ...browserHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ addresses: [{ chain: 'ethereum', address: submitted }] }) });
    const watchReceipt = await postWatch.json();
    assert(postWatch.status === 200 && watchReceipt.scopeEmail === registeredBody.scopeEmail && watchReceipt.ownership === 'UNVERIFIED_PUBLIC_WATCH_ADDRESS' && watchReceipt.balancesChanged === false,
      'Fixture watch registration must confirm the current account and read-only classification.');
    const mismatch = await fetch(base + '/api/assets/wallet-addresses', { method: 'POST', headers: { ...browserHeaders, 'Content-Type': 'application/json', 'X-U7-Expected-Account': 'other@example.test' },
      body: JSON.stringify({ addresses: [{ chain: 'ethereum', address: '0x' + 'de'.repeat(20) }] }) });
    assert(mismatch.status === 409, 'Watch-only registration must reject a stale expected account before saving.');
    const explicitWatch = await fetch(base + '/api/assets/wallet-addresses', { method: 'POST', headers: { ...browserHeaders, 'Content-Type': 'application/json', 'X-U7-Expected-Account': registeredBody.scopeEmail },
      body: JSON.stringify({ addresses: [{ chain: 'ethereum', address: submitted }] }) });
    const explicitReceipt = await explicitWatch.json();
    assert(explicitWatch.status === 200 && explicitReceipt.added === 0 && explicitReceipt.scopeEmail === registeredBody.scopeEmail,
      'Repeated explicit watch registration must be idempotent and scoped.');
    const afterWatch = await fetch(base + registeredEndpoint, { headers: { cookie } });
    assert(afterWatch.status === 200 && !(await afterWatch.json()).addresses.includes(submitted),
      'Submitted watch addresses must never become startup registered-wallet candidates.');
    const targetsEndpoint = '/api/assets/contract-preview/targets';
    const targetHeaders = { ...browserHeaders, 'X-U7-Expected-Account': registeredBody.scopeEmail };
    const targetsResponse = await fetch(base + targetsEndpoint, { headers: targetHeaders });
    const targetsBody = await targetsResponse.json();
    assert(targetsResponse.status === 200 && targetsResponse.headers.get('cache-control')?.includes('no-store') &&
      targetsBody.source === 'AUTHENTICATED_CONTRACT_PREVIEW_TARGETS' && targetsBody.scopeEmail === registeredBody.scopeEmail,
      'Separate contract-target metadata must be canonical-session, MFA and account scoped, private and no-store.');
    assert(Array.isArray(targetsBody.contractPreviewTargets) && targetsBody.contractPreviewTargets.some((row:any) =>
      row.address.toLowerCase() === submitted && row.addressEvidence === 'USER_SUBMITTED_PUBLIC_ADDRESS_UNVERIFIED') &&
      targetsBody.contractPreviewTargets.every((row:any) => Object.keys(row).sort().join(',') === 'address,addressEvidence,walletId'),
      'Target listing preserves watch-only provenance and exposes only public reference metadata; no balance or credential fields.');
    assert((await fetch(base + targetsEndpoint, { headers: { ...targetHeaders, 'X-U7-Expected-Account': 'other@example.test' } })).status === 409,
      'Contract target selection rejects stale account scope.');
    assert((await fetch(base + targetsEndpoint, { headers: { cookie: passwordOnlyCookie, 'X-U7-Expected-Account': passwordOnlyEmail } })).status === 403,
      'Contract target listing requires MFA.');
    const evidenceEndpoint = '/api/assets/historical-verification';
    const evidenceResponse = await fetch(base + evidenceEndpoint, { headers: targetHeaders });
    assert(evidenceResponse.status === 404 && evidenceResponse.headers.get('cache-control')?.includes('no-store'),
      'Absent private register must be unavailable, with no cached evidence or implicit account activation.');
    assert((await fetch(base + evidenceEndpoint, { headers: { ...targetHeaders, 'X-U7-Expected-Account': 'other@example.test' } })).status === 409,
      'Historical evidence must not disclose data on stale scope.');
    assert((await fetch(base + evidenceEndpoint, { headers: { cookie: passwordOnlyCookie, 'X-U7-Expected-Account': passwordOnlyEmail } })).status === 403,
      'Historical evidence requires MFA even when its private configuration is absent.');
    const invalidPreview = await fetch(base + '/api/assets/contract-preview', { method:'POST',headers:{ ...targetHeaders, 'Content-Type':'application/json' },
      body:JSON.stringify({walletId:'invalid-reference',chainId:1,contracts:[submitted]}) });
    assert(invalidPreview.status===404,'Unknown account target must be rejected without RPC.');
    const otherRegistered = await fetch(base + registeredEndpoint, { headers: { cookie: passwordOnlyCookie, authorization: 'Bearer ' + loginBody.token } });
    assert(otherRegistered.status === 200 && (await otherRegistered.json()).scopeEmail !== registeredBody.scopeEmail,
      'Cookie-selected account must not be replaced by another user’s bearer token.');
    const registry = await fetch(base + integrationRegistry, { headers: browserHeaders });
    assert(registry.status === 200 && (await registry.json()).executionAvailable === false,
      'Authenticated integration registry must remain read-only.');

    for (const endpoint of ownerReadRoutes) {
      const nonOwner = await fetch(base + endpoint, {
        headers: { cookie: passwordOnlyCookie, authorization: `Bearer ${passwordOnlyLoginBody.token}` }
      });
      assert(nonOwner.status === 403, `${endpoint} must retain owner binding.`);
    }
    assert((await fetch(`${base}/api/ops/readiness`, { headers: browserHeaders })).status === 403, 'Operations readiness fails closed without an explicit admin allowlist.');
    const assetSnapshot = await fetch(`${base}/api/assets/unified`, {
      headers: browserHeaders
    });
    assert(assetSnapshot.status === 200, `Expected asset snapshot after login, got ${assetSnapshot.status}.`);

    const connections = await fetch(`${base}/api/assets/connections`, { headers: browserHeaders });
    assert(connections.ok, 'Expected authenticated connection status.');
    const page = await connections.json();
    assert(page.base === null && /^[a-f0-9]{64}$/.test(page.revision), 'Expected a full initial revision.');
    assert(page.rows.some((r:any) => r.id === 'sessionMfa' && r.status === 'verified'), 'Expected verified session metadata.');
    const foreignCursor = await fetch(`${base}/api/assets/connections?since=${restrictedPage.revision}`, { headers: browserHeaders });
    assert(foreignCursor.ok && (await foreignCursor.json()).base === null,
      'A cursor from another account must force a full replacement.');
    const delta = await fetch(`${base}/api/assets/connections?since=${page.revision}`, { headers: browserHeaders });
    const patch = await delta.json();
    assert(patch.base === page.revision && !patch.rows.some((r:any) => r.id === 'sessionMfa'),
      'Unchanged session metadata must not be retransmitted.');
    const assets = await fetch(`${base}/api/assets/unified?sync=1`, { headers: browserHeaders });
    const inventory = await assets.json();
    assert(assets.ok && inventory.page.base === null && Array.isArray(inventory.page.rows), 'Expected a revisioned inventory.');

    // These synthetic public fixtures are generated from arbitrary bytes, not wallet keys.
    const btcFixture = 'bc1qqypqxpq9qcrsszg2pvxq6rs0zqg3yyc5fcj4z3';
    const btcLegacyFixture = '16L5yRNPTuciSgXGHqYwn9N6NeoKqopAu';
    const solFixture = '4wBqpZM9xaSheZzJSMawUKKwhdpChKbZ5eu5ky4Vigw';
    const uncommitted = { chain: 'ethereum', address: '0x' + 'ab'.repeat(20) };
    const postBatch = (addresses: Array<{ chain: string; address: string }>, expected = registeredBody.scopeEmail) =>
      fetch(base + '/api/assets/wallet-addresses', {
        method: 'POST',
        headers: { ...browserHeaders, 'Content-Type': 'application/json', 'X-U7-Expected-Account': expected },
        body: JSON.stringify({ addresses })
      });
    const malformed = [
      { chain: 'bitcoin', address: btcFixture.slice(0, -1) + 'q' },
      { chain: 'bitcoin', address: btcLegacyFixture.slice(0, -1) + 'v' },
      { chain: 'bitcoin', address: 'tb1qqypqxpq9qcrsszg2pvxq6rs0zqg3yyc5r7fxez' },
      { chain: 'bitcoin', address: 'mfcHP2WMCVLsVZA8yrovmhMgxNFW9r98xw' },
      { chain: 'bitcoin', address: 'BC1' + btcFixture.slice(3) },
      { chain: 'solana', address: 'z'.repeat(32) },
      { chain: 'solana', address: '1'.repeat(33) },
      { chain: 'solana', address: 'JNArUumxYJcSQpbuxuroRZtcSMVLcy5WbYGt14SRm1Fv' }
    ];
    for (const entry of malformed) {
      const rejected = await postBatch([uncommitted, entry]);
      assert(rejected.status === 400 && (await rejected.json()).error === 'INVALID_PUBLIC_WALLET_ADDRESS',
        'Malformed, wrong-network or non-32-byte public address must reject the entire watch batch.');
    }
    const validBatch = [uncommitted, { chain: 'bitcoin', address: btcFixture.toUpperCase() },
      { chain: 'bitcoin', address: btcLegacyFixture }, { chain: 'solana', address: solFixture }];
    const stale = await postBatch(validBatch, 'other@example.test');
    assert(stale.status === 409, 'Valid mixed-chain registration must reject a mismatched account.');
    const validRegistration = await postBatch(validBatch);
    const receipt = await validRegistration.json();
    assert(validRegistration.status === 200 && receipt.scopeEmail === registeredBody.scopeEmail &&
      receipt.registered === 4 && receipt.added === 4 && receipt.ownership === 'UNVERIFIED_PUBLIC_WATCH_ADDRESS' &&
      receipt.balancesChanged === false,
      'Valid mixed-chain watch batch must be atomic, account-scoped and not change balances.');
    const replay = await postBatch([uncommitted, { chain: 'bitcoin', address: btcFixture },
      { chain: 'bitcoin', address: btcLegacyFixture }, { chain: 'solana', address: solFixture }]);
    assert(replay.status === 200 && (await replay.json()).added === 0,
      'Replaying a batch with canonical Bech32 spelling must be idempotent.');

    const session = await fetch(`${base}/api/auth/session`, { headers: browserHeaders });
    assert(session.status === 204, `Expected an active browser session, got ${session.status}.`);

    const logoutRes = await fetch(`${base}/api/auth/logout`, {
      method: 'POST',
      headers: { cookie }
    });
    const logoutBody = await logoutRes.json();
    assert(logoutRes.status === 200 && logoutBody?.success === true, 'Expected successful logout.');
    const replayStatuses = await Promise.all(bridgeOwnerHeaders.map(async (headers) =>
      (await fetch(bridgeStatusUrl, { headers })).status));
    assert(replayStatuses.every(status => status === 401),
      `Bridge must reject logged-out owner cookie and bearer (expected 401/401, got ${replayStatuses.join('/')}).`);
    assert((await fetch(bridgeStatusUrl, { headers: bridgeAdminHeaders })).status === 200,
      'Logging out an owner must not revoke the independent bridge admin credential.');
    assert((await fetch(bridgeStatusUrl, { headers: bridgeDeviceHeaders })).status === 200,
      'Logging out an owner must not revoke the existing scoped device token.');

    for (const endpoint of ['/api/auth/session', '/api/assets/unified', '/api/assets/connections', '/api/assets/registered-wallets', '/api/assets/contract-preview/targets', '/api/assets/historical-verification', ...ownerReadRoutes, integrationRegistry]) {
      const response = await fetch(`${base}${endpoint}`, { headers: browserHeaders });
      assert(response.status === 401, `Expected ${endpoint} to reject a logged-out session, got ${response.status}.`);
    }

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
      body: JSON.stringify({ email: 'admin@secure.local', password: 'CorrectHorseBatteryStaple!42', mfaCode: generateTotpCode('JBSWY3DPEHPK3PXP', Date.now() + 30000) })
    });
    const cookie2 = parseCookie(loginAgainRes.headers.get('set-cookie'));
    assert(loginAgainRes.status === 200 && Boolean(cookie2), 'Expected second login success with cookie.');
    // Start a separate router process with the synthetic ledger only. A deliberately
    // unusable PostgreSQL URI makes persisted revocation reads fail before any network I/O.
    const bridgeFaultDbPath = path.join(testDataDirectory, 'avery-revocation-fault-db.json');
    fs.copyFileSync(dbPath, bridgeFaultDbPath);
    execFileSync(process.execPath, ['--import', 'tsx', path.join(repoRoot, 'scripts/test-avery-revocation-unavailable.ts')], {
      cwd: repoRoot, input: cookie2, timeout: 30_000, stdio: ['pipe', 'inherit', 'inherit'],
      env: {
        PATH: process.env.PATH || process.env.Path || '',
        NODE_ENV: 'test', TEMP: testDataDirectory, TMP: testDataDirectory,
        SOVEREIGN_DB_FILE_PATH: bridgeFaultDbPath,
        SOVEREIGN_DB_ENCRYPTION_KEY: 'abcdefghijklmnopqrstuvwxyzABCDEF',
        SOVEREIGN_ENCRYPTION_KEY: 'abcdefghijklmnopqrstuvwxyzABCDEF',
        SOVEREIGN_OWNER_EMAIL: 'admin@secure.local',
        AVERY_TERMUX_STATE_DIR: path.join(testDataDirectory, 'avery-revocation-fault'),
        JWT_SECRET: '12345678901234567890123456789012'
      }
    });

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

    assert(tradeAttempt1.status === 503, `Expected first trade attempt to fail closed with 503, got ${tradeAttempt1.status}`);
    assert(tradeAttempt2.status === 503, `Expected replayed trade attempt to fail closed with 503, got ${tradeAttempt2.status}`);
    assert(tradeBody1.error === 'LIVE_EXECUTION_RECONCILIATION_REQUIRED', 'Trade must remain disabled until provider fills are reconciled.');
    assert(tradeBody1.transactionExecuted === false, 'Blocked trade must report that no transaction executed.');
    assert(JSON.stringify(tradeBody1) === JSON.stringify(tradeBody2), 'Expected repeated blocked attempts to return the same fail-closed response.');

    console.log('Auth API security integration tests passed.');
  } finally {
    if (serverProc && serverProc.exitCode === null) {
      const processToStop = serverProc;
      await new Promise<void>(resolve => {
        processToStop.once('exit', () => resolve());
        processToStop.kill();
      });
    }
    await new Promise<void>((resolve) => smtpServer.close(() => resolve()));

    fs.rmSync(testDataDirectory, { recursive: true, force: true });
  }
}


/** Configured-register test uses an isolated process and explicit synthetic immutable IDs. */
async function checkConfiguredHistoricalEvidence() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'unified7-private-evidence-'));
  const dbPath = path.join(directory, 'database.json');
  const user = {id:'fixture-evidence-owner',email:'owner@example.test',name:'Fixture Owner',twoFactorEnabled:true,mfaVersion:1};
  const other = {id:'fixture-evidence-other',email:'other@example.test',name:'Fixture Other',twoFactorEnabled:true,mfaVersion:1};
  const secret = 'synthetic-historical-evidence-session-secret-not-real';
  const register = {schema:'UNIFIED7_HISTORICAL_VERIFICATION_V1',asOf:'2026-12-27',sections:[
    {title:'Example historical record',entries:[{date:'2026-12-27',classification:'RECORDED_STATUS',record:'Synthetic historical status',source:'Synthetic fixture source'}]}
  ]};
  let proc:ReturnType<typeof spawn>|null=null;
  try {
    fs.writeFileSync(dbPath,JSON.stringify({users:[user,other],wallets:[],transactions:[],auditLogs:[]}),{mode:0o600});
    const port=await getAvailablePort();
    proc=spawn(process.execPath,[path.join(repoRoot,'dist','server.cjs')],{cwd:directory,stdio:['ignore','pipe','pipe'],
      env:{
        PATH:process.env.PATH||'',NODE_ENV:'test',PORT:String(port),SOVEREIGN_BIND_HOST:'127.0.0.1',
        TEMP:directory,TMP:directory,SOVEREIGN_DB_FILE_PATH:dbPath,SOVEREIGN_LEDGER_PATH:path.join(directory,'ledger.json'),
        LEDGER_DB_PATH:path.join(directory,'ledger.sqlite'),AVERY_TERMUX_STATE_DIR:path.join(directory,'avery-termux'),
        JWT_SECRET:secret,SOVEREIGN_ENCRYPTION_KEY:'abcdefghijklmnopqrstuvwxyzABCDEF',SOVEREIGN_DB_ENCRYPTION_KEY:'abcdefghijklmnopqrstuvwxyzABCDEF',
        DISABLE_DEFAULT_OWNER_BOOTSTRAP:'true',PAYOUT_QUEUE_WORKER_ENABLED:'false',
        U7_PRIVATE_HISTORICAL_EVIDENCE_JSON:JSON.stringify({ownerUserId:user.id,register})
      }});
    await waitForServerReady(proc);
    const url=`http://127.0.0.1:${port}/api/assets/historical-verification`;
    const token=(account:typeof user)=>signSessionToken({sub:account.id,email:account.email,sid:account.id+'-session',mfa:true,mfaVersion:1},secret);
    const ownerCookie='cb_session='+token(user);
    const otherCookie='cb_session='+token(other);
    const response=await fetch(url,{headers:{cookie:ownerCookie,'X-U7-Expected-Account':user.email}});
    const body=await response.json();
    assert(response.status===200 && response.headers.get('cache-control')==='private, no-store' &&
      body.scopeEmail===user.email && body.historicalOnly===true && body.authorizationChanged===false &&
      body.spendability==='NOT_ASSERTED' && JSON.stringify(body.register)===JSON.stringify(register) &&
      !Object.hasOwn(body,'ownerUserId'),'Configured historical register must return only owner-scoped display data without a grant.');
    const unrelated=await fetch(url,{headers:{cookie:otherCookie,authorization:'Bearer '+token(user),'X-U7-Expected-Account':other.email}});
    assert(unrelated.status===404 && !(await unrelated.text()).includes('Synthetic historical status'),
      'Another valid MFA account cannot obtain register content even when a stale owner bearer is present.');
    const stale=await fetch(url,{headers:{cookie:otherCookie,'X-U7-Expected-Account':user.email}});
    assert(stale.status===409 && !(await stale.text()).includes('Synthetic historical status'),
      'A stale expected owner scope cannot select a different private register.');
    console.log('Configured private historical evidence HTTP owner isolation passed.');
  }finally{
    if(proc && proc.exitCode===null){const running=proc;await new Promise<void>(resolve=>{running.once('exit',()=>resolve());running.kill();});}
    fs.rmSync(directory,{recursive:true,force:true});
  }
}

main(true).then(() => main()).then(() => checkConfiguredHistoricalEvidence()).then(() => {
  process.exit(0);
}).catch((err) => {
  console.error(err);
  process.exit(1);
});
