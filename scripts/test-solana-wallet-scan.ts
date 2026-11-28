import assert from 'node:assert/strict';
import { scanSolanaWallet } from '../src/lib/solana-wallet-scan';

const originalFetch = globalThis.fetch;
const calls: string[] = [];
globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
  const request = JSON.parse(String(init?.body || '{}'));
  calls.push(request.method);
  let result: any;
  if (request.method === 'getBalance') {
    result = { context: { slot: 500 }, value: 1_500_000_000 };
  } else if (request.method === 'getTokenAccountsByOwner') {
    const is2022 = request.params[1].programId === 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';
    result = {
      context: { slot: is2022 ? 502 : 501 },
      value: [{
        account: { data: { parsed: { info: {
          mint: is2022 ? 'Token2022Mint1111111111111111111111111111111' : 'LegacyMint111111111111111111111111111111111',
          tokenAmount: { amount: '1234500', decimals: 6 }
        } } } }
      }]
    };
  } else {
    throw new Error('Unexpected RPC method');
  }
  return new Response(JSON.stringify({ jsonrpc: '2.0', id: request.id, result }), {
    status: 200, headers: { 'content-type': 'application/json' }
  });
}) as typeof fetch;

try {
  const scan = await scanSolanaWallet(
    { id: 'wallet-sol-1', address: '11111111111111111111111111111111' },
    { rpcUrl: 'https://rpc.example.invalid', network: 'mainnet-beta', addressEvidence: 'AUTHENTICATED_USER_WALLET_RECORD' }
  );
  assert.equal(scan.status, 'SUCCESS');
  assert.equal(scan.observations.length, 3);
  assert.equal(scan.observations[0].asset, 'SOL');
  assert.equal(scan.observations[0].formattedAmount, '1.5');
  assert.equal(scan.observations[1].formattedAmount, '1.2345');
  assert.equal(scan.observations[2].formattedAmount, '1.2345');
  assert.ok(scan.observations.every((item) => item.addressEvidence === 'AUTHENTICATED_USER_WALLET_RECORD'));

  const watchOnly = await scanSolanaWallet(
    { id: 'watch-user-sol-1-abcdef123456', address: '11111111111111111111111111111111' },
    { rpcUrl: 'https://rpc.example.invalid', network: 'mainnet-beta' }
  );
  assert.equal(watchOnly.status, 'SUCCESS');
  assert.ok(watchOnly.observations.every((item) => item.addressEvidence === 'UNVERIFIED_PUBLIC_WATCH_ADDRESS'),
    'A user-submitted public watch address must remain unverified in native and SPL observations.');

  assert.equal(scan.slot, 500);
  assert.deepEqual(calls.sort(), ['getBalance', 'getTokenAccountsByOwner', 'getTokenAccountsByOwner'].sort());

  const missing = await scanSolanaWallet(
    { id: 'wallet-sol-2', address: '11111111111111111111111111111111' },
    {}
  );
  assert.equal(missing.status, 'NOT_CONFIGURED');
  assert.equal(missing.observations.length, 0);

  const invalid = await scanSolanaWallet(
    { id: 'wallet-sol-3', address: 'not-a-solana-key' },
    { rpcUrl: 'https://rpc.example.invalid' }
  );
  assert.equal(invalid.status, 'FAILED');
  assert.equal(invalid.observations.length, 0);

  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    const request = JSON.parse(String(init?.body || '{}'));
    if (request.method === 'getTokenAccountsByOwner' &&
        request.params[1].programId === 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb') {
      return new Response(JSON.stringify({ error: { code: -32601, message: 'Method unavailable' } }), {
        status: 200, headers: { 'content-type': 'application/json' }
      });
    }
    const result = request.method === 'getBalance'
      ? { context: { slot: 600 }, value: 2_000_000_000 }
      : {
          context: { slot: 601 },
          value: [{
            account: { data: { parsed: { info: {
              mint: 'LegacyMint111111111111111111111111111111111',
              tokenAmount: { amount: '1000000', decimals: 6 }
            } } } }
          }]
        };
    return new Response(JSON.stringify({ jsonrpc: '2.0', id: request.id, result }), {
      status: 200, headers: { 'content-type': 'application/json' }
    });
  }) as typeof fetch;
  const partial = await scanSolanaWallet(
    { id: 'wallet-sol-partial', address: '11111111111111111111111111111111' },
    { rpcUrl: 'https://rpc.example.invalid', network: 'mainnet-beta', addressEvidence: 'AUTHENTICATED_USER_WALLET_RECORD' }
  );
  assert.equal(partial.status, 'PARTIAL');
  assert.equal(partial.observations.length, 2);
  assert.equal(partial.observations[0].asset, 'SOL');
  assert.equal(partial.observations[1].asset.startsWith('SPL:'), true);

  console.log('PASS: Solana native, legacy SPL, and Token-2022 balances are parsed as read-only observations.');
} finally {
  globalThis.fetch = originalFetch;
}
