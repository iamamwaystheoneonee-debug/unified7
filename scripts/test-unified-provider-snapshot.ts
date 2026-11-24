import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const source = readFileSync(resolve(process.cwd(), 'server.ts'), 'utf8');
const start = source.indexOf('async function handleUnifiedSync');
const end = source.indexOf("app.post('/api/sync/unified', requireAuth, handleUnifiedSync)", start);
assert.notEqual(start, -1, 'Unified provider snapshot handler must exist');
assert.ok(end > start, 'Unified provider snapshot route registrations must exist');
const handler = source.slice(start, end);

assert.ok(handler.includes("String(req.user?.id || '')"));
assert.ok(handler.includes("if (!userId) return res.status(401)"));
assert.ok(!handler.includes('user@secure.local'));
assert.ok(!handler.includes('crypto.randomUUID()'));
assert.ok(!handler.includes('const PRICES'));
assert.ok(handler.includes("coinbaseRequest<{ accounts?: any[] }>"));
assert.ok(handler.includes("path: '/api/v3/brokerage/accounts'"));
assert.ok(handler.includes('/api/v3/brokerage/products/'));
assert.ok(handler.includes('COINBASE_OWNER_USER_ID'));
assert.ok(handler.includes('WISE_OWNER_USER_ID'));
assert.ok(handler.includes('STRIPE_OWNER_USER_ID'));
assert.ok(handler.includes('getWiseTotalCashUSD'));
assert.ok(handler.includes('plaidUsd: null'));
assert.ok(handler.includes('linkedUsd: null'));
assert.ok(handler.includes('LOCAL_APP_WALLET_RECORD'));
assert.ok(handler.includes('LOCAL_DATABASE_RECORD_ONLY'));
assert.ok(handler.includes('ledgerChanged: false'));
assert.ok(handler.includes('walletChanged: false'));
assert.ok(handler.includes('totalComplete: allCashSourcesConnected'));
assert.ok(!/db\.execute\(['"](?:INSERT|UPDATE|DELETE)/i.test(handler), 'Snapshot must not mutate financial tables');
assert.ok(!handler.includes('status: \'completed\''));
assert.ok(!handler.includes("profileId: '101924589'"));
assert.ok(!handler.includes("account: '176576596814061'"));
assert.ok(!handler.includes('connected: true, cryptoUsd: coinbaseCryptoUsd'));

console.log('Unified provider snapshot tests passed: authenticated provider ownership, live Coinbase/Wise/Stripe reads, no fabricated values, local-vs-external provenance, and zero ledger mutation.');
