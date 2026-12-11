import assert from 'node:assert/strict';
import { fetchCircleProductionWalletBalances, normalizeCircleWalletBalances } from '../src/lib/circle-wallet-readonly.js';

assert.deepEqual(normalizeCircleWalletBalances({ data: { tokenBalances: [{
  token: { blockchain: 'ETH', symbol: 'USDC', decimals: 6, tokenAddress: '0xabc' }, amount: '19.250000'
}] } }, 'wallet-12345678', '2026-12-09T00:00:00.000Z'), [{
  provider: 'Circle', profileType: 'ETH', currency: 'USDC', amount: '19.250000', available: '19.250000', hold: '0',
  providerAccountRef: 'wallet-12345678:ETH:0xabc', observedAt: '2026-12-09T00:00:00.000Z'
}]);
assert.throws(() => normalizeCircleWalletBalances({ data: { tokenBalances: [{ token: { blockchain: 'ETH-SEPOLIA', symbol: 'USDC' }, amount: '4' }] } }, 'wallet-12345678'), /CIRCLE_BALANCE_SNAPSHOT_INVALID/);
let calledUrl = '';
let authorization = '';
const balances = await fetchCircleProductionWalletBalances({
  apiKey: 'production-secret', walletId: 'wallet-12345678', observedAt: '2026-12-09T00:00:00.000Z',
  fetcher: async (input, init) => {
    calledUrl = String(input);
    authorization = new Headers(init?.headers).get('Authorization') || '';
    return new Response(JSON.stringify({ data: { tokenBalances: [] } }), { status: 200, headers: { 'content-type': 'application/json' } });
  }
});
assert.match(calledUrl, /^https:\/\/api\.circle\.com\/v1\/w3s\/wallets\//);
assert.equal(authorization, 'Bearer production-secret');
assert.equal(balances.length, 0);
await assert.rejects(fetchCircleProductionWalletBalances({ apiKey: '', walletId: 'wallet-12345678' }), /CIRCLE_PRODUCTION_WALLET_NOT_CONFIGURED/);
console.log('Circle production wallet read-only tests passed.');
