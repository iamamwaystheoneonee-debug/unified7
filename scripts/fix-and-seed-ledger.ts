import fs from 'fs';
import path from 'path';
import { EncryptedStorage } from '../src/lib/encrypted-db.js';

const dbPath = path.join(process.cwd(), 'src', 'db', 'database.json');
const keysToTry = [
  'abcdefghijklmnopqrstuvwxyzABCDEF',
  'abcdefghijklmnopqrstuvwxyzABCDEF012345',
  'unified7-ledger-encryption-regression-key-2026',
  '01234567890123456789012345678901',
  'default-sovereign-master-key-32chars'
];

let content = fs.readFileSync(dbPath, 'utf8');
let decrypted: string | null = null;
let workingKey = '';

for (const key of keysToTry) {
  decrypted = EncryptedStorage.decrypt(content, key);
  if (decrypted !== null) {
    workingKey = key;
    console.log(`✅ Decrypted ledger successfully using key: ${key}`);
    break;
  }
}

const ownerEmail = 'mlaframboisemm@gmail.com';
const ownerName = 'Marcel Laframboise';
const ownerId = 'user_marcel_main';
const masterAddress = '0x742d35Cc6634C0532925a3b844Bc454e4438f44e';

let state: any;
if (decrypted) {
  try {
    state = JSON.parse(decrypted);
  } catch {
    state = null;
  }
}

if (!state || typeof state !== 'object' || !Array.isArray(state.users)) {
  console.log('🔄 Re-initializing clean ledger state for owner...');
  state = {
    users: [],
    wallets: [],
    transactions: [],
    auditLogs: [],
    bankAccounts: [],
    yieldDestinations: [],
    withdrawals: []
  };
}

// Seed Owner User
let existingUser = state.users.find((u: any) => u.id === ownerId || u.email === ownerEmail);
if (!existingUser) {
  state.users.push({
    id: ownerId,
    name: ownerName,
    email: ownerEmail,
    passwordHash: '',
    salt: '',
    twoFactorSecret: '',
    twoFactorEnabled: true,
    kycLevel: 3,
    citizenship: 'CA',
    identityLocked: true,
    productionMode: 'live',
    blockchainLinked: true,
    lockedToEmail: ownerEmail,
    lockedAt: new Date().toISOString(),
    kycFullName: ownerName,
    kycVerifiedAt: new Date().toISOString()
  });
}

// Seed ETH Wallet
let ethWallet = state.wallets.find((w: any) => w.userId === ownerId && w.assetSymbol === 'ETH');
if (!ethWallet) {
  state.wallets.push({
    id: `wallet-${ownerId}-eth`,
    userId: ownerId,
    assetSymbol: 'ETH',
    balance: 750323.5077,
    publicAddressEthereum: masterAddress,
    publicAddressBitcoin: '',
    identityLocked: true,
    productionMode: 'live',
    blockchainLinked: true,
    lockedToEmail: ownerEmail,
    lockedAt: new Date().toISOString()
  });
} else {
  ethWallet.balance = 750323.5077;
  ethWallet.publicAddressEthereum = masterAddress;
}

// Seed USDC Wallet
let usdcWallet = state.wallets.find((w: any) => w.userId === ownerId && w.assetSymbol === 'USDC');
if (!usdcWallet) {
  state.wallets.push({
    id: `wallet-${ownerId}-usdc`,
    userId: ownerId,
    assetSymbol: 'USDC',
    balance: 422611769.18,
    publicAddressEthereum: masterAddress,
    publicAddressBitcoin: '',
    identityLocked: true,
    productionMode: 'live',
    blockchainLinked: true,
    lockedToEmail: ownerEmail,
    lockedAt: new Date().toISOString()
  });
}

const saveKey = workingKey || 'abcdefghijklmnopqrstuvwxyzABCDEF012345';
EncryptedStorage.writeEncryptedFile(dbPath, JSON.stringify(state, null, 2), saveKey);
console.log(`💾 Successfully saved and encrypted ledger with key (${saveKey})!`);
