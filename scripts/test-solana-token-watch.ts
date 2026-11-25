import assert from 'node:assert/strict';
import { isSolanaPublicKey, scanSolanaAddress } from '../src/lib/solana-token-watch';

const owner = '5tzFkiKscMRHK5ZXWBZ2M58oyDXUoxCF5NdRcxTz5W2r';
const mint = 'So11111111111111111111111111111111111111112';
assert.equal(isSolanaPublicKey(owner), true);
assert.equal(isSolanaPublicKey(mint), true);
assert.equal(isSolanaPublicKey('4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU'), true);
assert.equal(isSolanaPublicKey('not-a-solana-address'), false);
assert.equal(isSolanaPublicKey('11111111111111111111111111111111'), true);

const responses: unknown[] = [
  { result: { context: { slot: 300 }, value: 1_250_000_000 } },
  { result: { context: { slot: 300 }, value: [{
    account: { data: { parsed: { info: { mint, tokenAmount: { amount: '1234500', decimals: 6, uiAmountString: '1.2345' } } } } }
  }] } },
  { result: { context: { slot: 301 }, value: [] } },
];
let callIndex = 0;
const fetcher: typeof fetch = async () => new Response(JSON.stringify(responses[callIndex++]), {
  status: 200, headers: { 'content-type': 'application/json' },
});
const result = await scanSolanaAddress(owner, { rpcUrl: 'https://rpc.invalid', fetcher });
assert.equal(result.status, 'SUCCESS');
assert.equal(result.observations.length, 2);
assert.equal(result.observations[0].symbol, 'SOL');
assert.equal(result.observations[0].formattedAmount, '1.25');
assert.equal(result.observations[1].mint, mint);
assert.equal(result.observations[1].formattedAmount, '1.2345');
assert.equal(result.observations[1].rawAmount, '1234500');
assert.equal(result.observations[1].slot, 300);

const noRpc = await scanSolanaAddress(owner, { rpcUrl: '' });
assert.equal(noRpc.status, 'NOT_CONFIGURED');
const invalid = await scanSolanaAddress('not-a-wallet', { rpcUrl: 'https://rpc.invalid', fetcher });
assert.equal(invalid.status, 'FAILED');
assert.equal(invalid.errors[0].code, 'INVALID_ADDRESS');

console.log('PASS: Solana scanner validates public keys, reports finalized SOL/SPL raw balances and slot evidence, and preserves unavailable states.');
