import { lookupCircleWalletSettlement } from '../src/lib/circle-wallet-settlement.js';

const [refId, blockchain, tokenId, amount, destinationAddress] = process.argv.slice(2);
const apiKey = process.env.CIRCLE_PRODUCTION_API_KEY ?? '';
const walletId = process.env.CIRCLE_PRODUCTION_WALLET_ID ?? '';

if (!refId || !blockchain || !tokenId || !amount || !destinationAddress || process.argv.length !== 7) {
  console.error('Usage: npm run circle:check-settlement -- <reference-id> <blockchain> <token-id> <amount> <destination-address>');
  process.exitCode = 2;
} else if (!apiKey.trim() || !walletId.trim()) {
  console.error('Configure CIRCLE_PRODUCTION_API_KEY and CIRCLE_PRODUCTION_WALLET_ID in the operator environment.');
  process.exitCode = 2;
} else {
  try {
    const receipt = await lookupCircleWalletSettlement({ apiKey, walletId, refId, blockchain, tokenId, amount, destinationAddress });
    if (receipt) {
      console.log(JSON.stringify(receipt, null, 2));
    } else {
      console.error('Circle returned no transaction for the configured wallet and reference.');
      process.exitCode = 1;
    }
  } catch (error) {
    const code = error instanceof Error ? error.message : '';
    console.error(/^CIRCLE_[A-Z_]+$/.test(code) ? code : 'CIRCLE_SETTLEMENT_LOOKUP_FAILED');
    process.exitCode = 1;
  }
}
