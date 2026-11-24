import assert from 'node:assert/strict';
import { dispatchStripeCryptoPayout } from '../src/lib/stripe-crypto.js';

async function main() {
  const originalFetch = globalThis.fetch;
  const originalAccount = process.env.STRIPE_FINANCIAL_ACCOUNT_ID;
  let calls = 0;
  try {
    process.env.STRIPE_FINANCIAL_ACCOUNT_ID = 'fa_test_only';
    globalThis.fetch = (async () => {
      calls += 1;
      return new Response(JSON.stringify({ id: 'obt_test_123', status: 'pending' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    }) as typeof fetch;

    const base = {
      stripeKey: 'sk_test_not_a_real_key',
      amountUsd: 10,
      destinationAddress: '0x0000000000000000000000000000000000000001',
      network: 'polygon' as const,
      userId: 'test-user'
    };

    await assert.rejects(() => dispatchStripeCryptoPayout({ ...base, amountUsd: 0 }), /positive finite/);
    await assert.rejects(() => dispatchStripeCryptoPayout({ ...base, destinationAddress: 'not-an-address' }), /valid EVM wallet/);
    await assert.rejects(() => dispatchStripeCryptoPayout({ ...base, network: 'bitcoin' as any }), /Unsupported crypto payout network/);
    assert.equal(calls, 0, 'invalid inputs must be rejected before any provider request');

    const result = await dispatchStripeCryptoPayout(base);
    assert.equal(calls, 1, 'one valid request should make exactly one provider request');
    assert.equal(result.payoutId, 'obt_test_123');
    assert.equal(result.status, 'pending');
    assert.equal(result.hash, undefined, 'a missing provider transaction hash must not be fabricated');

    globalThis.fetch = (async () => {
      calls += 1;
      return new Response(JSON.stringify({ status: 'pending' }), { status: 200 });
    }) as typeof fetch;
    await assert.rejects(() => dispatchStripeCryptoPayout(base), /no identifiable payout resource/);

    console.log('Stripe crypto payout validation tests passed.');
  } finally {
    globalThis.fetch = originalFetch;
    if (originalAccount === undefined) delete process.env.STRIPE_FINANCIAL_ACCOUNT_ID;
    else process.env.STRIPE_FINANCIAL_ACCOUNT_ID = originalAccount;
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
