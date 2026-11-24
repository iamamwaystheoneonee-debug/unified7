import assert from 'node:assert/strict';
import { verifyExchangeOrder } from '../src/lib/external-verification.js';

async function main() {
  const originalFetch = globalThis.fetch;
  let providerOrder: any = {
    order_id: 'order-test-123',
    order_status: 'OPEN',
    filled_size: '0',
    filled_value: '0'
  };

  try {
    globalThis.fetch = (async () => new Response(JSON.stringify({ order: providerOrder }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    })) as typeof fetch;

    const pending = await verifyExchangeOrder('coinbase', 'order-test-123', 'test-api-key', 'test-api-secret');
    assert.equal(pending.status, 'pending', 'An accepted but unfilled order must remain pending');

    providerOrder = {
      order_id: 'order-test-123',
      order_status: 'CANCELLED',
      filled_size: '0.004',
      filled_value: '120'
    };
    const partial = await verifyExchangeOrder('coinbase', 'order-test-123', 'test-api-key', 'test-api-secret');
    assert.equal(partial.status, 'pending', 'A partially filled then cancelled order requires reconciliation');

    providerOrder = {
      order_id: 'order-test-123',
      order_status: 'FILLED',
      filled_size: '0.004',
      filled_value: '120'
    };
    const filled = await verifyExchangeOrder('coinbase', 'order-test-123', 'test-api-key', 'test-api-secret');
    assert.equal(filled.status, 'verified', 'Only a fully filled provider order can be verified');
    assert.equal(filled.rawResponse?.fullyFilled, true);
    assert.equal(filled.rawResponse?.filledSize, 0.004);
    assert.equal(filled.rawResponse?.filledValue, 120);
  } finally {
    globalThis.fetch = originalFetch;
  }

  console.log('Exchange fill verification tests passed: open orders stay pending, partial fills remain pending, and fully filled Coinbase orders verify.');
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
