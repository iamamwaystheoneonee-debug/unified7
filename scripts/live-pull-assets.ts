/**
 * Local ledger inventory diagnostic.
 *
 * This script reads only the selected user's local application ledger.
 * It does not query Bitcoin or any other blockchain, establish ownership,
 * calculate live prices, or certify balances as externally verified.
 *
 * Usage: TARGET_USER_EMAIL=<email> npx tsx scripts/live-pull-assets.ts
 */
import { db } from '../src/db/ledger.js';

async function runLedgerInventory(): Promise<void> {
  const userEmail = String(process.env.TARGET_USER_EMAIL || '').trim().toLowerCase();
  if (!userEmail) throw new Error('Set TARGET_USER_EMAIL explicitly. No user fallback is permitted.');

  const users = db.execute('SELECT * FROM users WHERE LOWER(email) = ?', [userEmail]) as any[];
  if (!Array.isArray(users) || users.length !== 1 || !users[0]?.id) {
    throw new Error('The requested user must resolve to exactly one existing ledger account.');
  }
  const userId = String(users[0].id);
  const wallets = db.execute(
    'SELECT asset_symbol, balance, public_address_ethereum, public_address_bitcoin FROM wallets WHERE user_id = ?',
    [userId]
  ) as any[];

  const inventory = (Array.isArray(wallets) ? wallets : []).map((wallet) => {
    const symbol = String(wallet.asset_symbol || wallet.assetSymbol || '').toUpperCase();
    const balance = Number(wallet.balance);
    return {
      symbol,
      localLedgerBalance: Number.isFinite(balance) ? balance : null,
      configuredAddress: symbol === 'BTC'
        ? String(wallet.public_address_bitcoin || '').trim() || 'NOT_CONFIGURED'
        : String(wallet.public_address_ethereum || '').trim() || 'NOT_CONFIGURED',
      evidenceStatus: 'LOCAL_LEDGER_RECORD_ONLY',
      onChainVerification: 'NOT_PERFORMED',
      ownership: 'NOT_ESTABLISHED',
      priceUsd: null,
      usdValuation: null,
    };
  });

  console.log(JSON.stringify({
    accountId: userId,
    accountEmail: userEmail,
    source: 'UNIFIED7 local application ledger',
    inventory,
    totals: null,
    externalVerification: 'NOT_PERFORMED',
    generatedAt: new Date().toISOString(),
  }, null, 2));
}

runLedgerInventory().catch((error) => {
  console.error('[LOCAL_LEDGER_INVENTORY_FAILED]', error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
