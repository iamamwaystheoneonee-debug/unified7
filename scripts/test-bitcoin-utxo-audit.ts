import assert from 'node:assert/strict';
import { auditBitcoinAddressUtxos } from '../src/lib/bitcoin-utxo-audit';

const address = '1P5ZEDWTKTFGxQjZphgWPQUpe554WKDfHQ';
const a = 'a'.repeat(64), b = 'b'.repeat(64), tipHash = 'c'.repeat(64);
function fixture(opts: { utxos?: unknown; funded?: number } = {}): typeof fetch {
  const utxos = opts.utxos ?? [
    { txid: a, vout: 0, value: 2_000_000, status: { confirmed: true, block_height: 900_000 } },
    { txid: b, vout: 1, value: 1_557_311, status: { confirmed: true, block_height: 900_001 } },
    { txid: 'd'.repeat(64), vout: 0, value: 50_000, status: { confirmed: false } }
  ];
  return (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith('/blocks/tip/height')) return new Response('977397');
    if (url.endsWith('/blocks/tip/hash')) return new Response(tipHash);
    if (url.endsWith('/utxo')) return Response.json(utxos);
    if (url.endsWith('/address/' + address)) return Response.json({ chain_stats: { funded_txo_sum: opts.funded ?? 3_557_311, spent_txo_sum: 0, tx_count: 892 } });
    return new Response('not found', { status: 404 });
  }) as typeof fetch;
}
async function main() {
  const ok = await auditBitcoinAddressUtxos({ address, expectedLedgerSats: 3_557_311, fetcher: fixture() });
  assert.equal(ok.status, 'MATCHED'); assert.equal(ok.confirmedUtxoCount, 2);
  assert.equal(ok.unconfirmedUtxoCount, 1); assert.equal(ok.confirmedBalanceSats, 3_557_311);
  const ledger = await auditBitcoinAddressUtxos({ address, expectedLedgerSats: 3_557_312, fetcher: fixture() });
  assert.equal(ledger.status, 'DISCREPANCY'); assert.equal(ledger.varianceSats, -1);
  const provider = await auditBitcoinAddressUtxos({ address, expectedLedgerSats: 3_557_311, fetcher: fixture({ funded: 3_600_000 }) });
  assert.equal(provider.status, 'DISCREPANCY');
  const malformed = await auditBitcoinAddressUtxos({ address, expectedLedgerSats: 3_557_311, fetcher: fixture({ utxos: [{ txid: 'bad', vout: 0, value: 1, status: { confirmed: true, block_height: 1 } }] }) });
  assert.equal(malformed.status, 'UNVERIFIED');
  const duplicate = await auditBitcoinAddressUtxos({ address, expectedLedgerSats: 3_557_311, fetcher: fixture({ utxos: [
    { txid: a, vout: 0, value: 2_000_000, status: { confirmed: true, block_height: 900_000 } },
    { txid: a, vout: 0, value: 1_557_311, status: { confirmed: true, block_height: 900_001 } }
  ] }) });
  assert.equal(duplicate.status, 'UNVERIFIED');
  console.log('Bitcoin UTXO audit tests passed.');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
