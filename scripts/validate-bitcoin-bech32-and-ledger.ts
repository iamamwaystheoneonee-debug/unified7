/**
 * Bitcoin address checksum/network validation only.
 * Public address format does not prove control, ownership or balance.
 *
 * Usage: npx tsx scripts/validate-bitcoin-bech32-and-ledger.ts <bitcoin-mainnet-address>
 */
import * as bitcoin from 'bitcoinjs-lib';

const address = process.argv[2];

function classify(script: Buffer): string {
  if (script.length === 22 && script[0] === 0x00 && script[1] === 0x14) return 'P2WPKH';
  if (script.length === 34 && script[0] === 0x00 && script[1] === 0x20) return 'P2WSH';
  if (script.length === 34 && script[0] === 0x51 && script[1] === 0x20) return 'P2TR';
  if (script.length === 25 && script[0] === 0x76 && script[1] === 0xa9) return 'P2PKH';
  if (script.length === 23 && script[0] === 0xa9 && script[1] === 0x14) return 'P2SH';
  return 'OTHER_STANDARD_SCRIPT';
}

try {
  if (!address) throw new Error('A Bitcoin mainnet address argument is required.');
  const outputScript = bitcoin.address.toOutputScript(address, bitcoin.networks.bitcoin);
  console.log(JSON.stringify({
    network: 'bitcoin-mainnet',
    address,
    checksumAndNetworkValid: true,
    scriptType: classify(Buffer.from(outputScript)),
    ownership: 'NOT_ESTABLISHED',
    balance: 'NOT_QUERIED',
    applicationLedger: 'NOT_READ_OR_CHANGED',
  }, null, 2));
} catch (error) {
  console.error('[BITCOIN_ADDRESS_INVALID]', error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
