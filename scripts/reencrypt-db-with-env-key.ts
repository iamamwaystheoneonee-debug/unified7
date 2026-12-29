import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { EncryptedStorage } from '../src/lib/encrypted-db.js';

const dbPath = path.join(process.cwd(), 'src', 'db', 'database.json');
const content = fs.readFileSync(dbPath, 'utf8');

const oldKey = 'abcdefghijklmnopqrstuvwxyzABCDEF';
const envKey = process.env.SOVEREIGN_ENCRYPTION_KEY || '315985bb5067699f8ffa691448877af63d21782475d1586f0a58462059dafe02';

let decrypted = EncryptedStorage.decrypt(content, oldKey) || EncryptedStorage.decrypt(content, envKey);

if (!decrypted) {
  console.error('Failed to decrypt database with known keys');
  process.exit(1);
}

const state = JSON.parse(decrypted);

const ownerEmail = 'mlaframboisemm@gmail.com';
const ownerName = 'Marcel Laframboise';
const ownerId = 'user_marcel_main';
const masterAddress = '0x742d35Cc6634C0532925a3b844Bc454e4438f44e';

// Ensure owner profile
let user = state.users.find((u: any) => u.id === ownerId || u.email === ownerEmail);
if (!user) {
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

// Ensure ETH wallet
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

// Ensure USDC wallet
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

EncryptedStorage.writeEncryptedFile(dbPath, JSON.stringify(state, null, 2), envKey);
console.log(`✅ Re-encrypted database.json with production env key: ${envKey}`);
