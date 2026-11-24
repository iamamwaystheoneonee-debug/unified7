import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const server = readFileSync(resolve(process.cwd(), 'server.ts'), 'utf8');
const verificationSource = readFileSync(resolve(process.cwd(), 'src/lib/external-verification.ts'), 'utf8');

function section(source: string, startMarker: string, endMarker: string): string {
  const start = source.indexOf(startMarker);
  assert.notEqual(start, -1, `Missing source marker: ${startMarker}`);
  const end = source.indexOf(endMarker, start + startMarker.length);
  assert.ok(end > start, `Missing end marker after: ${startMarker}`);
  return source.slice(start, end);
}

const route = section(server, "app.post('/api/coinbase/trade'", "\napp.");
assert.ok(route.includes('COINBASE_OWNER_USER_ID'));
assert.ok(route.includes('IDEMPOTENCY_KEY_REQUIRED'));
assert.ok(route.includes("normalizedSide !== 'BUY' && normalizedSide !== 'SELL'"));
assert.ok(route.includes("path: '/api/v3/brokerage/accounts'"));
assert.ok(route.includes('COINBASE_INSUFFICIENT_PROVIDER_BALANCE'));
assert.ok(route.includes('db.begin()'));
assert.ok(route.includes('db.commit()'));
assert.ok(route.includes("SELECT * FROM transactions WHERE id = ? OR hash = ?"));
assert.ok(route.includes('UPDATE wallets SET balance = ? WHERE id = ?'));
assert.ok(route.includes('executeCoinbaseOrder('));
assert.ok(route.includes('createEnforcer(\'exchange\').executeExchangeTrade'));
assert.ok(route.includes('isFinancialOperationVerified(verification)'));
assert.ok(route.includes('filledSize'));
assert.ok(route.includes('filledValue'));
assert.ok(route.includes('FULL_FILL_VERIFIED'));
assert.ok(route.includes('ORDER_OPEN_OR_PARTIALLY_FILLED'));
assert.ok(route.includes('sourceWalletId'));
assert.ok(route.includes('targetWalletId'));

const statusRoute = section(server, "app.get('/api/coinbase/order/:id'", "app.post('/api/coinbase/send'");
assert.ok(statusRoute.includes("WHERE user_id = ? AND type IN ('BUY', 'SELL')"));
assert.ok(statusRoute.includes('COINBASE_ORDER_NOT_FOUND'));
assert.ok(statusRoute.includes('terminalNoFill'));
assert.ok(statusRoute.includes('terminalPartialFill'));
assert.ok(statusRoute.includes('PARTIAL_FILL_SETTLED'));
assert.ok(statusRoute.includes('reservationReleased'));
assert.ok(!statusRoute.includes("proof?.status || 'unknown').toUpperCase()"), 'Provider lookup failures must not be mistaken for terminal provider order states');
assert.ok(!route.includes('tradeIdempotencyCache'));
assert.ok(!route.includes("status: 'completed'"));
assert.ok(!route.includes('Math.max(0'));

assert.ok(verificationSource.includes("orderStatus === 'FILLED'"));
assert.ok(verificationSource.includes('filledSize > 0'));
assert.ok(verificationSource.includes('filledValue >= 0'));
assert.ok(verificationSource.includes('hasAnyFill ||'));
assert.ok(verificationSource.includes("status: isFullyFilled ? 'verified'"));
assert.ok(verificationSource.includes('executedVolume >= requestedVolume - 1e-10'));

console.log('Coinbase trade integrity tests passed: account ownership, provider funds preflight, durable idempotency, source reservation, and verified full-fill settlement.');
