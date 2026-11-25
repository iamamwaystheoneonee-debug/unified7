import assert from 'node:assert/strict';
import { auditBitcoinAddressUtxos, btcBalanceToSats } from '../src/lib/bitcoin-utxo-audit';

const address = '1P5ZEDWTKTFGxQjZphgWPQUpe554WKDfHQ';
const txidA = 'a'.repeat(64);
const txidB = 'b'.repeat(64);
const tipHash = 'c'.repeat(64);

function mockFetcher(overrides: {
  utxos?: unknown;
  funded?: number;
  spent?: number;
  height?: string;
  hash?: string;
} = {}): typeof fetch {
  const utxos = overrides.utxos ?? [
    { txid: txidA, vout: 0, value: 2_000_000, status: { confirmed: true, block_height: 900_000 } },
    { txid: txidB, vout: 1, value: 1_557_311, status: { confirmed: true, block_height: 900_001 } },
    { txid: 'd'.repeat(64), vout: 0, value: 50_000, status: { confirmed: false } }
  ];
  return (async (input: RequestInfo | URL): Promise<Response> => {
    const url = String(input);
    if (url.endsWith('/blocks/tip/height')) return new Response(overrides.height ?? '977397', { status: 200 });
    if (url.endsWith('/blocks/tip/hash')) return new Response(overrides.hash ?? tipHash, { status: 200 });
    if (url.endsWith('/utxo')) return Response.json(utxos);
    if (url.endsWith('/address/' + address)) {
      return Response.json({
        chain_stats: {
          funded_txo_sum: overrides.funded ?? 3_557_311,
          spent_txo_sum: overrides.spent ?? 0,
          tx_count: 892
        }
      });
    }
    return new Response('not found', { status: 404 });
  }) as typeof fetch;
}

async function main() {
  assert.equal(btcBalanceToSats(0.03557311), 3_557_311);
  assert.equal(btcBalanceToSats('0.00000001'), 1);
  assert.equal(btcBalanceToSats('1.000000001'), null, 'More than eight decimal places must be rejected, not rounded.');
  assert.equal(btcBalanceToSats('90071992.54740991'), 9007199254740991);
  assert.equal(btcBalanceToSats('90071992.54740992'), null, 'Satoshi totals outside the safe integer range must be rejected.');
  assert.equal(btcBalanceToSats('1e-8'), null, 'Scientific notation in source strings must not be silently normalized.');
  assert.equal(btcBalanceToSats(1e-8), 1, 'A numeric one-satoshi balance must be converted without being rejected.');
  assert.equal(btcBalanceToSats(1e-9), null, 'Numeric values with more than eight decimal places must be rejected.');
  assert.equal(btcBalanceToSats(-0.1), null);
  assert.equal(btcBalanceToSats('not-a-number'), null);
  const matched = await auditBitcoinAddressUtxos({
    address,
    expectedLedgerSats: 3_557_311,
    fetcher: mockFetcher()
  });
  assert.equal(matched.status, 'MATCHED');
  assert.equal(matched.confirmedUtxoCount, 2);
  assert.equal(matched.unconfirmedUtxoCount, 1);
  assert.equal(matched.confirmedBalanceSats, 3_557_311);
  assert.equal(matched.varianceSats, 0);
  assert.equal(matched.tipHeight, 977397);


  let tipReads = 0;
  const changingTipFetcher = (async (input: RequestInfo | URL): Promise<Response> => {
    const url = String(input);
    if (url.endsWith('/blocks/tip/height')) return new Response('977397', { status: 200 });
    if (url.endsWith('/blocks/tip/hash')) {
      tipReads++;
      return new Response(tipReads === 1 ? tipHash : 'e'.repeat(64), { status: 200 });
    }
    return mockFetcher()(input);
  }) as typeof fetch;
  const changingTip = await auditBitcoinAddressUtxos({
    address, expectedLedgerSats: 3_557_311, fetcher: changingTipFetcher
  });
  assert.equal(changingTip.status, 'UNVERIFIED');
  assert.match(changingTip.errors.join(' '), /tip changed during the audit/);

  const chainOnly = await auditBitcoinAddressUtxos({
    address,
    expectedLedgerSats: null,
    fetcher: mockFetcher()
  });
  assert.equal(chainOnly.status, 'CHAIN_CONSISTENT');
  assert.equal(chainOnly.expectedLedgerSats, null);
  assert.equal(chainOnly.varianceSats, null);

  const ledgerMismatch = await auditBitcoinAddressUtxos({
    address,
    expectedLedgerSats: 3_557_312,
    fetcher: mockFetcher()
  });
  assert.equal(ledgerMismatch.status, 'DISCREPANCY');
  assert.equal(ledgerMismatch.varianceSats, -1);

  const providerMismatch = await auditBitcoinAddressUtxos({
    address,
    expectedLedgerSats: 3_557_311,
    fetcher: mockFetcher({ funded: 3_600_000 })
  });
  assert.equal(providerMismatch.status, 'DISCREPANCY');
  assert.match(providerMismatch.errors.join(' '), /UTXO sum does not equal Esplora/);

  const malformed = await auditBitcoinAddressUtxos({
    address,
    expectedLedgerSats: 3_557_311,
    fetcher: mockFetcher({ utxos: [{ txid: 'not-a-txid', vout: 0, value: 1, status: { confirmed: true, block_height: 1 } }] })
  });
  assert.equal(malformed.status, 'UNVERIFIED');
  assert.match(malformed.errors.join(' '), /invalid transaction ID/);

  const duplicate = await auditBitcoinAddressUtxos({
    address,
    expectedLedgerSats: 3_557_311,
    fetcher: mockFetcher({ utxos: [
      { txid: txidA, vout: 0, value: 2_000_000, status: { confirmed: true, block_height: 900_000 } },
      { txid: txidA, vout: 0, value: 1_557_311, status: { confirmed: true, block_height: 900_001 } }
    ] })
  });
  assert.equal(duplicate.status, 'UNVERIFIED');
  assert.match(duplicate.errors.join(' '), /Duplicate outpoint/);

  const invalidHistoricalAddresses = [
    'bc1qz8w9j7k6m5n4p3r2t1v0x9y8z7w6v5u',
    'bc1q9rny26szrgl26u64mdg0cuhvpt2p77jwh792ka'
  ];
  for (const invalidAddress of invalidHistoricalAddresses) {
    const rejected = await auditBitcoinAddressUtxos({
      address: invalidAddress,
      expectedLedgerSats: 0,
      fetcher: (async () => { throw new Error('Network must not be reached for an invalid address.'); }) as typeof fetch
    });
    assert.equal(rejected.status, 'UNVERIFIED');
    assert.match(rejected.errors.join(' '), /address|checksum|bech32|network/i);
    assert.doesNotMatch(rejected.errors.join(' '), /Network must not be reached/);
  }

  const namedU6Wallet = await auditBitcoinAddressUtxos({
    address: 'bc1q8yyl8yq9np33jfxlhds6tl836rn3trl0762qsd',
    expectedLedgerSats: 0,
    fetcher: (async () => new Response('provider unavailable', { status: 503 })) as typeof fetch
  });
  assert.equal(namedU6Wallet.status, 'UNVERIFIED');
  assert.match(namedU6Wallet.errors.join(' '), /Esplora tip height request failed/);
  assert.doesNotMatch(namedU6Wallet.errors.join(' '), /Invalid address|Invalid checksum/i);

  console.log('Bitcoin UTXO audit tests passed: matched UTXOs, ledger/provider discrepancies, malformed and duplicate outpoints, invalid historical address rejection, and valid named-address parsing.');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
