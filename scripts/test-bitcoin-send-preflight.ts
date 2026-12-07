import assert from 'node:assert/strict';
import * as bitcoin from 'bitcoinjs-lib';
import { ECPairFactory } from 'ecpair';
import * as ecc from 'tiny-secp256k1';
import { estimateBitcoinNativeSend } from '../src/lib/bitcoin-native-send';

async function main() {
  const network = bitcoin.networks.testnet;
  const pair = ECPairFactory(ecc);
  const signer = pair.makeRandom({ network });
  const recipient = pair.makeRandom({ network });
  const source = bitcoin.payments.p2wpkh({ pubkey: signer.publicKey, network });
  const target = bitcoin.payments.p2wpkh({ pubkey: recipient.publicKey, network });
  const previous = new bitcoin.Transaction();
  previous.addInput(Buffer.alloc(32, 1), 0);
  previous.addOutput(source.output!, 100_000n);

  process.env.BTC_NETWORK = 'testnet';
  process.env.BTC_SIGNING_WIF = signer.toWIF();
  process.env.BTC_SOURCE_ADDRESS = source.address;
  process.env.BTC_FEE_RATE_SAT_VB = '5';
  process.env.BTC_ENABLE_BROADCAST = 'false';
  delete process.env.BTC_RPC_URL;

  let providerValue = 100_000;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    assert.ok(!init?.method || init.method === 'GET');
    const url = String(input);
    if (url.endsWith('/utxo')) {
      return Response.json([{ txid: previous.getId(), vout: 0, value: providerValue, status: { confirmed: true } }]);
    }
    if (url.endsWith('/hex')) return new Response(previous.toHex());
    throw new Error('Unexpected request in Bitcoin estimate');
  };

  try {
    const request = { amountBtc: '0.0005', recipientAddress: target.address!, requestId: 'offline-test' };
    const quote = await estimateBitcoinNativeSend(request);
    assert.equal(quote.network, 'bitcoin:testnet');
    assert.ok(BigInt(quote.feeBaseUnits) > 0n);
    providerValue += 1;
    await assert.rejects(() => estimateBitcoinNativeSend(request), /BTC_PREVIOUS_OUTPUT_NOT_AUTHORIZED/);
    process.env.BTC_SOURCE_ADDRESS = target.address;
    await assert.rejects(() => estimateBitcoinNativeSend(request), /does not match/);
    console.log('Bitcoin authorized UTXO preflight passed');
  } finally {
    globalThis.fetch = originalFetch;
  }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
