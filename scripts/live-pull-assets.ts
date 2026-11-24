/**
 * Read-only local wallet inventory.
 *
 * This script deliberately does not claim live prices, external balances,
 * address ownership, provider connectivity, or settlement. It reads only
 * records already present for an explicitly configured audit identity.
 */
import { db } from '../src/db/ledger.js';

async function performReadOnlyWalletInventory() {
  const userEmail = String(process.env.AUDIT_USER_EMAIL || '').trim().toLowerCase();
  if (!userEmail) {
    throw new Error('AUDIT_USER_EMAIL is required. Refusing to guess an account or fall back to a synthetic user ID.');
  }

  const users = db.execute(
    'SELECT id, email FROM users WHERE LOWER(email) = ?',
    [userEmail]
  ) as any[];

  if (!Array.isArray(users) || users.length !== 1 || !users[0]?.id) {
    throw new Error('Expected exactly one persisted user matching AUDIT_USER_EMAIL. No wallet query was performed.');
  }

  const userId = String(users[0].id);
  const wallets = db.execute(
    'SELECT asset_symbol, balance, public_address_ethereum, public_address_bitcoin FROM wallets WHERE user_id = ?',
    [userId]
  ) as any[];

  if (!Array.isArray(wallets)) {
    throw new Error('Wallet query did not return a record array.');
  }

  const inventory = wallets.map((wallet: any) => ({
    asset: String(wallet.asset_symbol || wallet.assetSymbol || 'UNKNOWN').toUpperCase(),
    persistedBalance: wallet.balance ?? null,
    persistedBitcoinAddress: wallet.public_address_bitcoin || 'NOT_REGISTERED',
    persistedEvmAddress: wallet.public_address_ethereum || 'NOT_REGISTERED',
    balanceEvidence: 'LOCAL_DATABASE_RECORD_ONLY',
    addressEvidence: 'STORED_ADDRESS_ONLY_NOT_OWNERSHIP_PROOF',
    externalProviderStatus: 'NOT_CHECKED',
    marketPrice: 'NOT_QUERIED',
    externalSettlement: 'NOT_VERIFIED'
  }));

  console.log('READ-ONLY WALLET INVENTORY');
  console.log('Account selector: AUDIT_USER_EMAIL (matched one persisted user)');
  console.log('No balances, addresses, prices, users, transactions, or provider statuses were synthesized.');
  console.log('No external API was called; no transaction was signed or broadcast.');
  console.table(inventory);
}

performReadOnlyWalletInventory().catch((error) => {
  console.error('Read-only wallet inventory failed:', error instanceof Error ? error.message : 'Unknown error');
  process.exit(1);
});
