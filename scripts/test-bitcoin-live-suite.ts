/**
 * Bitcoin unit/security regression tests.
 * All keys, transactions and addresses generated here are disposable test fixtures.
 * This suite does not read production balances or claim wallet ownership.
 */
import * as bitcoin from 'bitcoinjs-lib';
import * as tinysecp from 'tiny-secp256k1';
import { ECPairFactory } from 'ecpair';

bitcoin.initEccLib(tinysecp);
const ECPair = ECPairFactory(tinysecp);

function assert(condition: boolean, name: string, detail?: string): void {
  if (!condition) throw new Error(`FAIL: ${name}${detail ? ` — ${detail}` : ''}`);
  console.log(`[PASS] ${name}${detail ? ` — ${detail}` : ''}`);
}

async function run(): Promise<void> {
  console.log('Bitcoin test fixtures only; no production wallet or balance is accessed.');

  // 1. Generate a disposable key/address and validate its actual checksum/script.
  const key = ECPair.makeRandom();
  const payment = bitcoin.payments.p2wpkh({
    pubkey: Buffer.from(key.publicKey),
    network: bitcoin.networks.bitcoin,
  });
  if (!payment.address || !payment.output) throw new Error('Could not generate test P2WPKH address.');
  const script = bitcoin.address.toOutputScript(payment.address, bitcoin.networks.bitcoin);
  assert(script.length === 22 && payment.address.startsWith('bc1q'),
    'Generated test address passes Bitcoin mainnet checksum and script decoding');

  // 2. Reject malformed and checksum-invalid addresses rather than regex-matching them.
  let invalidRejected = false;
  try {
    bitcoin.address.toOutputScript('bc1q9057184275marcel001', bitcoin.networks.bitcoin);
  } catch {
    invalidRejected = true;
  }
  assert(invalidRejected, 'Malformed/example address is rejected by checksum validation');

  // 3. BIP-21 URI round trip using only the disposable generated address.
  const amount = '0.005';
  const uri = `bitcoin:${payment.address}?amount=${amount}&message=UNIFIED7%20test%20fixture`;
  const parsed = new URL(uri.replace('bitcoin:', 'http://btc/'));
  assert(parsed.pathname.slice(1) === payment.address &&
    parsed.searchParams.get('amount') === amount &&
    parsed.searchParams.get('message') === 'UNIFIED7 test fixture',
    'BIP-21 URI generation and parsing');

  // 4. Construct and sign a disposable PSBT; never broadcast it.
  const psbt = new bitcoin.Psbt({ network: bitcoin.networks.bitcoin });
  const inputValue = 100_000n;
  const recipientValue = 50_000n;
  const feeValue = 2_000n;
  psbt.addInput({
    hash: 'a'.repeat(64),
    index: 0,
    witnessUtxo: { script: payment.output, value: inputValue },
  });
  psbt.addOutput({ address: payment.address, value: recipientValue });
  psbt.addOutput({ address: payment.address, value: inputValue - recipientValue - feeValue });
  psbt.signInput(0, key);
  psbt.finalizeAllInputs();
  const tx = psbt.extractTransaction();
  assert(tx.ins.length === 1 && tx.outs.length === 2 && tx.virtualSize() > 0,
    'Disposable PSBT signs, finalizes and serializes without broadcasting');

  console.log('Bitcoin unit/security regression tests passed: 4/4.');
}

run().catch(error => {
  console.error(error);
  process.exit(1);
});
