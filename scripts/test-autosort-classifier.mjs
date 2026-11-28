import assert from 'node:assert/strict';
import { detectAutoSortMetadata } from '../server/autosort-classifier.ts';

const statement = detectAutoSortMetadata({
  originalName: 'Manulife_Statement.csv',
  relativePath: 'Banking/Manulife_Statement.csv',
  mimeType: 'text/csv',
  buffer: Buffer.from('Date,Debit,Credit,Balance,Currency\n2026-11-01,12.00,0,988.00,CAD\n')
});
assert.equal(statement.category, 'Banking & Statements');
assert.ok(statement.currencies.includes('CAD'));

const wallet = detectAutoSortMetadata({
  originalName: 'wallet-addresses.txt',
  relativePath: 'Wallets/wallet-addresses.txt',
  mimeType: 'text/plain',
  buffer: Buffer.from('Ethereum wallet: 0x742d35Cc6634C0532925a3b844Bc454e4438f44e\n')
});
assert.equal(wallet.category, 'Wallets & Address Registry');
assert.equal(wallet.walletAddresses[0]?.chain, 'ethereum');

const secretValue = 'sk_live_this_is_a_fake_secret_value_123456';
const secrets = detectAutoSortMetadata({
  originalName: '.env',
  relativePath: 'Infrastructure/.env',
  mimeType: 'text/plain',
  buffer: Buffer.from('API_KEY=' + secretValue + '\n')
});
assert.equal(secrets.category, 'Infrastructure & Configuration');
assert.equal(secrets.previewRedacted, true);
assert.equal(secrets.preview.includes(secretValue), false);

const backup = detectAutoSortMetadata({
  originalName: 'ledger-snapshot.sqlite',
  relativePath: 'Backups/ledger-snapshot.sqlite',
  mimeType: 'application/octet-stream',
  buffer: Buffer.from([0x53, 0x51, 0x4c, 0x69, 0x74, 0x65])
});
assert.equal(backup.category, 'Backups & Snapshots');

console.log('AutoSort classifier tests passed: category detection, wallet-address extraction, currency tokens, secret-preview suppression.');
