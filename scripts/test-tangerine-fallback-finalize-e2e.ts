import assert from 'node:assert/strict';
import fetch from 'node-fetch';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

function parseCookie(setCookieHeader: string | null): string {
  if (!setCookieHeader) return '';
  return setCookieHeader.split(';')[0] || '';
}

async function run() {
  // Use isolated test mode so the explicit temporary ledger path is honored.
  // Production-mode ledger paths intentionally reject non-mounted test files.
  process.env.NODE_ENV = 'test';
  process.env.PORT = '4021';
  process.env.SOVEREIGN_DB_FILE_PATH = path.join(mkdtempSync(path.join(tmpdir(), 'u7-interac-callback-')), 'ledger.json');
  process.env.SOVEREIGN_DB_ENCRYPTION_KEY = 'callback-test-ledger-encryption-key-2026';
  process.env.BYPASS_EMAIL_VERIFICATION = 'true';
  process.env.STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY || 'sk_test_fallback_proof';
  if (!process.env.SOVEREIGN_ENCRYPTION_KEY || process.env.SOVEREIGN_ENCRYPTION_KEY.trim().length < 32) {
    process.env.SOVEREIGN_ENCRYPTION_KEY = 'abcdefghijklmnopqrstuvwxyzABCDEF012345';
  }
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.trim().length < 32) {
    process.env.JWT_SECRET = 'abcdefghijklmnopqrstuvwxyzABCDEF012345';
  }
  if (!process.env.SOVEREIGN_ADMIN_EMAILS) {
    process.env.SOVEREIGN_ADMIN_EMAILS = 'admin@secure.local';
  }

  const nativeFetch = globalThis.fetch.bind(globalThis);
  globalThis.fetch = async (input: any, init?: any): Promise<Response> => {
    const url = typeof input === 'string' ? input : String(input?.url || '');

    // Test-only Stripe stubs to make finalize deterministic and independent of external accounts.
    if (url.startsWith('https://api.stripe.com/v1/account')) {
      return new Response(JSON.stringify({ id: 'acct_test_fallback', default_currency: 'usd' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    if (url.startsWith('https://api.stripe.com/v1/payouts')) {
      return new Response(JSON.stringify({ id: 'po_test_fallback', status: 'paid' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    return nativeFetch(input, init);
  };

  const { db } = await import('../src/db/ledger.js');
  await import('../server.ts');
  await new Promise((resolve) => setTimeout(resolve, 4500));

  const email = `tg-proof-${Date.now()}@example.com`;
  const password = 'CorrectHorseBatteryStaple!42';

  const registerRes = await fetch('http://localhost:4021/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email,
      password,
      firstName: 'Fallback',
      lastName: 'Proof',
      citizenship: 'CA'
    })
  });
  assert.equal(registerRes.ok, true, `register failed: ${registerRes.status}`);

  const loginRes = await fetch('http://localhost:4021/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password })
  });
  assert.equal(loginRes.ok, true, `login failed: ${loginRes.status}`);
  const loginJson = await loginRes.json() as { user?: { id?: string } };

  const cookie = parseCookie(loginRes.headers.get('set-cookie'));
  assert.ok(cookie, 'expected authenticated session cookie');
  const userId = String(loginJson?.user?.id || '').trim();
  assert.ok(userId, 'missing user id from login response');

  const anonymousStatus = await fetch('http://localhost:4021/api/transactions/status');
  assert.equal(anonymousStatus.status, 401, 'transaction status must require an authenticated owner');
  const bankAdapterStatus = await fetch('http://localhost:4021/api/v1/interac/oauth-url/manulife', { headers: { cookie } });
  assert.equal(bankAdapterStatus.status, 503, 'unconfigured Manulife integration must not pretend to be a bank OAuth connection');
  const bankAdapterJson = await bankAdapterStatus.json() as { connectionStatus?: string; transactionExecuted?: boolean };
  assert.equal(bankAdapterJson.connectionStatus, 'UNCONFIGURED');
  assert.equal(bankAdapterJson.transactionExecuted, false);
  const trackedRes = await fetch('http://localhost:4021/api/transactions/track', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', cookie },
    body: JSON.stringify({
      id: 'client-claimed-settlement', type: 'SEND', assetSymbol: 'AVAX', amount: 1,
      status: 'completed', hash: 'not-a-chain-hash', ledgerDebit: 'Invented Treasury'
    })
  });
  assert.equal(trackedRes.status, 200, 'authenticated transaction tracking should persist a pending record');
  const trackedJson = await trackedRes.json() as { transaction?: { status?: string; settlementVerified?: boolean; hash?: string | null; progressPercent?: number } };
  assert.equal(trackedJson.transaction?.status, 'pending', 'client status cannot declare settlement');
  assert.equal(trackedJson.transaction?.settlementVerified, false);
  assert.equal(trackedJson.transaction?.hash, null, 'invalid client hash is not recorded as a chain receipt');
  assert.equal(trackedJson.transaction?.progressPercent, 0, 'unobserved transactions receive no invented progress');

  const ownerStatus = await fetch('http://localhost:4021/api/transactions/status', { headers: { cookie } });
  assert.equal(ownerStatus.status, 200);
  const statusJson = await ownerStatus.json() as { transactions?: Array<{ id: string; settlementVerified?: boolean }> };
  assert.ok(statusJson.transactions?.some((transaction) => transaction.id === 'client-claimed-settlement' && transaction.settlementVerified === false));

  // Seed balance so withdrawal finalize can execute payout.
  const existingWalletRows = db.execute('SELECT * FROM wallets WHERE user_id = ? AND asset_symbol = ?', [userId, 'USD']) as any[];
  if (existingWalletRows.length > 0) {
    db.execute('UPDATE wallets SET balance = ? WHERE user_id = ? AND asset_symbol = ?', [500, userId, 'USD']);
  } else {
    db.execute(
      'INSERT INTO wallets (id, user_id, asset_symbol, balance) VALUES (?, ?, ?, ?)',
      [`wallet_${Date.now()}`, userId, 'USD', 500]
    );
  }

  const initRes = await fetch('http://localhost:4021/api/withdraw/redirect', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', cookie },
    body: JSON.stringify({ amount: 11.11, bankId: 'tangerine', redirect_uri: 'https://attacker.example/collect' })
  });
  const initJson = await initRes.json() as { state?: string; authorization_redirect_url?: string };
  assert.equal(initRes.status, 200, `withdraw redirect init failed: ${initRes.status}`);
  assert.ok(initJson.state, 'missing state from initiation');

  const state = String(initJson.state);

  const callbackRes = await fetch(`http://localhost:4021/api/withdraw/callback?state=${encodeURIComponent(state)}`, {
    redirect: 'manual'
  });
  assert.equal(callbackRes.status, 302, `callback did not redirect: ${callbackRes.status}`);

  const location = String(callbackRes.headers.get('location') || '');
  assert.ok(location, 'callback redirect location missing');

  const callbackUrl = new URL(location, 'https://www.pay.sovereigns.ca');
  assert.equal(callbackUrl.origin, 'http://localhost:4021', 'bank callback redirects must stay on the configured app origin');
  assert.equal(callbackUrl.searchParams.get('error'), 'BANK_AUTHORIZATION_CODE_MISSING');
  assert.equal(callbackUrl.searchParams.has('code'), false, 'callback must not invent an authorization code');

  const finalizeRes = await fetch('http://localhost:4021/api/v1/interac/finalize', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', cookie },
    body: JSON.stringify({
      transfer_id: state,
      selected_bank_key: 'tangerine',
      oauth_authorization_token: ''
    })
  });

  const finalizeJson = await finalizeRes.json() as { status?: string; tracking_reference_id?: string; operation_type?: string; amount_usd?: number };
  assert.notEqual(finalizeRes.status, 200, 'finalization must reject a missing bank authorization code');

  console.log('Tangerine callback rejects missing bank authorization and creates no synthetic code.');
}

run()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err?.stack || String(err));
    process.exit(1);
  });
