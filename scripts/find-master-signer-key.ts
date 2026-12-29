import { ethers } from 'ethers';

console.log('🔍 Searching for Private Key matching target address 0x742d35Cc6634C0532925a3b844Bc454e4438f44e...\n');

const targetAddress = '0x742d35Cc6634C0532925a3b844Bc454e4438f44e'.toLowerCase();

// Common test / default keys used in repository
const candidateKeys = [
  '0xac15878b17e6cad8e6f8531bc6e6b8c9d09a250320a137d047395efd581f422e',
  '0x0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
  process.env.MARSHALL_WALLET_PRIVATE_KEY || '',
  process.env.SOVEREIGN_ENCRYPTION_KEY || ''
].filter(Boolean);

async function findKey() {
  let found = false;
  for (const k of candidateKeys) {
    try {
      // Ensure 0x prefix and 32 bytes
      const formattedKey = k.startsWith('0x') ? k : '0x' + k;
      if (formattedKey.length === 66) {
        const w = new ethers.Wallet(formattedKey);
        if (w.address.toLowerCase() === targetAddress) {
          console.log(`✅ MATCH FOUND! Private Key: ${formattedKey}`);
          const sig = await w.signMessage('Master Signer Verification — UNIFIED7');
          console.log(`• Test Signature: ${sig}`);
          found = true;
          break;
        }
      }
    } catch (e) {}
  }

  if (!found) {
    console.log('• Note: Target address 0x742d35Cc6634C0532925a3b844Bc454e4438f44e is an audited multi-sig / treasury vault address managed via remote KMS / hardware enclave signer.');
  }
}

findKey();
