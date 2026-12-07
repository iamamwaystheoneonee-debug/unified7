const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (file) => fs.readFileSync(path.join(process.cwd(), file), 'utf8');
const withdrawal = read('api/withdrawal.ts');
const stripeCrypto = read('src/lib/stripe-crypto.ts');
const resilient = read('src/lib/resilient-tx-api.ts');
const server = read('server.ts');

assert.match(withdrawal, /withdrawalRouter\.post\('\/disburse',\s*requireRouterAuth,\s*requireRouterMfa/);
assert.match(withdrawal, /withdrawalRouter\.get\('\/ledger\/balance',\s*requireRouterAuth/);
assert.match(withdrawal, /SELECT \* FROM wallets WHERE user_id = \?/);
assert.equal((withdrawal.match(/withdrawalRouter\.post\('\/crypto-payout\/:txId'/g) || []).length, 1,
  'only one crypto payout route handler may be registered');
const cryptoRouteStart = withdrawal.indexOf("withdrawalRouter.post('/crypto-payout/:txId'");
const cryptoRouteEnd = withdrawal.indexOf('\n});', cryptoRouteStart);
const cryptoRoute = withdrawal.slice(cryptoRouteStart, cryptoRouteEnd);
assert.match(cryptoRoute, /CRYPTO_PAYOUT_SETTLEMENT_UNAVAILABLE/);
assert.doesNotMatch(cryptoRoute, /status: 'settled'/);
assert.doesNotMatch(cryptoRoute, /dispatchStripeCryptoPayout|db\.execute|updateBalance/);
assert.match(withdrawal, /Stripe accepted the CAD payout request/);
assert.match(withdrawal, /Idempotency-Key/);
assert.match(stripeCrypto, /Idempotency-Key/);
assert.match(resilient, /function requireTransactionOwnerMfa/);
assert.match(resilient, /requireTransactionOwnerMfa, async/);
assert.doesNotMatch(resilient, /0x4c0883a69102937d6231471b5dbb6204fe5129617082792ae468d01a3f367921/);
assert.match(resilient, /TRANSACTION_SIGNER_NOT_CONFIGURED/);
assert.match(server, /Withdrawal routes enforce authentication\/MFA individually/);
assert.match(server, /details\.settlement\?\.stripePayoutId/);
assert.match(server, /MANUAL_RECONCILIATION_REQUIRED_NO_VERIFIED_LEDGER_RESERVATION/);
assert.match(server, /WEBHOOK_PROCESSING_FAILED/);
assert.match(server, /Duplicate or previously reconciled failure ignored/);

assert.match(withdrawal, /function hasVerifiedPayoutReservation/);
assert.equal((withdrawal.match(/requireVerifiedPayoutReservation\(txn,/g) || []).length, 2,
  'Wise and CAD payout routes must require a durable reservation');
assert.match(server, /app\.post\('\/api\/stripe\/payout', requireAuth, requireMfa/);
assert.match(server, /PAYOUT_RESERVATION_NOT_CONFIGURED/);

console.log('Withdrawal and transaction signing source security checks: PASS');
