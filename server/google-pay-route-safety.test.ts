import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('Google Pay processing route safety boundary', () => {
  const serverSource = readFileSync(resolve(process.cwd(), 'server.ts'), 'utf8');

  it('registers the sovereign Google Pay processing path exactly once', () => {
    const registrations = serverSource.match(/app\.post\(\s*\[\s*['"]\/api\/sovereign\/googlepay\/process['"]/g) || [];
    expect(registrations).toHaveLength(1);
    expect(serverSource).not.toContain('Process a Google Pay token against sovereign ledger');
  });

  it('routes both public aliases through the same fail-closed handler', () => {
    const registration = "app.post(\n    ['/api/sovereign/googlepay/process', '/api/googlepay/process'],\n    requireAuth,\n    handleGooglePayProcess\n  )";
    expect(serverSource.split(registration)).toHaveLength(2);
  });

  it('keeps the registered processor fail-closed until a verified adapter exists', () => {
    const handlerStart = serverSource.indexOf('const handleGooglePayProcess');
    const routeStart = serverSource.indexOf('app.post(', handlerStart);
    const routeEnd = serverSource.indexOf('\n  // GET /api/wise/mtls/status', routeStart);

    expect(handlerStart).toBeGreaterThanOrEqual(0);
    expect(routeStart).toBeGreaterThan(handlerStart);
    expect(routeEnd).toBeGreaterThan(routeStart);

    const handlerAndRegistration = serverSource.slice(handlerStart, routeEnd);
    expect(handlerAndRegistration).toContain('GOOGLE_PAY_PROCESSOR_NOT_CONNECTED');
    expect(handlerAndRegistration).toContain('res.status(501)');
    expect(handlerAndRegistration).not.toContain('db.execute');
    expect(handlerAndRegistration).not.toContain('recordLedgerEntry');
    expect(handlerAndRegistration).not.toContain('success: true');
  });
  it('does not credit a PaymentIntent while Stripe reports processing', () => {
    const finalizerStart = serverSource.indexOf('async function finalizeStripePaymentIntent');
    const finalizerEnd = serverSource.indexOf('const CANADIAN_BANK_PORTAL_URLS', finalizerStart);
    expect(finalizerStart).toBeGreaterThanOrEqual(0);
    expect(finalizerEnd).toBeGreaterThan(finalizerStart);
    const finalizer = serverSource.slice(finalizerStart, finalizerEnd);
    expect(finalizer).toContain("paymentIntentJson.status !== 'succeeded'");
    expect(finalizer).not.toContain("paymentIntentJson.status !== 'succeeded' && paymentIntentJson.status !== 'processing'");
  });

  it('checks Stripe PaymentIntent ownership before idempotent success', () => {
    const finalizerStart = serverSource.indexOf('async function finalizeStripePaymentIntent');
    const finalizerEnd = serverSource.indexOf('const CANADIAN_BANK_PORTAL_URLS', finalizerStart);
    const finalizer = serverSource.slice(finalizerStart, finalizerEnd);
    expect(finalizer.indexOf('const userId = String(paymentIntentJson.metadata?.userId')).toBeGreaterThanOrEqual(0);
    expect(finalizer.indexOf('expectedUserId && userId !== expectedUserId')).toBeGreaterThan(-1);
    expect(finalizer.indexOf('const existingTx = db.execute')).toBeGreaterThan(finalizer.indexOf('expectedUserId && userId !== expectedUserId'));
    expect(finalizer).toContain("String(existingTx[0].user_id) !== userId");
  });

  it('updates an existing USD wallet when a Stripe PaymentIntent is finalized', () => {
    const finalizerStart = serverSource.indexOf('async function finalizeStripePaymentIntent');
    const finalizerEnd = serverSource.indexOf('const CANADIAN_BANK_PORTAL_URLS', finalizerStart);
    const finalizer = serverSource.slice(finalizerStart, finalizerEnd);
    expect(finalizer).toContain("UPDATE wallets SET balance = ? WHERE user_id = ? AND asset_symbol = ?");
  });

  it('rejects PaymentIntents with missing or invalid server-created amount metadata', () => {
    const finalizerStart = serverSource.indexOf('async function finalizeStripePaymentIntent');
    const finalizerEnd = serverSource.indexOf('const CANADIAN_BANK_PORTAL_URLS', finalizerStart);
    const finalizer = serverSource.slice(finalizerStart, finalizerEnd);
    expect(finalizer).toContain('Number(paymentIntentJson.metadata?.amountCad)');
    expect(finalizer).toContain('Number(paymentIntentJson.metadata?.amountUsd)');
    expect(finalizer).toContain('INVALID_METADATA_AMOUNT');
    expect(finalizer).not.toContain('Math.max(1, (paymentIntentJson.amount || 100) / 100)');
  });

  it('updates existing USD wallet balances for paid Checkout Sessions', () => {
    const finalizerStart = serverSource.indexOf('async function finalizeStripeCheckoutSession');
    const finalizerEnd = serverSource.indexOf('async function finalizeStripePaymentIntent', finalizerStart);
    const finalizer = serverSource.slice(finalizerStart, finalizerEnd);
    expect(finalizer).toContain("UPDATE wallets SET balance = ? WHERE user_id = ? AND asset_symbol = ?");
    expect(finalizer).toContain("String(existingTx[0].user_id) !== userId");
  });

  it('wraps Stripe wallet and transaction database writes in rollback-capable transactions', () => {
    for (const [startMarker, endMarker] of [
      ['async function finalizeStripeCheckoutSession', 'async function finalizeStripePaymentIntent'],
      ['async function finalizeStripePaymentIntent', 'const CANADIAN_BANK_PORTAL_URLS']
    ]) {
      const start = serverSource.indexOf(startMarker);
      const end = serverSource.indexOf(endMarker, start);
      expect(start).toBeGreaterThanOrEqual(0);
      expect(end).toBeGreaterThan(start);
      const finalizer = serverSource.slice(start, end);
      expect(finalizer.indexOf('db.beginTransaction()')).toBeGreaterThan(-1);
      expect(finalizer.indexOf('db.commit()')).toBeGreaterThan(finalizer.indexOf('db.beginTransaction()'));
      expect(finalizer.indexOf('db.rollback()')).toBeGreaterThan(finalizer.indexOf('db.commit()'));
      expect(finalizer.indexOf('await recordLedgerEntry')).toBeGreaterThan(finalizer.indexOf('db.commit()'));
    }
  });

});
