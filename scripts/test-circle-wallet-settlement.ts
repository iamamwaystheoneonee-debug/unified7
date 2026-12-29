import assert from 'node:assert/strict';
import { lookupCircleWalletSettlement } from '../src/lib/circle-wallet-settlement.js';

const expected = {
  walletId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  refId: 'withdrawal-reference-1',
  blockchain: 'AVAX',
  tokenId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  amount: '9007199254740993.01',
  destinationAddress: '0x' + 'ab'.repeat(20),
};
const transaction = {
  ...expected,
  id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
  txHash: '0x' + '12'.repeat(32),
  operation: 'TRANSFER',
  transactionType: 'OUTBOUND',
  custodyType: 'DEVELOPER',
  state: 'COMPLETE',
  updateDate: '2026-12-10T00:00:00Z',
  amounts: ['9007199254740993.0100'],
};

function fixture(rows: unknown[], detail: unknown = transaction, status = 200) {
  let calls = 0;
  const fetcher: typeof fetch = async (input, init) => {
    calls++;
    assert.equal(init?.method, 'GET');
    assert.equal(init?.redirect, 'error');
    assert.equal(new Headers(init?.headers).get('Authorization'), 'Bearer fixture-key');
    const url = new URL(String(input));
    assert.equal(url.origin, 'https://api.circle.com');
    if (calls === 1) {
      assert.equal(url.pathname, '/v1/w3s/transactions');
      assert.equal(url.searchParams.get('walletIds'), expected.walletId);
      assert.equal(url.searchParams.get('refId'), expected.refId);
      return Response.json({ data: { transactions: rows } }, { status });
    }
    assert.equal(url.pathname, '/v1/w3s/transactions/' + transaction.id);
    return Response.json({ data: { transaction: detail } }, { status });
  };
  return { lookup: (overrides = {}) => lookupCircleWalletSettlement({ apiKey: 'fixture-key', ...expected, ...overrides, fetcher }), calls: () => calls };
}

const success = fixture([transaction]);
const evidence = await success.lookup();
assert.equal(success.calls(), 2);
assert.equal(evidence?.reference, transaction.id);
assert.equal(evidence?.evidence.txHash, transaction.txHash);
assert.equal(evidence?.settledAt, '2026-12-10T00:00:00.000Z');

assert.equal(await fixture([]).lookup(), null);
await assert.rejects(fixture([transaction, transaction]).lookup(), /AMBIGUOUS/);
await assert.rejects(fixture([transaction], transaction, 503).lookup(), /LOOKUP_FAILED/);
await assert.rejects(fixture([{ ...transaction, state: 'CONFIRMED' }], { ...transaction, state: 'CONFIRMED' }).lookup(), /PENDING/);
await assert.rejects(fixture([transaction], { ...transaction, state: 'FAILED' }).lookup(), /UNSETTLED/);
for (const change of [
  { refId: 'other-reference' }, { walletId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd' },
  { blockchain: 'ETH' }, { tokenId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd' },
  { amounts: ['9007199254740993.02'] }, { amounts: [expected.amount, expected.amount] },
  { destinationAddress: '0x' + 'de'.repeat(20) }, { txHash: '' }, { updateDate: 'invalid' },
  { transactionType: 'INBOUND' }, { id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd' },
]) {
  await assert.rejects(fixture([transaction], { ...transaction, ...change }).lookup(), /MISMATCH/);
}
await assert.rejects(fixture([transaction]).lookup({ blockchain: 'AVAX-FUJI' }), /INVALID_EXPECTATION/);
console.log('Circle wallet settlement lookup tests passed.');
