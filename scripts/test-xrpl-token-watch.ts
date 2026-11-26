import assert from 'node:assert/strict';
import { scanXrplAccount } from '../src/lib/xrpl-token-watch';

const account = 'rEb8TK3gYQCfyAam7C16m6W8ZfS23nVTwk';
const responses: unknown[] = [
  { result: { status: 'success', ledger_index: 9001, account_data: { Balance: '123456789012345678' } } },
  { result: { status: 'success', lines: [
    { currency: 'USD', account: 'rEXAMPLEISSUER111111111111111111', balance: '12.3400' },
    { currency: 'EUR', account: 'rEXAMPLEISSUER222222222222222222', balance: '-5' },
  ] } },
];
let index = 0;
const fetcher: typeof fetch = async () => new Response(JSON.stringify(responses[index++]), {
  status: 200, headers: { 'content-type': 'application/json' },
});
const result = await scanXrplAccount(account, { rpcUrl: 'https://xrpl.invalid', fetcher });
assert.equal(result.status, 'SUCCESS');
assert.equal(result.ledgerIndex, 9001);
assert.equal(result.observations[0].currency, 'XRP');
assert.equal(result.observations[0].formattedAmount, '123456789012.345678');
assert.equal(result.observations[1].currency, 'USD');
assert.equal(result.observations[1].issuer, 'rEXAMPLEISSUER111111111111111111');
assert.equal(result.observations[2].formattedAmount, '-5');

const noRpc = await scanXrplAccount(account, { rpcUrl: '' });
assert.equal(noRpc.status, 'NOT_CONFIGURED');
const invalid = await scanXrplAccount('not-an-xrp-address', { rpcUrl: 'https://xrpl.invalid', fetcher });
assert.equal(invalid.status, 'FAILED');
assert.equal(invalid.errors[0].code, 'INVALID_ACCOUNT_FORMAT');

console.log('PASS: XRP scanner reports validated-ledger XRP and trust-line balances, with exact drop conversion and unavailable states.');
