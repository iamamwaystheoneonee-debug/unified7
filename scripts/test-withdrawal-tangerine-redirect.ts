import fetch from 'node-fetch';

function parseCookie(setCookieHeader: string | null): string {
  if (!setCookieHeader) return '';
  return setCookieHeader.split(';')[0] || '';
}

async function run() {
  process.env.NODE_ENV = 'production';
  process.env.PORT = '4011';
  process.env.BYPASS_EMAIL_VERIFICATION = 'true';
  if (!process.env.SOVEREIGN_ENCRYPTION_KEY || process.env.SOVEREIGN_ENCRYPTION_KEY.trim().length < 32) {
    process.env.SOVEREIGN_ENCRYPTION_KEY = 'abcdefghijklmnopqrstuvwxyzABCDEF012345';
  }
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.trim().length < 32) {
    process.env.JWT_SECRET = 'abcdefghijklmnopqrstuvwxyzABCDEF012345';
  }
  if (!process.env.SOVEREIGN_ADMIN_EMAILS) {
    process.env.SOVEREIGN_ADMIN_EMAILS = 'admin@secure.local';
  }

  await import('../server.ts');
  await new Promise((resolve) => setTimeout(resolve, 4500));

  const email = `tg-redirect-${Date.now()}@example.com`;
  const password = 'CorrectHorseBatteryStaple!42';

  const registerRes = await fetch('http://localhost:4011/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email,
      password,
      firstName: 'Tangerine',
      lastName: 'Redirect',
      citizenship: 'CA'
    })
  });

  if (!registerRes.ok) {
    throw new Error(`Register failed with status ${registerRes.status}`);
  }

  const loginRes = await fetch('http://localhost:4011/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password })
  });

  if (!loginRes.ok) {
    throw new Error(`Login failed with status ${loginRes.status}`);
  }

  const cookie = parseCookie(loginRes.headers.get('set-cookie'));
  if (!cookie) {
    throw new Error('Expected authenticated session cookie.');
  }

  const initRes = await fetch('http://localhost:4011/api/withdraw/redirect', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', cookie },
    body: JSON.stringify({ amount: 11.11, bankId: 'tangerine' })
  });

  const initJson = await initRes.json() as { error?: string; message?: string; authorization_redirect_url?: string; state?: string };
  if (initRes.status !== 501 || initJson.error !== 'BANK_WITHDRAWAL_AUTH_NOT_CONFIGURED') {
    throw new Error('Expected the unconfigured bank redirect to fail closed.');
  }
  if (initJson.authorization_redirect_url || initJson.state) {
    throw new Error('No authorization URL or state may be issued.');
  }
  console.log('Verified: unconfigured bank redirect is disabled.');
}

run()
  .then(() => {
    console.log('Unverified bank redirect safety test passed.');
    process.exit(0);
  })
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
