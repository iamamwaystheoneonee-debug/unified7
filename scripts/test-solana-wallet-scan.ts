import assert from 'node:assert/strict';
import { scanSolanaWallet } from '../src/lib/solana-wallet-scan';

// Synthetic public-key fixtures only; no wallet secrets or live endpoints.
const owner = '11111111111111111111111111111111';
const mintA = 'A' + '1'.repeat(42);
const mintB = 'a' + '1'.repeat(42);
const accountA = 'B' + '1'.repeat(42);
const accountB = 'C' + '1'.repeat(42);
const accountC = 'D' + '1'.repeat(42);
const accountD = 'E' + '1'.repeat(42);
const accountE = 'F' + '1'.repeat(42);
const tokenRow = (pubkey: string, mint: string, amount: string, decimals: number) => ({
  pubkey,
  account: { data: { parsed: { info: { mint, owner, tokenAmount: { amount, decimals } } } } }
});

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
      value: [tokenRow(is2022 ? accountB : accountA, is2022 ? mintB : mintA, '1234500', 6)]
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
    { rpcUrl: 'https://rpc.example.invalid', network: 'mainnet-beta' }
  );
  assert.equal(scan.status, 'SUCCESS');
  assert.equal(scan.observations.length, 3);
  assert.equal(scan.observations[0].asset, 'SOL');
  assert.equal(scan.observations[0].formattedAmount, '1.5');
  assert.equal(scan.observations[1].formattedAmount, '1.2345');
  assert.equal(scan.observations[2].formattedAmount, '1.2345');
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
          value: [tokenRow(accountA, mintA, '1000000', 6)]
        };
    return new Response(JSON.stringify({ jsonrpc: '2.0', id: request.id, result }), {
      status: 200, headers: { 'content-type': 'application/json' }
    });
  }) as typeof fetch;
  const partial = await scanSolanaWallet(
    { id: 'wallet-sol-partial', address: '11111111111111111111111111111111' },
    { rpcUrl: 'https://rpc.example.invalid', network: 'mainnet-beta' }
  );
  assert.equal(partial.status, 'PARTIAL');
  assert.equal(partial.observations.length, 2);
  assert.equal(partial.observations[0].asset, 'SOL');
  assert.equal(partial.observations[1].asset.startsWith('SPL:'), true);

  // A wallet can hold multiple distinct token accounts for each mint; a repeated
  // token-account pubkey must not be counted twice, even across RPC responses.
  const scanRows = async (legacy: any[], token2022: any[], malformedLegacy = false) => {
    globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      const request = JSON.parse(String(init?.body || '{}'));
      const is2022 = request.params[1]?.programId === 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';
      const result = request.method === 'getBalance'
        ? { context: { slot: 700 }, value: 100 }
        : { context: { slot: is2022 ? 703 : 701 }, value: is2022 ? token2022 : malformedLegacy ? null : legacy };
      assert.equal(request.params[request.method === 'getBalance' ? 1 : 2].commitment, 'confirmed');
      return new Response(JSON.stringify({ jsonrpc: '2.0', id: request.id, result }), {
        status: 200, headers: { 'content-type': 'application/json' }
      });
    }) as typeof fetch;
    return scanSolanaWallet({ id: 'wallet-sol-aggregate', address: owner },
      { rpcUrl: 'https://rpc.example.invalid', network: 'mainnet-beta' });
  };

  const large = tokenRow(accountA, mintA, '9007199254740993', 6);
  const aggregate = await scanRows(
    [large, large, tokenRow(accountB, mintA, '7', 6)],
    [large, tokenRow(accountC, mintB, '1234567', 6), tokenRow(accountD, mintB, '3', 6)]
  );
  assert.equal(aggregate.status, 'SUCCESS');
  const tokens = aggregate.observations.filter(item => item.mint !== null);
  assert.equal(tokens.length, 2, 'one observation per distinct case-sensitive mint');
  assert.deepEqual(tokens.map(({ mint, rawAmount, formattedAmount, slot }) => ({ mint, rawAmount, formattedAmount, slot })), [
    { mint: mintA, rawAmount: '9007199254741000', formattedAmount: '9007199254.741', slot: 701 },
    { mint: mintB, rawAmount: '1234570', formattedAmount: '1.23457', slot: 703 }
  ]);

  // Conflicting duplicate accounts or mint decimals must not invent an amount.
  const conflict = await scanRows([
    tokenRow(accountA, mintA, '100', 6),
    tokenRow(accountA, mintA, '200', 6),
    tokenRow(accountB, mintA, '5', 6),
    tokenRow(accountC, mintB, '6', 6),
    tokenRow(accountD, mintB, '7', 5)
  ], []);
  assert.equal(conflict.status, 'PARTIAL');
  assert.equal(conflict.observations.filter(item => item.mint !== null).length, 0);
  assert.equal(conflict.observations.find(item => item.asset === 'SOL')?.rawAmount, '100');

  // Missing account identities and invalid raw/decimal fields are partial errors,
  // not zero balances; a separate valid mint remains visible.
  const malformed = await scanRows([
    { ...tokenRow(accountA, mintA, '100', 6), pubkey: undefined },
    tokenRow(accountB, mintA, '18446744073709551616', 6),
    tokenRow(accountC, mintA, '100', Number.NaN),
    tokenRow(accountD, mintA, '-1', 6),
    tokenRow('z'.repeat(32), mintA, '22', 6), // decodes to fewer than 32 bytes
    tokenRow(accountD, 'z'.repeat(32), '20', 6), // malformed mint must never become an observation
    tokenRow(accountE, mintB, '10', 0)
  ], []);
  assert.equal(malformed.status, 'PARTIAL');
  assert.deepEqual(malformed.observations.filter(item => item.mint !== null).map(item => [item.mint, item.rawAmount]), [[mintB, '10']]);

  const malformedPayload = await scanRows([], [tokenRow(accountA, mintA, '7', 0)], true);
  assert.equal(malformedPayload.status, 'PARTIAL');
  assert.equal(malformedPayload.observations.find(item => item.mint === mintA)?.rawAmount, '7');

  console.log('PASS: Solana native, legacy SPL, and Token-2022 balances are parsed as read-only observations.');
} finally {
  globalThis.fetch = originalFetch;
}
