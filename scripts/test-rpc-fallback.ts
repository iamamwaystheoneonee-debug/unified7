import assert from 'node:assert/strict';
import { probeRpcLatency } from '../src/lib/rpc-fallback';

const originalFetch = globalThis.fetch;
const methods: string[] = [];

globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
  const request = JSON.parse(String(init?.body || '{}'));
  methods.push(request.method);
  const result = request.method === 'getHealth' ? 'ok' : '0x1234';
  return new Response(JSON.stringify({ jsonrpc: '2.0', id: request.id, result }), {
    status: 200,
    headers: { 'content-type': 'application/json' }
  });
}) as typeof fetch;

try {
  const solanaLatency = await probeRpcLatency('https://solana.example.invalid', 3500, 'Solana');
  assert.notEqual(solanaLatency, 99999, 'Solana getHealth should be accepted as healthy');
  const evmLatency = await probeRpcLatency('https://ethereum.example.invalid');
  assert.notEqual(evmLatency, 99999, 'EVM eth_blockNumber should remain supported');
  assert.deepEqual(methods, ['getHealth', 'eth_blockNumber']);

  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    const request = JSON.parse(String(init?.body || '{}'));
    return new Response(JSON.stringify({ jsonrpc: '2.0', id: request.id, result: 'not-a-valid-slot' }), {
      status: 200,
      headers: { 'content-type': 'application/json' }
    });
  }) as typeof fetch;
  const invalidSolana = await probeRpcLatency('https://solana-invalid.example.invalid', 3500, 'Solana');
  assert.equal(invalidSolana, 99999, 'Malformed Solana health responses must not be marked healthy');

  console.log('PASS: RPC probes use Solana getHealth and EVM eth_blockNumber with response validation.');
} finally {
  globalThis.fetch = originalFetch;
}
